import React, { useState } from 'react';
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
  Music2,
  Pencil,
  PenSquare,
  Plus,
  Settings,
  Share2,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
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
  onOpenMusicEditor?: () => void;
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
  onOpenMusicEditor,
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
}: ProfileActionButtonsProps) {
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  const canPublish = (isOwner || isBusinessAdmin) && isAuthenticated && !isViewAs;

  return (
    <div className="w-full space-y-2.5">
      {canPublish ? (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="min-h-[44px] px-3 rounded-xl tami-fire-gradient text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(249,115,22,0.25)] hover:brightness-110 active:scale-[0.98] transition-all"
            >
              <BarChart3 strokeWidth={2.2} className="w-4 h-4 shrink-0" />
              <span className="truncate">Bảng điều khiển</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateSheetOpen(true)}
              className="min-h-[44px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              <Plus strokeWidth={2.4} className="w-4 h-4 shrink-0" />
              <span>Tạo</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {isOwner && (
              <button
                type="button"
                onClick={onEditProfile}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
              >
                <Pencil strokeWidth={2} className="w-4 h-4 text-[#FB923C] shrink-0" />
                <span className="truncate">Chỉnh sửa trang cá nhân</span>
              </button>
            )}

            <button
              type="button"
              onClick={onShare}
              aria-label="Chia sẻ hồ sơ"
              title="Chia sẻ hồ sơ"
              className="w-[44px] h-[42px] rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white flex items-center justify-center shrink-0 active:scale-95 transition-all"
            >
              <Share2 strokeWidth={2} className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              aria-label="Tùy chọn hồ sơ"
              title="Tùy chọn hồ sơ"
              className="w-[44px] h-[42px] rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white flex items-center justify-center shrink-0 active:scale-95 transition-all"
            >
              <MoreHorizontal strokeWidth={2} className="w-4 h-4" />
            </button>
          </div>
        </>
      ) : isOwner && !isAuthenticated ? (
        <button
          type="button"
          onClick={onNavigateLogin}
          className="w-full min-h-[44px] px-4 rounded-xl tami-fire-gradient text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(249,115,22,0.25)]"
        >
          <span>Đăng nhập để quản lý hồ sơ</span>
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onToggleFollow}
              disabled={isViewAs}
              className={`min-h-[44px] px-3 rounded-xl text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                isFollowing
                  ? 'bg-[#181818] border border-white/12 text-white'
                  : 'tami-fire-gradient text-white shadow-[0_6px_18px_rgba(249,115,22,0.25)]'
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
              className="min-h-[44px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <MessageCircle strokeWidth={2.1} className="w-4 h-4 text-[#FB923C] shrink-0" />
              <span>Nhắn tin</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {!isViewAs && (
              <>
                <button
                  type="button"
                  onClick={onVoiceCall}
                  aria-label="Gọi thoại"
                  title="Gọi thoại"
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <SolidPhoneSvgIcon size={15} className="w-4 h-4 shrink-0" />
                  <span>Gọi thoại</span>
                </button>

                <button
                  type="button"
                  onClick={onVideoCall}
                  aria-label="Gọi video"
                  title="Gọi video"
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <SolidVideoSvgIcon size={16} className="w-4 h-4 shrink-0" />
                  <span>Gọi video</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onShare}
              aria-label="Chia sẻ hồ sơ"
              title="Chia sẻ hồ sơ"
              className="w-[44px] h-[42px] rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white flex items-center justify-center shrink-0"
            >
              <Share2 strokeWidth={2} className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              aria-label="Tùy chọn hồ sơ"
              title="Tùy chọn hồ sơ"
              className="w-[44px] h-[42px] rounded-xl bg-[#121212] hover:bg-[#1c1c1c] border border-white/10 text-white flex items-center justify-center shrink-0"
            >
              <MoreHorizontal strokeWidth={2} className="w-4 h-4" />
            </button>
          </div>
        </>
      )}

      {/* Modal tạo nội dung mới */}
      <Modal
        open={createSheetOpen}
        onClose={() => setCreateSheetOpen(false)}
        title="Tạo nội dung mới"
        maxWidthClass="max-w-sm"
        darkSurface
      >
        <div className="space-y-1.5 text-sm">
          <button
            type="button"
            onClick={() => {
              setCreateSheetOpen(false);
              onCreatePost();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] border border-white/[0.06] flex items-center gap-3 font-semibold text-left text-white"
          >
            <PenSquare strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
            <span>Bài viết mới</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateSheetOpen(false);
              onCreateReel();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] border border-white/[0.06] flex items-center gap-3 font-semibold text-left text-white"
          >
            <Clapperboard strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F97316]" />
            <span>Tạo Reels / Video ngắn</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateSheetOpen(false);
              onCreateMediaPost();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] border border-white/[0.06] flex items-center gap-3 font-semibold text-left text-white"
          >
            <ImagePlus strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FACC15]" />
            <span>Đăng Ảnh / Video</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateSheetOpen(false);
              onCreateJournal();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] border border-white/[0.06] flex items-center gap-3 font-semibold text-left text-white"
          >
            <BookOpenText strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-emerald-400" />
            <span>Viết nhật ký</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateSheetOpen(false);
              onCreateEvent();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] border border-white/[0.06] flex items-center gap-3 font-semibold text-left text-white"
          >
            <CalendarPlus strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-sky-400" />
            <span>Tạo sự kiện mới</span>
          </button>
        </div>
      </Modal>

      {/* Modal Tùy chọn hồ sơ */}
      <Modal
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="Tùy chọn hồ sơ"
        maxWidthClass="max-w-sm"
        darkSurface
      >
        <div className="space-y-1.5 text-sm max-h-[70vh] overflow-y-auto pr-1">
          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              onShare();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
          >
            <Share2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
            <span>Chia sẻ trang cá nhân</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              onCopyLink();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
          >
            <Copy strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
            <span>Sao chép liên kết hồ sơ</span>
          </button>

          {isOwner && isAuthenticated && (
            <>
              {onOpenMusicEditor && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenMusicEditor();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
                >
                  <Music2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                  <span>
                    {profile.musicStatus?.title ? 'Đổi bài hát trạng thái' : 'Thêm bài hát yêu thích'}
                  </span>
                </button>
              )}

              {onToggleViewAs && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onToggleViewAs();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
                >
                  <Eye strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                  <span>{isViewAs ? 'Thoát chế độ xem khách' : 'Xem dưới góc nhìn người khác'}</span>
                </button>
              )}

              {onOpenActivityLog && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenActivityLog();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
                >
                  <Activity strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F59E0B]" />
                  <span>Nhật ký hoạt động</span>
                </button>
              )}

              {onOpenSavedPosts && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenSavedPosts();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
                >
                  <Bookmark strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                  <span>Bài viết đã lưu</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onOpenVerification();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
              >
                <BadgeCheck strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-amber-400" />
                <span>Xác minh tài khoản</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onOpenBusinessSettings();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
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
                    setMoreSheetOpen(false);
                    onRemoveAvatar();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-red-500/15 text-red-400 flex items-center gap-3 font-semibold text-left"
                >
                  <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                  <span>Gỡ ảnh đại diện</span>
                </button>
              )}

              {profile.coverUrl && onRemoveCover && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onRemoveCover();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-red-500/15 text-red-400 flex items-center gap-3 font-semibold text-left"
                >
                  <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                  <span>Gỡ ảnh bìa</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onNavigateSettings();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
              >
                <Settings strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                <span>Cài đặt tài khoản</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onLogout();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-red-500/15 text-red-400 flex items-center gap-3 font-semibold text-left"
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
                  setMoreSheetOpen(false);
                  onEditAlias();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] hover:bg-[#1e1e1e] flex items-center gap-3 font-semibold text-left text-white"
              >
                <Pencil strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                <span>Đặt tên gợi nhớ riêng</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onToggleBlock();
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-xl bg-[#121212] flex items-center gap-3 font-semibold text-left ${
                  isBlocked
                    ? 'text-emerald-400 hover:bg-emerald-500/15'
                    : 'text-red-400 hover:bg-red-500/15'
                }`}
              >
                <Ban strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
                <span>{isBlocked ? 'Bỏ chặn tài khoản này' : 'Chặn tài khoản này'}</span>
              </button>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
