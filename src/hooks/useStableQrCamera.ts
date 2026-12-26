import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import jsQR from 'jsqr';

export interface DetectedQuadBox {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export function mapVideoBoxToCoverViewport(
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

export async function decodeQrImageFileRobust(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    // White backdrop guarantees crisp contrast for transparent PNG/SVG QR files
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

interface UseStableQrCameraOptions {
  active: boolean;
  facingMode?: 'environment' | 'user';
  paused?: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onDecode: (raw: string, box: DetectedQuadBox | null) => boolean | void;
  onError?: (message: string) => void;
}

function getCameraErrorMessage(err: unknown): string {
  const name = typeof err === 'object' && err && 'name' in err ? String((err as any).name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Trình duyệt chưa được cấp quyền Camera. Hãy cho phép quyền Camera trong thanh địa chỉ rồi bấm "Thử lại camera", hoặc chọn "Ảnh có sẵn".';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Không tìm thấy thiết bị camera khả dụng. Bạn có thể chọn "Ảnh có sẵn" bên dưới để quét mã QR.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera đang được sử dụng bởi ứng dụng khác hoặc bị gián đoạn. Hãy đóng ứng dụng khác rồi bấm "Thử lại camera".';
  }
  return 'Không thể truy cập camera trực tiếp. Hãy cấp quyền Camera hoặc chọn ảnh mã QR có sẵn.';
}

async function acquireCameraStream(facingMode: 'environment' | 'user'): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const err = new Error('NO_CAMERA');
    err.name = 'NotFoundError';
    throw err;
  }

  const attempts: MediaTrackConstraints[] = [
    {
      facingMode: { ideal: facingMode },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 60 },
    },
    {
      facingMode,
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    {
      facingMode,
    },
  ];

  let lastError: unknown = null;
  for (const videoConstraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (err: any) {
      lastError = err;
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        throw err;
      }
    }
  }

  // Final fallback for single-webcam laptops/desktops that reject facingMode constraints
  try {
    return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  } catch (err) {
    throw err || lastError;
  }
}

export function useStableQrCamera({
  active,
  facingMode = 'environment',
  paused = false,
  videoRef,
  onDecode,
  onError,
}: UseStableQrCameraOptions) {
  const [startingCamera, setStartingCamera] = useState(active);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onDecodeRef = useRef(onDecode);
  const onErrorRef = useRef(onError);
  const pausedRef = useRef(paused);

  onDecodeRef.current = onDecode;
  onErrorRef.current = onError;
  pausedRef.current = paused;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // Ignore track cleanup errors
        }
      });
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.srcObject = null;
      } catch {
        // Ignore video detach errors
      }
    }
    setTorchEnabled(false);
    setTorchSupported(false);
  }, [videoRef]);

  const retryCamera = useCallback(() => {
    setCameraError('');
    setStartingCamera(true);
    setRetryNonce((n) => n + 1);
  }, []);

  const toggleTorch = useCallback(async (): Promise<{ ok: boolean; enabled: boolean; reason?: string }> => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) {
      return {
        ok: false,
        enabled: false,
        reason: 'Thiết bị này không hỗ trợ bật đèn flash từ trình duyệt.',
      };
    }
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
      return { ok: true, enabled: next };
    } catch {
      return {
        ok: false,
        enabled: torchEnabled,
        reason: 'Không thể điều khiển đèn flash trên thiết bị này.',
      };
    }
  }, [torchEnabled, torchSupported]);

  useEffect(() => {
    if (!active) {
      stopCamera();
      setStartingCamera(false);
      setCameraError('');
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let scanInFlight = false;
    let lastScanAt = 0;
    let frameIndex = 0;
    let detectorBroken = false;
    let activeTrack: MediaStreamTrack | null = null;

    const DetectorCtor =
      typeof window !== 'undefined' && 'BarcodeDetector' in window
        ? (window as any).BarcodeDetector
        : null;
    let detector: any = null;
    if (DetectorCtor) {
      try {
        detector = new DetectorCtor({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    const handleTrackEnded = () => {
      if (cancelled) return;
      const msg = 'Kết nối camera vừa bị gián đoạn. Bấm "Thử lại camera" để mở lại.';
      setStartingCamera(false);
      setCameraError(msg);
      onErrorRef.current?.(msg);
    };

    async function waitForReadyVideo(video: HTMLVideoElement): Promise<void> {
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.setAttribute('playsinline', 'true');

      if (video.readyState < 1) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            video.removeEventListener('loadedmetadata', finish);
            video.removeEventListener('loadeddata', finish);
            resolve();
          };
          video.addEventListener('loadedmetadata', finish, { once: true });
          video.addEventListener('loadeddata', finish, { once: true });
          window.setTimeout(finish, 1800);
        });
      }

      if (cancelled) return;

      try {
        await video.play();
      } catch (err: any) {
        if (err?.name !== 'AbortError' && !cancelled) {
          // Retry muted play once for iOS/Safari autoplay quirks
          video.muted = true;
          await video.play().catch(() => {});
        }
      }

      if (cancelled) return;

      // Ensure first actual video frame is painted before removing loader (zero black flash)
      if (video.videoWidth === 0 || video.readyState < 2) {
        await new Promise<void>((resolve) => {
          let checks = 0;
          const checkFrame = () => {
            if (cancelled || checks > 24 || (video.videoWidth > 0 && video.readyState >= 2)) {
              resolve();
              return;
            }
            checks += 1;
            window.setTimeout(checkFrame, 50);
          };
          checkFrame();
        });
      }
    }

    async function startCameraLoop() {
      stopCamera();
      setStartingCamera(true);
      setCameraError('');

      // Brief yield lets mobile hardware camera fully release before reopening (prevents flicker/lock)
      await new Promise((r) => window.setTimeout(r, 40));
      if (cancelled) return;

      try {
        const stream = await acquireCameraStream(facingMode);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0] ?? null;
        activeTrack = videoTrack;
        if (videoTrack) {
          videoTrack.addEventListener('ended', handleTrackEnded);
          if (typeof videoTrack.getCapabilities === 'function') {
            try {
              const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
                torch?: boolean;
                focusMode?: string[];
                exposureMode?: string[];
                whiteBalanceMode?: string[];
              };
              setTorchSupported(Boolean(caps?.torch));

              const advancedConstraints: Record<string, string>[] = [];
              if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
                advancedConstraints.push({ focusMode: 'continuous' });
              }
              if (Array.isArray(caps?.exposureMode) && caps.exposureMode.includes('continuous')) {
                advancedConstraints.push({ exposureMode: 'continuous' });
              }
              if (
                Array.isArray(caps?.whiteBalanceMode) &&
                caps.whiteBalanceMode.includes('continuous')
              ) {
                advancedConstraints.push({ whiteBalanceMode: 'continuous' });
              }
              if (advancedConstraints.length > 0) {
                void videoTrack
                  .applyConstraints({
                    advanced: advancedConstraints as unknown as MediaTrackConstraintSet[],
                  })
                  .catch(() => {});
              }
            } catch {
              setTorchSupported(false);
            }
          }
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await waitForReadyVideo(video);
        }

        if (cancelled) return;
        setStartingCamera(false);

        const scanTick = (now: number) => {
          if (cancelled) return;
          rafId = window.requestAnimationFrame(scanTick);

          if (
            scanInFlight ||
            pausedRef.current ||
            document.visibilityState === 'hidden' ||
            now - lastScanAt < 130
          ) {
            return;
          }

          const currentVideo = videoRef.current;
          if (!currentVideo || currentVideo.readyState < 2 || currentVideo.videoWidth <= 0) {
            return;
          }

          lastScanAt = now;
          scanInFlight = true;
          frameIndex += 1;
          const tickIndex = frameIndex;

          void (async () => {
            try {
              let foundRaw = '';
              let foundBox: DetectedQuadBox | null = null;

              if (detector && !detectorBroken) {
                try {
                  const found = await detector.detect(currentVideo);
                  if (Array.isArray(found) && found[0]?.rawValue) {
                    foundRaw = String(found[0].rawValue);
                    const bb = found[0].boundingBox;
                    if (bb) {
                      foundBox = mapVideoBoxToCoverViewport(
                        currentVideo,
                        bb.left,
                        bb.top,
                        bb.right,
                        bb.bottom
                      );
                    }
                  }
                } catch {
                  detectorBroken = true;
                }
              }

              if (!foundRaw) {
                const vw = currentVideo.videoWidth;
                const vh = currentVideo.videoHeight;
                const useCenterCrop = tickIndex % 2 === 0;

                let sx = 0;
                let sy = 0;
                let sw = vw;
                let sh = vh;
                let targetMaxDim = 640;

                if (useCenterCrop) {
                  const cropSize = Math.round(Math.min(vw, vh) * 0.64);
                  sx = Math.max(0, Math.round((vw - cropSize) / 2));
                  sy = Math.max(0, Math.round((vh - cropSize) / 2));
                  sw = Math.max(1, cropSize);
                  sh = Math.max(1, cropSize);
                  targetMaxDim = 520;
                }

                const scale = Math.min(1, targetMaxDim / Math.max(sw, sh));
                const cw = Math.max(1, Math.round(sw * scale));
                const ch = Math.max(1, Math.round(sh * scale));

                const canvas = canvasRef.current || document.createElement('canvas');
                canvasRef.current = canvas;
                if (canvas.width !== cw) canvas.width = cw;
                if (canvas.height !== ch) canvas.height = ch;

                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(currentVideo, sx, sy, sw, sh, 0, 0, cw, ch);
                  const imgData = ctx.getImageData(0, 0, cw, ch);
                  const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                    inversionAttempts: tickIndex % 4 === 0 ? 'attemptBoth' : 'dontInvert',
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
                      ].map((x) => sx + x / scale);
                      const ys = [
                        loc.topLeftCorner.y,
                        loc.topRightCorner.y,
                        loc.bottomLeftCorner.y,
                        loc.bottomRightCorner.y,
                      ].map((y) => sy + y / scale);
                      foundBox = mapVideoBoxToCoverViewport(
                        currentVideo,
                        Math.min(...xs),
                        Math.min(...ys),
                        Math.max(...xs),
                        Math.max(...ys)
                      );
                    }
                  }
                }
              }

              if (!cancelled && foundRaw) {
                const shouldStop = onDecodeRef.current(foundRaw, foundBox);
                if (shouldStop) {
                  cancelled = true;
                  if (rafId) window.cancelAnimationFrame(rafId);
                  stopCamera();
                }
              }
            } catch {
              // Ignore per-frame transient canvas/video read error
            } finally {
              scanInFlight = false;
            }
          })();
        };

        rafId = window.requestAnimationFrame(scanTick);
      } catch (err) {
        if (!cancelled) {
          const msg = getCameraErrorMessage(err);
          setStartingCamera(false);
          setCameraError(msg);
          onErrorRef.current?.(msg);
        }
      }
    }

    void startCameraLoop();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (activeTrack) {
        activeTrack.removeEventListener('ended', handleTrackEnded);
      }
      stopCamera();
    };
  }, [active, facingMode, retryNonce, stopCamera, videoRef]);

  return {
    startingCamera,
    cameraError,
    torchSupported,
    torchEnabled,
    toggleTorch,
    retryCamera,
    stopCamera,
  };
}
