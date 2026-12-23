import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  ArrowRight,
  Building2,
  Camera,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flashlight,
  Globe,
  ImageUp,
  Landmark,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  QrCode,
  RefreshCw,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import { Avatar } from '@/src/components/ui/Avatar';
import { VerifiedGradientBadge } from '@/src/components/ui/TamiIcons';
import { MyPersonalQrCard } from '@/src/components/qr/MyPersonalQrCard';
import { useAppState } from '@/src/context/AppStateContext';
import {
  getUserProfile,
  normalizeUsername,
  searchRegisteredUsers,
} from '@/src/lib/firebase/authService';
import {
  POPULAR_VIETQR_APPS,
  buildVietQrBankAppLink,
  clearRecentQrScans,
  loadRecentQrScans,
  parseUniversalQr,
  saveRecentQrScan,
  type ParsedQrResult,
  type RecentQrScanEntry,
} from '@/src/lib/qr/universalQrParser';
import type { UserProfile } from '@/src/types/tami';

interface DetectedQuadBox {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

async function decodeQrImageFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const DetectorCtor = (window as any).BarcodeDetector;
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const found = await detector.detect(canvas);
        if (Array.isArray(found) && found[0]?.rawValue) {
          return String(found[0].rawValue);
        }
      } catch {
        // Fallback to jsQR
      }
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (decoded?.data) return decoded.data;
    return null;
  } finally {
    bitmap.close();
  }
}

function mapVideoBoxToCoverViewport(
  video: HTMLVideoElement,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): DetectedQuadBox | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const rect = video.getBoundingClientRect();
  if (!vw || !vh || !rect.width || !rect.height) return null;

  const scale = Math.max(rect.width / vw, rect.height / vh);
  const renderedW = vw * scale;
  const renderedH = vh * scale;
  const offsetX = (rect.width - renderedW) / 2;
  const offsetY = (rect.height - renderedH) / 2;

  const left = minX * scale + offsetX;
  const top = minY * scale + offsetY;
  const width = Math.max(24, (maxX - minX) * scale);
  const height = Math.max(24, (maxY - minY) * scale);

  return {
    leftPct: Math.max(2, Math.min(92, (left / rect.width) * 100)),
    topPct: Math.max(2, Math.min(92, (top / rect.height) * 100)),
    widthPct: Math.max(6, Math.min(90, (width / rect.width) * 100)),
    heightPct: Math.max(6, Math.min(90, (height / rect.height) * 100)),
  };
}

function formatRelativeScanTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return `${Math.floor(diffHr / 24)} ngày trước`;
}

export function QrScannerModal({
  onClose,
  onDetectedSession,
}: {
  onClose: () => void;
  onDetectedSession: (sessionId: string) => void;
}) {
  const {
    currentUser,
    verifiedUsersMap,
    followingIds,
    openUserProfile,
    startDirectConversation,
    toggleFollowUser,
    pushToast,
  } = useAppState();

  const [cameraError, setCameraError] = useState('');
  const [startingCamera, setStartingCamera] = useState(true);
  const [decodingImage, setDecodingImage] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);

  const [showMyQrSheet, setShowMyQrSheet] = useState(false);
  const [showRecentSheet, setShowRecentSheet] = useState(false);
  const [showBankPickerSheet, setShowBankPickerSheet] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const [recentScans, setRecentScans] = useState<RecentQrScanEntry[]>(() => loadRecentQrScans());
  const [detectedResult, setDetectedResult] = useState<ParsedQrResult | null>(null);
  const [detectBox, setDetectBox] = useState<DetectedQuadBox | null>(null);
  const [selectedBankAppId, setSelectedBankAppId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string>('');

  // Tami friend lookup state when scanning a profile QR
  const [resolvedFriend, setResolvedFriend] = useState<UserProfile | null>(null);
  const [resolvingFriend, setResolvingFriend] = useState(false);
  const [friendNotFound, setFriendNotFound] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bankFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastScannedRawRef = useRef<{ raw: string; at: number }>({ raw: '', at: 0 });
  const pausedForOverlayRef = useRef(false);

  pausedForOverlayRef.current = showMyQrSheet || showRecentSheet;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchEnabled(false);
    setTorchSupported(false);
  }, []);

  const resolveFriendProfile = useCallback(
    async (parsed: Extract<ParsedQrResult, { kind: 'tami_profile' }>) => {
      setResolvingFriend(true);
      setResolvedFriend(null);
      setFriendNotFound(false);
      try {
        if (parsed.uid) {
          if (parsed.uid === currentUser.id) {
            setResolvedFriend(currentUser);
            return;
          }
          const prof = await getUserProfile(parsed.uid);
          if (prof) {
            setResolvedFriend(prof);
            return;
          }
        }
        if (parsed.username) {
          const cleanTarget = normalizeUsername(parsed.username, '');
          if (cleanTarget && normalizeUsername(currentUser.username, '') === cleanTarget) {
            setResolvedFriend(currentUser);
            return;
          }
          const list = await searchRegisteredUsers(parsed.username, currentUser.id);
          const exact =
            list.find((u) => normalizeUsername(u.username, '') === cleanTarget) || list[0] || null;
          if (exact) {
            setResolvedFriend(exact);
            return;
          }
        }
        setFriendNotFound(true);
      } catch {
        setFriendNotFound(true);
      } finally {
        setResolvingFriend(false);
      }
    },
    [currentUser]
  );

  const handleDecodedPayload = useCallback(
    (raw: string, box?: DetectedQuadBox | null, fromManualUpload = false): boolean => {
      const clean = String(raw || '').trim();
      if (!clean) return false;

      const now = Date.now();
      if (
        !fromManualUpload &&
        lastScannedRawRef.current.raw === clean &&
        now - lastScannedRawRef.current.at < 2600
      ) {
        if (box) setDetectBox(box);
        return false;
      }

      const parsed = parseUniversalQr(clean);
      lastScannedRawRef.current = { raw: clean, at: now };

      if (box) {
        setDetectBox(box);
      }

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(25);
        } catch {
          // Ignore vibrate errors
        }
      }

      // 1. TamiID QR Login -> immediately hand off to approval modal
      if (parsed.kind === 'tami_login') {
        stopCamera();
        onClose();
        onDetectedSession(parsed.sessionId);
        return true;
      }

      const updatedHistory = saveRecentQrScan(parsed);
      setRecentScans(updatedHistory);
      setDetectedResult(parsed);
      setShowBankPickerSheet(false);

      if (parsed.kind === 'vietqr') {
        setSelectedBankAppId(parsed.bank.bankInfo?.appId || 'vcb');
      } else {
        setSelectedBankAppId('');
      }

      if (parsed.kind === 'tami_profile') {
        void resolveFriendProfile(parsed);
      } else {
        setResolvedFriend(null);
        setFriendNotFound(false);
      }

      return false; // Keep camera live in background like Zalo so user can rescan another QR seamlessly!
    },
    [onClose, onDetectedSession, resolveFriendProfile, stopCamera]
  );

  useEffect(() => {
    let cancelled = false;
    let timerId = 0;

    async function initCamera() {
      stopCamera();
      setStartingCamera(true);
      setCameraError('');
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('NO_CAMERA');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          try {
            const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
              torch?: boolean;
            };
            setTorchSupported(Boolean(caps?.torch));
          } catch {
            setTorchSupported(false);
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStartingCamera(false);

        const DetectorCtor =
          typeof window !== 'undefined' ? (window as any).BarcodeDetector : null;
        const detector = DetectorCtor ? new DetectorCtor({ formats: ['qr_code'] }) : null;

        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          const video = videoRef.current;

          if (!pausedForOverlayRef.current && video.readyState >= 2 && video.videoWidth > 0) {
            try {
              let foundRaw = '';
              let foundBox: DetectedQuadBox | null = null;

              if (detector) {
                const found = await detector.detect(video);
                if (Array.isArray(found) && found[0]?.rawValue) {
                  foundRaw = String(found[0].rawValue);
                  const bb = found[0].boundingBox;
                  if (bb) {
                    foundBox = mapVideoBoxToCoverViewport(
                      video,
                      bb.left,
                      bb.top,
                      bb.right,
                      bb.bottom
                    );
                  }
                }
              }

              if (!foundRaw) {
                const canvas = canvasRef.current || document.createElement('canvas');
                canvasRef.current = canvas;
                const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
                canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
                canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                    inversionAttempts: 'dontInvert',
                  });
                  if (decoded?.data) {
                    foundRaw = decoded.data;
                    const loc = decoded.location;
                    if (loc) {
                      const xs = [
                        loc.topLeftCorner.x,
                        loc.topRightCorner.x,
                        loc.bottomLeftCorner.x,
                        loc.bottomRightCorner.x,
                      ].map((x) => x / scale);
                      const ys = [
                        loc.topLeftCorner.y,
                        loc.topRightCorner.y,
                        loc.bottomLeftCorner.y,
                        loc.bottomRightCorner.y,
                      ].map((y) => y / scale);
                      foundBox = mapVideoBoxToCoverViewport(
                        video,
                        Math.min(...xs),
                        Math.min(...ys),
                        Math.max(...xs),
                        Math.max(...ys)
                      );
                    }
                  }
                }
              }

              if (foundRaw) {
                const closed = handleDecodedPayload(foundRaw, foundBox, false);
                if (closed) return;
              }
            } catch {
              // Continue scanning next frame
            }
          }

          timerId = window.setTimeout(() => void scanFrame(), 220);
        };

        void scanFrame();
      } catch {
        if (!cancelled) {
          setStartingCamera(false);
          setCameraError(
            'Không thể truy cập camera trực tiếp. Hãy cấp quyền Camera hoặc chọn "Ảnh có sẵn" bên dưới.'
          );
        }
      }
    }

    void initCamera();
    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      stopCamera();
    };
  }, [facingMode, handleDecodedPayload, stopCamera]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) {
      pushToast('Thiết bị này không hỗ trợ bật đèn flash từ trình duyệt.', 'info');
      return;
    }
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
    } catch {
      pushToast('Không thể điều khiển đèn flash trên thiết bị này.', 'warning');
    }
  };

  const handleUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDecodingImage(true);
    try {
      const text = await decodeQrImageFile(file);
      if (!text) {
        pushToast('Không nhận diện được mã QR trong ảnh đã chọn.', 'warning');
        return;
      }
      handleDecodedPayload(text, null, true);
    } catch {
      pushToast('Không thể đọc tệp ảnh QR đã chọn.', 'error');
    } finally {
      setDecodingImage(false);
    }
  };

  const handleCopyValue = async (key: string, value: string, toastText: string) => {
    if (!value) return;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    pushToast(toastText, 'success');
    window.setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleClearResult = () => {
    setDetectedResult(null);
    setDetectBox(null);
    setShowBankPickerSheet(false);
    lastScannedRawRef.current = { raw: '', at: 0 };
  };

  const activeBankUrl =
    detectedResult?.kind === 'vietqr'
      ? buildVietQrBankAppLink(detectedResult.bank, selectedBankAppId)
      : '';

  return (
    <div
      className="fixed inset-0 z-[100040] bg-black text-white flex flex-col overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Trình quét mã QR thế hệ mới"
    >
      {/* Fullscreen Live Camera Preview */}
      <video
        ref={videoRef}
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Camera fallback / loading backdrop */}
      {startingCamera && !cameraError && (
        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-3 z-[2]">
          <Loader2 className="w-8 h-8 animate-spin text-[#FB923C]" />
          <p className="text-xs font-semibold text-white/80">Đang khởi động camera quét QR...</p>
        </div>
      )}

      {cameraError && (
        <div className="absolute inset-0 bg-gradient-to-b from-[#0c0a09] via-[#120d0a] to-black flex flex-col items-center justify-center px-6 text-center gap-3 z-[2]">
          <div className="w-16 h-16 rounded-full bg-white/[0.08] border border-white/15 flex items-center justify-center">
            <Camera className="w-7 h-7 text-[#FB923C]" />
          </div>
          <p className="text-sm font-bold text-white">Camera chưa sẵn sàng</p>
          <p className="text-xs text-white/70 max-w-xs leading-relaxed">{cameraError}</p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-1 min-h-[42px] px-5 rounded-full tami-fire-gradient text-xs font-bold text-white inline-flex items-center gap-2 shadow-lg"
          >
            <ImageUp className="w-4 h-4" />
            <span>Chọn ảnh mã QR ngay</span>
          </button>
        </div>
      )}

      {/* Subtle vignette around viewfinder */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75 z-[3]"
      />

      {/* Dynamic Yellow Lock-On Reticle when QR is detected in camera frame */}
      {detectBox && !cameraError && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-[5] transition-all duration-150"
          style={{
            left: `${detectBox.leftPct}%`,
            top: `${detectBox.topPct}%`,
            width: `${detectBox.widthPct}%`,
            height: `${detectBox.heightPct}%`,
          }}
        >
          <span className="absolute top-0 left-0 w-4 h-4 border-t-[3px] border-l-[3px] border-[#FACC15] rounded-tl-md" />
          <span className="absolute top-0 right-0 w-4 h-4 border-t-[3px] border-r-[3px] border-[#FACC15] rounded-tr-md" />
          <span className="absolute bottom-0 left-0 w-4 h-4 border-b-[3px] border-l-[3px] border-[#FACC15] rounded-bl-md" />
          <span className="absolute bottom-0 right-0 w-4 h-4 border-b-[3px] border-r-[3px] border-[#FACC15] rounded-br-md" />
        </div>
      )}

      {/* Top Floating Bar: Close · [Mã QR của tôi] · Torch/More */}
      <header className="relative z-[10] pt-[calc(14px+env(safe-area-inset-top,0px))] px-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Đóng trình quét QR"
          className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-xl border border-white/20 flex items-center justify-center text-white transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setShowMyQrSheet(true);
            setShowRecentSheet(false);
            setShowMoreMenu(false);
          }}
          className="min-h-[42px] px-4 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-xl border border-white/25 inline-flex items-center gap-2 text-xs sm:text-[13px] font-bold text-white shadow-lg transition-all active:scale-95"
        >
          <User className="w-4 h-4 text-[#FACC15] shrink-0" />
          <span>Mã QR của tôi</span>
        </button>

        <div className="relative flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowMoreMenu((v) => !v)}
            aria-label="Tùy chọn máy quét"
            className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-xl border border-white/20 flex items-center justify-center text-white transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {showMoreMenu && (
            <div className="absolute right-0 top-13 w-52 rounded-2xl bg-[#141416]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-30 space-y-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  void handleToggleTorch();
                }}
                className="w-full min-h-[40px] px-3 rounded-xl hover:bg-white/10 flex items-center justify-between text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <Flashlight className="w-4 h-4 text-[#FB923C]" />
                  <span>{torchEnabled ? 'Tắt đèn pin' : 'Bật đèn pin'}</span>
                </span>
                {torchEnabled && <Check className="w-3.5 h-3.5 text-[#FACC15]" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'));
                }}
                className="w-full min-h-[40px] px-3 rounded-xl hover:bg-white/10 flex items-center gap-2 text-white"
              >
                <RefreshCw className="w-4 h-4 text-[#FB923C]" />
                <span>Đổi camera ({facingMode === 'environment' ? 'Trước' : 'Sau'})</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Center Viewfinder Prompt & Corner Frame (hidden when cameraError fallback card is active) */}
      {!cameraError ? (
        <div className="relative z-[6] flex-1 flex flex-col items-center justify-center px-6 pointer-events-none">
          <div className="text-center mb-5 space-y-2">
            <p className="text-sm font-bold text-white drop-shadow">Quét mọi mã QR</p>
            <div className="flex items-center justify-center flex-wrap gap-2 text-[11px] font-bold text-white/90">
              <span className="px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md border border-white/15 inline-flex items-center gap-1">
                <Landmark className="w-3 h-3 text-[#FACC15]" />
                VietQR
              </span>
              <span className="px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md border border-white/15 inline-flex items-center gap-1">
                <Globe className="w-3 h-3 text-[#FB923C]" />
                Website
              </span>
              <span className="px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md border border-white/15 inline-flex items-center gap-1">
                <QrCode className="w-3 h-3 text-[#F87171]" />
                Tami Chat
              </span>
            </div>
          </div>

          {/* Classic Crisp Corner L-Brackets Reticle */}
          <div className="relative w-[248px] h-[248px] sm:w-[276px] sm:h-[276px]">
            <span className="absolute top-0 left-0 w-9 h-9 border-t-[3.5px] border-l-[3.5px] border-white/85 rounded-tl-2xl" />
            <span className="absolute top-0 right-0 w-9 h-9 border-t-[3.5px] border-r-[3.5px] border-white/85 rounded-tr-2xl" />
            <span className="absolute bottom-0 left-0 w-9 h-9 border-b-[3.5px] border-l-[3.5px] border-white/85 rounded-bl-2xl" />
            <span className="absolute bottom-0 right-0 w-9 h-9 border-b-[3.5px] border-r-[3.5px] border-white/85 rounded-br-2xl" />
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleUploadQrImage(e)}
        className="hidden"
      />
      <input
        ref={bankFileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleUploadQrImage(e)}
        className="hidden"
      />

      {/* Bottom Controls OR Floating Result Sheet */}
      {detectedResult ? (
        <div className="relative z-[15] px-3 pb-[calc(14px+env(safe-area-inset-bottom,0px))] max-w-md w-full mx-auto">
          <div className="rounded-[26px] bg-[#141416]/94 backdrop-blur-2xl border border-white/15 shadow-2xl p-4 space-y-3.5 text-white">
            {/* Website Result */}
            {detectedResult.kind === 'url' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-white/[0.08] border border-white/12 flex items-center justify-center shrink-0">
                      <Globe className="w-5 h-5 text-[#FB923C]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-white break-all line-clamp-2 leading-snug">
                        {detectedResult.safeUrl}
                      </p>
                      <p className="text-[11px] font-semibold text-[#9ca3af] truncate mt-0.5">
                        {detectedResult.hostname}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearResult}
                    aria-label="Quét mã khác"
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={detectedResult.safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] px-4 rounded-2xl tami-fire-gradient text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg hover:brightness-110 transition-all"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>Mở link</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyValue(
                        'url',
                        detectedResult.safeUrl,
                        'Đã sao chép liên kết trang web.'
                      )
                    }
                    aria-label="Sao chép liên kết"
                    className="min-h-[44px] min-w-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center"
                  >
                    {copiedKey === 'url' ? (
                      <Check className="w-4 h-4 text-[#FACC15]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </>
            )}

            {/* VietQR / Bank Transfer Result */}
            {detectedResult.kind === 'vietqr' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl tami-fire-gradient flex items-center justify-center shrink-0 shadow-md">
                      <Landmark className="w-5 h-5 text-white" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">
                        {detectedResult.bank.bankInfo?.shortName ||
                          `Ngân hàng BIN ${detectedResult.bank.bankBin}`}
                      </p>
                      <p className="text-xs font-semibold text-[#FACC15] truncate">
                        STK: {detectedResult.bank.accountNumber || 'Không rõ'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearResult}
                    aria-label="Quét mã khác"
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 space-y-1.5 text-xs">
                  {detectedResult.bank.accountName && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9ca3af]">Chủ tài khoản</span>
                      <span className="font-bold text-white truncate">
                        {detectedResult.bank.accountName}
                      </span>
                    </div>
                  )}
                  {detectedResult.bank.amountFormatted && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9ca3af]">Số tiền</span>
                      <span className="font-bold text-[#FB923C]">
                        {detectedResult.bank.amountFormatted}
                      </span>
                    </div>
                  )}
                  {detectedResult.bank.description && (
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[#9ca3af] shrink-0">Nội dung</span>
                      <span className="font-semibold text-white text-right break-words">
                        {detectedResult.bank.description}
                      </span>
                    </div>
                  )}
                </div>

                {/* Primary Bank App Launcher */}
                <div className="flex items-center gap-2">
                  <a
                    href={activeBankUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] px-4 rounded-2xl tami-fire-gradient text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg hover:brightness-110 transition-all"
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>Mở ứng dụng ngân hàng</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyValue(
                        'stk',
                        detectedResult.bank.accountNumber,
                        'Đã sao chép số tài khoản.'
                      )
                    }
                    className="min-h-[44px] px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'stk' ? (
                      <Check className="w-3.5 h-3.5 text-[#FACC15]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>STK</span>
                  </button>
                </div>

                {/* Bank App Selector Pills */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBankPickerSheet((v) => !v)}
                    className="text-[11px] font-bold text-[#FB923C] hover:text-[#FACC15] transition-colors"
                  >
                    {showBankPickerSheet ? 'Ẩn danh sách ngân hàng' : 'Chọn ứng dụng ngân hàng khác ▾'}
                  </button>

                  {showBankPickerSheet && (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {POPULAR_VIETQR_APPS.map((app) => {
                        const active = selectedBankAppId === app.appId;
                        return (
                          <button
                            key={app.appId}
                            type="button"
                            onClick={() => setSelectedBankAppId(app.appId)}
                            className={`min-h-[34px] px-2 rounded-xl text-[11px] font-bold truncate border transition-colors ${
                              active
                                ? 'tami-fire-gradient border-transparent text-white'
                                : 'bg-white/[0.06] border-white/10 text-[#d4d4d8] hover:text-white'
                            }`}
                          >
                            {app.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Tami Chat Friend / Profile Result */}
            {detectedResult.kind === 'tami_profile' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {resolvingFriend ? (
                      <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                        <Loader2 className="w-5 h-5 animate-spin text-[#FB923C]" />
                      </div>
                    ) : (
                      <Avatar
                        src={resolvedFriend?.avatarUrl || ''}
                        name={resolvedFriend?.name || detectedResult.title}
                        size="md"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-bold text-white truncate">
                          {resolvingFriend
                            ? 'Đang tìm tài khoản...'
                            : resolvedFriend?.name || detectedResult.title}
                        </p>
                        {resolvedFriend &&
                          (resolvedFriend.verificationStatus === 'verified' ||
                            verifiedUsersMap[resolvedFriend.id]?.verificationStatus === 'verified') && (
                            <VerifiedGradientBadge
                              type={
                                resolvedFriend.verificationType ||
                                verifiedUsersMap[resolvedFriend.id]?.verificationType ||
                                'personal'
                              }
                              size={14}
                            />
                          )}
                      </div>
                      <p className="text-xs text-[#9ca3af] truncate">
                        {resolvedFriend
                          ? `@${resolvedFriend.username}`
                          : friendNotFound
                            ? 'Không tìm thấy tài khoản trên hệ thống'
                            : detectedResult.subtitle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearResult}
                    aria-label="Quét mã khác"
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {resolvedFriend ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        stopCamera();
                        onClose();
                        openUserProfile(resolvedFriend.id);
                      }}
                      className="flex-1 min-h-[44px] px-3.5 rounded-2xl tami-fire-gradient text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-lg"
                    >
                      <User className="w-4 h-4 shrink-0" />
                      <span>Xem trang cá nhân</span>
                    </button>

                    {resolvedFriend.id !== currentUser.id && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              stopCamera();
                              onClose();
                              await startDirectConversation(resolvedFriend);
                            } catch {
                              pushToast('Không thể mở cuộc trò chuyện.', 'error');
                            }
                          }}
                          className="min-h-[44px] px-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 shrink-0"
                        >
                          <MessageCircle className="w-4 h-4 text-[#FB923C]" />
                          <span>Nhắn tin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleFollowUser(resolvedFriend.id)}
                          aria-label="Theo dõi"
                          className="min-h-[44px] min-w-[44px] px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white shrink-0"
                        >
                          {followingIds.includes(resolvedFriend.id) ? (
                            <UserCheck className="w-4 h-4 text-[#FACC15]" />
                          ) : (
                            <UserPlus className="w-4 h-4 text-[#FB923C]" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  !resolvingFriend && (
                    <a
                      href={detectedResult.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[42px] px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-2"
                    >
                      <ArrowRight className="w-4 h-4 text-[#FB923C]" />
                      <span>Mở liên kết hồ sơ</span>
                    </a>
                  )
                )}
              </>
            )}

            {/* Wi-Fi / Contact / Plain Text Result */}
            {(detectedResult.kind === 'wifi' ||
              detectedResult.kind === 'contact' ||
              detectedResult.kind === 'text') && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-white/[0.08] border border-white/12 flex items-center justify-center shrink-0">
                      {detectedResult.kind === 'wifi' ? (
                        <Wifi className="w-5 h-5 text-[#FACC15]" />
                      ) : (
                        <QrCode className="w-5 h-5 text-[#FB923C]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white break-words">
                        {detectedResult.title}
                      </p>
                      <p className="text-xs text-[#9ca3af] break-all mt-0.5">
                        {detectedResult.subtitle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearResult}
                    aria-label="Quét mã khác"
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {detectedResult.kind === 'contact' && (
                    <a
                      href={detectedResult.actionHref}
                      className="flex-1 min-h-[44px] px-4 rounded-2xl tami-fire-gradient text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>
                        {detectedResult.contactType === 'phone' ? 'Gọi số này' : 'Gửi email'}
                      </span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyValue(
                        'raw',
                        detectedResult.kind === 'wifi'
                          ? detectedResult.wifi.password || detectedResult.wifi.ssid
                          : detectedResult.raw,
                        'Đã sao chép nội dung mã QR.'
                      )
                    }
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-2"
                  >
                    {copiedKey === 'raw' ? (
                      <Check className="w-4 h-4 text-[#FACC15]" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#FB923C]" />
                    )}
                    <span>
                      {detectedResult.kind === 'wifi' ? 'Sao chép mật khẩu Wi-Fi' : 'Sao chép nội dung'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <footer className="relative z-[10] px-6 pb-[calc(22px+env(safe-area-inset-bottom,0px))] pt-3 max-w-md w-full mx-auto">
          <div className="grid grid-cols-3 gap-3 items-start text-center">
            {/* Gallery Pick */}
            <button
              type="button"
              disabled={decodingImage}
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-2 group"
            >
              <span className="w-12 h-12 rounded-2xl bg-white/15 group-hover:bg-white/25 backdrop-blur-xl border border-white/20 flex items-center justify-center transition-all">
                {decodingImage ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#FB923C]" />
                ) : (
                  <ImageUp className="w-5 h-5 text-white" />
                )}
              </span>
              <span className="text-[11px] font-semibold text-white/90">Ảnh có sẵn</span>
            </button>

            {/* Bank Transfer QR Pick */}
            <button
              type="button"
              disabled={decodingImage}
              onClick={() => bankFileInputRef.current?.click()}
              className="flex flex-col items-center gap-2 group"
            >
              <span className="w-12 h-12 rounded-full tami-fire-gradient border border-white/30 shadow-lg shadow-orange-600/35 flex items-center justify-center transition-transform group-active:scale-95">
                <Landmark className="w-5 h-5 text-white" />
              </span>
              <span className="text-[11px] font-bold text-[#FACC15]">QR chuyển khoản</span>
            </button>

            {/* Recent Scanned History */}
            <button
              type="button"
              onClick={() => {
                setShowRecentSheet(true);
                setShowMyQrSheet(false);
              }}
              className="flex flex-col items-center gap-2 group"
            >
              <span className="relative w-12 h-12 rounded-2xl bg-white/15 group-hover:bg-white/25 backdrop-blur-xl border border-white/20 flex items-center justify-center transition-all">
                <Clock className="w-5 h-5 text-white" />
                {recentScans.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full tami-fire-gradient text-[10px] font-bold text-white flex items-center justify-center">
                    {recentScans.length}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-semibold text-white/90">Gần đây</span>
            </button>
          </div>
        </footer>
      )}

      {/* Sheet: Mã QR của tôi (Red - Orange - Gold Glassmorphism Card) */}
      {showMyQrSheet && (
        <div
          className="fixed inset-0 z-[100050] bg-black/85 backdrop-blur-2xl flex items-end sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Mã QR của tôi"
        >
          <div className="w-full max-w-sm rounded-[30px] bg-[#121214] border border-white/15 shadow-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white">Mã QR của tôi</h2>
              <button
                type="button"
                onClick={() => setShowMyQrSheet(false)}
                aria-label="Đóng Mã QR của tôi"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <MyPersonalQrCard
              profile={currentUser}
              verification={
                currentUser.verificationStatus === 'verified'
                  ? {
                      verificationStatus: 'verified',
                      verificationType: currentUser.verificationType || 'personal',
                      businessLegalName: currentUser.businessLegalName,
                    }
                  : verifiedUsersMap[currentUser.id]
              }
              onCopySuccess={() => pushToast('Đã sao chép liên kết trang cá nhân.', 'success')}
            />
          </div>
        </div>
      )}

      {/* Sheet: Lịch sử quét gần đây */}
      {showRecentSheet && (
        <div
          className="fixed inset-0 z-[100050] bg-black/85 backdrop-blur-2xl flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mã QR đã quét gần đây"
        >
          <div className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[#121214] border border-white/15 shadow-2xl p-5 space-y-4 max-h-[78vh] flex flex-col">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white">Quét gần đây</h2>
              <div className="flex items-center gap-2">
                {recentScans.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentQrScans();
                      setRecentScans([]);
                      pushToast('Đã xóa lịch sử quét gần đây.', 'info');
                    }}
                    className="min-h-[34px] px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-bold text-[#9ca3af] hover:text-white inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa tất cả</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowRecentSheet(false)}
                  aria-label="Đóng lịch sử"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {recentScans.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Clock className="w-8 h-8 text-white/30 mx-auto" />
                <p className="text-xs font-semibold text-[#9ca3af]">
                  Chưa có mã QR nào được quét gần đây.
                </p>
              </div>
            ) : (
              <div className="overflow-y-auto divide-y divide-white/[0.08] pr-1">
                {recentScans.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShowRecentSheet(false);
                      handleDecodedPayload(item.raw, null, true);
                    }}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] rounded-xl px-2 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-white/[0.08] flex items-center justify-center shrink-0">
                        {item.kind === 'vietqr' ? (
                          <Landmark className="w-4 h-4 text-[#FACC15]" />
                        ) : item.kind === 'tami_profile' ? (
                          <User className="w-4 h-4 text-[#FB923C]" />
                        ) : item.kind === 'url' ? (
                          <Globe className="w-4 h-4 text-[#FB923C]" />
                        ) : (
                          <QrCode className="w-4 h-4 text-white" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{item.title}</p>
                        <p className="text-[11px] text-[#9ca3af] truncate">{item.subtitle}</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-[#71717a] shrink-0">
                      {formatRelativeScanTime(item.scannedAtMs)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
