import React from 'react';
import { motion } from 'motion/react';
import { Award, CheckCircle2, Flame, Star } from 'lucide-react';
import { BINGO_PHOTO_SLOTS } from '../shared/bingoData';

interface MilestoneTrackerProps {
  capturedCount: number;
}

interface MilestoneDef {
  target: number;
  label: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  icon: 'start' | 'halfway' | 'stretch';
}

const MILESTONES: MilestoneDef[] = [
  {
    target: 10,
    label: 'Great Start',
    accentBg: 'bg-[#14532D]',
    accentText: 'text-[#14532D]',
    accentBorder: 'border-[#14532D]/25',
    icon: 'start',
  },
  {
    target: 20,
    label: 'Over Halfway',
    accentBg: 'bg-[#B91C1C]',
    accentText: 'text-[#B91C1C]',
    accentBorder: 'border-[#B91C1C]/25',
    icon: 'halfway',
  },
  {
    target: 30,
    label: 'Final Stretch',
    accentBg: 'bg-[#D97706]',
    accentText: 'text-[#B45309]',
    accentBorder: 'border-[#D97706]/30',
    icon: 'stretch',
  },
];

function getCountdownMessage(capturedCount: number): string {
  if (capturedCount >= BINGO_PHOTO_SLOTS) {
    return 'All 34 photos captured! Hit the BINGO! button below to lock in your win.';
  }
  if (capturedCount < 10) {
    const remaining = 10 - capturedCount;
    return `${remaining} more ${remaining === 1 ? 'photo' : 'photos'} to unlock Great Start`;
  }
  if (capturedCount < 20) {
    const remaining = 20 - capturedCount;
    return `${remaining} more ${remaining === 1 ? 'photo' : 'photos'} to unlock Over Halfway`;
  }
  if (capturedCount < 30) {
    const remaining = 30 - capturedCount;
    return `${remaining} more ${remaining === 1 ? 'photo' : 'photos'} to unlock Final Stretch`;
  }
  const remaining = BINGO_PHOTO_SLOTS - capturedCount;
  return `Almost there! Just ${remaining} more ${remaining === 1 ? 'photo' : 'photos'} to unlock BINGO!`;
}

export const MilestoneTracker: React.FC<MilestoneTrackerProps> = ({ capturedCount }) => {
  const clamped = Math.min(BINGO_PHOTO_SLOTS, Math.max(0, capturedCount));
  const percent = (clamped / BINGO_PHOTO_SLOTS) * 100;

  return (
    <section
      aria-label="Photo milestone progress"
      className="rounded-2xl bg-white border border-[#DDE5E1] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-[#0E3426]">
            Photo Milestones
          </h2>
          <p className="text-xs sm:text-sm text-[#4A6358] mt-0.5">
            {getCountdownMessage(clamped)}
          </p>
        </div>
        <div className="font-mono-num text-sm font-bold text-[#0E3426] whitespace-nowrap shrink-0">
          {clamped} / {BINGO_PHOTO_SLOTS}{' '}
          <span className="font-sans text-xs font-medium text-[#5A7267]">photos</span>
        </div>
      </div>

      {/* Progress Track with 10, 20, 30 Checkpoints */}
      <div className="relative pt-1 pb-5">
        <div className="h-2.5 w-full rounded-full bg-[#EAF0ED] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#14532D] via-[#B91C1C] to-[#D97706] transition-[width] duration-300 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>

        {MILESTONES.map((m) => {
          const leftPct = (m.target / BINGO_PHOTO_SLOTS) * 100;
          const reached = clamped >= m.target;
          return (
            <div
              key={m.target}
              className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
              style={{ left: `${leftPct}%` }}
            >
              <span
                className={`w-4 h-4 rounded-full border-2 border-white flex items-center justify-center transition-colors ${
                  reached ? m.accentBg : 'bg-[#CBD7D1]'
                }`}
                aria-hidden="true"
              />
              <span
                className={`font-mono-num text-[11px] font-semibold mt-1 ${
                  reached ? m.accentText : 'text-[#6A8076]'
                }`}
              >
                {m.target}
              </span>
            </div>
          );
        })}
      </div>

      {/* Milestone Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
        {MILESTONES.map((m) => {
          const unlocked = clamped >= m.target;
          const IconComponent =
            m.icon === 'start' ? Award : m.icon === 'halfway' ? Flame : Star;

          return (
            <motion.div
              key={m.label}
              initial={false}
              animate={unlocked ? { scale: [1, 1.03, 1] } : { scale: 1 }}
              transition={{ duration: 0.35 }}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 border transition-colors ${
                unlocked
                  ? `bg-[#FBFDFC] ${m.accentBorder}`
                  : 'bg-[#F6F8F7] border-[#E5ECE8] opacity-70'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  unlocked ? `${m.accentBg} text-white` : 'bg-[#E3EBE6] text-[#6B8076]'
                }`}
              >
                <IconComponent className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-sm font-bold truncate ${
                      unlocked ? 'text-[#0E3426]' : 'text-[#5A7066]'
                    }`}
                  >
                    {m.label}
                  </span>
                  {unlocked && (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${m.accentText}`}
                      aria-label="Unlocked"
                    />
                  )}
                </div>
                <div className="text-xs text-[#5E766B] font-mono-num">
                  {m.target} Photos · {unlocked ? 'Unlocked' : `${m.target - clamped} left`}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
};
