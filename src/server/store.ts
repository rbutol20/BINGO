import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  evaluateCardProgress,
  type CapturedPhoto,
  type EventConfigPublic,
  type PlayerCardVerification,
  type RankingEntry,
  type RankingsResponse,
} from '../shared/bingoData.ts';

export interface StoredPlayer {
  playerId: string;
  displayName: string;
  email: string;
  photoUrl: string;
  cardSeed: string;
  cardNumber: number;
  folderId: string;
  folderUrl: string;
  usingHostFolder: boolean;
  photos: Record<string, CapturedPhoto>;
  score: number;
  capturedCount: number;
  completedLines: number;
  bingoClaimedAt: string | null;
  bingoCardFileId: string | null;
  bingoCardUrl: string | null;
  updatedAt: string;
}

export interface StoredEventConfig {
  hostDriveFolderId: string | null;
  hostDriveFolderUrl: string | null;
  hostDriveFolderName: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

interface EventStoreData {
  version: number;
  eventConfig: StoredEventConfig;
  players: Record<string, StoredPlayer>;
}

const PRIMARY_DATA_DIR = path.resolve(process.cwd(), 'data');
const FALLBACK_DATA_DIR = path.resolve(os.tmpdir(), 'youth-photo-bingo-data');
let activeDataDir = PRIMARY_DATA_DIR;

function getStorePath(dir: string): string {
  return path.resolve(dir, 'event-store.json');
}

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

const DEFAULT_STORE: EventStoreData = {
  version: 1,
  eventConfig: {
    hostDriveFolderId: null,
    hostDriveFolderUrl: null,
    hostDriveFolderName: null,
    updatedBy: null,
    updatedAt: null,
  },
  players: {},
};

let cachedStore: EventStoreData | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export function isValidDriveId(value: string): boolean {
  return typeof value === 'string' && DRIVE_ID_REGEX.test(value);
}

export function parseDriveFolderId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Try matching standard Google Drive folder URLs
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,120})/);
  if (folderMatch && isValidDriveId(folderMatch[1])) {
    return folderMatch[1];
  }

  // Try ?id=<folderId> query param
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/);
  if (idParamMatch && isValidDriveId(idParamMatch[1])) {
    return idParamMatch[1];
  }

  // Otherwise check raw ID
  if (isValidDriveId(trimmed)) {
    return trimmed;
  }

  return null;
}

export function sanitizeDriveUrl(url: string | null | undefined, fallbackFileId?: string): string {
  if (typeof url === 'string' && url.startsWith('https://drive.google.com/')) {
    return url;
  }
  if (fallbackFileId && isValidDriveId(fallbackFileId)) {
    return `https://drive.google.com/file/d/${fallbackFileId}/view`;
  }
  return '';
}

export function getOrganizerEmails(): string[] {
  const raw = process.env.HOST_ADMIN_EMAIL || 'rogeneyabs20@gmail.com';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isOrganizerEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return getOrganizerEmails().includes(normalized);
}

export function derivePlayerId(permissionId: string | undefined, email: string): string {
  const basis = (permissionId && permissionId.trim()) || email.trim().toLowerCase();
  return 'pl_' + crypto.createHash('sha256').update(`cyb2026:${basis}`).digest('hex').slice(0, 16);
}

async function ensureLoaded(): Promise<EventStoreData> {
  if (cachedStore) return cachedStore;

  for (const dir of [activeDataDir, FALLBACK_DATA_DIR]) {
    try {
      const raw = await fs.readFile(getStorePath(dir), 'utf8');
      const parsed = JSON.parse(raw) as Partial<EventStoreData>;
      activeDataDir = dir;
      cachedStore = {
        version: 1,
        eventConfig: {
          ...DEFAULT_STORE.eventConfig,
          ...(parsed.eventConfig ?? {}),
        },
        players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
      };
      return cachedStore;
    } catch {
      // try next path or initialize fresh store
    }
  }

  cachedStore = {
    version: 1,
    eventConfig: { ...DEFAULT_STORE.eventConfig },
    players: {},
  };

  return cachedStore;
}

async function writeAtomicToDir(dir: string, store: EventStoreData): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = path.resolve(
    dir,
    `event-store.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`
  );
  if (!tmpPath.startsWith(dir + path.sep)) {
    throw new Error('Invalid store path');
  }
  await fs.writeFile(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(tmpPath, getStorePath(dir));
}

async function persistStore(store: EventStoreData): Promise<void> {
  writeQueue = writeQueue.then(async () => {
    try {
      await writeAtomicToDir(activeDataDir, store);
    } catch {
      activeDataDir = FALLBACK_DATA_DIR;
      await writeAtomicToDir(activeDataDir, store);
    }
  });
  await writeQueue;
}

export async function getEffectiveEventConfig(): Promise<EventConfigPublic> {
  const store = await ensureLoaded();

  // Saved config via Organizer UI takes precedence if explicitly set; otherwise check env var
  if (store.eventConfig.hostDriveFolderId && isValidDriveId(store.eventConfig.hostDriveFolderId)) {
    return {
      hostDriveFolderId: store.eventConfig.hostDriveFolderId,
      hostDriveFolderUrl:
        store.eventConfig.hostDriveFolderUrl ||
        `https://drive.google.com/drive/folders/${store.eventConfig.hostDriveFolderId}`,
      hostDriveFolderName: store.eventConfig.hostDriveFolderName || 'Shared Event Folder',
      source: 'saved',
      updatedAt: store.eventConfig.updatedAt,
    };
  }

  const envRaw = process.env.HOST_DRIVE_FOLDER_ID || '';
  const envFolderId = parseDriveFolderId(envRaw);
  if (envFolderId) {
    return {
      hostDriveFolderId: envFolderId,
      hostDriveFolderUrl: `https://drive.google.com/drive/folders/${envFolderId}`,
      hostDriveFolderName: 'Configured Event Folder',
      source: 'env',
      updatedAt: null,
    };
  }

  return {
    hostDriveFolderId: null,
    hostDriveFolderUrl: null,
    hostDriveFolderName: null,
    source: 'none',
    updatedAt: store.eventConfig.updatedAt,
  };
}

export async function updateSavedEventConfig(input: {
  hostDriveFolderId: string | null;
  hostDriveFolderUrl: string | null;
  hostDriveFolderName: string | null;
  updatedBy: string;
}): Promise<EventConfigPublic> {
  const store = await ensureLoaded();
  store.eventConfig = {
    hostDriveFolderId: input.hostDriveFolderId,
    hostDriveFolderUrl: input.hostDriveFolderUrl,
    hostDriveFolderName: input.hostDriveFolderName,
    updatedBy: input.updatedBy,
    updatedAt: new Date().toISOString(),
  };
  await persistStore(store);
  return getEffectiveEventConfig();
}

export async function getStoredPlayer(playerId: string): Promise<StoredPlayer | null> {
  const store = await ensureLoaded();
  return store.players[playerId] ?? null;
}

export async function upsertStoredPlayer(
  player: Omit<StoredPlayer, 'score' | 'capturedCount' | 'completedLines'>
): Promise<StoredPlayer> {
  const store = await ensureLoaded();
  const progress = evaluateCardProgress(player.cardSeed, player.photos);

  const existing = store.players[player.playerId];
  // Preserve earliest official BINGO claim timestamp once claimed
  const bingoClaimedAt =
    existing?.bingoClaimedAt ?? player.bingoClaimedAt ?? null;

  const full: StoredPlayer = {
    ...player,
    bingoClaimedAt,
    score: progress.score,
    capturedCount: progress.capturedCount,
    completedLines: progress.completedLines,
  };

  store.players[player.playerId] = full;
  await persistStore(store);
  return full;
}

function comparePlayersForRanking(a: StoredPlayer, b: StoredPlayer): number {
  // 1. Official BINGO! claimed first (earliest claim timestamp wins #1)
  const aClaimed = Boolean(a.bingoClaimedAt);
  const bClaimed = Boolean(b.bingoClaimedAt);
  if (aClaimed && !bClaimed) return -1;
  if (!aClaimed && bClaimed) return 1;
  if (aClaimed && bClaimed) {
    const aTime = Date.parse(a.bingoClaimedAt!);
    const bTime = Date.parse(b.bingoClaimedAt!);
    if (aTime !== bTime) return aTime - bTime;
  }

  // 2. 35/35 completion
  const aFull = a.score >= 35 ? 1 : 0;
  const bFull = b.score >= 35 ? 1 : 0;
  if (aFull !== bFull) return bFull - aFull;

  // 3. Highest score out of 35
  if (a.score !== b.score) return b.score - a.score;

  // 4. Most completed rows/columns
  if (a.completedLines !== b.completedLines) return b.completedLines - a.completedLines;

  // 5. Earliest update timestamp tie-breaker
  return Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
}

export async function getRankings(): Promise<RankingsResponse> {
  const store = await ensureLoaded();
  const sorted = Object.values(store.players).sort(comparePlayersForRanking);

  const entries: RankingEntry[] = sorted.map((p, idx) => ({
    rank: idx + 1,
    playerId: p.playerId,
    displayName: p.displayName,
    photoUrl: p.photoUrl,
    cardNumber: p.cardNumber,
    score: p.score,
    capturedCount: p.capturedCount,
    completedLines: p.completedLines,
    bingoClaimedAt: p.bingoClaimedAt,
    hasBingoCardPng: Boolean(p.bingoCardFileId),
    updatedAt: p.updatedAt,
  }));

  const leadingScore = entries.length > 0 ? Math.max(...entries.map((e) => e.score)) : 0;

  return {
    players: entries,
    totalPlayers: entries.length,
    leadingScore,
    updatedAt: new Date().toISOString(),
  };
}

export async function getPlayerCardVerification(
  playerId: string
): Promise<PlayerCardVerification | null> {
  const store = await ensureLoaded();
  const sorted = Object.values(store.players).sort(comparePlayersForRanking);
  const idx = sorted.findIndex((p) => p.playerId === playerId);
  if (idx === -1) return null;

  const p = sorted[idx];
  return {
    rank: idx + 1,
    playerId: p.playerId,
    displayName: p.displayName,
    photoUrl: p.photoUrl,
    cardSeed: p.cardSeed,
    cardNumber: p.cardNumber,
    score: p.score,
    completedLines: p.completedLines,
    bingoClaimedAt: p.bingoClaimedAt,
    bingoCardFileId: p.bingoCardFileId,
    bingoCardUrl: p.bingoCardUrl ? sanitizeDriveUrl(p.bingoCardUrl, p.bingoCardFileId ?? undefined) : null,
    folderUrl: p.folderUrl && p.folderUrl.startsWith('https://drive.google.com/') ? p.folderUrl : null,
    photos: p.photos,
    updatedAt: p.updatedAt,
  };
}

/**
 * Checks whether a Drive fileId is a registered player photo or BINGO card PNG in our store.
 * Prevents unauthorized open-proxy requests to arbitrary Google Drive file IDs.
 */
export async function isRegisteredVerificationFile(fileId: string): Promise<boolean> {
  if (!isValidDriveId(fileId)) return false;
  const store = await ensureLoaded();
  for (const player of Object.values(store.players)) {
    if (player.bingoCardFileId === fileId) return true;
    for (const photo of Object.values(player.photos)) {
      if (photo.fileId === fileId) return true;
    }
  }
  return false;
}
