import {
  BINGO_COLS,
  BINGO_EVENT_DATE,
  BINGO_EVENT_NAME,
  BINGO_HEADERS,
  BINGO_ROWS,
  type BingoSlot,
  type CapturedPhoto,
} from '../shared/bingoData';

/**
 * Compresses an image File/Blob on-device via HTML5 Canvas to JPEG (max 1400px, quality 0.82)
 * for fast mobile uploads over church Wi-Fi.
 */
export async function compressPhotoToJpeg(
  source: Blob | File,
  maxDimension = 1400,
  quality = 0.82
): Promise<{ blob: Blob; previewUrl: string; width: number; height: number }> {
  const bitmapOrImg = await loadDrawableImage(source);
  const srcWidth = 'naturalWidth' in bitmapOrImg ? bitmapOrImg.naturalWidth : bitmapOrImg.width;
  const srcHeight = 'naturalHeight' in bitmapOrImg ? bitmapOrImg.naturalHeight : bitmapOrImg.height;

  let targetWidth = srcWidth;
  let targetHeight = srcHeight;

  if (srcWidth > maxDimension || srcHeight > maxDimension) {
    if (srcWidth >= srcHeight) {
      targetWidth = maxDimension;
      targetHeight = Math.max(1, Math.round((srcHeight * maxDimension) / srcWidth));
    } else {
      targetHeight = maxDimension;
      targetWidth = Math.max(1, Math.round((srcWidth * maxDimension) / srcHeight));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(bitmapOrImg, 0, 0, targetWidth, targetHeight);

  if ('close' in bitmapOrImg && typeof bitmapOrImg.close === 'function') {
    bitmapOrImg.close();
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to compress image.'));
      },
      'image/jpeg',
      quality
    );
  });

  const previewUrl = URL.createObjectURL(blob);
  return { blob, previewUrl, width: targetWidth, height: targetHeight };
}

/**
 * Captures a frame from a live HTMLVideoElement and compresses it to JPEG (max 1400px, quality 0.82).
 */
export async function captureVideoFrameToJpeg(
  video: HTMLVideoElement,
  mirror = false,
  maxDimension = 1400,
  quality = 0.82
): Promise<{ blob: Blob; previewUrl: string; width: number; height: number }> {
  const srcWidth = video.videoWidth || 1280;
  const srcHeight = video.videoHeight || 720;

  let targetWidth = srcWidth;
  let targetHeight = srcHeight;
  if (srcWidth > maxDimension || srcHeight > maxDimension) {
    if (srcWidth >= srcHeight) {
      targetWidth = maxDimension;
      targetHeight = Math.max(1, Math.round((srcHeight * maxDimension) / srcWidth));
    } else {
      targetHeight = maxDimension;
      targetWidth = Math.max(1, Math.round((srcWidth * maxDimension) / srcHeight));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize camera canvas.');

  ctx.save();
  if (mirror) {
    ctx.translate(targetWidth, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to capture camera frame.'));
      },
      'image/jpeg',
      quality
    );
  });

  const previewUrl = URL.createObjectURL(blob);
  return { blob, previewUrl, width: targetWidth, height: targetHeight };
}

async function loadDrawableImage(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Fall back to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image.'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  imgW: number,
  imgH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const srcAspect = imgW / imgH;
  const dstAspect = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = imgW;
  let sh = imgH;

  if (srcAspect > dstAspect) {
    sw = imgH * dstAspect;
    sx = (imgW - sw) / 2;
  } else {
    sh = imgW / dstAspect;
    sy = (imgH - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): void {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsize last line if overflowed
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last).width > maxWidth && last.length > 4) {
      last = last.slice(0, -2) + '…';
    }
    lines[maxLines - 1] = last;
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / points) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Renders the complete 35-slot B-I-N-G-O card (with B-I-N-G-O headers, all 34 captured photos,
 * center FREE square, player name, date, card #, and 35/35 verified footer) onto a high-res PNG Blob.
 */
export async function renderBingoCardPng(params: {
  slots: BingoSlot[];
  photos: Record<string, CapturedPhoto>;
  imageUrlByFileId: Record<string, string>;
  accessToken: string | null;
  playerName: string;
  cardNumber: number;
  claimedAtIso: string;
}): Promise<Blob> {
  const { slots, photos, imageUrlByFileId, accessToken, playerName, cardNumber, claimedAtIso } =
    params;

  const width = 1500;
  const paddingX = 64;
  const headerH = 260;
  const colHeaderH = 88;
  const gap = 18;
  const cellSize = Math.floor((width - paddingX * 2 - gap * (BINGO_COLS - 1)) / BINGO_COLS);
  const gridHeight = cellSize * BINGO_ROWS + gap * (BINGO_ROWS - 1);
  const footerH = 150;
  const height = headerH + colHeaderH + gridHeight + footerH + 64;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize BINGO card canvas.');

  // Winter off-white canvas background
  ctx.fillStyle = '#F6F8F7';
  ctx.fillRect(0, 0, width, height);

  // Festive Evergreen Header Banner
  const headerGrad = ctx.createLinearGradient(0, 0, width, headerH);
  headerGrad.addColorStop(0, '#0E3426');
  headerGrad.addColorStop(1, '#14532D');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, width, headerH);

  // Subtle starlight gold trim under header
  ctx.fillStyle = '#D97706';
  ctx.fillRect(0, headerH - 8, width, 8);

  // Decorative subtle gold stars in top corners
  ctx.fillStyle = 'rgba(217, 119, 6, 0.25)';
  drawStar(ctx, 110, 82, 26, 11);
  ctx.fill();
  drawStar(ctx, width - 110, 82, 26, 11);
  ctx.fill();

  // Header Typography
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${BINGO_EVENT_NAME.toUpperCase()}  ·  ${BINGO_EVENT_DATE.toUpperCase()}`, width / 2, 74);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 62px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('YOUTH PHOTO BINGO', width / 2, 148);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Player: ${playerName}   ·   Card #${cardNumber}`, width / 2, 206);

  // B-I-N-G-O Column Headers
  const colHeaderTop = headerH + 24;
  for (let c = 0; c < BINGO_COLS; c++) {
    const x = paddingX + c * (cellSize + gap);
    drawRoundedRect(ctx, x, colHeaderTop, cellSize, 66, 14);
    ctx.fillStyle = c === 2 ? '#B91C1C' : '#0E3426';
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = '800 40px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillText(BINGO_HEADERS[c], x + cellSize / 2, colHeaderTop + 47);
  }

  // Preload all captured photo images in parallel (via blob cache or authenticated proxy)
  const loadedImages = new Map<string, HTMLImageElement>();
  await Promise.all(
    slots.map(async (slot) => {
      if (slot.isFree) return;
      const photo = photos[slot.promptId];
      if (!photo) return;

      let objectUrl = imageUrlByFileId[photo.fileId];
      let shouldRevoke = false;

      if (!objectUrl && accessToken) {
        try {
          const res = await fetch(`/api/drive/image/${encodeURIComponent(photo.fileId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const blob = await res.blob();
            objectUrl = URL.createObjectURL(blob);
            shouldRevoke = true;
          }
        } catch {
          // ignore
        }
      }

      if (!objectUrl) return;

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image load failed'));
          el.src = objectUrl;
        });
        loadedImages.set(slot.promptId, img);
      } catch {
        // ignore failed tile
      } finally {
        if (shouldRevoke) {
          URL.revokeObjectURL(objectUrl);
        }
      }
    })
  );

  // Draw 5x7 Grid Squares
  const gridTop = colHeaderTop + colHeaderH + 4;
  for (const slot of slots) {
    const x = paddingX + slot.col * (cellSize + gap);
    const y = gridTop + slot.row * (cellSize + gap);

    ctx.save();
    drawRoundedRect(ctx, x, y, cellSize, cellSize, 18);
    ctx.clip();

    if (slot.isFree) {
      // Center FREE square in festive Holly Crimson & Starlight Gold
      const freeGrad = ctx.createLinearGradient(x, y, x + cellSize, y + cellSize);
      freeGrad.addColorStop(0, '#B91C1C');
      freeGrad.addColorStop(1, '#991B1B');
      ctx.fillStyle = freeGrad;
      ctx.fillRect(x, y, cellSize, cellSize);

      // Gold inner frame
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 6;
      drawRoundedRect(ctx, x + 10, y + 10, cellSize - 20, cellSize - 20, 12);
      ctx.stroke();

      // Gold star
      ctx.fillStyle = '#FDE68A';
      drawStar(ctx, x + cellSize / 2, y + cellSize * 0.3, 28, 12);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px "Bricolage Grotesque", system-ui, sans-serif';
      ctx.fillText('FREE', x + cellSize / 2, y + cellSize * 0.62);

      ctx.fillStyle = '#FDE68A';
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Dec 5 Youth', x + cellSize / 2, y + cellSize * 0.78);
    } else {
      const img = loadedImages.get(slot.promptId);
      if (img) {
        drawImageCover(ctx, img, img.naturalWidth, img.naturalHeight, x, y, cellSize, cellSize);

        // Dark bottom scrim for crisp white prompt label
        const scrim = ctx.createLinearGradient(x, y + cellSize * 0.55, x, y + cellSize);
        scrim.addColorStop(0, 'rgba(14, 52, 38, 0)');
        scrim.addColorStop(1, 'rgba(14, 52, 38, 0.88)');
        ctx.fillStyle = scrim;
        ctx.fillRect(x, y + cellSize * 0.5, cellSize, cellSize * 0.5);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
        drawWrappedText(ctx, slot.title, x + 12, y + cellSize - 38, cellSize - 24, 20, 2);

        // Verified check corner badge
        ctx.fillStyle = '#14532D';
        ctx.beginPath();
        ctx.arc(x + cellSize - 22, y + 22, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + cellSize - 28, y + 22);
        ctx.lineTo(x + cellSize - 23, y + 27);
        ctx.lineTo(x + cellSize - 15, y + 17);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x, y, cellSize, cellSize);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0E3426';
        ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
        drawWrappedText(ctx, slot.title, x + cellSize / 2, y + cellSize / 2 - 12, cellSize - 24, 24, 3);
      }
    }
    ctx.restore();

    // Crisp outer cell border
    drawRoundedRect(ctx, x, y, cellSize, cellSize, 18);
    ctx.strokeStyle = slot.isFree ? '#D97706' : '#CBD5D0';
    ctx.lineWidth = slot.isFree ? 4 : 2;
    ctx.stroke();
  }

  // Verified 35/35 Footer
  const footerTop = gridTop + gridHeight + 36;
  drawRoundedRect(ctx, paddingX, footerTop, width - paddingX * 2, 114, 20);
  ctx.fillStyle = '#0E3426';
  ctx.fill();

  const formattedTime = new Date(claimedAtIso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FDE68A';
  ctx.font = '800 32px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillText('35 / 35 BINGO VERIFIED!', paddingX + 36, footerTop + 52);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${BINGO_EVENT_NAME} · ${BINGO_EVENT_DATE} · Claimed ${formattedTime}`,
    paddingX + 36,
    footerTop + 88
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`CARD #${cardNumber}`, width - paddingX - 36, footerTop + 68);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to export BINGO card PNG.'));
      },
      'image/png',
      1.0
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
