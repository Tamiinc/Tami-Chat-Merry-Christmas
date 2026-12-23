import React, { useMemo, useState } from 'react';
import { Search, Users } from 'lucide-react';
import { Avatar } from '@/src/components/ui/Avatar';
import { Modal } from '@/src/components/ui/Modal';
import { VerifiedGradientBadge } from '@/src/components/ui/TamiIcons';
import type { ChatConversation, UserProfile, UserVerificationSummary } from '@/src/types/tami';

interface ProfileFriendsSectionProps {
  profile: UserProfile;
  currentUserId: string;
  isOwnerInteractive: boolean;
  followers: UserProfile[];
  following: UserProfile[];
  followerIds: string[];
  followingIds: string[];
  conversations: ChatConversation[];
  verifiedUsersMap: Record<string, UserVerificationSummary>;
  resolveDisplayName: (uid: string, fallback: string) => string;
  onSelectUser: (uid: string) => void;
  externalOpen?: boolean;
  onExternalClose?: () => void;
}

export function ProfileFriendsSection({
  profile,
  currentUserId,
  isOwnerInteractive,
  followers,
  following,
  followerIds,
  followingIds,
  conversations,
  verifiedUsersMap,
  resolveDisplayName,
  onSelectUser,
  externalOpen = false,
  onExternalClose,
}: ProfileFriendsSectionProps) {
  const [internalModalOpen, setInternalModalOpen] = useState(false);
  const [query, setQuery] = useState('');

  const isModalOpen = internalModalOpen || externalOpen;
  const closeModal = () => {
    setInternalModalOpen(false);
    setQuery('');
    onExternalClose?.();
  };

  const privacy = profile.profilePrivacy || {};
  const canShowFriends = isOwnerInteractive || privacy.showFriends !== false;

  const friendsList = useMemo(() => {
    if (!canShowFriends) return [];

    const followerSet = new Set(followerIds);
    const followingSet = new Set(followingIds);
    const map = new Map<string, { user: UserProfile; relation: 'mutual' | 'connection' }>();

    for (const u of following) {
      if (!u.id || u.id === profile.id) continue;
      map.set(u.id, {
        user: u,
        relation: followerSet.has(u.id) ? 'mutual' : 'connection',
      });
    }

    for (const u of followers) {
      if (!u.id || u.id === profile.id || map.has(u.id)) continue;
      map.set(u.id, {
        user: u,
        relation: followingSet.has(u.id) ? 'mutual' : 'connection',
      });
    }

    // For own profile, include real 1-on-1 conversation peers not yet in follow lists
    if (profile.id === currentUserId) {
      for (const conv of conversations) {
        if (
          conv.isGroup ||
          conv.id.startsWith('conv-') ||
          conv.id.startsWith('cloud_')
        ) {
          continue;
        }
        const peerId = (conv.participantIds || []).find((id) => id && id !== currentUserId);
        if (!peerId || peerId.startsWith('user-') || map.has(peerId)) continue;
        map.set(peerId, {
          user: {
            id: peerId,
            name: conv.participantName || 'Thành viên Tami',
            username: conv.participantUsername || 'tami',
            email: '',
            avatarUrl: conv.participantAvatar || '',
            bio: '',
            location: '',
            roleLabel: 'Bạn bè',
            joinedAt: '',
            followersCount: 0,
            followingCount: 0,
            postsCount: 0,
          },
          relation: 'connection',
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.relation !== b.relation) return a.relation === 'mutual' ? -1 : 1;
      return a.user.name.localeCompare(b.user.name, 'vi');
    });
  }, [
    canShowFriends,
    followerIds,
    followingIds,
    following,
    followers,
    profile.id,
    currentUserId,
    conversations,
  ]);

  const filteredFriends = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return friendsList;
    return friendsList.filter(({ user }) => {
      const display = resolveDisplayName(user.id, user.name).toLowerCase();
      return (
        display.includes(clean) ||
        (user.username || '').toLowerCase().includes(clean)
      );
    });
  }, [friendsList, query, resolveDisplayName]);

  if (!canShowFriends) {
    return null;
  }

  if (friendsList.length === 0 && !isOwnerInteractive && !isModalOpen) {
    return null;
  }

  return (
    <section
      className="px-4 py-4 border-t border-white/[0.08] bg-[#000000] space-y-3"
      aria-label="Danh sách bạn bè"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-[17px] font-bold text-white tracking-tight">Bạn bè</h2>
          {friendsList.length > 0 && (
            <span className="text-xs font-medium text-[#9ca3af] tabular-nums">
              {friendsList.length} người bạn
            </span>
          )}
        </div>
        {friendsList.length > 0 && (
          <button
            type="button"
            onClick={() => setInternalModalOpen(true)}
            className="text-[13px] font-semibold text-[#FB923C] hover:text-[#FACC15] transition-colors shrink-0"
          >
            Xem tất cả
          </button>
        )}
      </div>

      {friendsList.length === 0 ? (
        <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] flex items-center gap-3">
          <span className="w-10 h-10 aspect-square rounded-full bg-white/[0.06] flex items-center justify-center text-[#9ca3af] shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">Chưa có bạn bè hiển thị</p>
            <p className="text-[11px] text-[#9ca3af]">
              Theo dõi hoặc trò chuyện với mọi người trên Tami Chat để kết nối bạn bè.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {friendsList.slice(0, 6).map(({ user, relation }) => {
            const label = resolveDisplayName(user.id, user.name);
            return (
              <button
                key={user.id}
                type="button"
                onClick={() => onSelectUser(user.id)}
                className="flex flex-col items-center gap-1.5 min-w-0 group"
              >
                <div
                  className={`w-[68px] h-[68px] aspect-square rounded-full p-[2px] transition-transform group-hover:scale-[1.03] group-active:scale-95 ${
                    relation === 'mutual' ? 'tami-fire-gradient' : 'bg-white/15'
                  }`}
                >
                  <div className="w-full h-full aspect-square rounded-full p-[2px] bg-[#000000]">
                    <Avatar
                      src={user.avatarUrl}
                      name={label}
                      size="lg"
                      className="w-full h-full"
                    />
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#e4e4e7] group-hover:text-white truncate w-full text-center">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Full Searchable Friends Modal */}
      <Modal
        open={isModalOpen}
        onClose={closeModal}
        title={`Bạn bè (${friendsList.length})`}
        maxWidthClass="max-w-md"
        darkSurface
      >
        <div className="space-y-3">
          {friendsList.length > 0 && (
            <div className="flex items-center gap-2 px-3 rounded-xl bg-[#121212] border border-white/10 focus-within:ring-2 focus-within:ring-[#F97316]">
              <Search className="w-4 h-4 text-[#9ca3af] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm bạn bè theo tên hoặc @username..."
                className="w-full min-h-[38px] bg-transparent text-xs text-white placeholder:text-[#9ca3af] focus:outline-none"
              />
            </div>
          )}

          {filteredFriends.length === 0 ? (
            <p className="text-sm text-[#9ca3af] text-center py-8">
              {friendsList.length === 0
                ? 'Chưa có bạn bè nào được kết nối.'
                : 'Không tìm thấy bạn bè phù hợp.'}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.08] max-h-80 overflow-y-auto pr-1">
              {filteredFriends.map(({ user, relation }) => {
                const label = resolveDisplayName(user.id, user.name);
                const ver =
                  user.verificationStatus === 'verified'
                    ? {
                        verificationStatus: 'verified' as const,
                        verificationType: user.verificationType || 'personal',
                        businessLegalName: user.businessLegalName,
                      }
                    : verifiedUsersMap[user.id];

                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      closeModal();
                      onSelectUser(user.id);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] px-1 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={user.avatarUrl} name={label} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate flex items-center gap-1">
                          <span className="truncate">{label}</span>
                          {ver?.verificationStatus === 'verified' && (
                            <VerifiedGradientBadge
                              type={ver.verificationType || 'personal'}
                              size={13}
                              businessName={ver.businessLegalName}
                            />
                          )}
                        </p>
                        <p className="text-xs text-[#9ca3af] truncate">
                          @{user.username}
                          {relation === 'mutual' ? ' · Bạn chung theo dõi' : ''}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    </section>
  );
}
