import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  ImagePlus,
  Music2,
  Pause,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { GradientButton } from '@/src/components/ui/GradientButton';
import { auth } from '@/src/lib/firebase/config';
import {
  startCloudinaryMediaUpload,
  uploadImageToCloudinary,
  isSupportedCloudinaryImageFile,
} from '@/src/lib/firebase/mediaService';
import {
  deleteStorageObjectByPath,
  resolveSafeMimeType,
  startResumablePathUpload,
} from '@/src/lib/firebase/storageService';
import type { ProfileMusicStatus } from '@/src/types/tami';

interface ProfileMusicModalProps {
  open: boolean;
  onClose: () => void;
  currentMusic?: ProfileMusicStatus | null;
  onSave: (musicStatus: ProfileMusicStatus | null) => Promise<void>;
}

const SUGGESTED_TRACKS: Array<{ title: string; artist: string }> = [
  { title: 'Nơi Này Có Anh', artist: 'Sơn Tùng M-TP' },
  { title: 'Sau Tất Cả', artist: 'ERIK' },
  { title: 'Ánh Nắng Của Anh', artist: 'Đức Phúc' },
  { title: 'Có Hẹn Với Thanh Xuân', artist: 'MONSTAR' },
  { title: 'Một Nhà', artist: 'Da LAB' },
];

const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|flac)$/i;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_COVER_BYTES = 20 * 1024 * 1024; // 20 MB

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function readAudioDurationSec(file: File): Promise<number | undefined> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return Promise.resolve(undefined);
  }
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    let settled = false;
    const finish = (dur?: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(dur);
    };
    const timer = window.setTimeout(() => finish(undefined), 3500);
    audio.onloadedmetadata = () => {
      const d = Number(audio.duration);
      finish(Number.isFinite(d) && d > 0 ? Math.round(d) : undefined);
    };
    audio.onerror = () => finish(undefined);
    audio.src = objectUrl;
  });
}

export function ProfileMusicModal({
  open,
  onClose,
  currentMusic,
  onSave,
}: ProfileMusicModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioStoragePath, setAudioStoragePath] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverStoragePath, setCoverStoragePath] = useState('');
  const [durationSec, setDurationSec] = useState<number | undefined>(undefined);

  const [uploadingAudioPct, setUploadingAudioPct] = useState<number | null>(null);
  const [uploadingCoverPct, setUploadingCoverPct] = useState<number | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const tempUploadedPathsRef = useRef<string[]>([]);

  useEffect(() => {
    if (!open) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      }
      setPreviewPlaying(false);
      return;
    }
    setTitle(currentMusic?.title || '');
    setArtist(currentMusic?.artist || '');
    setAudioUrl(currentMusic?.audioUrl || '');
    setAudioStoragePath(currentMusic?.audioStoragePath || '');
    setCoverUrl(currentMusic?.coverUrl || '');
    setCoverStoragePath(currentMusic?.coverStoragePath || '');
    setDurationSec(currentMusic?.durationSec);
    setUploadingAudioPct(null);
    setUploadingCoverPct(null);
    setPreviewPlaying(false);
    setErrorMsg('');
    tempUploadedPathsRef.current = [];
  }, [open, currentMusic]);

  const cleanupUnsavedUploads = () => {
    const paths = tempUploadedPathsRef.current;
    tempUploadedPathsRef.current = [];
    paths.forEach((p) => {
      if (
        p &&
        p !== currentMusic?.audioStoragePath &&
        p !== currentMusic?.coverStoragePath
      ) {
        void deleteStorageObjectByPath(p);
      }
    });
  };

  const handleCancelClose = () => {
    if (saving || uploadingAudioPct !== null || uploadingCoverPct !== null) return;
    cleanupUnsavedUploads();
    onClose();
  };

  const handleAudioSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const resolvedMime = resolveSafeMimeType(file);
    const isAudio =
      resolvedMime.startsWith('audio/') || AUDIO_EXT_RE.test(file.name);
    if (!isAudio) {
      setErrorMsg('Vui lòng chọn tệp nhạc hợp lệ (MP3, M4A, WAV, OGG, AAC hoặc FLAC).');
      return;
    }
    if (file.size <= 0) {
      setErrorMsg('Tệp nhạc bị rỗng.');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setErrorMsg('Tệp nhạc vượt quá giới hạn tối đa 50 MB.');
      return;
    }

    await auth.authStateReady();
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setErrorMsg('Vui lòng đăng nhập tài khoản thật để tải bài nhạc lên.');
      return;
    }

    setErrorMsg('');
    setUploadingAudioPct(2);
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPreviewPlaying(false);

    try {
      const measuredDuration = await readAudioDurationSec(file);
      let uploadedUrl = '';
      let uploadedPath = '';

      try {
        const res = await startCloudinaryMediaUpload({
          file,
          fileName: file.name,
          mimeType: resolvedMime,
          targetType: 'post',
          onProgress: (pct) => setUploadingAudioPct(pct),
        }).promise;
        uploadedUrl = res.secure_url;
        uploadedPath = res.storagePath;
        if (!measuredDuration && res.duration) {
          setDurationSec(Math.round(res.duration));
        }
      } catch {
        // Fallback to Firebase Storage if Cloudinary is unavailable
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
        const path = `profile_media/${uid}/music_${Date.now()}_${safeName}`;
        uploadedUrl = await startResumablePathUpload({
          storagePath: path,
          file,
          contentType: resolvedMime,
          onProgress: (pct) => setUploadingAudioPct(pct),
        }).promise;
        uploadedPath = path;
      }

      if (uploadedPath) {
        tempUploadedPathsRef.current.push(uploadedPath);
      }
      setAudioUrl(uploadedUrl);
      setAudioStoragePath(uploadedPath);
      if (measuredDuration) {
        setDurationSec(measuredDuration);
      }
      if (!title.trim()) {
        const inferredTitle = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 100);
        if (inferredTitle) setTitle(inferredTitle);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải bài nhạc lên. Vui lòng thử lại.');
    } finally {
      setUploadingAudioPct(null);
    }
  };

  const handleCoverSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isSupportedCloudinaryImageFile(file)) {
      setErrorMsg('Ảnh nền bài nhạc chỉ hỗ trợ JPG, JPEG, PNG hoặc WebP.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_COVER_BYTES) {
      setErrorMsg('Ảnh nền bài nhạc phải lớn hơn 0 B và không vượt quá 20 MB.');
      return;
    }

    await auth.authStateReady();
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setErrorMsg('Vui lòng đăng nhập tài khoản thật để tải ảnh nền lên.');
      return;
    }

    setErrorMsg('');
    setUploadingCoverPct(2);

    try {
      let uploadedUrl = '';
      let uploadedPath = '';

      try {
        const res = await uploadImageToCloudinary({
          file,
          fileName: file.name,
          targetType: 'cover',
          onProgress: (pct) => setUploadingCoverPct(pct),
        });
        uploadedUrl = res.secure_url;
        uploadedPath = res.storagePath;
      } catch {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
        const path = `profile_media/${uid}/music_cover_${Date.now()}_${safeName}`;
        uploadedUrl = await startResumablePathUpload({
          storagePath: path,
          file,
          contentType: resolveSafeMimeType(file),
          onProgress: (pct) => setUploadingCoverPct(pct),
        }).promise;
        uploadedPath = path;
      }

      if (uploadedPath) {
        tempUploadedPathsRef.current.push(uploadedPath);
      }
      setCoverUrl(uploadedUrl);
      setCoverStoragePath(uploadedPath);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải ảnh nền lên. Vui lòng thử lại.');
    } finally {
      setUploadingCoverPct(null);
    }
  };

  const togglePreviewPlay = () => {
    const el = previewAudioRef.current;
    if (!el || !audioUrl) return;
    if (previewPlaying) {
      el.pause();
      setPreviewPlaying(false);
    } else {
      void el
        .play()
        .then(() => setPreviewPlaying(true))
        .catch(() => setPreviewPlaying(false));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingAudioPct !== null || uploadingCoverPct !== null) {
      setErrorMsg('Vui lòng chờ quá trình tải tệp hoàn tất.');
      return;
    }
    const cleanTitle = title.trim().slice(0, 100);
    if (!cleanTitle) {
      setErrorMsg('Vui lòng nhập tên bài hát hoặc tải bài nhạc lên.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const nextStatus: ProfileMusicStatus = {
        title: cleanTitle,
        ...(artist.trim() ? { artist: artist.trim().slice(0, 80) } : {}),
        ...(audioUrl ? { audioUrl } : {}),
        ...(audioStoragePath ? { audioStoragePath } : {}),
        ...(coverUrl ? { coverUrl } : {}),
        ...(coverStoragePath ? { coverStoragePath } : {}),
        ...(durationSec ? { durationSec } : {}),
        updatedAtMs: Date.now(),
      };

      await onSave(nextStatus);

      // Clean up replaced old assets & unused temporary uploads
      if (
        currentMusic?.audioStoragePath &&
        currentMusic.audioStoragePath !== audioStoragePath
      ) {
        void deleteStorageObjectByPath(currentMusic.audioStoragePath);
      }
      if (
        currentMusic?.coverStoragePath &&
        currentMusic.coverStoragePath !== coverStoragePath
      ) {
        void deleteStorageObjectByPath(currentMusic.coverStoragePath);
      }
      tempUploadedPathsRef.current.forEach((p) => {
        if (p !== audioStoragePath && p !== coverStoragePath) {
          void deleteStorageObjectByPath(p);
        }
      });
      tempUploadedPathsRef.current = [];

      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể cập nhật bài hát trạng thái.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      await onSave(null);
      if (currentMusic?.audioStoragePath) {
        void deleteStorageObjectByPath(currentMusic.audioStoragePath);
      }
      if (currentMusic?.coverStoragePath) {
        void deleteStorageObjectByPath(currentMusic.coverStoragePath);
      }
      cleanupUnsavedUploads();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể gỡ bài hát.');
    } finally {
      setSaving(false);
    }
  };

  const isBusy = saving || uploadingAudioPct !== null || uploadingCoverPct !== null;

  return (
    <Modal
      open={open}
      onClose={handleCancelClose}
      title="Bài hát trang cá nhân"
      maxWidthClass="max-w-md"
      darkSurface
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs max-h-[78vh] overflow-y-auto pr-1">
        {/* Live Preview Card with Song Cover Image */}
        <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#121212] min-h-[82px] flex items-center">
          {coverUrl && (
            <>
              <img
                src={coverUrl}
                alt={title.trim() || 'Ảnh nền bài nhạc'}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/65 to-black/50" />
            </>
          )}
          <div className="relative z-10 w-full p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-full tami-fire-gradient flex items-center justify-center text-white shrink-0 shadow-md ${
                  previewPlaying ? 'animate-spin [animation-duration:6s]' : ''
                }`}
              >
                <Disc3 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {title.trim() ? title.trim() : 'Thêm bài hát yêu thích...'}
                </p>
                <p className="text-[11px] text-white/75 truncate">
                  {artist.trim()
                    ? artist.trim()
                    : audioUrl
                      ? 'Sẽ tự phát khi vào trang cá nhân'
                      : 'Tải nhạc lên & chọn ảnh nền hiển thị'}
                  {durationSec ? ` · ${formatDuration(durationSec)}` : ''}
                </p>
              </div>
            </div>

            {audioUrl && (
              <button
                type="button"
                onClick={togglePreviewPlay}
                aria-label={previewPlaying ? 'Tạm dừng nghe thử' : 'Nghe thử bài hát'}
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                {previewPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
            )}
          </div>
        </div>

        {audioUrl && (
          <audio
            ref={previewAudioRef}
            src={audioUrl}
            onEnded={() => setPreviewPlaying(false)}
            className="hidden"
          />
        )}

        {/* Hidden File Inputs */}
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac"
          className="hidden"
          onChange={(e) => void handleAudioSelected(e)}
        />
        <input
          ref={coverInputRef}
          type="file"
          accept="image/jpeg,image/jpg,image/png,image/webp"
          className="hidden"
          onChange={(e) => void handleCoverSelected(e)}
        />

        {/* Upload Audio + Cover Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[#121212] border border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#e4e4e7]">Tệp âm thanh</span>
              {audioUrl && uploadingAudioPct === null && (
                <button
                  type="button"
                  onClick={() => {
                    if (previewAudioRef.current) previewAudioRef.current.pause();
                    setPreviewPlaying(false);
                    setAudioUrl('');
                    setAudioStoragePath('');
                    setDurationSec(undefined);
                  }}
                  aria-label="Gỡ tệp nhạc"
                  className="text-[11px] text-red-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />
                  <span>Gỡ</span>
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => audioInputRef.current?.click()}
              className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <Upload className="w-4 h-4 text-[#FB923C] shrink-0" />
              <span className="truncate">
                {uploadingAudioPct !== null
                  ? `Đang tải ${uploadingAudioPct}%`
                  : audioUrl
                    ? 'Đổi bài nhạc khác'
                    : 'Tải bài nhạc lên'}
              </span>
            </button>
            <p className="text-[10.5px] text-[#9ca3af]">
              MP3, M4A, WAV, OGG, FLAC · Tối đa 50 MB
            </p>
          </div>

          <div className="rounded-2xl bg-[#121212] border border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#e4e4e7]">Ảnh nền bài nhạc</span>
              {coverUrl && uploadingCoverPct === null && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverUrl('');
                    setCoverStoragePath('');
                  }}
                  aria-label="Gỡ ảnh nền bài nhạc"
                  className="text-[11px] text-red-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />
                  <span>Gỡ</span>
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => coverInputRef.current?.click()}
              className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <ImagePlus className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span className="truncate">
                {uploadingCoverPct !== null
                  ? `Đang tải ${uploadingCoverPct}%`
                  : coverUrl
                    ? 'Đổi ảnh nền'
                    : 'Thêm ảnh nền'}
              </span>
            </button>
            <p className="text-[10.5px] text-[#9ca3af]">
              JPG, PNG, WebP · Hiển thị sau trình phát
            </p>
          </div>
        </div>

        {/* Title & Artist Inputs */}
        <div className="space-y-1.5">
          <label className="block font-bold text-[#d4d4d8]">Tên bài hát *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="Ví dụ: Nơi Này Có Anh..."
            className="w-full min-h-[40px] px-3 rounded-xl bg-[#121212] border border-white/10 text-sm text-white placeholder:text-[#71717a] focus:outline-none focus:ring-2 focus:ring-[#F97316]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block font-bold text-[#d4d4d8]">Ca sĩ / Nghệ sĩ (tùy chọn)</label>
          <input
            type="text"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            maxLength={80}
            placeholder="Ví dụ: Sơn Tùng M-TP"
            className="w-full min-h-[40px] px-3 rounded-xl bg-[#121212] border border-white/10 text-sm text-white placeholder:text-[#71717a] focus:outline-none focus:ring-2 focus:ring-[#F97316]"
          />
        </div>

        <div className="space-y-2">
          <p className="font-bold text-[#9ca3af]">Gợi ý tên nhanh</p>
          <div className="space-y-1.5">
            {SUGGESTED_TRACKS.map((track) => (
              <button
                key={track.title}
                type="button"
                onClick={() => {
                  setTitle(track.title);
                  setArtist(track.artist);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#121212] hover:bg-white/[0.06] border border-white/[0.06] flex items-center justify-between gap-2 text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Music2 className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                  <span className="font-bold text-white truncate">{track.title}</span>
                </span>
                <span className="text-[11px] text-[#9ca3af] truncate shrink-0">
                  {track.artist}
                </span>
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <p className="text-xs font-semibold text-red-400" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.08]">
          {currentMusic?.title ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleClear()}
              className="min-h-[38px] px-3 rounded-xl bg-red-500/10 text-red-400 font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Gỡ bài hát</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleCancelClose}
              className="min-h-[38px] px-4 rounded-xl bg-white/[0.06] font-bold text-[#d4d4d8] disabled:opacity-50"
            >
              Hủy
            </button>
            <GradientButton type="submit" size="sm" disabled={isBusy}>
              {saving ? 'Đang lưu...' : 'Lưu bài hát'}
            </GradientButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
