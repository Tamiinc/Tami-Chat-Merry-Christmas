import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  Ban,
  BarChart3,
  Bookmark,
  BookOpenText,
  Building2,
  CalendarPlus,
  Clapperboard,
  Copy,
  Eye,
  ImagePlus,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  PenSquare,
  Plus,
  Settings,
  Share2,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  SolidPhoneSvgIcon,
  SolidVideoSvgIcon,
  TAMI_ICON_STROKE,
} from '@/src/components/ui/TamiIcons';
import type { BusinessAdminRole, UserProfile } from '@/src/types/tami';

interface ProfileActionButtonsProps {
  profile: UserProfile;
  isOwner: boolean;
  isBusinessAdmin: boolean;
  adminRole?: BusinessAdminRole | null;
  isViewAs?: boolean;
  isAuthenticated: boolean;
  isFollowing: boolean;
  isBlocked: boolean;
  onOpenDashboard: () => void;
  onCreatePost: () => void;
  onCreateReel: () => void;
  onCreateMediaPost: () => void;
  onCreateJournal: () => void;
  onCreateEvent: () => void;
  onEditProfile: () => void;
  onOpenVerification: () => void;
  onOpenBusinessSettings: () => void;
  onOpenSavedPosts?: () => void;
  onOpenActivityLog?: () => void;
  onToggleViewAs?: () => void;
  onRemoveAvatar?: () => void;
  onRemoveCover?: () => void;
  onNavigateSettings: () => void;
  onNavigateLogin: () => void;
  onLogout: () => void;
  onToggleFollow: () => void;
  onMessage: () => void;
  onVoiceCall: () => void;
  onVideoCall: () => void;
  onShare: () => void;
  onCopyLink: () => void;
  onEditAlias: () => void;
  onToggleBlock: () => void;
  optionsTriggerSignal?: number;
}

export function ProfileActionButtons({
  profile,
  isOwner,
  isBusinessAdmin,
  isViewAs = false,
  isAuthenticated,
  isFollowing,
  isBlocked,
  onOpenDashboard,
  onCreatePost,
  onCreateReel,
  onCreateMediaPost,
  onCreateJournal,
  onCreateEvent,
  onEditProfile,
  onOpenVerification,
  onOpenBusinessSettings,
  onOpenSavedPosts,
  onOpenActivityLog,
  onToggleViewAs,
  onRemoveAvatar,
  onRemoveCover,
  onNavigateSettings,
  onNavigateLogin,
  onLogout,
  onToggleFollow,
  onMessage,
  onVoiceCall,
  onVideoCall,
  onShare,
  onCopyLink,
  onEditAlias,
  onToggleBlock,
  optionsTriggerSignal = 0,
}: ProfileActionButtonsProps) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const canPublish = (isOwner || isBusinessAdmin) && isAuthenticated && !isViewAs;

  useEffect(() => {
    if (optionsTriggerSignal > 0) {
      setMoreMenuOpen(true);
    }
  }, [optionsTriggerSignal]);

  useEffect(() => {
    if (!createMenuOpen && !moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (createMenuOpen && !createMenuRef.current?.contains(target)) {
        setCreateMenuOpen(false);
      }
      if (moreMenuOpen && !moreMenuRef.current?.contains(target)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [createMenuOpen, moreMenuOpen]);

  return (
    <div className="relative w-full">
      {canPublish ? (
        <div className="flex items-center gap-2">
          {/* Primary Fire Gradient CTA: Bảng điều khiển */}
          <button
            type="button"
            onClick={onOpenDashboard}
            className="flex-1 min-h-[40px] px-3 rounded-xl tami-fire-gradient text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(249,115,22,0.28)] hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <BarChart3 strokeWidth={2.2} className="w-4 h-4 shrink-0" />
            <span>Bảng điều khiển</span>
          </button>

          {/* Secondary Dark CTA: + Tạo */}
          <div ref={createMenuRef} className="relative flex-1">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((v) => !v)}
              aria-expanded={createMenuOpen}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <Plus strokeWidth={2.4} className="w-4 h-4 shrink-0" />
              <span>Tạo</span>
            </button>

            {createMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#181818]/98 backdrop-blur-xl border border-white/12 shadow-2xl p-1.5 z-40 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onCreatePost();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <PenSquare strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                  <span>Bài viết mới</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onCreateReel();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <Clapperboard strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F97316]" />
                  <span>Tạo Reels / Video ngắn</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onCreateMediaPost();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <ImagePlus strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FACC15]" />
                  <span>Đăng Ảnh / Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onCreateJournal();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <BookOpenText strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-emerald-400" />
                  <span>Viết nhật ký</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onCreateEvent();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <CalendarPlus strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-sky-400" />
                  <span>Tạo sự kiện mới</span>
                </button>
              </div>
            )}
          </div>

          {/* Icon Edit Button (Pencil) */}
          {isOwner && (
            <button
              type="button"
              onClick={onEditProfile}
              aria-label="Chỉnh sửa trang cá nhân"
              title="Chỉnh sửa trang cá nhân"
              className="w-[44px] h-[40px] rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white flex items-center justify-center shrink-0 active:scale-[0.96] transition-all"
            >
              <Pencil strokeWidth={2} className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : isOwner && !isAuthenticated ? (
        <button
          type="button"
          onClick={onNavigateLogin}
          className="w-full min-h-[40px] px-4 rounded-xl tami-fire-gradient text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(249,115,22,0.28)]"
        >
          <span>Đăng nhập để quản lý hồ sơ</span>
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleFollow}
            disabled={isViewAs}
            className={`flex-1 min-h-[40px] px-3 rounded-xl text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              isFollowing
                ? 'bg-[#181818] border border-white/12 text-white'
                : 'tami-fire-gradient text-white shadow-[0_6px_20px_rgba(249,115,22,0.25)]'
            }`}
          >
            {isFollowing ? (
              <>
                <UserCheck strokeWidth={2.1} className="w-4 h-4 shrink-0" />
                <span>Đang theo dõi</span>
              </>
            ) : (
              <>
                <UserPlus strokeWidth={2.1} className="w-4 h-4 shrink-0" />
                <span>Theo dõi</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onMessage}
            disabled={isViewAs}
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <MessageCircle strokeWidth={2.1} className="w-4 h-4 text-[#FB923C] shrink-0" />
            <span>Nhắn tin</span>
          </button>

          {!isViewAs && (
            <>
              <button
                type="button"
                onClick={onVoiceCall}
                aria-label="Gọi thoại"
                title="Gọi thoại"
                className="w-[40px] h-[40px] rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white flex items-center justify-center shrink-0"
              >
                <SolidPhoneSvgIcon size={16} className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onVideoCall}
                aria-label="Gọi video"
                title="Gọi video"
                className="w-[40px] h-[40px] rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white flex items-center justify-center shrink-0"
              >
                <SolidVideoSvgIcon size={17} className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            aria-label="Tùy chọn hồ sơ"
            className="w-[40px] h-[40px] rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white flex items-center justify-center shrink-0"
          >
            <MoreHorizontal strokeWidth={2} className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Contextual More Menu (triggered by Cover '...' button or Visitor '...') */}
      <div ref={moreMenuRef} className="relative">
        {moreMenuOpen && (
          <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#181818]/98 backdrop-blur-xl border border-white/12 shadow-2xl p-1.5 z-50 space-y-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                onShare();
              }}
              className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
            >
              <Share2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
              <span>Chia sẻ trang cá nhân</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                onCopyLink();
              }}
              className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
            >
              <Copy strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
              <span>Sao chép liên kết hồ sơ</span>
            </button>

            {isOwner && isAuthenticated && (
              <>
                {onToggleViewAs && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onToggleViewAs();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Eye strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                    <span>{isViewAs ? 'Thoát chế độ xem khách' : 'Xem dưới góc nhìn người khác'}</span>
                  </button>
                )}

                {onOpenActivityLog && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenActivityLog();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Activity strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F59E0B]" />
                    <span>Nhật ký hoạt động</span>
                  </button>
                )}

                {onOpenSavedPosts && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenSavedPosts();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Bookmark strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                    <span>Bài viết đã lưu</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenVerification();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <BadgeCheck strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-amber-400" />
                  <span>Xác minh tài khoản</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenBusinessSettings();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <Building2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-sky-400" />
                  <span>
                    {profile.accountKind === 'business'
                      ? 'Quản lý trang doanh nghiệp'
                      : 'Chuyển sang trang doanh nghiệp'}
                  </span>
                </button>

                {profile.avatarUrl && onRemoveAvatar && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onRemoveAvatar();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-red-500/10 text-red-400 flex items-center gap-2.5 font-semibold text-left"
                  >
                    <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                    <span>Gỡ ảnh đại diện</span>
                  </button>
                )}

                {profile.coverUrl && onRemoveCover && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onRemoveCover();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-red-500/10 text-red-400 flex items-center gap-2.5 font-semibold text-left"
                  >
                    <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                    <span>Gỡ ảnh bìa</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onNavigateSettings();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <Settings strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                  <span>Cài đặt tài khoản</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-red-500/10 text-red-400 flex items-center gap-2.5 font-semibold text-left border-t border-white/10 mt-1 pt-2.5"
                >
                  <LogOut strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                  <span>Đăng xuất</span>
                </button>
              </>
            )}

            {!isOwner && isAuthenticated && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onEditAlias();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                >
                  <Pencil strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                  <span>Đặt tên gợi nhớ riêng</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onToggleBlock();
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 font-semibold text-left ${
                    isBlocked
                      ? 'text-emerald-400 hover:bg-emerald-500/10'
                      : 'text-red-400 hover:bg-red-500/10'
                  }`}
                >
                  <Ban strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                  <span>{isBlocked ? 'Bỏ chặn tài khoản này' : 'Chặn tài khoản này'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
