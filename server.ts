import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import {
  BINGO_EVENT_ID,
  BINGO_TOTAL_SLOTS,
  PROMPT_BY_ID,
  evaluateCardProgress,
  type CapturedPhoto,
  type PlayerSyncResponse,
} from './src/shared/bingoData.ts';
import {
  derivePlayerId,
  getEffectiveEventConfig,
  getPlayerCardVerification,
  getRankings,
  getStoredPlayer,
  isOrganizerEmail,
  isRegisteredVerificationFile,
  isValidDriveId,
  parseDriveFolderId,
  sanitizeDriveUrl,
  updateSavedEventConfig,
  upsertStoredPlayer,
} from './src/server/store.ts';
import {
  DriveApiError,
  createOrganizerHostFolder,
  deleteDriveFile,
  ensurePlayerFolder,
  fetchDriveFileMedia,
  fetchPublicVerificationMedia,
  getDriveFolderInfo,
  listPlayerDriveAssets,
  readOrCreateCardConfig,
  uploadMultipartToDrive,
  verifyDriveUser,
} from './src/server/driveService.ts';

const PORT = Number(process.env.PORT || 3000);
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  (process.env.APP_DEV !== 'true' &&
    fs.existsSync(path.resolve(DIST_DIR, 'index.html')));

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, or WebP images are allowed.'));
    }
  },
});

function detectImageMagicBytes(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 10 ? token : null;
}

function sanitizeNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 160);
}

function handleApiError(res: Response, err: unknown): void {
  if (err instanceof DriveApiError) {
    res.status(err.status === 401 || err.status === 403 ? err.status : 502).json({
      error: err.message,
    });
    return;
  }
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('[API Error]', err);
  res.status(500).json({ error: message });
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // =========================================================================
  // 1. Player Google Drive Sync
  // =========================================================================
  app.get('/api/drive/sync', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Sign in with Google to continue.' });
        return;
      }

      const user = await verifyDriveUser(token);
      const playerId = derivePlayerId(user.permissionId, user.emailAddress);
      const existing = await getStoredPlayer(playerId);
      const eventConfig = await getEffectiveEventConfig();
      const organizer = isOrganizerEmail(user.emailAddress);

      const folder = await ensurePlayerFolder(
        token,
        user,
        eventConfig.hostDriveFolderId,
        existing?.folderId
      );

      const cardConfig = await readOrCreateCardConfig(
        token,
        folder.folderId,
        user,
        existing?.cardSeed
      );

      const driveAssets = await listPlayerDriveAssets(token, folder.folderId);

      // Filter photos strictly to prompts on this player's locked card
      const evaluation = evaluateCardProgress(cardConfig.cardSeed, driveAssets.photos);
      const validPhotos: Record<string, CapturedPhoto> = {};
      for (const [pid, photo] of Object.entries(driveAssets.photos)) {
        if (evaluation.validPromptIds.has(pid)) {
          validPhotos[pid] = photo;
        }
      }

      const stored = await upsertStoredPlayer({
        playerId,
        displayName: user.displayName,
        email: user.emailAddress,
        photoUrl: user.photoLink,
        cardSeed: cardConfig.cardSeed,
        cardNumber: cardConfig.cardNumber,
        folderId: folder.folderId,
        folderUrl: folder.folderUrl,
        usingHostFolder: folder.usingHostFolder,
        photos: validPhotos,
        bingoClaimedAt:
          existing?.bingoClaimedAt ??
          (driveAssets.bingoCardFileId && evaluation.score >= BINGO_TOTAL_SLOTS
            ? driveAssets.bingoCardCreatedAt || new Date().toISOString()
            : null),
        bingoCardFileId: driveAssets.bingoCardFileId ?? existing?.bingoCardFileId ?? null,
        bingoCardUrl: driveAssets.bingoCardUrl ?? existing?.bingoCardUrl ?? null,
        updatedAt: new Date().toISOString(),
      });

      const response: PlayerSyncResponse = {
        playerId: stored.playerId,
        displayName: stored.displayName,
        email: stored.email,
        photoUrl: stored.photoUrl,
        cardSeed: stored.cardSeed,
        cardNumber: stored.cardNumber,
        folderId: stored.folderId,
        folderUrl: stored.folderUrl,
        usingHostFolder: stored.usingHostFolder,
        photos: stored.photos,
        score: stored.score,
        completedLines: stored.completedLines,
        bingoClaimedAt: stored.bingoClaimedAt,
        bingoCardFileId: stored.bingoCardFileId,
        bingoCardUrl: stored.bingoCardUrl,
        isOrganizer: organizer,
        eventConfig: organizer ? eventConfig : null,
      };

      res.json(response);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // 2. Upload / Overwrite Bingo Square Photo to Google Drive
  // =========================================================================
  app.post('/api/drive/upload', upload.single('photo'), async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Sign in with Google to upload photos.' });
        return;
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Please capture or select a photo to upload.' });
        return;
      }

      const verifiedMime = detectImageMagicBytes(file.buffer);
      if (!verifiedMime) {
        res.status(400).json({ error: 'Invalid image file. Please use JPEG, PNG, or WebP.' });
        return;
      }

      const promptId = typeof req.body?.promptId === 'string' ? req.body.promptId.trim() : '';
      const prompt = PROMPT_BY_ID[promptId];
      if (!prompt) {
        res.status(400).json({ error: 'Unknown Bingo prompt.' });
        return;
      }

      const note = sanitizeNote(req.body?.note);
      const user = await verifyDriveUser(token);
      const playerId = derivePlayerId(user.permissionId, user.emailAddress);
      let stored = await getStoredPlayer(playerId);
      const eventConfig = await getEffectiveEventConfig();

      if (!stored) {
        const folder = await ensurePlayerFolder(token, user, eventConfig.hostDriveFolderId, null);
        const cardConfig = await readOrCreateCardConfig(token, folder.folderId, user, null);
        const assets = await listPlayerDriveAssets(token, folder.folderId);
        stored = await upsertStoredPlayer({
          playerId,
          displayName: user.displayName,
          email: user.emailAddress,
          photoUrl: user.photoLink,
          cardSeed: cardConfig.cardSeed,
          cardNumber: cardConfig.cardNumber,
          folderId: folder.folderId,
          folderUrl: folder.folderUrl,
          usingHostFolder: folder.usingHostFolder,
          photos: assets.photos,
          bingoClaimedAt: null,
          bingoCardFileId: assets.bingoCardFileId,
          bingoCardUrl: assets.bingoCardUrl,
          updatedAt: new Date().toISOString(),
        });
      }

      // Ensure prompt belongs to this player's deterministic card
      const check = evaluateCardProgress(stored.cardSeed, stored.photos);
      if (!check.validPromptIds.has(promptId)) {
        res.status(400).json({ error: 'That square is not on your assigned Bingo card.' });
        return;
      }

      const existingPhoto = stored.photos[promptId];
      const ext = verifiedMime === 'image/png' ? 'png' : verifiedMime === 'image/webp' ? 'webp' : 'jpg';
      const safeSlug = prompt.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const fileName = `bingo-${prompt.id}-${safeSlug}.${ext}`;

      const uploaded = await uploadMultipartToDrive(token, {
        existingFileId: existingPhoto?.fileId ?? null,
        folderId: stored.folderId,
        fileName,
        mimeType: verifiedMime,
        buffer: file.buffer,
        appProperties: {
          bingoEvent: BINGO_EVENT_ID,
          kind: 'bingo-photo',
          promptId: prompt.id,
          promptTitle: prompt.title,
          note,
        },
        grantLinkReader: true,
      });

      const newPhoto: CapturedPhoto = {
        fileId: uploaded.id,
        promptId: prompt.id,
        promptTitle: prompt.title,
        note,
        uploadedAt: uploaded.modifiedTime || uploaded.createdTime || new Date().toISOString(),
        webViewLink: sanitizeDriveUrl(uploaded.webViewLink, uploaded.id),
      };

      const nextPhotos = {
        ...stored.photos,
        [prompt.id]: newPhoto,
      };

      const updated = await upsertStoredPlayer({
        ...stored,
        displayName: user.displayName,
        photoUrl: user.photoLink,
        photos: nextPhotos,
        updatedAt: new Date().toISOString(),
      });

      res.json({
        photo: newPhoto,
        score: updated.score,
        completedLines: updated.completedLines,
        photos: updated.photos,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // 3. Official BINGO! Claim + Upload Completed Card PNG to Drive
  // =========================================================================
  app.post('/api/drive/bingo-claim', upload.single('cardPng'), async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Sign in with Google to claim BINGO!.' });
        return;
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Missing BINGO card image.' });
        return;
      }

      const verifiedMime = detectImageMagicBytes(file.buffer);
      if (verifiedMime !== 'image/png' && verifiedMime !== 'image/jpeg') {
        res.status(400).json({ error: 'BINGO card image must be a PNG.' });
        return;
      }

      const user = await verifyDriveUser(token);
      const playerId = derivePlayerId(user.permissionId, user.emailAddress);
      const stored = await getStoredPlayer(playerId);

      if (!stored) {
        res.status(400).json({ error: 'Sync your Bingo card before claiming BINGO!.' });
        return;
      }

      // Server-side 35/35 verification
      const progress = evaluateCardProgress(stored.cardSeed, stored.photos);
      if (progress.score < BINGO_TOTAL_SLOTS) {
        res.status(400).json({
          error: `Complete all 35 squares before claiming BINGO! (${progress.score}/35 completed).`,
        });
        return;
      }

      const claimedAt = stored.bingoClaimedAt || new Date().toISOString();
      const fileName = `BINGO-Card-${stored.cardNumber}-${user.displayName
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 30)}.png`;

      const uploaded = await uploadMultipartToDrive(token, {
        existingFileId: stored.bingoCardFileId,
        folderId: stored.folderId,
        fileName,
        mimeType: verifiedMime,
        buffer: file.buffer,
        appProperties: {
          bingoEvent: BINGO_EVENT_ID,
          kind: 'bingo-card',
          promptId: 'BINGO_CARD',
          promptTitle: `Completed 35/35 BINGO Card #${stored.cardNumber}`,
          note: `Claimed ${claimedAt}`,
        },
        grantLinkReader: true,
      });

      const bingoCardUrl = sanitizeDriveUrl(uploaded.webViewLink, uploaded.id);

      const updated = await upsertStoredPlayer({
        ...stored,
        bingoClaimedAt: claimedAt,
        bingoCardFileId: uploaded.id,
        bingoCardUrl,
        updatedAt: new Date().toISOString(),
      });

      res.json({
        bingoClaimedAt: updated.bingoClaimedAt,
        bingoCardFileId: updated.bingoCardFileId,
        bingoCardUrl: updated.bingoCardUrl,
        score: updated.score,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // 4. Stream & Delete Player Drive Files
  // =========================================================================
  app.get('/api/drive/image/:fileId', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const fileId = String(req.params.fileId || '');
      if (!isValidDriveId(fileId)) {
        res.status(400).json({ error: 'Invalid file ID' });
        return;
      }

      const upstream = await fetchDriveFileMedia(token, fileId);
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Failed to load image from Google Drive.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(400).json({ error: 'Requested file is not an image.' });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.delete('/api/drive/files/:fileId', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Sign in with Google to delete photos.' });
        return;
      }

      const fileId = String(req.params.fileId || '');
      if (!isValidDriveId(fileId)) {
        res.status(400).json({ error: 'Invalid file ID' });
        return;
      }

      const user = await verifyDriveUser(token);
      const playerId = derivePlayerId(user.permissionId, user.emailAddress);
      const stored = await getStoredPlayer(playerId);

      // Verify ownership in player's card before deleting
      if (stored) {
        const ownsFile =
          Object.values(stored.photos).some((p) => p.fileId === fileId) ||
          stored.bingoCardFileId === fileId;
        if (!ownsFile) {
          res.status(403).json({ error: 'You can only delete your own Bingo photos.' });
          return;
        }
      }

      await deleteDriveFile(token, fileId);

      if (stored) {
        const nextPhotos: Record<string, CapturedPhoto> = {};
        for (const [pid, photo] of Object.entries(stored.photos)) {
          if (photo.fileId !== fileId) {
            nextPhotos[pid] = photo;
          }
        }

        const updated = await upsertStoredPlayer({
          ...stored,
          photos: nextPhotos,
          updatedAt: new Date().toISOString(),
        });

        res.json({
          deleted: true,
          score: updated.score,
          completedLines: updated.completedLines,
          photos: updated.photos,
        });
        return;
      }

      res.json({ deleted: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // 5. Public Live Rankings & Winner Verification
  // =========================================================================
  app.get('/api/rankings', async (_req: Request, res: Response) => {
    try {
      const rankings = await getRankings();
      res.json(rankings);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/rankings/:playerId/card', async (req: Request, res: Response) => {
    try {
      const playerId = String(req.params.playerId || '');
      if (!/^pl_[a-f0-9]{16}$/.test(playerId)) {
        res.status(400).json({ error: 'Invalid player ID' });
        return;
      }
      const verification = await getPlayerCardVerification(playerId);
      if (!verification) {
        res.status(404).json({ error: 'Player card not found' });
        return;
      }
      res.json(verification);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/rankings/photo/:fileId', async (req: Request, res: Response) => {
    try {
      const fileId = String(req.params.fileId || '');
      if (!isValidDriveId(fileId)) {
        res.status(400).json({ error: 'Invalid file ID' });
        return;
      }

      // Allowlist check: only proxy fileIds registered in event-store.json
      const registered = await isRegisteredVerificationFile(fileId);
      if (!registered) {
        res.status(404).json({ error: 'Photo not found in event records.' });
        return;
      }

      const optionalToken = extractBearerToken(req) ?? undefined;
      const upstream = await fetchPublicVerificationMedia(fileId, optionalToken);
      if (!upstream.ok) {
        res.status(404).json({ error: 'Photo preview unavailable.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(404).json({ error: 'Photo preview requires Drive link sharing.' });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // =========================================================================
  // 6. Organizer-Only Google Drive Destination Folder Config
  // =========================================================================
  app.post('/api/event-config', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Sign in with Google as the organizer.' });
        return;
      }

      const user = await verifyDriveUser(token);
      if (!isOrganizerEmail(user.emailAddress)) {
        res.status(403).json({ error: 'Only the event organizer can update the destination folder.' });
        return;
      }

      const rawInput = typeof req.body?.folderInput === 'string' ? req.body.folderInput.trim() : '';
      if (!rawInput) {
        const cleared = await updateSavedEventConfig({
          hostDriveFolderId: null,
          hostDriveFolderUrl: null,
          hostDriveFolderName: null,
          updatedBy: user.emailAddress,
        });
        res.json({ eventConfig: cleared });
        return;
      }

      const parsedId = parseDriveFolderId(rawInput);
      if (!parsedId) {
        res.status(400).json({
          error: 'Please enter a valid Google Drive folder URL or folder ID.',
        });
        return;
      }

      const info = await getDriveFolderInfo(token, parsedId);
      const updated = await updateSavedEventConfig({
        hostDriveFolderId: parsedId,
        hostDriveFolderUrl:
          info?.webViewLink || `https://drive.google.com/drive/folders/${parsedId}`,
        hostDriveFolderName: info?.name || 'Shared Event Folder',
        updatedBy: user.emailAddress,
      });

      res.json({ eventConfig: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/event-config/create-host-folder', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Sign in with Google as the organizer.' });
        return;
      }

      const user = await verifyDriveUser(token);
      if (!isOrganizerEmail(user.emailAddress)) {
        res.status(403).json({ error: 'Only the event organizer can create the shared Drive folder.' });
        return;
      }

      const created = await createOrganizerHostFolder(token);
      const updated = await updateSavedEventConfig({
        hostDriveFolderId: created.folderId,
        hostDriveFolderUrl: created.folderUrl,
        hostDriveFolderName: created.folderName,
        updatedBy: user.emailAddress,
      });

      res.json({ eventConfig: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Multer & API error handler
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    handleApiError(res, err);
  });

  // =========================================================================
  // 7. Vite Dev Middleware / Production Static Serving
  // =========================================================================
  if (IS_PROD) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Youth Photo Bingo server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
