import React from 'react';
import { Bell, Clapperboard, Home, Users } from 'lucide-react';
import { Avatar } from '@/src/components/ui/Avatar';
import { TAMI_ICON_STROKE } from '@/src/components/ui/TamiIcons';
import type { UserProfile } from '@/src/types/tami';

interface ProfileTopNavBarProps {
  currentUser: UserProfile;
  isOwnProfile: boolean;
  activeSection: 'profile' | 'reels' | 'friends';
  unreadNotificationsCount: number;
  onNavigateHome: () => void;
  onSelectReels: () => void;
  onSelectFriends: () => void;
  onNavigateNotifications: () => void;
  onSelectAccount: () => void;
}

export function ProfileTopNavBar({
  currentUser,
  isOwnProfile,
  activeSection,
  unreadNotificationsCount,
  onNavigateHome,
  onSelectReels,
  onSelectFriends,
  onNavigateNotifications,
  onSelectAccount,
}: ProfileTopNavBarProps) {
  const isReelsActive = activeSection === 'reels';
  const isFriendsActive = activeSection === 'friends';
  const isAccountActive = isOwnProfile && activeSection === 'profile';

  return (
    <header
      className="sticky top-0 z-30 w-full bg-[#000000]/92 backdrop-blur-xl border-b border-white/[0.08]"
      aria-label="Điều hướng nhanh trang cá nhân"
    >
      <nav className="grid grid-cols-5 h-12 items-center">
        {/* 1. Trang chủ */}
        <button
          type="button"
          onClick={onNavigateHome}
          aria-label="Trang chủ"
          title="Trang chủ"
          className="relative h-full flex items-center justify-center text-[#9CA3AF] hover:text-white active:scale-95 transition-all"
        >
          <Home strokeWidth={2} className="w-[22px] h-[22px]" />
        </button>

        {/* 2. Reels / Video ngắn */}
        <button
          type="button"
          onClick={onSelectReels}
          aria-label="Reels / Video ngắn"
          title="Reels / Video ngắn"
          className={`relative h-full flex items-center justify-center active:scale-95 transition-all ${
            isReelsActive ? 'text-white' : 'text-[#9CA3AF] hover:text-white'
          }`}
        >
          <Clapperboard
            strokeWidth={isReelsActive ? 2.25 : 1.9}
            className={`w-[22px] h-[22px] ${isReelsActive ? 'text-[#FB923C]' : ''}`}
          />
          {isReelsActive && (
            <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full tami-fire-gradient" />
          )}
        </button>

        {/* 3. Bạn bè */}
        <button
          type="button"
          onClick={onSelectFriends}
          aria-label="Bạn bè"
          title="Bạn bè"
          className={`relative h-full flex items-center justify-center active:scale-95 transition-all ${
            isFriendsActive ? 'text-white' : 'text-[#9CA3AF] hover:text-white'
          }`}
        >
          <Users
            strokeWidth={isFriendsActive ? 2.25 : 1.9}
            className={`w-[22px] h-[22px] ${isFriendsActive ? 'text-[#FB923C]' : ''}`}
          />
          {isFriendsActive && (
            <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full tami-fire-gradient" />
          )}
        </button>

        {/* 4. Thông báo */}
        <button
          type="button"
          onClick={onNavigateNotifications}
          aria-label="Thông báo"
          title="Thông báo"
          className="relative h-full flex items-center justify-center text-[#9CA3AF] hover:text-white active:scale-95 transition-all"
        >
          <span className="relative inline-flex items-center justify-center">
            <Bell strokeWidth={TAMI_ICON_STROKE} className="w-[22px] h-[22px]" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full tami-fire-gradient text-[9px] font-bold text-white flex items-center justify-center tabular-nums shadow-md">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </span>
        </button>

        {/* 5. Ảnh đại diện tài khoản */}
        <button
          type="button"
          onClick={onSelectAccount}
          aria-label="Trang cá nhân của bạn"
          title="Trang cá nhân của bạn"
          className="relative h-full flex items-center justify-center active:scale-95 transition-transform"
        >
          <span
            className={`rounded-full p-[2px] transition-all ${
              isAccountActive
                ? 'tami-fire-gradient shadow-[0_0_12px_rgba(249,115,22,0.45)]'
                : 'bg-white/15'
            }`}
          >
            <span className="block rounded-full p-[1.5px] bg-black">
              <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="sm" className="w-6 h-6" />
            </span>
          </span>
          {isAccountActive && (
            <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full tami-fire-gradient" />
          )}
        </button>
      </nav>
    </header>
  );
}
