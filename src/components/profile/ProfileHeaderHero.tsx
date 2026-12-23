import React, { useState } from 'react';
import { Camera, Check, Music2, RotateCcw } from 'lucide-react';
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
  aliasEditOpen,
  aliasDraft,
  onAliasDraftChange,
  onSaveAlias,
  onRemoveAlias,
  actionSlot,
}: ProfileHeaderHeroProps) {
  const [bioExpanded, setBioExpanded] = useState(false);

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
  const showMusicRow = Boolean(musicTitle) || isOwnerInteractive;

  return (
    <section className="w-full bg-[#000000] text-white" aria-label="Thông tin hồ sơ cá nhân">
      {/* 1. ẢNH BÌA + 2. ẢNH ĐẠI DIỆN CHỒNG LÊN CẠNH DƯỚI */}
      <div className="relative w-full h-[184px] sm:h-[224px] bg-[#121212]">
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
          className={`w-full h-full overflow-hidden bg-[#121212] ${
            profile.coverUrl && onViewCover ? 'cursor-pointer' : ''
          }`}
        >
          {profile.coverUrl ? (
            <SmartImage
              src={profile.coverUrl}
              alt={`Ảnh bìa của ${displayName}`}
              className="block w-full h-full object-cover"
              fallbackLabel={displayName}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#181818] via-[#1c1310] to-[#0a0a0a]" />
          )}
        </div>

        {/* Nút camera ảnh bìa (absolute góc dưới phải) */}
        {isOwnerInteractive && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditCover();
            }}
            aria-label="Thay đổi ảnh bìa"
            title="Thay đổi ảnh bìa"
            className="absolute bottom-3 right-3 z-20 w-10 h-10 rounded-full bg-[#121212]/90 border border-white/20 text-white flex items-center justify-center shadow-lg hover:bg-[#1e1e1e] active:scale-95 transition-all"
          >
            <Camera strokeWidth={2} className="w-4 h-4" />
          </button>
        )}

        {/* 2. ẢNH ĐẠI DIỆN (tròn tuyệt đối 1:1, chồng lên phần dưới ảnh bìa) */}
        <div className="absolute left-1/2 -bottom-[56px] sm:-bottom-[64px] -translate-x-1/2 z-20 w-[112px] h-[112px] sm:w-[128px] sm:h-[128px] aspect-square">
          <div className="w-full h-full aspect-square rounded-full p-[3px] bg-[#000000] ring-2 ring-white/20 shadow-[0_10px_28px_rgba(0,0,0,0.85)]">
            {profile.avatarUrl && onViewAvatar ? (
              <button
                type="button"
                onClick={onViewAvatar}
                aria-label={`Xem ảnh đại diện của ${displayName}`}
                className="block w-full h-full aspect-square rounded-full overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C]"
              >
                <Avatar
                  src={profile.avatarUrl}
                  name={displayName}
                  size="xl"
                  className="w-full h-full"
                  showStatus={isOtherProfile && presence.status !== 'unknown'}
                  isOnline={presence.status === 'online'}
                />
              </button>
            ) : (
              <Avatar
                src={profile.avatarUrl}
                name={displayName}
                size="xl"
                className="w-full h-full"
                showStatus={isOtherProfile && presence.status !== 'unknown'}
                isOnline={presence.status === 'online'}
              />
            )}
          </div>

          {/* Nút camera ảnh đại diện (absolute góc dưới phải ảnh đại diện) */}
          {isOwnerInteractive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditAvatar();
              }}
              aria-label="Thay đổi ảnh đại diện"
              title="Thay đổi ảnh đại diện"
              className="absolute bottom-0 right-0 z-30 w-9 h-9 rounded-full bg-[#181818] border border-white/25 text-white flex items-center justify-center shadow-lg hover:bg-[#262626] active:scale-95 transition-all"
            >
              <Camera strokeWidth={2} className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Vùng thông tin căn giữa: 3. TÊN → 4. TIỂU SỬ → 5. NGƯỜI THEO DÕI → 6. NÚT CHỨC NĂNG */}
      <div className="w-full pt-[68px] sm:pt-[78px] px-4 pb-4 flex flex-col items-center gap-2.5 bg-[#000000]">
        {/* 3. TÊN */}
        <div className="w-full flex items-center justify-center gap-1.5 flex-wrap text-center">
          <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-white leading-tight break-words max-w-full">
            {displayName}
          </h1>
          {verification?.verificationStatus === 'verified' && (
            <VerifiedGradientBadge
              type={verification.verificationType || 'personal'}
              size={20}
              businessName={verification.businessLegalName}
            />
          )}
        </div>

        {/* 4. TIỂU SỬ */}
        {subtitleText && (
          <div className="w-full max-w-md text-center space-y-1">
            <p className="text-sm font-medium text-[#d4d4d8] leading-relaxed whitespace-pre-wrap break-words">
              {hasLongBio && !bioExpanded
                ? `${subtitleText.slice(0, 140).trimEnd()}...`
                : subtitleText}
            </p>
            {hasLongBio && (
              <button
                type="button"
                onClick={() => setBioExpanded((v) => !v)}
                className="text-xs font-bold text-[#FB923C] hover:underline"
              >
                {bioExpanded ? 'Thu gọn' : 'Xem thêm'}
              </button>
            )}
          </div>
        )}

        {/* Trạng thái âm nhạc (đặt gọn trong luồng Flexbox, không chồng đè lên ảnh) */}
        {showMusicRow && (
          <button
            type="button"
            disabled={!isOwnerInteractive}
            onClick={() => isOwnerInteractive && onOpenMusicEditor?.()}
            className={`max-w-full px-3.5 py-1.5 rounded-full bg-[#121212] border border-white/10 inline-flex items-center gap-2 text-xs transition-colors ${
              isOwnerInteractive
                ? 'cursor-pointer hover:border-white/25 text-white'
                : 'cursor-default text-[#d4d4d8]'
            }`}
          >
            <Music2 className="w-3.5 h-3.5 text-[#FB923C] shrink-0" />
            <span className="truncate font-semibold">
              {musicTitle
                ? `${musicTitle}${musicArtist ? ` · ${musicArtist}` : ''}`
                : 'Thêm bài hát yêu thích'}
            </span>
          </button>
        )}

        {/* Thông tin tên gợi nhớ / trạng thái trực tuyến khi xem trang người khác */}
        {isOtherProfile && (aliasValue || (presenceLabel && presence.status !== 'unknown')) && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            {aliasValue && (
              <span className="text-[#FB923C] font-semibold">
                Tên gợi nhớ: {aliasValue} ({profile.name})
              </span>
            )}
            {presenceLabel && presence.status !== 'unknown' && (
              <span
                className={`px-2.5 py-0.5 rounded-full font-semibold ${
                  presence.status === 'online'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : presence.status === 'busy'
                      ? 'bg-amber-500/15 text-amber-400'
                      : 'bg-[#121212] text-[#9ca3af]'
                }`}
              >
                {presenceLabel}
              </span>
            )}
          </div>
        )}

        {/* Chỉnh sửa tên gợi nhớ */}
        {isOtherProfile && aliasEditOpen && (
          <div className="w-full max-w-md p-3 rounded-2xl bg-[#121212] border border-white/10 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={aliasDraft}
              onChange={(e) => onAliasDraftChange(e.target.value)}
              maxLength={60}
              placeholder={`Đặt tên gợi nhớ cho ${profile.name}...`}
              className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-xl bg-[#181818] border border-white/10 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#F97316]"
            />
            <button
              type="button"
              onClick={() => void onSaveAlias()}
              className="min-h-[38px] px-3.5 rounded-xl tami-fire-gradient text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <Check strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
              <span>Lưu</span>
            </button>
            {aliasValue && (
              <button
                type="button"
                onClick={() => void onRemoveAlias()}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#181818] border border-white/10 text-xs font-bold text-[#d4d4d8] inline-flex items-center gap-1"
              >
                <RotateCcw strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                <span>Gỡ</span>
              </button>
            )}
          </div>
        )}

        {/* 5. NGƯỜI THEO DÕI */}
        {showFollowerCounts && (
          <div className="flex items-center justify-center gap-2.5 text-sm font-medium tabular-nums flex-wrap pt-0.5">
            <button
              type="button"
              onClick={onOpenFollowers}
              className="hover:underline text-center min-h-[28px] px-1"
            >
              <strong className="font-bold text-white">{followersCount}</strong>{' '}
              <span className="text-[#d4d4d8]">người theo dõi</span>
            </button>
            <span className="text-[#71717a]" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={onOpenFollowing}
              className="hover:underline text-center min-h-[28px] px-1"
            >
              <strong className="font-bold text-white">{followingCount}</strong>{' '}
              <span className="text-[#d4d4d8]">đang theo dõi</span>
            </button>
          </div>
        )}

        {/* 6. NÚT CHỨC NĂNG */}
        <div className="w-full pt-1.5">{actionSlot}</div>
      </div>
    </section>
  );
}
