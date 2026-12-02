import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  ExternalLink,
  FolderPlus,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { EventConfigPublic, RankingsResponse } from '../shared/bingoData';
import { WinnerVerificationModal } from './WinnerVerificationModal';

interface RankingViewProps {
  rankings: RankingsResponse | null;
  isLoading: boolean;
  currentPlayerId: string | null;
  isOrganizer: boolean;
  eventConfig: EventConfigPublic | null;
  accessToken: string | null;
  onRefresh: () => void;
  onSaveHostFolder: (folderInput: string) => Promise<void>;
  onCreateHostFolder: () => Promise<void>;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export const RankingView: React.FC<RankingViewProps> = ({
  rankings,
  isLoading,
  currentPlayerId,
  isOrganizer,
  eventConfig,
  accessToken,
  onRefresh,
  onSaveHostFolder,
  onCreateHostFolder,
}) => {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [folderInput, setFolderInput] = useState(eventConfig?.hostDriveFolderUrl || '');
  const [savingFolder, setSavingFolder] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderMessage, setFolderMessage] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);

  useEffect(() => {
    setFolderInput(eventConfig?.hostDriveFolderUrl || '');
  }, [eventConfig?.hostDriveFolderUrl]);

  const players = rankings?.players ?? [];
  const totalPlayers = rankings?.totalPlayers ?? 0;
  const leadingScore = rankings?.leadingScore ?? 0;
  const myEntry = currentPlayerId
    ? players.find((p) => p.playerId === currentPlayerId) ?? null
    : null;

  const handleSaveFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFolder(true);
    setFolderError(null);
    setFolderMessage(null);
    try {
      await onSaveHostFolder(folderInput);
      setFolderMessage(
        folderInput.trim()
          ? 'Organizer Google Drive destination folder saved.'
          : 'Destination folder cleared (players will save to their own Drive).'
      );
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Could not save folder.');
    } finally {
      setSavingFolder(false);
    }
  };

  const handleCreateFolderClick = async () => {
    setCreatingFolder(true);
    setFolderError(null);
    setFolderMessage(null);
    try {
      await onCreateHostFolder();
      setFolderMessage('Created shared Google Drive folder for all players!');
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Could not create shared Drive folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#5A7267]">
            Christmas Youth Celebration <span aria-hidden="true">·</span> Live Leaderboard
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0E3426] tracking-tight mt-0.5">
            Live Ranking
          </h1>
          <p className="text-sm text-[#4A6358] mt-1">
            Tap any player to inspect their 5×7 photo card and verify official BINGO! winners.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="self-start sm:self-auto min-h-[44px] px-4 rounded-xl bg-white border border-[#DDE5E1] hover:bg-[#EFF4F1] text-[#0E3426] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isLoading ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white border border-[#DDE5E1] p-5">
          <div className="text-xs font-medium text-[#5A7267]">Connected Players</div>
          <div className="font-mono-num text-3xl font-bold text-[#0E3426] mt-1">
            {totalPlayers}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#DDE5E1] p-5">
          <div className="text-xs font-medium text-[#5A7267]">Leading Score</div>
          <div className="font-mono-num text-3xl font-bold text-[#14532D] mt-1">
            {leadingScore}
            <span className="text-lg font-semibold text-[#6F877B]"> / 35</span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#DDE5E1] p-5">
          <div className="text-xs font-medium text-[#5A7267]">Your Current Rank</div>
          <div className="font-mono-num text-3xl font-bold text-[#B91C1C] mt-1">
            {myEntry ? `#${myEntry.rank}` : '—'}
          </div>
        </div>
      </div>

      {/* Organizer-Only Google Drive Destination Folder Panel */}
      {isOrganizer && (
        <section
          aria-label="Organizer Google Drive Folder"
          className="rounded-2xl bg-white border border-[#C6D8CE] p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0E3426] text-[#FDE68A] flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0E3426]">
                  Organizer Google Drive Folder
                </h2>
                <p className="text-sm text-[#4A6358] mt-0.5 max-w-2xl">
                  Collect every player&apos;s subfolder, photos, and completed BINGO PNG inside one
                  shared Google Drive folder. If unset, each player saves to their own Google Drive.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleCreateFolderClick()}
              disabled={creatingFolder || savingFolder}
              className="min-h-[44px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0E3426] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {creatingFolder ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <FolderPlus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Create Shared Drive Folder</span>
            </button>
          </div>

          {eventConfig?.hostDriveFolderId && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6F8F7] border border-[#DDE5E1] px-4 py-3 text-sm">
              <div className="min-w-0">
                <span className="font-semibold text-[#0E3426]">
                  {eventConfig.hostDriveFolderName || 'Shared Event Folder'}
                </span>
                <span className="text-[#5A7267] mx-2" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-num text-xs text-[#4A6358] break-all">
                  {eventConfig.hostDriveFolderId}
                </span>
              </div>
              {eventConfig.hostDriveFolderUrl && (
                <a
                  href={eventConfig.hostDriveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#14532D] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Open in Google Drive</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <form onSubmit={(e) => void handleSaveFolderSubmit(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="Paste existing shared Google Drive folder URL or Folder ID..."
              aria-label="Google Drive folder URL or ID"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#F6F8F7] border border-[#DDE5E1] text-sm text-[#0E3426] placeholder:text-[#788F84] focus:outline-none focus:bg-white focus:border-[#14532D]"
            />
            <button
              type="submit"
              disabled={savingFolder || creatingFolder}
              className="min-h-[44px] px-5 rounded-xl bg-[#0E3426] hover:bg-[#14532D] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {savingFolder ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Save Folder</span>
            </button>
          </form>

          {folderMessage && <p className="text-xs font-medium text-[#14532D]">{folderMessage}</p>}
          {folderError && <p className="text-xs font-medium text-[#B91C1C]">{folderError}</p>}
        </section>
      )}

      {/* Ranked Leaderboard List */}
      <section
        aria-label="Ranked players list"
        className="rounded-3xl bg-white border border-[#DDE5E1] overflow-hidden"
      >
        {players.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F0F5F2] text-[#14532D] flex items-center justify-center mx-auto mb-3">
              <Trophy className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#0E3426]">
              No players ranked yet
            </h2>
            <p className="text-sm text-[#566F64] max-w-md mx-auto">
              Sign in on the Bingo Grid tab and snap your first celebration photo to appear on the
              live leaderboard.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#EBF1EE]">
            {players.map((entry) => {
              const isMe = entry.playerId === currentPlayerId;
              const isFirst = entry.rank === 1;
              const isTopThree = entry.rank <= 3;

              return (
                <li key={entry.playerId}>
                  <button
                    type="button"
                    onClick={() => setSelectedPlayerId(entry.playerId)}
                    className={`w-full min-h-[72px] px-4 sm:px-6 py-3.5 flex items-center gap-3 sm:gap-4 text-left transition-colors cursor-pointer hover:bg-[#F6FAF8] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#14532D] ${
                      isMe ? 'bg-[#F3F8F5]' : 'bg-white'
                    }`}
                  >
                    {/* Rank Number */}
                    <div
                      className={`w-10 h-10 rounded-xl font-mono-num text-sm sm:text-base font-bold flex items-center justify-center shrink-0 ${
                        isFirst
                          ? 'bg-[#D97706] text-white'
                          : isTopThree
                          ? 'bg-[#0E3426] text-[#FDE68A]'
                          : 'bg-[#EEF3F0] text-[#3E584C]'
                      }`}
                    >
                      #{entry.rank}
                    </div>

                    {/* Player Avatar / Initials */}
                    {entry.photoUrl ? (
                      <img
                        src={entry.photoUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-[#DDE5E1] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#14532D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(entry.displayName)}
                      </div>
                    )}

                    {/* Name & Metadata (Clean unboxed typography) */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm sm:text-base text-[#0E3426] truncate">
                          {entry.displayName}
                        </span>
                        {isMe && (
                          <span className="text-xs font-semibold text-[#14532D] shrink-0">
                            (You)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5A7267] mt-0.5">
                        <span className="font-mono-num">Card #{entry.cardNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          {entry.completedLines}{' '}
                          {entry.completedLines === 1 ? 'line' : 'lines'}
                        </span>
                        {entry.bingoClaimedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B91C1C]">
                              <Sparkles className="w-3 h-3" aria-hidden="true" />
                              BINGO!{' '}
                              {new Date(entry.bingoClaimedAt).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Score & Chevron */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-mono-num text-base sm:text-lg font-bold text-[#0E3426]">
                          {entry.score}
                          <span className="text-xs sm:text-sm font-medium text-[#6F877B]">
                            /35
                          </span>
                        </div>
                        <div className="text-[11px] text-[#647B71] hidden sm:block">
                          Inspect card
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#7D9589]" aria-hidden="true" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Clickable Winner Verification Modal */}
      <WinnerVerificationModal
        playerId={selectedPlayerId}
        accessToken={accessToken}
        onClose={() => setSelectedPlayerId(null)}
      />
    </div>
  );
};
