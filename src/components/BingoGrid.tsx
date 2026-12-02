import React, { useMemo } from 'react';
import {
  Camera,
  Check,
  Loader2,
  Lock,
  Search,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BINGO_HEADERS,
  BINGO_TOTAL_SLOTS,
  type BingoSlot,
  type CapturedPhoto,
} from '../shared/bingoData';

interface BingoGridProps {
  slots: BingoSlot[];
  photos: Record<string, CapturedPhoto>;
  imageUrlByFileId: Record<string, string>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  completedCount: number;
  bingoClaimedAt: string | null;
  isClaimingBingo: boolean;
  onSelectSlot: (slot: BingoSlot) => void;
  onClaimBingo: () => void;
}

export const BingoGrid: React.FC<BingoGridProps> = ({
  slots,
  photos,
  imageUrlByFileId,
  searchQuery,
  onSearchChange,
  soundMuted,
  onToggleSound,
  completedCount,
  bingoClaimedAt,
  isClaimingBingo,
  onSelectSlot,
  onClaimBingo,
}) => {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchSet = useMemo(() => {
    if (!normalizedQuery) return null;
    const matched = new Set<string>();
    for (const slot of slots) {
      if (slot.title.toLowerCase().includes(normalizedQuery)) {
        matched.add(slot.promptId);
      }
    }
    return matched;
  }, [slots, normalizedQuery]);

  const isBingoUnlocked = completedCount >= BINGO_TOTAL_SLOTS;
  const remainingCount = Math.max(0, BINGO_TOTAL_SLOTS - completedCount);

  return (
    <section aria-label="35-slot Photo Bingo card" className="space-y-4">
      {/* Toolbar: Search + Sound Toggle */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#5D756A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Find a prompt on your card..."
            aria-label="Search prompts on your Bingo card"
            className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-white border border-[#DDE5E1] text-sm text-[#0E3426] placeholder:text-[#788F84] focus:outline-none focus:border-[#14532D] focus:ring-2 focus:ring-[#14532D]/15 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#5D756A] hover:text-[#0E3426] hover:bg-[#EEF3F0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundMuted ? 'Unmute celebration chimes' : 'Mute celebration chimes'}
          title={soundMuted ? 'Sound muted' : 'Sound on'}
          className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-white border border-[#DDE5E1] text-[#0E3426] hover:bg-[#EFF4F1] active:scale-[0.98] inline-flex items-center justify-center gap-2 text-sm font-medium transition-all shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D]"
        >
          {soundMuted ? (
            <VolumeX className="w-4 h-4 text-[#738A7F]" aria-hidden="true" />
          ) : (
            <Volume2 className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
          )}
          <span className="hidden sm:inline whitespace-nowrap">
            {soundMuted ? 'Muted' : 'Sound On'}
          </span>
        </button>
      </div>

      {matchSet && (
        <p className="text-xs font-medium text-[#4A6358] px-0.5">
          {matchSet.size === 0
            ? `No squares match "${searchQuery.trim()}".`
            : `Highlighting ${matchSet.size} matching ${
                matchSet.size === 1 ? 'square' : 'squares'
              } on your card.`}
        </p>
      )}

      {/* B-I-N-G-O Card Frame */}
      <div className="rounded-3xl bg-white border border-[#DDE5E1] p-2.5 sm:p-4 lg:p-5">
        {/* Bold B - I - N - G - O Headers */}
        <div
          className="grid grid-cols-5 gap-1.5 sm:gap-2.5 mb-2 sm:mb-3"
          aria-hidden="true"
        >
          {BINGO_HEADERS.map((letter, idx) => (
            <div
              key={letter}
              className={`h-10 sm:h-12 rounded-xl flex items-center justify-center font-display text-xl sm:text-2xl font-extrabold tracking-wide text-white ${
                idx === 2 ? 'bg-[#B91C1C]' : 'bg-[#0E3426]'
              }`}
            >
              {letter}
            </div>
          ))}
        </div>

        {/* 5 columns x 7 rows = 35 Slots */}
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
          {slots.map((slot) => {
            const isHighlighted = matchSet ? matchSet.has(slot.promptId) : false;
            const isDimmed = matchSet ? !isHighlighted : false;

            if (slot.isFree) {
              return (
                <div
                  key="FREE"
                  aria-label="Center FREE square: Dec 5 Youth, completed"
                  className={`relative aspect-square rounded-xl sm:rounded-2xl overflow-hidden bg-gradient-to-br from-[#B91C1C] to-[#8F1515] border-2 border-[#D97706] flex flex-col items-center justify-center text-center p-1 sm:p-2 select-none transition-opacity ${
                    isDimmed ? 'opacity-40' : 'opacity-100'
                  }`}
                >
                  <Star
                    className="w-4 h-4 sm:w-6 sm:h-6 text-[#FDE68A] fill-[#FDE68A] mb-0.5 sm:mb-1"
                    aria-hidden="true"
                  />
                  <span className="font-display text-sm sm:text-xl font-extrabold text-white leading-none tracking-tight">
                    FREE
                  </span>
                  <span className="text-[9px] sm:text-xs font-semibold text-[#FDE68A] leading-tight mt-0.5 sm:mt-1">
                    Dec 5 Youth
                  </span>
                </div>
              );
            }

            const photo = photos[slot.promptId];
            const thumbUrl = photo ? imageUrlByFileId[photo.fileId] : undefined;
            const isDone = Boolean(photo);

            return (
              <button
                key={slot.promptId}
                type="button"
                onClick={() => onSelectSlot(slot)}
                aria-label={`${slot.title}${isDone ? ' — photo captured' : ' — tap to add photo'}`}
                className={`group relative aspect-square rounded-xl sm:rounded-2xl overflow-hidden text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D] active:scale-[0.97] ${
                  isHighlighted
                    ? 'ring-2 ring-[#D97706] ring-offset-1 border border-[#D97706]'
                    : isDone
                    ? 'border-2 border-[#14532D] bg-[#0E3426]'
                    : 'border border-[#DDE5E1] bg-[#FAFDFB] hover:border-[#14532D]/50 hover:bg-white'
                } ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
              >
                {isDone ? (
                  <>
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={slot.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#14532D]/90 flex items-center justify-center">
                        <Loader2 className="w-4 h-4 text-white/80 animate-spin" aria-hidden="true" />
                      </div>
                    )}

                    {/* Measured Contrast Scrim */}
                    <div
                      className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#0B261C]/92 via-[#0B261C]/45 to-transparent pointer-events-none"
                      aria-hidden="true"
                    />

                    {/* Completed checkmark */}
                    <span
                      className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#14532D] text-white flex items-center justify-center shadow-sm"
                      aria-hidden="true"
                    >
                      <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3 stroke-[3]" />
                    </span>

                    <span className="absolute inset-x-1 bottom-1 sm:inset-x-2 sm:bottom-1.5 text-[9px] sm:text-[11px] font-semibold text-white leading-tight line-clamp-2">
                      {slot.title}
                    </span>
                  </>
                ) : (
                  <div className="w-full h-full p-1.5 sm:p-2.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-[9px] sm:text-[10px] font-semibold text-[#7A9186]">
                        {slot.columnLetter}
                        {slot.row + 1}
                      </span>
                      <Camera
                        className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#9BB0A5] group-hover:text-[#14532D] transition-colors shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                    <span className="text-[10px] sm:text-xs font-semibold text-[#0E3426] leading-[1.2] line-clamp-3 sm:line-clamp-4">
                      {slot.title}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Unlockable BINGO! Claim CTA at the bottom of the card */}
        <div className="mt-5 pt-4 border-t border-[#E8EFEA] flex flex-col items-center gap-2">
          <button
            type="button"
            disabled={!isBingoUnlocked || isClaimingBingo}
            onClick={onClaimBingo}
            className={`w-full sm:w-auto sm:min-w-[320px] min-h-[54px] px-7 py-3.5 rounded-2xl font-display text-lg sm:text-xl font-extrabold tracking-wide inline-flex items-center justify-center gap-2.5 transition-all whitespace-nowrap ${
              isBingoUnlocked
                ? 'bg-gradient-to-r from-[#B91C1C] via-[#C81E1E] to-[#D97706] text-white shadow-lg shadow-[#B91C1C]/20 hover:brightness-105 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C]'
                : 'bg-[#E9EFEA] text-[#687F75] border border-[#D8E2DC] cursor-not-allowed'
            }`}
          >
            {isClaimingBingo ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span>Saving BINGO! Card…</span>
              </>
            ) : isBingoUnlocked ? (
              <>
                <Sparkles className="w-5 h-5 text-[#FDE68A]" aria-hidden="true" />
                <span>
                  {bingoClaimedAt
                    ? 'BINGO! Claimed · Save Card PNG'
                    : 'BINGO! Claim & Save Card'}
                </span>
              </>
            ) : (
              <>
                <Lock className="w-5 h-5" aria-hidden="true" />
                <span className="font-mono-num">
                  BINGO! ({completedCount}/{BINGO_TOTAL_SLOTS})
                </span>
              </>
            )}
          </button>

          <p className="text-xs text-[#546D62] text-center">
            {isBingoUnlocked
              ? bingoClaimedAt
                ? `Official BINGO! claimed on ${new Date(bingoClaimedAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}. Tap anytime to celebrate & download your completed card.`
                : 'Your 35/35 card is complete! Tap BINGO! to celebrate, save your card PNG, and lock your rank.'
              : `Complete ${remainingCount} more ${
                  remainingCount === 1 ? 'square' : 'squares'
                } to unlock the BINGO! button.`}
          </p>
        </div>
      </div>
    </section>
  );
};
