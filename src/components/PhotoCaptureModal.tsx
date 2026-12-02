import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  SwitchCamera,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { BingoSlot, CapturedPhoto } from '../shared/bingoData';
import { captureVideoFrameToJpeg, compressPhotoToJpeg } from '../lib/imageUtils';
import { GoogleSignInButton } from './GoogleSignInButton';

interface PhotoCaptureModalProps {
  slot: BingoSlot | null;
  existingPhoto: CapturedPhoto | null;
  existingImageUrl?: string;
  isSignedIn: boolean;
  isSigningIn: boolean;
  onSignIn: () => void;
  onClose: () => void;
  onUploadPhoto: (promptId: string, blob: Blob, note: string) => Promise<void>;
  onDeletePhoto: (fileId: string, promptId: string) => Promise<void>;
}

export const PhotoCaptureModal: React.FC<PhotoCaptureModalProps> = ({
  slot,
  existingPhoto,
  existingImageUrl,
  isSignedIn,
  isSigningIn,
  onSignIn,
  onClose,
  onUploadPhoto,
  onDeletePhoto,
}) => {
  const [caption, setCaption] = useState('');
  const [stagedBlob, setStagedBlob] = useState<Blob | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showRetakePicker, setShowRetakePicker] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Explicit custom confirmation dialogs for Drive overwrite & delete
  const [confirmAction, setConfirmAction] = useState<'overwrite' | 'delete' | null>(null);

  // Live WebRTC Camera state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError(null);
  };

  useEffect(() => {
    if (slot) {
      setCaption(existingPhoto?.note || '');
      setStagedBlob(null);
      setStagedPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setShowRetakePicker(false);
      setErrorMsg(null);
      setConfirmAction(null);
      stopLiveCamera();
    }
    return () => {
      stopLiveCamera();
    };
  }, [slot?.promptId]);

  useEffect(() => {
    return () => {
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    };
  }, [stagedPreviewUrl]);

  // Start / restart WebRTC stream when cameraOpen or facingMode changes
  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;

    const startCamera = async () => {
      setCameraError(null);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera is not supported on this browser. Use Camera or Photo Library.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Could not access the live camera. Allow camera permission or use the Camera / Photo Library button.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
    };
  }, [cameraOpen, facingMode]);

  if (!slot) return null;

  const handleFileChosen = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setIsCompressing(true);
    try {
      const compressed = await compressPhotoToJpeg(file, 1400, 0.82);
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
      setStagedBlob(compressed.blob);
      setStagedPreviewUrl(compressed.previewUrl);
      stopLiveCamera();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process selected photo.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleCaptureLiveFrame = async () => {
    if (!videoRef.current) return;
    setErrorMsg(null);
    setIsCompressing(true);
    try {
      const captured = await captureVideoFrameToJpeg(
        videoRef.current,
        facingMode === 'user',
        1400,
        0.82
      );
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
      setStagedBlob(captured.blob);
      setStagedPreviewUrl(captured.previewUrl);
      stopLiveCamera();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not capture photo.');
    } finally {
      setIsCompressing(false);
    }
  };

  const executeUpload = async () => {
    if (!stagedBlob) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setConfirmAction(null);
    try {
      await onUploadPhoto(slot.promptId, stagedBlob, caption.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveClick = () => {
    if (!stagedBlob) return;
    // Mandatory explicit confirmation dialog before overwriting an existing Google Drive photo
    if (existingPhoto) {
      setConfirmAction('overwrite');
    } else {
      void executeUpload();
    }
  };

  const executeDelete = async () => {
    if (!existingPhoto) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setConfirmAction(null);
    try {
      await onDeletePhoto(existingPhoto.fileId, slot.promptId);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const showCaptureControls = isSignedIn && (!existingPhoto || showRetakePicker) && !stagedBlob;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#091F16]/60 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="w-full md:max-w-lg max-h-[92vh] bg-white rounded-t-3xl md:rounded-3xl border border-[#DDE5E1] shadow-2xl flex flex-col overflow-hidden">
        {/* Mobile grab handle */}
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-[#D0DCD6]" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7EFEA] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#5A7267]">
              Column {slot.columnLetter} <span aria-hidden="true">·</span> Row {slot.row + 1}
              {existingPhoto ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="text-[#14532D] font-semibold">Captured</span>
                </>
              ) : null}
            </p>
            <h2
              id="capture-modal-title"
              className="font-display text-xl font-bold text-[#0E3426] leading-snug mt-0.5"
            >
              {slot.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl flex items-center justify-center text-[#5A7267] hover:text-[#0E3426] hover:bg-[#EEF4F0] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {!isSignedIn ? (
            <div className="rounded-2xl bg-[#F6F8F7] border border-[#DDE5E1] p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0E3426] text-white flex items-center justify-center mx-auto">
                <Camera className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#0E3426]">
                  Sign in to snap this square
                </h3>
                <p className="text-sm text-[#4D665B] leading-relaxed">
                  Sign in with Google to save your unique card, upload celebration photos, and join
                  the live Ranking.
                </p>
              </div>
              <div className="pt-1 flex justify-center">
                <GoogleSignInButton onClick={onSignIn} loading={isSigningIn} />
              </div>
            </div>
          ) : (
            <>
              {/* Existing Captured Photo View */}
              {existingPhoto && !stagedBlob && !showRetakePicker && (
                <div className="space-y-4">
                  <div className="relative rounded-2xl overflow-hidden bg-[#0E3426] border border-[#DDE5E1] aspect-[4/3] flex items-center justify-center">
                    {existingImageUrl ? (
                      <img
                        src={existingImageUrl}
                        alt={slot.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain bg-[#0B261C]"
                      />
                    ) : (
                      <Loader2 className="w-7 h-7 text-white animate-spin" aria-hidden="true" />
                    )}
                  </div>

                  {existingPhoto.note && (
                    <div className="rounded-xl bg-[#F6F8F7] border border-[#E2EAE6] px-4 py-3">
                      <div className="text-xs font-medium text-[#5A7267]">Caption</div>
                      <p className="text-sm text-[#0E3426] mt-0.5">{existingPhoto.note}</p>
                    </div>
                  )}

                  <p className="text-xs text-[#647B71]">
                    Captured{' '}
                    {new Date(existingPhoto.uploadedAt).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowRetakePicker(true)}
                      disabled={isSubmitting}
                      className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0E3426] text-white hover:bg-[#14532D] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      <span>Retake Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmAction('delete')}
                      disabled={isSubmitting}
                      className="min-h-[46px] px-4 py-2.5 rounded-xl bg-white border border-[#E2C6C6] text-[#B91C1C] hover:bg-[#FEF2F2] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>Remove Photo</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Live WebRTC Camera Viewfinder */}
              {showCaptureControls && cameraOpen && (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-[#091F16] aspect-[4/3] flex items-center justify-center">
                    {cameraError ? (
                      <div className="p-6 text-center text-sm text-[#FEE2E2] space-y-2">
                        <AlertTriangle className="w-6 h-6 mx-auto text-[#FDE68A]" />
                        <p>{cameraError}</p>
                      </div>
                    ) : (
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        autoPlay
                        className={`w-full h-full object-cover ${
                          facingMode === 'user' ? '-scale-x-100' : ''
                        }`}
                      />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                      }
                      className="min-h-[46px] px-4 rounded-xl bg-[#F6F8F7] border border-[#DDE5E1] text-[#0E3426] hover:bg-[#EBF1EE] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <SwitchCamera className="w-4 h-4" aria-hidden="true" />
                      <span>Flip</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCaptureLiveFrame()}
                      disabled={Boolean(cameraError) || isCompressing}
                      className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      <span>Snap Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={stopLiveCamera}
                      className="min-h-[46px] px-4 rounded-xl bg-white border border-[#DDE5E1] text-[#4A6358] hover:bg-[#F6F8F7] text-sm font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Capture Source Buttons (Native Camera, Photo Library, Live WebRTC Camera) */}
              {showCaptureControls && !cameraOpen && (
                <div className="space-y-3">
                  <input
                    ref={nativeCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void handleFileChosen(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={libraryInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleFileChosen(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    disabled={isCompressing}
                    className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-[#0E3426] hover:bg-[#14532D] active:scale-[0.99] text-white font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                  >
                    <Camera className="w-5 h-5 text-[#FDE68A]" aria-hidden="true" />
                    <span>Take Photo with Camera</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => libraryInputRef.current?.click()}
                      disabled={isCompressing}
                      className="min-h-[48px] px-4 py-3 rounded-xl bg-[#F6F8F7] hover:bg-[#ECF2EF] border border-[#DDE5E1] text-[#0E3426] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ImageIcon className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                      <span>Photo Library</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCameraOpen(true)}
                      disabled={isCompressing}
                      className="min-h-[48px] px-4 py-3 rounded-xl bg-[#F6F8F7] hover:bg-[#ECF2EF] border border-[#DDE5E1] text-[#0E3426] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Video className="w-4 h-4 text-[#B91C1C]" aria-hidden="true" />
                      <span>Live Camera</span>
                    </button>
                  </div>

                  {isCompressing && (
                    <div className="flex items-center justify-center gap-2 py-2 text-sm text-[#4A6358]">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Optimizing photo…</span>
                    </div>
                  )}

                  {existingPhoto && showRetakePicker && (
                    <button
                      type="button"
                      onClick={() => setShowRetakePicker(false)}
                      className="w-full min-h-[44px] text-sm font-medium text-[#5A7267] hover:text-[#0E3426] cursor-pointer"
                    >
                      Back to current photo
                    </button>
                  )}
                </div>
              )}

              {/* Staged Compressed Photo Preview + Optional Caption + Save */}
              {stagedBlob && stagedPreviewUrl && (
                <div className="space-y-4">
                  <div className="relative rounded-2xl overflow-hidden bg-[#0B261C] border border-[#DDE5E1] aspect-[4/3]">
                    <img
                      src={stagedPreviewUrl}
                      alt="Photo preview"
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="photo-caption-input"
                      className="block text-xs font-semibold text-[#3C564A] mb-1.5"
                    >
                      Short caption (optional)
                    </label>
                    <input
                      id="photo-caption-input"
                      type="text"
                      maxLength={140}
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Add a fun memory or who's in the photo..."
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F6F8F7] border border-[#DDE5E1] text-sm text-[#0E3426] placeholder:text-[#7F968B] focus:outline-none focus:bg-white focus:border-[#14532D]"
                    />
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setStagedBlob(null);
                        if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
                        setStagedPreviewUrl(null);
                      }}
                      disabled={isSubmitting}
                      className="min-h-[48px] px-4 rounded-xl bg-white border border-[#DDE5E1] text-[#3C564A] hover:bg-[#F6F8F7] font-semibold text-sm cursor-pointer whitespace-nowrap"
                    >
                      Choose Another
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveClick}
                      disabled={isSubmitting}
                      className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#14532D] hover:bg-[#0E3426] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Saving photo…</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" aria-hidden="true" />
                          <span>{existingPhoto ? 'Replace Photo' : 'Save Photo'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]"
                >
                  {errorMsg}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Explicit Custom Confirmation Dialog for Overwriting or Deleting Google Drive Files */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-drive-title"
          aria-describedby="confirm-drive-desc"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#DDE5E1] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmAction === 'delete'
                    ? 'bg-[#FEF2F2] text-[#B91C1C]'
                    : 'bg-[#FFFBEB] text-[#D97706]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3
                  id="confirm-drive-title"
                  className="font-display text-lg font-bold text-[#0E3426]"
                >
                  {confirmAction === 'delete'
                    ? 'Delete photo from Google Drive?'
                    : 'Overwrite existing photo in Google Drive?'}
                </h3>
                <p id="confirm-drive-desc" className="text-sm text-[#4A6358] leading-relaxed">
                  {confirmAction === 'delete'
                    ? `This will permanently delete your photo for "${slot.title}" from Google Drive and lower your completed score by 1.`
                    : `This will overwrite your existing Google Drive photo for "${slot.title}" with the new photo you just selected.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={isSubmitting}
                className="min-h-[44px] px-4 rounded-xl bg-white border border-[#DDE5E1] text-[#3C564A] hover:bg-[#F6F8F7] font-semibold text-sm cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>

              {confirmAction === 'delete' ? (
                <button
                  type="button"
                  onClick={() => void executeDelete()}
                  disabled={isSubmitting}
                  className="min-h-[44px] px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                  <span>Delete from Drive</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void executeUpload()}
                  disabled={isSubmitting}
                  className="min-h-[44px] px-4 rounded-xl bg-[#14532D] hover:bg-[#0E3426] text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>Confirm Replace</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
