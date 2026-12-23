import React, { useEffect, useState } from 'react';
import { Disc3, Music2, Trash2 } from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { GradientButton } from '@/src/components/ui/GradientButton';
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

export function ProfileMusicModal({
  open,
  onClose,
  currentMusic,
  onSave,
}: ProfileMusicModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(currentMusic?.title || '');
    setArtist(currentMusic?.artist || '');
    setErrorMsg('');
  }, [open, currentMusic]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim().slice(0, 100);
    if (!cleanTitle) {
      setErrorMsg('Vui lòng nhập tên bài hát hoặc chọn một bài hát gợi ý.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onSave({
        title: cleanTitle,
        artist: artist.trim().slice(0, 80) || undefined,
        updatedAtMs: Date.now(),
      });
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
      await onSave(null);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể gỡ bài hát.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="Trạng thái âm nhạc"
      maxWidthClass="max-w-md"
      darkSurface
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] flex items-center gap-3">
          <div className="w-10 h-10 rounded-full tami-fire-gradient flex items-center justify-center text-white shrink-0 shadow-md">
            <Disc3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              {title.trim() ? title.trim() : 'thêm bài hát...'}
            </p>
            <p className="text-[11px] text-[#9ca3af] truncate">
              {artist.trim() ? artist.trim() : 'Hiển thị trên bong bóng phía trên ảnh đại diện'}
            </p>
          </div>
        </div>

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
          <p className="font-bold text-[#9ca3af]">Gợi ý nhanh</p>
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
              disabled={saving}
              onClick={() => void handleClear()}
              className="min-h-[38px] px-3 rounded-xl bg-red-500/10 text-red-400 font-bold inline-flex items-center gap-1.5"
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
              disabled={saving}
              onClick={onClose}
              className="min-h-[38px] px-4 rounded-xl bg-white/[0.06] font-bold text-[#d4d4d8]"
            >
              Hủy
            </button>
            <GradientButton type="submit" size="sm" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu bài hát'}
            </GradientButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
