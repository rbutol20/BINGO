import React, { useState } from 'react';
import { RefreshCw, Trophy } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

const HERO_IMAGE_PATH = '/src/assets/images/christmas_youth_hero_1796182812279.jpg';

interface HeroBannerProps {
  isSignedIn: boolean;
  isSigningIn: boolean;
  isSyncing: boolean;
  displayName: string | null;
  cardNumber: number | null;
  completedCount: number;
  liveRank: number | null;
  bingoClaimedAt: string | null;
  onSignIn: () => void;
  onRefresh: () => void;
  onOpenRanking: () => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  isSignedIn,
  isSigningIn,
  isSyncing,
  displayName,
  cardNumber,
  completedCount,
  liveRank,
  bingoClaimedAt,
  onSignIn,
  onRefresh,
  onOpenRanking,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section
      aria-label="Event overview"
      className="relative overflow-hidden rounded-3xl bg-[#0E3426] text-white border border-[#14532D]"
    >
      {/* Background Photo + Measured Scrim */}
      <div className="absolute inset-0">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE_PATH}
            alt="Young people celebrating together around a warm lit Christmas tree"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center opacity-55"
          />
        ) : (
          <div
            className="w-full h-full bg-gradient-to-br from-[#0E3426] via-[#14532D] to-[#0B291E]"
            aria-hidden="true"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0E3426]/95 via-[#0E3426]/82 to-[#0E3426]/55"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0E3426]/90 via-transparent to-[#0E3426]/35"
          aria-hidden="true"
        />
      </div>

      {/* Content */}
      <div className="relative z-10 p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs sm:text-sm font-medium text-[#FDE68A] tracking-wide">
            Christmas Youth Celebration <span aria-hidden="true">·</span> December 5, 2026{' '}
            <span aria-hidden="true">·</span> 35-Slot BINGO
          </p>

          <h1
            className="font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.1] tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            {isSignedIn && displayName
              ? `Welcome, ${displayName.split(' ')[0]}!`
              : 'Christmas Youth Photo Bingo'}
          </h1>

          <p className="text-sm sm:text-base text-[#E2EFE8] leading-relaxed max-w-xl">
            How to play: Sign in with Google, tap any square to snap a photo of that moment, and
            fill all 35 squares. Complete the whole card and hit BINGO! to win prizes!
          </p>

          {isSignedIn && cardNumber && (
            <p className="text-xs sm:text-sm text-[#B8D8C8] font-medium pt-0.5">
              Card <span className="font-mono-num text-white">#{cardNumber}</span>
              {bingoClaimedAt ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="text-[#FDE68A] font-semibold">Official BINGO! Claimed</span>
                </>
              ) : null}
            </p>
          )}
        </div>

        {/* Live Summary Counters + Action */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 shrink-0">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/12 backdrop-blur-md border border-white/15 px-4 py-3 min-w-[120px]">
              <div className="text-xs text-[#CBE3D6] font-medium">Completed</div>
              <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-white leading-tight mt-0.5">
                {completedCount}
                <span className="text-base text-[#A8CCB9] font-semibold"> / 35</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenRanking}
              className="group text-left rounded-2xl bg-white/12 hover:bg-white/18 active:scale-[0.98] backdrop-blur-md border border-white/15 px-4 py-3 min-w-[120px] min-h-[44px] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FDE68A]"
              aria-label="View live ranking"
            >
              <div className="flex items-center justify-between gap-1 text-xs text-[#CBE3D6] font-medium">
                <span>Live Rank</span>
                <Trophy className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" aria-hidden="true" />
              </div>
              <div className="font-mono-num text-2xl sm:text-[26px] font-bold text-[#FDE68A] leading-tight mt-0.5">
                {liveRank ? `#${liveRank}` : '—'}
              </div>
            </button>
          </div>

          <div className="shrink-0">
            {!isSignedIn ? (
              <GoogleSignInButton
                onClick={onSignIn}
                loading={isSigningIn}
                className="w-full sm:w-auto"
              />
            ) : (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isSyncing}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-full bg-white text-[#0E3426] hover:bg-[#ECF3EF] active:scale-[0.98] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FDE68A]"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? 'Refreshing…' : 'Refresh Progress'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
