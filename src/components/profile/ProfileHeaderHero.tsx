import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  Compass,
  Eye,
  Menu,
  MoreHorizontal,
  Music2,
  Pencil,
  RotateCcw,
  Search,
  Settings,
  Shield,
} from 'lucide-react';
import { Avatar } from '@/src/components/ui/Avatar';
import { SmartImage } from '@/src/components/ui/SmartImage';
import { TAMI_ICON_STROKE, VerifiedGradientBadge } from '@/src/components/ui/TamiIcons';
import { formatLastSeenLabel, type UserPresenceState } from '@/src/lib/firebase/presenceService';
import type { LanguageCode, UserProfile, UserVerificationSummary } from '@/src/types/tami';

interface ProfileHeaderHeroProps {
  profile: UserProfile;
  displayName: string;
  aliasValue?: string;
  verification?: UserVerificationSummary;
  presence: UserPresenceState;
  language: LanguageCode;
  isOwner: boolean;
  isOtherProfile: boolean;
  isViewAs?: boolean;
  isAuthenticated: boolean;
  followersCount: number;
  followingCount: number;
  onEditAvatar: () => void;
  onEditCover: () => void;
  onViewAvatar?: () => void;
  onViewCover?: () => void;
  onOpenMusicEditor?: () => void;
  onOpenFollowers: () => void;
  onOpenFollowing: () => void;
  onToggleSearch: () => void;
  onOpenMoreMenu: () => void;
  onNavigateFeed?: () => void;
  onToggleViewAs?: () => void;
  onOpenActivityLog?: () => void;
  onOpenPrivacySettings?: () => void;
  onOpenEditProfile?: () => void;
  aliasEditOpen: boolean;
  aliasDraft: string;
  onAliasDraftChange: (v: string) => void;
  onSaveAlias: () => Promise<void>;
  onRemoveAlias: () => Promise<void>;
  actionSlot: React.ReactNode;
}

export function ProfileHeaderHero({
  profile,
  displayName,
  aliasValue,
  verification,
  presence,
  language,
  isOwner,
  isOtherProfile,
  isViewAs = false,
  isAuthenticated,
  followersCount,
  followingCount,
  onEditAvatar,
  onEditCover,
  onViewAvatar,
  onViewCover,
  onOpenMusicEditor,
  onOpenFollowers,
  onOpenFollowing,
  onToggleSearch,
  onOpenMoreMenu,
  onNavigateFeed,
  onToggleViewAs,
  onOpenActivityLog,
  onOpenPrivacySettings,
  onOpenEditProfile,
  aliasEditOpen,
  aliasDraft,
  onAliasDraftChange,
  onSaveAlias,
  onRemoveAlias,
  actionSlot,
}: ProfileHeaderHeroProps) {
  const [bioExpanded, setBioExpanded] = useState(false);
  const [forYouMenuOpen, setForYouMenuOpen] = useState(false);
  const [identityMenuOpen, setIdentityMenuOpen] = useState(false);
  const [drawerMenuOpen, setDrawerMenuOpen] = useState(false);

  const forYouRef = useRef<HTMLDivElement | null>(null);
  const identityRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!forYouMenuOpen && !identityMenuOpen && !drawerMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (forYouMenuOpen && !forYouRef.current?.contains(target)) {
        setForYouMenuOpen(false);
      }
      if (identityMenuOpen && !identityRef.current?.contains(target)) {
        setIdentityMenuOpen(false);
      }
      if (drawerMenuOpen && !drawerRef.current?.contains(target)) {
        setDrawerMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [forYouMenuOpen, identityMenuOpen, drawerMenuOpen]);

  const isOwnerInteractive = isOwner && isAuthenticated && !isViewAs;
  const privacy = profile.profilePrivacy || {};
  const showFollowerCounts = isOwnerInteractive || privacy.showFollowers !== false;

  const categoryText = (profile.category || profile.roleLabel || '').trim();
  const bioText = (profile.bio || '').trim();
  const subtitleText = bioText || categoryText;
  const hasLongBio = subtitleText.length > 140;
  const presenceLabel = isOtherProfile ? formatLastSeenLabel(presence, language) : '';

  const musicTitle = (profile.musicStatus?.title || '').trim();
  const musicArtist = (profile.musicStatus?.artist || '').trim();
  const showMusicBubble = Boolean(musicTitle) || isOwnerInteractive;

  return (
    <section className="w-full bg-[#000000] text-white" aria-label="Phần đầu trang cá nhân">
      {/* 1. Edge-to-edge Cover Photo */}
      <div
        onClick={profile.coverUrl && onViewCover ? onViewCover : undefined}
        onKeyDown={
          profile.coverUrl && onViewCover
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onViewCover();
                }
              }
            : undefined
        }
        role={profile.coverUrl && onViewCover ? 'button' : undefined}
        tabIndex={profile.coverUrl && onViewCover ? 0 : undefined}
        aria-label={profile.coverUrl && onViewCover ? `Xem ảnh bìa của ${displayName}` : undefined}
        className={`relative w-full h-[212px] sm:h-[256px] overflow-visible bg-[#121212] ${
          profile.coverUrl && onViewCover ? 'cursor-pointer group' : ''
        }`}
      >
        <div className="absolute inset-0 overflow-hidden bg-[#121212]">
          {profile.coverUrl ? (
            <SmartImage
              src={profile.coverUrl}
              alt={`Ảnh bìa của ${displayName}`}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
              fallbackLabel={displayName}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#161616] via-[#1c1310] to-[#0a0a0a]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/65 pointer-events-none" />
        </div>

        {/* Cover Top Overlay Controls: Left Drawer Button + Right ("Dành cho bạn", Search, More) */}
        <div
          className="relative z-20 flex items-center justify-between px-3.5 pt-3"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Left Menu Button */}
          <div ref={drawerRef} className="relative">
            <button
              type="button"
              onClick={() => setDrawerMenuOpen((v) => !v)}
              aria-label="Menu trang cá nhân"
              className="w-9 h-9 rounded-full tami-profile-glass text-white flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all"
            >
              <Menu strokeWidth={2.1} className="w-[18px] h-[18px]" />
            </button>

            {drawerMenuOpen && (
              <div className="absolute left-0 mt-2 w-60 rounded-2xl bg-[#181818]/96 backdrop-blur-xl border border-white/12 shadow-2xl p-1.5 z-40 space-y-0.5 text-xs">
                {onOpenEditProfile && isOwnerInteractive && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerMenuOpen(false);
                      onOpenEditProfile();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Pencil strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                    <span>Chỉnh sửa trang cá nhân</span>
                  </button>
                )}
                {onOpenPrivacySettings && isOwnerInteractive && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerMenuOpen(false);
                      onOpenPrivacySettings();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Shield strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FACC15]" />
                    <span>Quyền riêng tư hồ sơ</span>
                  </button>
                )}
                {onOpenActivityLog && isOwnerInteractive && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerMenuOpen(false);
                      onOpenActivityLog();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Activity strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F97316]" />
                    <span>Nhật ký hoạt động</span>
                  </button>
                )}
                {onToggleViewAs && isOwner && isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerMenuOpen(false);
                      onToggleViewAs();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Eye strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                    <span>{isViewAs ? 'Thoát chế độ xem khách' : 'Xem dưới góc nhìn người khác'}</span>
                  </button>
                )}
                {onNavigateFeed && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerMenuOpen(false);
                      onNavigateFeed();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Compass strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                    <span>Khám phá bảng tin</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right Overlay Controls */}
          <div className="flex items-center gap-2">
            <div ref={forYouRef} className="relative">
              <button
                type="button"
                onClick={() => setForYouMenuOpen((v) => !v)}
                className="h-9 px-3.5 rounded-full tami-profile-glass text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-white/15 active:scale-95 transition-all"
              >
                <span>Dành cho bạn</span>
              </button>

              {forYouMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#181818]/96 backdrop-blur-xl border border-white/12 shadow-2xl p-1.5 z-40 space-y-0.5 text-xs">
                  {onNavigateFeed && (
                    <button
                      type="button"
                      onClick={() => {
                        setForYouMenuOpen(false);
                        onNavigateFeed();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <Compass strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                      <span>Khám phá nội dung mới</span>
                    </button>
                  )}
                  {onToggleViewAs && isOwner && isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => {
                        setForYouMenuOpen(false);
                        onToggleViewAs();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <Eye strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                      <span>{isViewAs ? 'Quay lại chế độ chủ sở hữu' : 'Xem dưới góc nhìn người khác'}</span>
                    </button>
                  )}
                  {onOpenActivityLog && isOwnerInteractive && (
                    <button
                      type="button"
                      onClick={() => {
                        setForYouMenuOpen(false);
                        onOpenActivityLog();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <Activity strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F59E0B]" />
                      <span>Nhật ký hoạt động</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleSearch}
              aria-label="Tìm kiếm trên trang cá nhân"
              title="Tìm kiếm trên trang cá nhân"
              className="w-9 h-9 rounded-full tami-profile-glass text-white flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all"
            >
              <Search strokeWidth={2.1} className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={onOpenMoreMenu}
              aria-label="Tùy chọn hồ sơ"
              title="Tùy chọn hồ sơ"
              className="w-9 h-9 rounded-full tami-profile-glass text-white flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all"
            >
              <MoreHorizontal strokeWidth={2.1} className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>

        {/* Cover Camera Button (Bottom-Right) */}
        {isOwnerInteractive && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditCover();
            }}
            aria-label="Thay đổi ảnh bìa"
            title="Thay đổi ảnh bìa"
            className="absolute bottom-7 right-3.5 z-20 w-9 h-9 rounded-full bg-[#181818]/92 backdrop-blur-md border border-white/18 text-white flex items-center justify-center shadow-lg hover:bg-[#242424] active:scale-95 transition-all"
          >
            <Camera strokeWidth={2} className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 2. Curved Pure-Black Sheet + Centered Avatar + Music Thought Bubble */}
      <div className="relative z-10 -mt-4 rounded-t-[20px] bg-[#000000] px-4 pb-3">
        <div className="flex flex-col items-center">
          {/* Music Status Thought Bubble Centered Above Avatar */}
          <div className="relative -mt-20 flex flex-col items-center w-full">
            {showMusicBubble && (
              <div className="mb-1 flex flex-col items-center z-30">
                <button
                  type="button"
                  disabled={!isOwnerInteractive}
                  onClick={() => isOwnerInteractive && onOpenMusicEditor?.()}
                  className={`max-w-[240px] px-3.5 py-2 rounded-2xl bg-[#181818]/96 backdrop-blur-md border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.65)] text-center transition-all ${
                    isOwnerInteractive
                      ? 'cursor-pointer hover:border-white/30 active:scale-95'
                      : 'cursor-default'
                  }`}
                >
                  {musicTitle ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white max-w-full">
                      <Music2 className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
                      <span className="truncate">
                        {musicTitle}
                        {musicArtist ? ` · ${musicArtist}` : ''}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#d4d4d8]">
                      thêm bài hát...
                    </span>
                  )}
                </button>
                {/* Descending thought dots */}
                <span className="w-2.5 h-2.5 rounded-full bg-[#181818] border border-white/15 -mt-1 mr-4 shadow-sm" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#181818] border border-white/15 mt-0.5 mr-2" />
              </div>
            )}

            {/* Centered Overlapping Avatar */}
            <div className={`relative w-fit ${showMusicBubble ? 'mt-0.5' : 'mt-5'}`}>
              <div className="rounded-full p-[3px] bg-black ring-2 ring-white/20 shadow-[0_12px_32px_rgba(0,0,0,0.8)]">
                {profile.avatarUrl && onViewAvatar ? (
                  <button
                    type="button"
                    onClick={onViewAvatar}
                    aria-label={`Xem ảnh đại diện của ${displayName}`}
                    className="block rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C] active:scale-[0.98] transition-transform"
                  >
                    <Avatar
                      src={profile.avatarUrl}
                      name={displayName}
                      size="xl"
                      className="w-[116px] h-[116px] sm:w-[128px] sm:h-[128px]"
                      showStatus={isOtherProfile && presence.status !== 'unknown'}
                      isOnline={presence.status === 'online'}
                    />
                  </button>
                ) : (
                  <Avatar
                    src={profile.avatarUrl}
                    name={displayName}
                    size="xl"
                    className="w-[116px] h-[116px] sm:w-[128px] sm:h-[128px]"
                    showStatus={isOtherProfile && presence.status !== 'unknown'}
                    isOnline={presence.status === 'online'}
                  />
                )}
              </div>

              {isOwnerInteractive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditAvatar();
                  }}
                  aria-label="Thay đổi ảnh đại diện"
                  title="Thay đổi ảnh đại diện"
                  className="absolute bottom-1 right-1 z-20 w-9 h-9 rounded-full bg-[#181818] border border-white/20 text-white flex items-center justify-center shadow-lg hover:bg-[#252525] active:scale-95 transition-all"
                >
                  <Camera strokeWidth={2} className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 3. Centered Identity Info: Name + Verified + Right Chevron Menu, Bio, Followers */}
          <div className="relative w-full mt-3 flex items-center justify-center">
            <h1 className="text-[22px] sm:text-[25px] font-bold tracking-tight text-white flex items-center justify-center gap-1.5 text-center px-10">
              <span className="break-words">{displayName}</span>
              {verification?.verificationStatus === 'verified' && (
                <VerifiedGradientBadge
                  type={verification.verificationType || 'personal'}
                  size={20}
                  businessName={verification.businessLegalName}
                />
              )}
            </h1>

            {/* Circular Quick Account Chevron on Right (Matches Reference) */}
            <div ref={identityRef} className="absolute right-0 top-1/2 -translate-y-1/2">
              <button
                type="button"
                onClick={() => setIdentityMenuOpen((v) => !v)}
                aria-label="Tùy chọn tài khoản nhanh"
                className="relative w-8 h-8 rounded-full bg-[#181818] border border-white/10 text-[#d4d4d8] hover:text-white hover:bg-[#222222] flex items-center justify-center transition-colors"
              >
                <ChevronDown strokeWidth={2.2} className="w-4 h-4" />
                {isOwnerInteractive && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#EF4444] ring-2 ring-black" />
                )}
              </button>

              {identityMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#181818]/96 backdrop-blur-xl border border-white/12 shadow-2xl p-1.5 z-40 space-y-0.5 text-xs">
                  {onOpenMusicEditor && isOwnerInteractive && (
                    <button
                      type="button"
                      onClick={() => {
                        setIdentityMenuOpen(false);
                        onOpenMusicEditor();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <Music2 className="w-4 h-4 text-[#FB923C]" />
                      <span>{musicTitle ? 'Đổi bài hát trạng thái' : 'Thêm bài hát yêu thích'}</span>
                    </button>
                  )}
                  {onToggleViewAs && isOwner && isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => {
                        setIdentityMenuOpen(false);
                        onToggleViewAs();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <Eye className="w-4 h-4 text-zinc-300" />
                      <span>{isViewAs ? 'Thoát chế độ xem khách' : 'Xem dưới góc nhìn người khác'}</span>
                    </button>
                  )}
                  {onOpenPrivacySettings && isOwnerInteractive && (
                    <button
                      type="button"
                      onClick={() => {
                        setIdentityMenuOpen(false);
                        onOpenPrivacySettings();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <Settings className="w-4 h-4 text-[#FACC15]" />
                      <span>Cài đặt hiển thị hồ sơ</span>
                    </button>
                  )}
                  {!isOwnerInteractive && (
                    <button
                      type="button"
                      onClick={() => {
                        setIdentityMenuOpen(false);
                        onOpenMoreMenu();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                    >
                      <MoreHorizontal className="w-4 h-4 text-zinc-300" />
                      <span>Mở tùy chọn hồ sơ</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bio / Category Subtitle */}
          {subtitleText && (
            <div className="mt-1 max-w-md text-center">
              <p className="text-[13.5px] font-medium text-[#d4d4d8] leading-snug whitespace-pre-wrap break-words">
                {hasLongBio && !bioExpanded
                  ? `${subtitleText.slice(0, 140).trimEnd()}...`
                  : subtitleText}
              </p>
              {hasLongBio && (
                <button
                  type="button"
                  onClick={() => setBioExpanded((v) => !v)}
                  className="mt-0.5 text-xs font-bold text-[#FB923C] hover:underline"
                >
                  {bioExpanded ? 'Thu gọn' : 'Xem thêm'}
                </button>
              )}
            </div>
          )}

          {/* Other user alias & online presence badge */}
          {(isOtherProfile && (aliasValue || (presenceLabel && presence.status !== 'unknown'))) && (
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-[11px]">
              {aliasValue && (
                <span className="text-[#FB923C] font-semibold">
                  Tên gợi nhớ: {aliasValue} ({profile.name})
                </span>
              )}
              {presenceLabel && presence.status !== 'unknown' && (
                <span
                  className={`px-2 py-0.5 rounded-full font-semibold ${
                    presence.status === 'online'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : presence.status === 'busy'
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-[#181818] text-[#9ca3af]'
                  }`}
                >
                  {presenceLabel}
                </span>
              )}
            </div>
          )}

          {/* Alias Inline Editor */}
          {isOtherProfile && aliasEditOpen && (
            <div className="mt-3 p-3 rounded-2xl bg-[#181818] border border-white/10 flex flex-wrap items-center gap-2 w-full max-w-md">
              <input
                type="text"
                value={aliasDraft}
                onChange={(e) => onAliasDraftChange(e.target.value)}
                maxLength={60}
                placeholder={`Đặt tên gợi nhớ cho ${profile.name}...`}
                className="flex-1 min-w-[160px] min-h-[36px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
              />
              <button
                type="button"
                onClick={() => void onSaveAlias()}
                className="min-h-[36px] px-3 rounded-xl tami-fire-gradient text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <Check strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                <span>Lưu</span>
              </button>
              {aliasValue && (
                <button
                  type="button"
                  onClick={() => void onRemoveAlias()}
                  className="min-h-[36px] px-3 rounded-xl bg-[#121212] border border-white/10 text-xs font-bold text-[#d4d4d8] inline-flex items-center gap-1"
                >
                  <RotateCcw strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                  <span>Gỡ</span>
                </button>
              )}
            </div>
          )}

          {/* Centered Followers · Following Line */}
          {showFollowerCounts && (
            <div className="mt-2.5 flex items-center justify-center gap-2 text-[13.5px] font-medium tabular-nums flex-wrap">
              <button
                type="button"
                onClick={onOpenFollowers}
                className="hover:underline text-center"
              >
                <strong className="font-bold text-white">{followersCount}</strong>{' '}
                <span className="text-[#d4d4d8]">người theo dõi</span>
              </button>
              <span className="text-[#71717a]">·</span>
              <button
                type="button"
                onClick={onOpenFollowing}
                className="hover:underline text-center"
              >
                <strong className="font-bold text-white">{followingCount}</strong>{' '}
                <span className="text-[#d4d4d8]">đang theo dõi</span>
              </button>
            </div>
          )}

          {/* Action Buttons Slot */}
          <div className="w-full mt-3.5">{actionSlot}</div>
        </div>
      </div>
    </section>
  );
}
