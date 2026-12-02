import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Grid3X3, LogOut, Trophy } from 'lucide-react';
import {
  BINGO_TOTAL_SLOTS,
  generateBingoCard,
  type BingoSlot,
  type CapturedPhoto,
  type EventConfigPublic,
  type PlayerSyncResponse,
  type RankingsResponse,
} from './shared/bingoData';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import { playBingoFanfare, playCaptureChime } from './lib/sound';
import { renderBingoCardPng, triggerBlobDownload } from './lib/imageUtils';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { HeroBanner } from './components/HeroBanner';
import { MilestoneTracker } from './components/MilestoneTracker';
import { BingoGrid } from './components/BingoGrid';
import { PhotoCaptureModal } from './components/PhotoCaptureModal';
import { RankingView } from './components/RankingView';
import { ConfettiCanvas } from './components/ConfettiCanvas';

type ActiveTab = 'grid' | 'ranking';

const GUEST_PREVIEW_SEED = 'preview-christmas-youth-dec5-2026';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('grid');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Player state synced from server + Google Drive
  const [player, setPlayer] = useState<PlayerSyncResponse | null>(null);
  const [eventConfig, setEventConfig] = useState<EventConfigPublic | null>(null);

  // Live Rankings state
  const [rankings, setRankings] = useState<RankingsResponse | null>(null);
  const [isLoadingRankings, setIsLoadingRankings] = useState(false);

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [soundMuted, setSoundMuted] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<BingoSlot | null>(null);
  const [isClaimingBingo, setIsClaimingBingo] = useState(false);
  const [confettiBurstKey, setConfettiBurstKey] = useState(0);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  // Authenticated thumbnail object URLs keyed by Drive fileId
  const [imageUrlByFileId, setImageUrlByFileId] = useState<Record<string, string>>({});
  const imageUrlRef = useRef<Record<string, string>>({});
  const inFlightImagesRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Keep ref in sync and clean up object URLs on unmount
  useEffect(() => {
    imageUrlRef.current = imageUrlByFileId;
  }, [imageUrlByFileId]);

  useEffect(() => {
    return () => {
      Object.values(imageUrlRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const fetchRankings = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingRankings(true);
    try {
      const res = await fetch('/api/rankings');
      if (res.ok) {
        const data = (await res.json()) as RankingsResponse;
        setRankings(data);
      }
    } catch {
      // ignore transient network glitches during polling
    } finally {
      if (!silent) setIsLoadingRankings(false);
    }
  }, []);

  const syncWithDrive = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? getAccessToken();
      if (!token) return;

      setIsSyncing(true);
      try {
        const res = await fetch('/api/drive/sync', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 401) {
            clearAccessToken();
            setAccessToken(null);
            setPlayer(null);
            showToast('Your Google session expired. Please sign in again.', 'error');
            return;
          }
          throw new Error(data.error || 'Could not sync your card.');
        }

        const synced = data as PlayerSyncResponse;
        setPlayer(synced);
        if (synced.eventConfig) {
          setEventConfig(synced.eventConfig);
        }
        void fetchRankings(true);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Could not refresh your progress.',
          'error'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [fetchRankings, showToast]
  );

  // Initialize Firebase Auth listener (clears in-memory token on sign-out)
  useEffect(() => {
    const unsubscribe = initAuth(
      (_user, token) => {
        setAccessToken(token);
      },
      () => {
        setAccessToken(null);
        setPlayer(null);
        setEventConfig(null);
      }
    );
    return () => unsubscribe();
  }, []);

  // Load rankings on mount + auto-refresh every 20 seconds
  useEffect(() => {
    void fetchRankings(false);
    const interval = window.setInterval(() => {
      void fetchRankings(true);
    }, 20000);
    return () => window.clearInterval(interval);
  }, [fetchRankings]);

  // Fetch authenticated thumbnail blobs for player's captured photos
  useEffect(() => {
    if (!accessToken || !player) return;
    let cancelled = false;

    const photosToLoad = Object.values(player.photos).filter(
      (p) => !imageUrlRef.current[p.fileId] && !inFlightImagesRef.current.has(p.fileId)
    );

    if (photosToLoad.length === 0) return;

    photosToLoad.forEach((photo) => {
      inFlightImagesRef.current.add(photo.fileId);
      void (async () => {
        try {
          const res = await fetch(`/api/drive/image/${encodeURIComponent(photo.fileId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!res.ok) return;
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          setImageUrlByFileId((prev) => ({ ...prev, [photo.fileId]: url }));
        } catch {
          // ignore
        } finally {
          inFlightImagesRef.current.delete(photo.fileId);
        }
      })();
    });

    return () => {
      cancelled = true;
    };
  }, [accessToken, player]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    try {
      const result = await googleSignIn();
      setAccessToken(result.accessToken);
      await syncWithDrive(result.accessToken);
      showToast(`Signed in as ${result.user.displayName || 'Player'}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast(msg, 'error');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    Object.values(imageUrlRef.current).forEach((url) => URL.revokeObjectURL(url));
    setImageUrlByFileId({});
    setAccessToken(null);
    setPlayer(null);
    setEventConfig(null);
    showToast('Signed out.');
  };

  const handleUploadPhoto = async (promptId: string, blob: Blob, note: string) => {
    const token = getAccessToken();
    if (!token) {
      throw new Error('Please sign in with Google first.');
    }

    const previousScore = player?.score ?? 1;
    const form = new FormData();
    form.append('photo', blob, `${promptId}.jpg`);
    form.append('promptId', promptId);
    form.append('note', note);

    const res = await fetch('/api/drive/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not upload photo.');
    }

    const uploadedPhoto = data.photo as CapturedPhoto;
    const localPreviewUrl = URL.createObjectURL(blob);
    setImageUrlByFileId((prev) => {
      const old = prev[uploadedPhoto.fileId];
      if (old) URL.revokeObjectURL(old);
      return { ...prev, [uploadedPhoto.fileId]: localPreviewUrl };
    });

    const nextScore = Number(data.score ?? previousScore);
    setPlayer((prev) =>
      prev
        ? {
            ...prev,
            photos: data.photos as Record<string, CapturedPhoto>,
            score: nextScore,
            completedLines: Number(data.completedLines ?? prev.completedLines),
          }
        : prev
    );

    if (nextScore >= BINGO_TOTAL_SLOTS && previousScore < BINGO_TOTAL_SLOTS) {
      playBingoFanfare(soundMuted);
      setConfettiBurstKey((k) => k + 1);
      showToast('All 35/35 squares complete! Hit the BINGO! button to claim your win!');
    } else {
      playCaptureChime(soundMuted);
      showToast('Photo saved!');
    }

    void fetchRankings(true);
  };

  const handleDeletePhoto = async (fileId: string, _promptId: string) => {
    const token = getAccessToken();
    if (!token) {
      throw new Error('Please sign in with Google first.');
    }

    const res = await fetch(`/api/drive/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not delete photo.');
    }

    setImageUrlByFileId((prev) => {
      const next = { ...prev };
      if (next[fileId]) {
        URL.revokeObjectURL(next[fileId]);
        delete next[fileId];
      }
      return next;
    });

    setPlayer((prev) =>
      prev
        ? {
            ...prev,
            photos: (data.photos as Record<string, CapturedPhoto>) ?? prev.photos,
            score: typeof data.score === 'number' ? data.score : prev.score,
            completedLines:
              typeof data.completedLines === 'number' ? data.completedLines : prev.completedLines,
          }
        : prev
    );

    showToast('Photo deleted.');
    void fetchRankings(true);
  };

  const slots = useMemo(
    () => generateBingoCard(player?.cardSeed || GUEST_PREVIEW_SEED),
    [player?.cardSeed]
  );

  const photos = player?.photos ?? {};
  const capturedCount = Object.keys(photos).length;
  const completedCount = player ? player.score : 1; // Center FREE square counts as 1/35

  const liveRank = useMemo(() => {
    if (!player || !rankings) return null;
    const found = rankings.players.find((p) => p.playerId === player.playerId);
    return found ? found.rank : null;
  }, [player, rankings]);

  const handleClaimBingo = async () => {
    if (!player || !accessToken || completedCount < BINGO_TOTAL_SLOTS) return;

    setIsClaimingBingo(true);
    setConfettiBurstKey((k) => k + 1);
    playBingoFanfare(soundMuted);

    try {
      const claimedAtIso = player.bingoClaimedAt || new Date().toISOString();
      const pngBlob = await renderBingoCardPng({
        slots,
        photos: player.photos,
        imageUrlByFileId,
        accessToken,
        playerName: player.displayName,
        cardNumber: player.cardNumber,
        claimedAtIso,
      });

      // Automatically download PNG to player's device
      triggerBlobDownload(pngBlob, `Youth-Photo-Bingo-Card-${player.cardNumber}.png`);

      // Automatically upload completed PNG to Google Drive & lock official claim timestamp
      const form = new FormData();
      form.append('cardPng', pngBlob, `Youth-Photo-Bingo-Card-${player.cardNumber}.png`);

      const res = await fetch('/api/drive/bingo-claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not record BINGO! claim.');
      }

      setPlayer((prev) =>
        prev
          ? {
              ...prev,
              bingoClaimedAt: data.bingoClaimedAt,
              bingoCardFileId: data.bingoCardFileId,
              bingoCardUrl: data.bingoCardUrl,
            }
          : prev
      );

      showToast('BINGO! Card saved to your device and locked in on the live Ranking!');
      void fetchRankings(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not complete BINGO! claim.',
        'error'
      );
    } finally {
      setIsClaimingBingo(false);
    }
  };

  const handleSaveHostFolder = async (folderInput: string) => {
    const token = getAccessToken();
    if (!token) throw new Error('Sign in with Google first.');
    const res = await fetch('/api/event-config', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ folderInput }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not save destination folder.');
    setEventConfig(data.eventConfig as EventConfigPublic);
  };

  const handleCreateHostFolder = async () => {
    const token = getAccessToken();
    if (!token) throw new Error('Sign in with Google first.');
    const res = await fetch('/api/event-config/create-host-folder', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not create shared Drive folder.');
    setEventConfig(data.eventConfig as EventConfigPublic);
  };

  const isSignedIn = Boolean(accessToken && player);

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0E3426] flex flex-col">
      <ConfettiCanvas burstKey={confettiBurstKey} />

      {/* Top Navigation Bar (Desktop 3-zone + Compact Mobile Sticky Header) */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/92 backdrop-blur-md border-b border-[#DDE5E1]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Brand wordmark (single text element, one line) */}
          <button
            type="button"
            onClick={() => setActiveTab('grid')}
            className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#0E3426] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D]"
          >
            Youth Photo Bingo
          </button>

          {/* Zone 2: Desktop 2 navigation tabs */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-semibold"
          >
            <button
              type="button"
              onClick={() => setActiveTab('grid')}
              aria-current={activeTab === 'grid' ? 'page' : undefined}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'grid'
                  ? 'text-[#0E3426]'
                  : 'text-[#5A7267] hover:text-[#0E3426]'
              }`}
            >
              Bingo Grid
              {activeTab === 'grid' && (
                <span
                  className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-[#B91C1C] rounded-full"
                  aria-hidden="true"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ranking')}
              aria-current={activeTab === 'ranking' ? 'page' : undefined}
              className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'ranking'
                  ? 'text-[#0E3426]'
                  : 'text-[#5A7267] hover:text-[#0E3426]'
              }`}
            >
              Ranking
              {activeTab === 'ranking' && (
                <span
                  className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-[#B91C1C] rounded-full"
                  aria-hidden="true"
                />
              )}
            </button>
          </nav>

          {/* Zone 3: Sign in with Google / Sign out action */}
          <div className="flex items-center gap-2 shrink-0">
            {!isSignedIn ? (
              <GoogleSignInButton
                onClick={() => void handleSignIn()}
                loading={isSigningIn}
                compact
                label="Sign in with Google"
              />
            ) : (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[44px] px-3.5 rounded-full bg-[#F6F8F7] hover:bg-[#EAF1ED] border border-[#DDE5E1] text-xs sm:text-sm font-semibold text-[#0E3426] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title={`Signed in as ${player?.displayName}`}
              >
                {player?.photoUrl && (
                  <img
                    src={player.photoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                )}
                <span className="max-w-[90px] sm:max-w-[140px] truncate">
                  {player?.displayName.split(' ')[0]}
                </span>
                <LogOut className="w-3.5 h-3.5 text-[#5A7267] shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-24 md:pb-12">
        {activeTab === 'grid' ? (
          <div className="space-y-5 sm:space-y-6">
            <HeroBanner
              isSignedIn={isSignedIn}
              isSigningIn={isSigningIn}
              isSyncing={isSyncing}
              displayName={player?.displayName ?? null}
              cardNumber={player?.cardNumber ?? null}
              completedCount={completedCount}
              liveRank={liveRank}
              bingoClaimedAt={player?.bingoClaimedAt ?? null}
              onSignIn={() => void handleSignIn()}
              onRefresh={() => void syncWithDrive()}
              onOpenRanking={() => setActiveTab('ranking')}
            />

            <MilestoneTracker capturedCount={capturedCount} />

            <BingoGrid
              slots={slots}
              photos={photos}
              imageUrlByFileId={imageUrlByFileId}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              soundMuted={soundMuted}
              onToggleSound={() => setSoundMuted((m) => !m)}
              completedCount={completedCount}
              bingoClaimedAt={player?.bingoClaimedAt ?? null}
              isClaimingBingo={isClaimingBingo}
              onSelectSlot={(slot) => setSelectedSlot(slot)}
              onClaimBingo={() => void handleClaimBingo()}
            />
          </div>
        ) : (
          <RankingView
            rankings={rankings}
            isLoading={isLoadingRankings}
            currentPlayerId={player?.playerId ?? null}
            isOrganizer={Boolean(player?.isOrganizer)}
            eventConfig={eventConfig}
            accessToken={accessToken}
            onRefresh={() => void fetchRankings(false)}
            onSaveHostFolder={handleSaveHostFolder}
            onCreateHostFolder={handleCreateHostFolder}
          />
        )}
      </main>

      {/* Mobile Fixed 2-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#DDE5E1] pb-safe"
      >
        <div className="grid grid-cols-2 h-14">
          <button
            type="button"
            onClick={() => setActiveTab('grid')}
            aria-current={activeTab === 'grid' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'grid' ? 'text-[#B91C1C]' : 'text-[#5C7469]'
            }`}
          >
            <Grid3X3 className="w-5 h-5" aria-hidden="true" />
            <span>Bingo Grid</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ranking')}
            aria-current={activeTab === 'ranking' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'ranking' ? 'text-[#B91C1C]' : 'text-[#5C7469]'
            }`}
          >
            <Trophy className="w-5 h-5" aria-hidden="true" />
            <span>Ranking</span>
          </button>
        </div>
      </nav>

      {/* Photo Capture Modal / Mobile Bottom Sheet */}
      <PhotoCaptureModal
        slot={selectedSlot}
        existingPhoto={selectedSlot ? photos[selectedSlot.promptId] ?? null : null}
        existingImageUrl={
          selectedSlot && photos[selectedSlot.promptId]
            ? imageUrlByFileId[photos[selectedSlot.promptId].fileId]
            : undefined
        }
        isSignedIn={isSignedIn}
        isSigningIn={isSigningIn}
        onSignIn={() => void handleSignIn()}
        onClose={() => setSelectedSlot(null)}
        onUploadPhoto={handleUploadPhoto}
        onDeletePhoto={handleDeletePhoto}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-md px-4 py-3 rounded-2xl shadow-lg text-sm font-semibold border ${
            toast.tone === 'error'
              ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
              : 'bg-[#0E3426] text-white border-[#14532D]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
