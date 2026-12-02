import crypto from 'node:crypto';
import {
  BINGO_EVENT_ID,
  PROMPT_BY_ID,
  deriveCardNumber,
  type CapturedPhoto,
} from '../shared/bingoData.ts';
import { isValidDriveId, sanitizeDriveUrl } from './store.ts';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface VerifiedDriveUser {
  displayName: string;
  emailAddress: string;
  permissionId: string;
  photoLink: string;
}

interface DriveFileRecord {
  id: string;
  name: string;
  mimeType?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeFileNameSegment(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'Player';
}

async function driveJsonFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        detail = errBody.error.message;
      }
    } catch {
      // ignore parse failure
    }
    throw new DriveApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

/**
 * Verifies the caller's Google OAuth Bearer token directly against Google Drive API v3.
 */
export async function verifyDriveUser(accessToken: string): Promise<VerifiedDriveUser> {
  const data = await driveJsonFetch<{ user?: Partial<VerifiedDriveUser> }>(
    `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress,permissionId,photoLink)`,
    accessToken
  );

  const emailAddress = data.user?.emailAddress?.trim();
  if (!emailAddress) {
    throw new DriveApiError('Could not verify Google account identity.', 401);
  }

  return {
    displayName: data.user?.displayName?.trim() || emailAddress.split('@')[0] || 'Youth Player',
    emailAddress,
    permissionId: data.user?.permissionId?.trim() || emailAddress.toLowerCase(),
    photoLink: data.user?.photoLink?.trim() || '',
  };
}

/**
 * Grants anyone-with-link reader permission on a Drive file/folder so organizers can inspect cards.
 * Best-effort: workspace domains sometimes restrict public sharing, so failures don't block uploads.
 */
export async function tryGrantLinkReaderPermission(
  accessToken: string,
  fileId: string
): Promise<void> {
  if (!isValidDriveId(fileId)) return;
  try {
    await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    });
  } catch {
    // Non-fatal fallback
  }
}

/**
 * Creates a shared organizer folder in the organizer's Google Drive and grants anyone-with-link writer permission
 * so signed-in players can automatically create their player-named subfolder inside it.
 */
export async function createOrganizerHostFolder(
  accessToken: string,
  folderName = 'Christmas Youth Photo Bingo 2026 - All Players'
): Promise<{ folderId: string; folderUrl: string; folderName: string }> {
  const created = await driveJsonFetch<DriveFileRecord>(
    `${DRIVE_API_BASE}/files?fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: {
          bingoEvent: BINGO_EVENT_ID,
          kind: 'host-root-folder',
        },
      }),
    }
  );

  // Grant link-writer access so player accounts can create their subfolder inside
  await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(created.id)}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'writer', type: 'anyone' }),
  });

  return {
    folderId: created.id,
    folderUrl:
      created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
    folderName: created.name || folderName,
  };
}

export async function getDriveFolderInfo(
  accessToken: string,
  folderId: string
): Promise<{ id: string; name: string; webViewLink: string } | null> {
  if (!isValidDriveId(folderId)) return null;
  try {
    const info = await driveJsonFetch<DriveFileRecord>(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,webViewLink,trashed`,
      accessToken
    );
    if (info.mimeType !== 'application/vnd.google-apps.folder') return null;
    return {
      id: info.id,
      name: info.name,
      webViewLink: info.webViewLink || `https://drive.google.com/drive/folders/${info.id}`,
    };
  } catch {
    return null;
  }
}

/**
 * Finds or creates the player's dedicated Bingo folder.
 * Uses the organizer's shared host folder if configured and writable; falls back gracefully to player's own Drive root.
 */
export async function ensurePlayerFolder(
  accessToken: string,
  user: VerifiedDriveUser,
  hostFolderId: string | null,
  knownFolderId?: string | null
): Promise<{ folderId: string; folderUrl: string; usingHostFolder: boolean }> {
  // 1. Verify existing known folder if stored
  if (knownFolderId && isValidDriveId(knownFolderId)) {
    try {
      const existing = await driveJsonFetch<DriveFileRecord & { trashed?: boolean }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(knownFolderId)}?fields=id,name,webViewLink,parents,trashed`,
        accessToken
      );
      if (existing.id && !existing.trashed) {
        const inHost = Boolean(hostFolderId && existing.parents?.includes(hostFolderId));
        return {
          folderId: existing.id,
          folderUrl:
            existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
          usingHostFolder: inHost,
        };
      }
    } catch {
      // Folder deleted or inaccessible; recreate below
    }
  }

  // 2. Search Drive for an existing player folder created by this app
  const q = [
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
    `appProperties has { key='bingoEvent' and value='${escapeDriveQueryValue(BINGO_EVENT_ID)}' }`,
    `appProperties has { key='kind' and value='player-folder' }`,
    `appProperties has { key='playerEmail' and value='${escapeDriveQueryValue(user.emailAddress.toLowerCase())}' }`,
  ].join(' and ');

  const search = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink,parents)&pageSize=5`,
    accessToken
  );

  if (search.files && search.files.length > 0) {
    // Prefer a folder inside hostFolderId if multiple exist
    const preferred =
      (hostFolderId
        ? search.files.find((f) => f.parents?.includes(hostFolderId))
        : null) || search.files[0];

    return {
      folderId: preferred.id,
      folderUrl:
        preferred.webViewLink || `https://drive.google.com/drive/folders/${preferred.id}`,
      usingHostFolder: Boolean(hostFolderId && preferred.parents?.includes(hostFolderId)),
    };
  }

  // 3. Create new folder inside organizer host folder if available, else player's own Drive root
  const safeName = sanitizeFileNameSegment(user.displayName);
  const folderAppProps = {
    bingoEvent: BINGO_EVENT_ID,
    kind: 'player-folder',
    playerEmail: user.emailAddress.toLowerCase(),
  };

  if (hostFolderId && isValidDriveId(hostFolderId)) {
    try {
      const createdInHost = await driveJsonFetch<DriveFileRecord>(
        `${DRIVE_API_BASE}/files?fields=id,name,webViewLink,parents`,
        accessToken,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `${safeName} - Youth Bingo Dec 5`,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [hostFolderId],
            appProperties: folderAppProps,
          }),
        }
      );

      await tryGrantLinkReaderPermission(accessToken, createdInHost.id);
      return {
        folderId: createdInHost.id,
        folderUrl:
          createdInHost.webViewLink ||
          `https://drive.google.com/drive/folders/${createdInHost.id}`,
        usingHostFolder: true,
      };
    } catch {
      // Host folder unreachable or not writable by player — fall back gracefully to player's Drive
    }
  }

  const createdLocal = await driveJsonFetch<DriveFileRecord>(
    `${DRIVE_API_BASE}/files?fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Christmas Youth Photo Bingo 2026 - ${safeName}`,
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: folderAppProps,
      }),
    }
  );

  await tryGrantLinkReaderPermission(accessToken, createdLocal.id);
  return {
    folderId: createdLocal.id,
    folderUrl:
      createdLocal.webViewLink || `https://drive.google.com/drive/folders/${createdLocal.id}`,
    usingHostFolder: false,
  };
}

/**
 * Builds a multipart/related binary request body for Google Drive API v3 uploads.
 */
function buildMultipartRelatedBody(
  metadata: Record<string, unknown>,
  mimeType: string,
  buffer: Buffer
): { body: Buffer; contentType: string } {
  const boundary = `cyb_${crypto.randomBytes(12).toString('hex')}`;
  const metaPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const closingPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    body: Buffer.concat([metaPart, buffer, closingPart]),
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

export async function uploadMultipartToDrive(
  accessToken: string,
  opts: {
    existingFileId?: string | null;
    folderId: string;
    fileName: string;
    mimeType: string;
    buffer: Buffer;
    appProperties: Record<string, string>;
    grantLinkReader?: boolean;
  }
): Promise<DriveFileRecord> {
  const isUpdate = Boolean(opts.existingFileId && isValidDriveId(opts.existingFileId));
  const metadata: Record<string, unknown> = {
    name: opts.fileName,
    mimeType: opts.mimeType,
    appProperties: opts.appProperties,
  };

  if (!isUpdate) {
    metadata.parents = [opts.folderId];
  }

  const { body, contentType } = buildMultipartRelatedBody(metadata, opts.mimeType, opts.buffer);

  const url = isUpdate
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(
        opts.existingFileId!
      )}?uploadType=multipart&fields=id,name,mimeType,createdTime,modifiedTime,webViewLink,appProperties`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,createdTime,modifiedTime,webViewLink,appProperties`;

  const uploaded = await driveJsonFetch<DriveFileRecord>(url, accessToken, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentType },
    body: new Uint8Array(body),
  });

  if (opts.grantLinkReader) {
    await tryGrantLinkReaderPermission(accessToken, uploaded.id);
  }

  return uploaded;
}

interface CardConfigJson {
  eventId: string;
  cardSeed: string;
  cardNumber: number;
  createdAt: string;
}

/**
 * Reads bingo-card.json from the player's Drive folder, or creates it deterministically if missing.
 */
export async function readOrCreateCardConfig(
  accessToken: string,
  folderId: string,
  user: VerifiedDriveUser,
  fallbackSeed?: string | null
): Promise<{ cardSeed: string; cardNumber: number }> {
  const q = [
    `'${escapeDriveQueryValue(folderId)}' in parents`,
    'trashed = false',
    "(name = 'bingo-card.json' or appProperties has { key='kind' and value='card-config' })",
  ].join(' and ');

  const search = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=3`,
    accessToken
  );

  const existingFile = search.files?.[0];
  if (existingFile) {
    try {
      const res = await fetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(existingFile.id)}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (res.ok) {
        const parsed = (await res.json()) as Partial<CardConfigJson>;
        if (parsed.cardSeed && typeof parsed.cardSeed === 'string') {
          return {
            cardSeed: parsed.cardSeed,
            cardNumber:
              typeof parsed.cardNumber === 'number'
                ? parsed.cardNumber
                : deriveCardNumber(parsed.cardSeed),
          };
        }
      }
    } catch {
      // Fall through to recreate
    }
  }

  const cardSeed =
    fallbackSeed ||
    crypto
      .createHash('sha256')
      .update(`${BINGO_EVENT_ID}:${user.emailAddress.toLowerCase()}:${crypto.randomBytes(8).toString('hex')}`)
      .digest('hex')
      .slice(0, 20);
  const cardNumber = deriveCardNumber(cardSeed);

  const payload: CardConfigJson = {
    eventId: BINGO_EVENT_ID,
    cardSeed,
    cardNumber,
    createdAt: new Date().toISOString(),
  };

  await uploadMultipartToDrive(accessToken, {
    existingFileId: existingFile?.id,
    folderId,
    fileName: 'bingo-card.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
    appProperties: {
      bingoEvent: BINGO_EVENT_ID,
      kind: 'card-config',
    },
    grantLinkReader: false,
  });

  return { cardSeed, cardNumber };
}

/**
 * Lists all bingo photos and any submitted BINGO card PNG inside the player's Drive folder.
 */
export async function listPlayerDriveAssets(
  accessToken: string,
  folderId: string
): Promise<{
  photos: Record<string, CapturedPhoto>;
  bingoCardFileId: string | null;
  bingoCardUrl: string | null;
  bingoCardCreatedAt: string | null;
}> {
  const q = [
    `'${escapeDriveQueryValue(folderId)}' in parents`,
    'trashed = false',
    `appProperties has { key='bingoEvent' and value='${escapeDriveQueryValue(BINGO_EVENT_ID)}' }`,
  ].join(' and ');

  const list = await driveJsonFetch<{ files?: DriveFileRecord[] }>(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
      q
    )}&fields=files(id,name,mimeType,createdTime,modifiedTime,webViewLink,appProperties)&pageSize=100&orderBy=modifiedTime desc`,
    accessToken
  );

  const photos: Record<string, CapturedPhoto> = {};
  let bingoCardFileId: string | null = null;
  let bingoCardUrl: string | null = null;
  let bingoCardCreatedAt: string | null = null;

  for (const file of list.files ?? []) {
    const kind = file.appProperties?.kind;
    if (kind === 'bingo-photo') {
      const promptId = file.appProperties?.promptId;
      if (!promptId || !PROMPT_BY_ID[promptId]) continue;
      // Keep most recently modified file if duplicates exist
      if (photos[promptId]) continue;

      photos[promptId] = {
        fileId: file.id,
        promptId,
        promptTitle: file.appProperties?.promptTitle || PROMPT_BY_ID[promptId].title,
        note: file.appProperties?.note || '',
        uploadedAt: file.modifiedTime || file.createdTime || new Date().toISOString(),
        webViewLink: sanitizeDriveUrl(file.webViewLink, file.id),
      };
    } else if (kind === 'bingo-card' && !bingoCardFileId) {
      bingoCardFileId = file.id;
      bingoCardUrl = sanitizeDriveUrl(file.webViewLink, file.id);
      bingoCardCreatedAt = file.createdTime || file.modifiedTime || null;
    }
  }

  return { photos, bingoCardFileId, bingoCardUrl, bingoCardCreatedAt };
}

export async function fetchDriveFileMedia(
  accessToken: string,
  fileId: string
): Promise<Response> {
  if (!isValidDriveId(fileId)) {
    throw new DriveApiError('Invalid Drive file ID', 400);
  }
  return fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

/**
 * Fetches a publicly link-readable Drive image for ranking winner verification.
 * Only called after verifying fileId is registered in our event store.
 */
export async function fetchPublicVerificationMedia(
  fileId: string,
  optionalBearerToken?: string
): Promise<Response> {
  if (!isValidDriveId(fileId)) {
    throw new DriveApiError('Invalid Drive file ID', 400);
  }

  // Try authenticated Drive API first if caller passed a valid token (works cleanly for owner & shared host folder organizer)
  if (optionalBearerToken) {
    const authRes = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${optionalBearerToken}` } }
    );
    const ct = authRes.headers.get('content-type') || '';
    if (authRes.ok && ct.startsWith('image/')) {
      return authRes;
    }
  }

  // Fallback to Google Drive link-reader thumbnail / view endpoint
  const lh3Res = await fetch(
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1200`,
    { redirect: 'follow' }
  );
  const lh3Ct = lh3Res.headers.get('content-type') || '';
  if (lh3Res.ok && lh3Ct.startsWith('image/')) {
    return lh3Res;
  }

  return fetch(
    `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`,
    { redirect: 'follow' }
  );
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  if (!isValidDriveId(fileId)) {
    throw new DriveApiError('Invalid Drive file ID', 400);
  }
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok && res.status !== 404) {
    throw new DriveApiError(`Failed to delete file from Google Drive (${res.status})`, res.status);
  }
}
