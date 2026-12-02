import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  FolderOpen,
  Grid3X3,
  Image as ImageIcon,
  Loader2,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import {
  BINGO_HEADERS,
  generateBingoCard,
  type BingoSlot,
  type CapturedPhoto,
  type PlayerCardVerification,
} from '../shared/bingoData';

interface WinnerVerificationModalProps {
  playerId: string | null;
  accessToken: string | null;
  onClose: () => void;
}

const VerificationPhotoTile: React.FC<{
  fileId: string;
  alt: string;
  accessToken: string | null;
  className?: string;
}> = ({ fileId, alt, accessToken, className = '' }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let blobUrl: string | null = null;
    setFailed(false);
    setSrc(null);

    const load = async () => {
      try {
        const headers: Record<string, string> = {};
        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
        const res = await fetch(`/api/rankings/photo/${encodeURIComponent(fileId)}`, {
          headers,
        });
        if (!res.ok) {
          if (active) setFailed(true);
          return;
        }
        const blob = await res.blob();
        blobUrl = URL.createObjectURL(blob);
        if (active) {
          setSrc(blobUrl);
        }
      } catch {
        if (active) setFailed(true);
      }
    };

    void load();

    return () => {
      active = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [fileId, accessToken]);

  if (failed) {
    return (
      <div
        className={`w-full h-full bg-[#14532D]/85 flex flex-col items-center justify-center text-white/85 p-2 text-center ${className}`}
      >
        <ImageIcon className="w-4 h-4 mb-1 opacity-80" aria-hidden="true" />
        <span className="text-[10px] leading-tight">Preview unavailable</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`w-full h-full bg-[#14532D]/15 flex items-center justify-center ${className}`}
      >
        <Loader2 className="w-4 h-4 text-[#14532D] animate-spin" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className || 'w-full h-full object-cover'}
    />
  );
};

export const WinnerVerificationModal: React.FC<WinnerVerificationModalProps> = ({
  playerId,
  accessToken,
  onClose,
}) => {
  const [card, setCard] = useState<PlayerCardVerification | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'png'>('grid');
  const [inspected, setInspected] = useState<{
    slot: BingoSlot;
    photo: CapturedPhoto;
  } | null>(null);

  useEffect(() => {
    if (!playerId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCard(null);
    setViewMode('grid');
    setInspected(null);

    const loadCard = async () => {
      try {
        const res = await fetch(`/api/rankings/${encodeURIComponent(playerId)}/card`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not load player card.');
        }
        if (!cancelled) {
          setCard(data as PlayerCardVerification);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load player card.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadCard();
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  const slots = useMemo(() => {
    if (!card) return [];
    return generateBingoCard(card.cardSeed);
  }, [card]);

  if (!playerId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#091F16]/65 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-3xl max-h-[94vh] bg-white rounded-t-3xl md:rounded-3xl border border-[#DDE5E1] shadow-2xl flex flex-col overflow-hidden">
        {/* Mobile grab handle */}
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-[#D0DCD6]" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7EFEA] flex items-start justify-between gap-4">
          <div className="min-w-0">
            {card ? (
              <>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[#526B60]">
                  <span className="font-mono-num font-bold text-[#0E3426]">Rank #{card.rank}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">Card #{card.cardNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-[#14532D]">
                    {card.score} / 35
                  </span>
                  {card.bingoClaimedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#B91C1C] font-semibold">
                        BINGO! Claimed{' '}
                        {new Date(card.bingoClaimedAt).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </>
                  )}
                </div>
                <h2
                  id="verify-modal-title"
                  className="font-display text-xl sm:text-2xl font-bold text-[#0E3426] truncate mt-0.5"
                >
                  {card.displayName}
                </h2>
              </>
            ) : (
              <h2
                id="verify-modal-title"
                className="font-display text-xl font-bold text-[#0E3426]"
              >
                Player Card Verification
              </h2>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close verification modal"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl flex items-center justify-center text-[#5A7267] hover:text-[#0E3426] hover:bg-[#EEF4F0] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {loading && (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-[#4A6358]">
              <Loader2 className="w-6 h-6 text-[#14532D] animate-spin" />
              <span>Loading player card…</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-sm text-[#991B1B]"
            >
              {error}
            </div>
          )}

          {card && !loading && (
            <>
              {/* Action bar: View Submitted BINGO Card PNG toggle + Open Drive Folder link */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {card.bingoCardFileId ? (
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EEF3F0]">
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('grid');
                        setInspected(null);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        viewMode === 'grid'
                          ? 'bg-white text-[#0E3426] shadow-xs'
                          : 'text-[#4F685D] hover:text-[#0E3426]'
                      }`}
                    >
                      <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Interactive Grid</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('png');
                        setInspected(null);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        viewMode === 'png'
                          ? 'bg-[#B91C1C] text-white shadow-xs'
                          : 'text-[#4F685D] hover:text-[#0E3426]'
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Submitted BINGO PNG</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-[#5A7267]">
                    Tap any captured square below to inspect the full photo.
                  </p>
                )}

                {card.folderUrl && (
                  <a
                    href={card.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#F6F8F7] border border-[#DDE5E1] hover:bg-[#EAF1ED] text-xs sm:text-sm font-semibold text-[#0E3426] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <FolderOpen className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                    <span>Open Folder</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#5A7267]" aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Submitted BINGO Card PNG View */}
              {viewMode === 'png' && card.bingoCardFileId && (
                <div className="space-y-3">
                  <div className="rounded-2xl overflow-hidden border border-[#DDE5E1] bg-[#F6F8F7] flex items-center justify-center min-h-[320px]">
                    <VerificationPhotoTile
                      fileId={card.bingoCardFileId}
                      alt={`${card.displayName}'s submitted BINGO card`}
                      accessToken={accessToken}
                      className="w-full h-auto max-h-[68vh] object-contain"
                    />
                  </div>
                  {card.bingoCardUrl && (
                    <div className="flex justify-end">
                      <a
                        href={card.bingoCardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 rounded-xl bg-[#0E3426] hover:bg-[#14532D] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <span>Open BINGO PNG in Drive</span>
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Zoomed Single Photo Inspector */}
              {viewMode === 'grid' && inspected && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setInspected(null)}
                    className="min-h-[40px] px-3 -ml-2 rounded-xl text-sm font-semibold text-[#14532D] hover:bg-[#EEF4F0] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Back to {card.displayName}&apos;s 5×7 card</span>
                  </button>

                  <div className="rounded-2xl overflow-hidden bg-[#0B261C] border border-[#DDE5E1] aspect-[4/3] flex items-center justify-center">
                    <VerificationPhotoTile
                      fileId={inspected.photo.fileId}
                      alt={inspected.slot.title}
                      accessToken={accessToken}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#F6F8F7] border border-[#DDE5E1] p-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[#5A7267]">
                        Square {inspected.slot.columnLetter}
                        {inspected.slot.row + 1} <span aria-hidden="true">·</span> Captured{' '}
                        {new Date(inspected.photo.uploadedAt).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                      <h3 className="font-display text-lg font-bold text-[#0E3426]">
                        {inspected.slot.title}
                      </h3>
                      {inspected.photo.note && (
                        <p className="text-sm text-[#3F594D]">{inspected.photo.note}</p>
                      )}
                    </div>

                    {inspected.photo.webViewLink && (
                      <a
                        href={inspected.photo.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 rounded-xl bg-[#0E3426] hover:bg-[#14532D] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Open in Drive</span>
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Interactive 5x7 Verification Grid */}
              {viewMode === 'grid' && !inspected && (
                <div className="rounded-2xl bg-[#F6F8F7] border border-[#DDE5E1] p-2.5 sm:p-3.5">
                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2 mb-1.5 sm:mb-2" aria-hidden="true">
                    {BINGO_HEADERS.map((letter, idx) => (
                      <div
                        key={letter}
                        className={`h-8 sm:h-9 rounded-lg flex items-center justify-center font-display text-base sm:text-lg font-extrabold text-white ${
                          idx === 2 ? 'bg-[#B91C1C]' : 'bg-[#0E3426]'
                        }`}
                      >
                        {letter}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                    {slots.map((slot) => {
                      if (slot.isFree) {
                        return (
                          <div
                            key="FREE"
                            className="aspect-square rounded-lg sm:rounded-xl bg-gradient-to-br from-[#B91C1C] to-[#8F1515] border border-[#D97706] flex flex-col items-center justify-center text-center p-1"
                          >
                            <Star
                              className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FDE68A] fill-[#FDE68A]"
                              aria-hidden="true"
                            />
                            <span className="font-display text-xs sm:text-sm font-extrabold text-white leading-tight">
                              FREE
                            </span>
                            <span className="text-[8px] sm:text-[10px] font-medium text-[#FDE68A] leading-tight">
                              Dec 5 Youth
                            </span>
                          </div>
                        );
                      }

                      const photo = card.photos[slot.promptId];
                      if (!photo) {
                        return (
                          <div
                            key={slot.promptId}
                            className="aspect-square rounded-lg sm:rounded-xl bg-white border border-[#E1E9E5] p-1 sm:p-1.5 flex items-end opacity-65"
                          >
                            <span className="text-[9px] sm:text-[10px] font-medium text-[#6C8277] leading-tight line-clamp-3">
                              {slot.title}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={slot.promptId}
                          type="button"
                          onClick={() => setInspected({ slot, photo })}
                          aria-label={`Inspect photo for ${slot.title}`}
                          className="group relative aspect-square rounded-lg sm:rounded-xl overflow-hidden border-2 border-[#14532D] bg-[#0E3426] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#14532D]"
                        >
                          <VerificationPhotoTile
                            fileId={photo.fileId}
                            alt={slot.title}
                            accessToken={accessToken}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
                          />
                          <div
                            className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#0B261C]/90 via-[#0B261C]/35 to-transparent pointer-events-none"
                            aria-hidden="true"
                          />
                          <span
                            className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#14532D] text-white flex items-center justify-center"
                            aria-hidden="true"
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                          <span className="absolute inset-x-1 bottom-1 text-[8px] sm:text-[10px] font-semibold text-white leading-tight line-clamp-2">
                            {slot.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
