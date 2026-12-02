export const BINGO_EVENT_ID = 'christmas-youth-2026';
export const BINGO_EVENT_NAME = 'Christmas Youth Celebration';
export const BINGO_EVENT_DATE = 'December 5, 2026';
export const BINGO_COLS = 5;
export const BINGO_ROWS = 7;
export const BINGO_TOTAL_SLOTS = 35;
export const BINGO_PHOTO_SLOTS = 34;
export const BINGO_FREE_INDEX = 17; // Row 4 (0-indexed row 3), Column N (0-indexed col 2) => 3 * 5 + 2 = 17
export const BINGO_HEADERS = ['B', 'I', 'N', 'G', 'O'] as const;

export interface BingoPrompt {
  id: string;
  number: number;
  title: string;
}

export const PROMPT_POOL: readonly BingoPrompt[] = [
  { id: 'p01', number: 1, title: 'Pic with Pastor Edwin' },
  { id: 'p02', number: 2, title: 'Pic with Preaching title on monitor' },
  { id: 'p03', number: 3, title: 'Pic with Christmas tree' },
  { id: 'p04', number: 4, title: 'Christmas lights' },
  { id: 'p05', number: 5, title: 'Pic with foods' },
  { id: 'p06', number: 6, title: 'Pic with Bible' },
  { id: 'p07', number: 7, title: 'Pic with MCs' },
  { id: 'p08', number: 8, title: 'Pic with Regalo' },
  { id: 'p09', number: 9, title: 'Pic with Christmas card' },
  { id: 'p10', number: 10, title: 'Pic with blue bills' },
  { id: 'p11', number: 11, title: 'Your best selfie' },
  { id: 'p12', number: 12, title: 'Your best groupie (3 or more)' },
  { id: 'p13', number: 13, title: 'Pic with Pulpito' },
  { id: 'p14', number: 14, title: 'Pic with AC' },
  { id: 'p15', number: 15, title: 'Pic Sound system o mixer' },
  { id: 'p16', number: 16, title: 'Pic with Mikropono' },
  { id: 'p17', number: 17, title: 'Pic with Gitara' },
  { id: 'p18', number: 18, title: 'Pic with Keyboard o piano' },
  { id: 'p19', number: 19, title: 'Pic with Drums o cajon' },
  { id: 'p20', number: 20, title: 'Pic with Song lyrics sa screen' },
  { id: 'p21', number: 21, title: 'Pic with Notebook at panulat' },
  { id: 'p22', number: 22, title: 'Pic with Offering box o basket' },
  { id: 'p23', number: 23, title: 'Pic with na may Pulang damit' },
  { id: 'p24', number: 24, title: 'Pic with na may Berdeng damit' },
  { id: 'p25', number: 25, title: 'Pic with na may Puting damit' },
  { id: 'p26', number: 26, title: 'Pic with na may Dilaw na damit' },
  { id: 'p27', number: 27, title: 'Pic with your ootd (whole body)' },
  { id: 'p28', number: 28, title: 'Pic with headband' },
  { id: 'p29', number: 29, title: 'Pic with bulletin board' },
  { id: 'p30', number: 30, title: 'Pic with Kape o inumin' },
  { id: 'p31', number: 31, title: 'Pic with your seatmates' },
  { id: 'p32', number: 32, title: 'Pic your best candid' },
  { id: 'p33', number: 33, title: 'Pic with your best wacky' },
  { id: 'p34', number: 34, title: 'Pic with Pastor Zeke and Sis Grace' },
  { id: 'p35', number: 35, title: 'Pic with dogs' },
  { id: 'p36', number: 36, title: 'Pic with baby' },
  { id: 'p37', number: 37, title: 'Pic na naka-heart sign' },
  { id: 'p38', number: 38, title: 'Selfie kasama ang Youth Leader' },
  { id: 'p39', number: 39, title: 'Selfie kasama ang isang Worship Team member' },
  { id: 'p40', number: 40, title: 'Group photo kasama ang mga ka-small group' },
  { id: 'p41', number: 41, title: 'Wacky pose kasama ang 3 o higit pang youth members' },
  { id: 'p42', number: 42, title: 'Peace hand sign' },
  { id: 'p43', number: 43, title: 'Burger ka sakin hand sign' },
  { id: 'p44', number: 44, title: 'Pic na nakikinig sa preaching' },
  { id: 'p45', number: 45, title: 'Pic na naka-Taas-kamay sa worship' },
  { id: 'p46', number: 46, title: 'Pic na na-bibigayan ng regalo' },
  { id: 'p47', number: 47, title: 'Pic sa First-timer o bisita' },
  { id: 'p48', number: 48, title: 'Pic sa pinaka-cute' },
  { id: 'p49', number: 49, title: 'Tech/Media team member' },
] as const;

export const PROMPT_BY_ID: Record<string, BingoPrompt> = Object.fromEntries(
  PROMPT_POOL.map((item) => [item.id, item])
);

export interface BingoSlot {
  index: number;
  row: number;
  col: number;
  columnLetter: (typeof BINGO_HEADERS)[number];
  isFree: boolean;
  promptId: string;
  title: string;
}

export interface CapturedPhoto {
  fileId: string;
  promptId: string;
  promptTitle: string;
  note: string;
  uploadedAt: string;
  webViewLink: string;
}

export interface PlayerSyncResponse {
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
  completedLines: number;
  bingoClaimedAt: string | null;
  bingoCardFileId: string | null;
  bingoCardUrl: string | null;
  isOrganizer: boolean;
  eventConfig: EventConfigPublic | null;
}

export interface EventConfigPublic {
  hostDriveFolderId: string | null;
  hostDriveFolderUrl: string | null;
  hostDriveFolderName: string | null;
  source: 'env' | 'saved' | 'none';
  updatedAt: string | null;
}

export interface RankingEntry {
  rank: number;
  playerId: string;
  displayName: string;
  photoUrl: string;
  cardNumber: number;
  score: number;
  capturedCount: number;
  completedLines: number;
  bingoClaimedAt: string | null;
  hasBingoCardPng: boolean;
  updatedAt: string;
}

export interface RankingsResponse {
  players: RankingEntry[];
  totalPlayers: number;
  leadingScore: number;
  updatedAt: string;
}

export interface PlayerCardVerification {
  rank: number;
  playerId: string;
  displayName: string;
  photoUrl: string;
  cardSeed: string;
  cardNumber: number;
  score: number;
  completedLines: number;
  bingoClaimedAt: string | null;
  bingoCardFileId: string | null;
  bingoCardUrl: string | null;
  folderUrl: string | null;
  photos: Record<string, CapturedPhoto>;
  updatedAt: string;
}

function hashSeedToUint32(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deriveCardNumber(cardSeed: string): number {
  const hash = hashSeedToUint32(`card-num:${cardSeed}`);
  return 100 + (hash % 900);
}

/**
 * Deterministically builds a 35-slot (5 cols x 7 rows) B-I-N-G-O card from a player's cardSeed.
 * Index 17 (Row 4, Column N) is always the FREE square ("Dec 5 Youth").
 */
export function generateBingoCard(cardSeed: string): BingoSlot[] {
  const rng = mulberry32(hashSeedToUint32(`bingo-v1:${cardSeed}`));
  const pool = [...PROMPT_POOL];

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const chosen = pool.slice(0, BINGO_PHOTO_SLOTS);
  const slots: BingoSlot[] = [];
  let promptCursor = 0;

  for (let index = 0; index < BINGO_TOTAL_SLOTS; index++) {
    const row = Math.floor(index / BINGO_COLS);
    const col = index % BINGO_COLS;
    const columnLetter = BINGO_HEADERS[col];

    if (index === BINGO_FREE_INDEX) {
      slots.push({
        index,
        row,
        col,
        columnLetter,
        isFree: true,
        promptId: 'FREE',
        title: 'Dec 5 Youth',
      });
    } else {
      const prompt = chosen[promptCursor++];
      slots.push({
        index,
        row,
        col,
        columnLetter,
        isFree: false,
        promptId: prompt.id,
        title: prompt.title,
      });
    }
  }

  return slots;
}

/**
 * Calculates score (out of 35, counting center FREE as 1) and number of completed rows (5) + columns (7).
 */
export function evaluateCardProgress(
  cardSeed: string,
  photos: Record<string, CapturedPhoto>
): { score: number; capturedCount: number; completedLines: number; validPromptIds: Set<string> } {
  const slots = generateBingoCard(cardSeed);
  const validPromptIds = new Set<string>();
  const completed = new Array<boolean>(BINGO_TOTAL_SLOTS).fill(false);

  let capturedCount = 0;
  for (const slot of slots) {
    if (slot.isFree) {
      completed[slot.index] = true;
    } else {
      validPromptIds.add(slot.promptId);
      if (photos[slot.promptId]) {
        completed[slot.index] = true;
        capturedCount++;
      }
    }
  }

  let completedLines = 0;

  // Check 7 horizontal rows (5 slots each)
  for (let r = 0; r < BINGO_ROWS; r++) {
    let rowFull = true;
    for (let c = 0; c < BINGO_COLS; c++) {
      if (!completed[r * BINGO_COLS + c]) {
        rowFull = false;
        break;
      }
    }
    if (rowFull) completedLines++;
  }

  // Check 5 vertical columns (7 slots each)
  for (let c = 0; c < BINGO_COLS; c++) {
    let colFull = true;
    for (let r = 0; r < BINGO_ROWS; r++) {
      if (!completed[r * BINGO_COLS + c]) {
        colFull = false;
        break;
      }
    }
    if (colFull) completedLines++;
  }

  return {
    score: capturedCount + 1, // +1 for center FREE square
    capturedCount,
    completedLines,
    validPromptIds,
  };
}
