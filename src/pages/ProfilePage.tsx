import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bookmark,
  BookOpenText,
  Calendar,
  ChevronDown,
  Eye,
  EyeOff,
  MessageSquareText,
  PenSquare,
  Search,
  UserX,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Avatar } from '@/src/components/ui/Avatar';
import { Modal } from '@/src/components/ui/Modal';
import { EmptyState } from '@/src/components/ui/EmptyState';
import { LiquidGlassCloseButton } from '@/src/components/ui/LiquidGlassCloseButton';
import { PostCard } from '@/src/components/feed/PostCard';
import { ImageCropModal } from '@/src/components/media/ImageCropModal';
import { AccountVerificationSection } from '@/src/components/settings/AccountVerificationSection';
import { ProfileTopNavBar } from '@/src/components/profile/ProfileTopNavBar';
import { ProfileHeaderHero } from '@/src/components/profile/ProfileHeaderHero';
import { ProfileActionButtons } from '@/src/components/profile/ProfileActionButtons';
import { ProfileQuickIntroSection } from '@/src/components/profile/ProfileQuickIntroSection';
import { ProfileFriendsSection } from '@/src/components/profile/ProfileFriendsSection';
import { ProfileFeaturedSection } from '@/src/components/profile/ProfileFeaturedSection';
import { ProfileLinksSection } from '@/src/components/profile/ProfileLinksSection';
import { ProfileComposerModal } from '@/src/components/profile/ProfileComposerModal';
import { JournalComposerModal } from '@/src/components/profile/JournalComposerModal';
import { JournalFeedSection } from '@/src/components/profile/JournalFeedSection';
import { JournalDetailModal } from '@/src/components/profile/JournalDetailModal';
import { ProfileMediaTab } from '@/src/components/profile/ProfileMediaTab';
import { ProfileReelsTab } from '@/src/components/profile/ProfileReelsTab';
import { ProfileEventsTab } from '@/src/components/profile/ProfileEventsTab';
import { ProfileEditModal } from '@/src/components/profile/ProfileEditModal';
import { ProfileShareModal } from '@/src/components/profile/ProfileShareModal';
import { ProfileMusicModal } from '@/src/components/profile/ProfileMusicModal';
import { ProfileCreatorDashboardModal } from '@/src/components/profile/ProfileCreatorDashboardModal';
import { ProfileProtectedMediaModal } from '@/src/components/profile/ProfileProtectedMediaModal';
import { TAMI_ICON_STROKE, VerifiedGradientBadge } from '@/src/components/ui/TamiIcons';
import { useAppState } from '@/src/context/AppStateContext';
import { useLanguage } from '@/src/context/LanguageContext';
import { auth } from '@/src/lib/firebase/config';
import { getUserProfile } from '@/src/lib/firebase/authService';
import {
  fetchUserVisiblePosts,
  subscribeUserFollowLists,
} from '@/src/lib/firebase/socialService';
import {
  deleteJournalEntry,
  fetchProfileJournals,
  updateJournalEntry,
} from '@/src/lib/firebase/journalService';
import { fetchProfileEvents } from '@/src/lib/firebase/eventService';
import { deleteStorageObjectByPath } from '@/src/lib/firebase/storageService';
import { uploadImageToCloudinary } from '@/src/lib/firebase/mediaService';
import {
  subscribeUserPresence,
  type UserPresenceState,
} from '@/src/lib/firebase/presenceService';
import type {
  JournalItem,
  PostItem,
  ProfileEventItem,
  UserProfile,
} from '@/src/types/tami';

type ProfileTab = 'all' | 'reels' | 'photos' | 'journals' | 'events';

export function ProfilePage() {
  const {
    currentUser,
    viewedProfileId,
    openUserProfile,
    followingIds,
    toggleFollowUser,
    startDirectConversation,
    startCall,
    isAuthenticated,
    logoutSession,
    updateProfile,
    verifiedUsersMap,
    isUserBlocked,
    blockedByUserIds,
    blockUserAccount,
    unblockUserAccount,
    contactAliases,
    resolveDisplayName,
    setAliasForContact,
    removeAliasForContact,
    posts,
    togglePinPost,
    toggleLikePost,
    conversations,
    unreadNotificationsCount,
    navigate,
    pushToast,
  } = useAppState();
  const { language, dict } = useLanguage();

  const isOtherProfile = Boolean(viewedProfileId && viewedProfileId !== currentUser.id);
  const targetUid = isOtherProfile && viewedProfileId ? viewedProfileId : currentUser.id;
  const isFollowingViewed = isOtherProfile && followingIds.includes(targetUid);
  const isBlockedViewed = isOtherProfile && isUserBlocked(targetUid);
  const isBlockedByTarget = isOtherProfile && blockedByUserIds.includes(targetUid);

  const [profilePresence, setProfilePresence] = useState<UserPresenceState>({
    isOnline: !isOtherProfile,
    inCall: false,
    status: !isOtherProfile ? 'online' : 'unknown',
    lastSeen: null,
    showLastSeen: true,
    presencePrivacy: 'everyone',
  });

  useEffect(() => {
    if (!targetUid || isBlockedByTarget) {
      setProfilePresence({
        isOnline: false,
        inCall: false,
        status: 'unknown',
        lastSeen: null,
        showLastSeen: false,
        presencePrivacy: 'nobody',
      });
      return;
    }
    const unsub = subscribeUserPresence(
      targetUid,
      (pres) => {
        setProfilePresence(pres);
      },
      {
        currentUid: currentUser.id,
        isBlocked: isBlockedViewed,
        isFollower: isFollowingViewed,
      }
    );
    return () => unsub();
  }, [targetUid, currentUser.id, isBlockedViewed, isFollowingViewed, isBlockedByTarget]);

  const [viewedUser, setViewedUser] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [otherPosts, setOtherPosts] = useState<PostItem[]>([]);
  const [journals, setJournals] = useState<JournalItem[]>([]);
  const [loadingJournals, setLoadingJournals] = useState(false);
  const [showArchivedJournals, setShowArchivedJournals] = useState(false);
  const [events, setEvents] = useState<ProfileEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [followLists, setFollowLists] = useState<{
    followerIds: string[];
    followingIds: string[];
    followers: UserProfile[];
    following: UserProfile[];
  }>({ followerIds: [], followingIds: [], followers: [], following: [] });

  const [tab, setTab] = useState<ProfileTab>('all');
  const [moreTabsOpen, setMoreTabsOpen] = useState(false);
  const moreTabsRef = useRef<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [optionsTriggerSignal, setOptionsTriggerSignal] = useState(0);
  const [viewAsVisitor, setViewAsVisitor] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);

  // Modals
  const [editModalState, setEditModalState] = useState<{
    open: boolean;
    section: 'info' | 'links' | 'privacy' | 'business';
  }>({ open: false, section: 'info' });
  const [composerState, setComposerState] = useState<{
    open: boolean;
    mode: 'post' | 'reel' | 'media';
  }>({ open: false, mode: 'post' });
  const [musicModalOpen, setMusicModalOpen] = useState(false);
  const [dashboardState, setDashboardState] = useState<{
    open: boolean;
    view: 'overview' | 'activity';
  }>({ open: false, view: 'overview' });
  const [journalComposerOpen, setJournalComposerOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<JournalItem | null>(null);
  const [detailJournal, setDetailJournal] = useState<JournalItem | null>(null);
  const [createEventSignal, setCreateEventSignal] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [savedPostsOpen, setSavedPostsOpen] = useState(false);
  const [cropMode, setCropMode] = useState<'avatar' | 'cover' | 'background' | null>(null);
  const [mediaViewerMode, setMediaViewerMode] = useState<'avatar' | 'cover' | null>(null);
  const [followModalMode, setFollowModalMode] = useState<'followers' | 'following' | null>(null);
  const [aliasEditOpen, setAliasEditOpen] = useState(false);
  const [isCallingProfile, setIsCallingProfile] = useState(false);
  const [aliasDraft, setAliasDraft] = useState('');

  useEffect(() => {
    if (!moreTabsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (!moreTabsRef.current?.contains(e.target as Node)) {
        setMoreTabsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [moreTabsOpen]);

  const profileObj = isOtherProfile ? viewedUser || currentUser : currentUser;
  const isOwner = !isOtherProfile;
  const effectiveIsViewAs = isOwner && viewAsVisitor;
  const isOwnerInteractive = isOwner && isAuthenticated && !effectiveIsViewAs;

  const matchedAdminEntry = isAuthenticated
    ? profileObj.businessAdmins?.find((a) => a.uid === currentUser.id)
    : undefined;
  const isBusinessAdmin = Boolean(
    isAuthenticated &&
      isOtherProfile &&
      (matchedAdminEntry ||
        (Array.isArray(profileObj.businessAdminUids) &&
          profileObj.businessAdminUids.includes(currentUser.id)))
  );
  const canPublishToProfile = isAuthenticated && ((isOwner && !effectiveIsViewAs) || isBusinessAdmin);

  // Load viewed user profile
  useEffect(() => {
    setTab('all');
    setSearchOpen(false);
    setSearchQuery('');
    setShowArchivedJournals(false);
    setAliasEditOpen(false);
    setMediaViewerMode(null);
    setViewAsVisitor(false);
    setFriendsModalOpen(false);
    if (!isOtherProfile || !viewedProfileId) {
      setViewedUser(null);
      return;
    }
    if (isBlockedByTarget) {
      setViewedUser(null);
      setLoadingProfile(false);
      return;
    }

    let cancelled = false;
    setLoadingProfile(true);
    getUserProfile(viewedProfileId)
      .then((profile) => {
        if (!cancelled) setViewedUser(profile);
      })
      .catch(() => {
        if (!cancelled) setViewedUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingProfile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOtherProfile, viewedProfileId, isBlockedByTarget]);

  // Real-time followers & following counts + user lists
  useEffect(() => {
    if (!targetUid || isBlockedByTarget || targetUid.startsWith('user-')) return;
    return subscribeUserFollowLists(targetUid, setFollowLists);
  }, [targetUid, isBlockedByTarget]);

  // Fetch posts for viewed profile
  const loadViewedPosts = useCallback(async () => {
    if (!isOtherProfile || !viewedProfileId || isBlockedByTarget) return;
    try {
      const list = await fetchUserVisiblePosts(
        viewedProfileId,
        isAuthenticated ? currentUser.id : null,
        isFollowingViewed || isBusinessAdmin
      );
      setOtherPosts(list);
    } catch {
      // Ignore transient errors
    }
  }, [
    isOtherProfile,
    viewedProfileId,
    isBlockedByTarget,
    isAuthenticated,
    currentUser.id,
    isFollowingViewed,
    isBusinessAdmin,
  ]);

  useEffect(() => {
    void loadViewedPosts();
  }, [loadViewedPosts, posts.length]);

  // Fetch real Journals from backend API (/api/journals)
  const loadJournals = useCallback(async () => {
    if (!targetUid || isBlockedByTarget || targetUid.startsWith('user-')) {
      setJournals([]);
      return;
    }
    setLoadingJournals(true);
    try {
      const list = await fetchProfileJournals(targetUid, {
        includeArchived: canPublishToProfile && showArchivedJournals,
      });
      setJournals(list);
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingJournals(false);
    }
  }, [targetUid, isBlockedByTarget, canPublishToProfile, showArchivedJournals]);

  useEffect(() => {
    void loadJournals();
  }, [loadJournals]);

  // Fetch real Events from backend API (/api/events)
  const loadEvents = useCallback(async () => {
    if (!targetUid || isBlockedByTarget || targetUid.startsWith('user-')) {
      setEvents([]);
      return;
    }
    setLoadingEvents(true);
    try {
      const list = await fetchProfileEvents(targetUid);
      setEvents(list);
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingEvents(false);
    }
  }, [targetUid, isBlockedByTarget]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const rawProfilePosts = useMemo(() => {
    const base = isOtherProfile
      ? otherPosts
      : posts.filter((p) => p.authorId === currentUser.id);
    const visibleBase = effectiveIsViewAs
      ? base.filter((p) => p.privacy === 'public')
      : base;
    return [...visibleBase].sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });
  }, [isOtherProfile, otherPosts, posts, currentUser.id, effectiveIsViewAs]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredPosts = useMemo(() => {
    if (!normalizedSearch) return rawProfilePosts;
    return rawProfilePosts.filter(
      (p) =>
        (p.content || '').toLowerCase().includes(normalizedSearch) ||
        (p.communityName || '').toLowerCase().includes(normalizedSearch)
    );
  }, [rawProfilePosts, normalizedSearch]);

  const filteredJournals = useMemo(() => {
    const visibleList = effectiveIsViewAs
      ? journals.filter((j) => j.visibility === 'public' && j.status !== 'archived')
      : journals;
    if (!normalizedSearch) return visibleList;
    return visibleList.filter((j) =>
      (j.content || '').toLowerCase().includes(normalizedSearch)
    );
  }, [journals, normalizedSearch, effectiveIsViewAs]);

  const filteredEvents = useMemo(() => {
    const visibleEvents = effectiveIsViewAs
      ? events.filter((ev) => ev.visibility === 'public' && ev.status !== 'cancelled')
      : events;
    if (!normalizedSearch) return visibleEvents;
    return visibleEvents.filter(
      (ev) =>
        ev.title.toLowerCase().includes(normalizedSearch) ||
        ev.description.toLowerCase().includes(normalizedSearch) ||
        (ev.location || '').toLowerCase().includes(normalizedSearch)
    );
  }, [events, normalizedSearch, effectiveIsViewAs]);

  const savedPosts = useMemo(() => posts.filter((p) => p.isSaved), [posts]);

  const knownConnections = useMemo(() => {
    const map = new Map<string, UserProfile>();
    [...followLists.followers, ...followLists.following].forEach((u) => {
      if (u.id && u.id !== currentUser.id) map.set(u.id, u);
    });
    return Array.from(map.values());
  }, [followLists.followers, followLists.following, currentUser.id]);

  const handleSaveCroppedImage = async (blob: Blob, onProgress: (pct: number) => void) => {
    await auth.authStateReady();
    const uid = auth.currentUser?.uid;
    if (!isAuthenticated || !uid) {
      throw new Error('Vui lòng đăng nhập tài khoản thật để tải ảnh lên.');
    }
    const mode = cropMode;
    if (!mode) return;
    if (blob.size > 20 * 1024 * 1024) {
      throw new Error('Ảnh vượt quá giới hạn 20 MB.');
    }
    const oldStoragePath =
      mode === 'avatar'
        ? currentUser.avatarStoragePath
        : mode === 'cover'
          ? currentUser.coverStoragePath
          : currentUser.customBackgroundStoragePath;
    const targetType = mode === 'avatar' ? 'avatar' : mode === 'cover' ? 'cover' : 'wallpaper';
    const fileName = `${mode}-${Date.now()}.jpg`;
    const res = await uploadImageToCloudinary({
      file: blob,
      fileName,
      targetType,
      onProgress,
    });
    if (mode === 'avatar') {
      await updateProfile({ avatarUrl: res.secure_url, avatarStoragePath: res.storagePath });
      pushToast('Cập nhật ảnh đại diện thành công.', 'success');
    } else if (mode === 'cover') {
      await updateProfile({ coverUrl: res.secure_url, coverStoragePath: res.storagePath });
      pushToast('Cập nhật ảnh bìa thành công.', 'success');
    } else if (mode === 'background') {
      await updateProfile({
        customBackgroundUrl: res.secure_url,
        customBackgroundStoragePath: res.storagePath,
      });
      pushToast('Cập nhật ảnh nền riêng thành công.', 'success');
    }
    if (oldStoragePath && oldStoragePath !== res.storagePath) {
      await deleteStorageObjectByPath(oldStoragePath);
    }
  };

  const handleRemoveProfileImage = async (mode: 'avatar' | 'cover' | 'background') => {
    if (!isOwner || !isAuthenticated) return;
    const oldPath =
      mode === 'avatar'
        ? currentUser.avatarStoragePath
        : mode === 'cover'
          ? currentUser.coverStoragePath
          : currentUser.customBackgroundStoragePath;
    if (mode === 'avatar') {
      await updateProfile({ avatarUrl: '', avatarStoragePath: '' });
      pushToast('Đã gỡ ảnh đại diện.', 'info');
    } else if (mode === 'cover') {
      await updateProfile({ coverUrl: '', coverStoragePath: '' });
      pushToast('Đã gỡ ảnh bìa.', 'info');
    } else if (mode === 'background') {
      await updateProfile({ customBackgroundUrl: '', customBackgroundStoragePath: '' });
      pushToast('Đã gỡ ảnh nền riêng.', 'info');
    }
    if (oldPath) {
      await deleteStorageObjectByPath(oldPath);
    }
  };

  const handleJournalSaved = (saved: JournalItem, isEdit: boolean) => {
    if (isEdit) {
      setJournals((prev) => prev.map((j) => (j.id === saved.id ? saved : j)));
    } else {
      setJournals((prev) => [saved, ...prev]);
    }
    if (detailJournal?.id === saved.id) {
      setDetailJournal(saved);
    }
  };

  const handleToggleJournalFeature = async (journal: JournalItem) => {
    try {
      const updated = await updateJournalEntry({
        journalId: journal.id,
        isFeatured: !journal.is_featured,
      });
      setJournals((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      if (detailJournal?.id === updated.id) setDetailJournal(updated);
      pushToast(
        updated.is_featured ? 'Đã đánh dấu nhật ký nổi bật.' : 'Đã bỏ nổi bật nhật ký.',
        'info'
      );
    } catch (err: any) {
      pushToast(err?.message || 'Không thể cập nhật nhật ký.', 'error');
    }
  };

  const handleToggleJournalArchive = async (journal: JournalItem) => {
    try {
      const nextStatus = journal.status === 'archived' ? 'active' : 'archived';
      const updated = await updateJournalEntry({
        journalId: journal.id,
        status: nextStatus,
      });
      setJournals((prev) => {
        if (!showArchivedJournals && updated.status === 'archived') {
          return prev.filter((j) => j.id !== updated.id);
        }
        return prev.map((j) => (j.id === updated.id ? updated : j));
      });
      if (detailJournal?.id === updated.id) setDetailJournal(updated);
      pushToast(
        updated.status === 'archived' ? 'Đã lưu trữ nhật ký.' : 'Đã khôi phục hiển thị nhật ký.',
        'info'
      );
    } catch (err: any) {
      pushToast(err?.message || 'Không thể cập nhật trạng thái lưu trữ.', 'error');
    }
  };

  const handleDeleteJournal = async (journal: JournalItem) => {
    try {
      await deleteJournalEntry(journal.id);
      setJournals((prev) => prev.filter((j) => j.id !== journal.id));
      if (detailJournal?.id === journal.id) setDetailJournal(null);
      pushToast('Đã xóa nhật ký.', 'info');
    } catch (err: any) {
      pushToast(err?.message || 'Không thể xóa nhật ký.', 'error');
    }
  };

  if (isOtherProfile && loadingProfile) {
    return (
      <div className="tami-profile-dark min-h-screen w-full bg-[#000000] text-white py-24 flex flex-col items-center justify-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#FB923C] border-t-transparent animate-spin" />
        <p className="text-xs text-[#9ca3af]">Đang tải hồ sơ...</p>
      </div>
    );
  }

  if (isOtherProfile && (isBlockedByTarget || !viewedUser)) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="tami-profile-dark min-h-screen w-full bg-[#000000] text-white pb-28"
      >
        <ProfileTopNavBar
          currentUser={currentUser}
          isOwnProfile={false}
          activeSection="profile"
          unreadNotificationsCount={unreadNotificationsCount}
          onNavigateHome={() => navigate('chat')}
          onSelectReels={() => navigate('feed')}
          onSelectFriends={() => openUserProfile(currentUser.id)}
          onNavigateNotifications={() => navigate('notifications')}
          onSelectAccount={() => openUserProfile(currentUser.id)}
        />
        <div className="px-4 py-10 max-w-md mx-auto text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#121212] border border-white/10 flex items-center justify-center text-[#9ca3af] mx-auto">
            <UserX strokeWidth={TAMI_ICON_STROKE} className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-white">Không tìm thấy tài khoản</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              Liên kết bạn đang truy cập có thể đã bị hỏng hoặc tài khoản này không còn khả dụng trên hệ thống Tami Chat.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('chat')}
            className="min-h-[40px] px-5 rounded-xl tami-fire-gradient text-white text-xs font-bold shadow-md"
          >
            Về Tin nhắn
          </button>
        </div>
      </motion.div>
    );
  }

  const displayProfileName = isOtherProfile
    ? resolveDisplayName(profileObj.id, profileObj.name)
    : profileObj.name;

  const profileVerInfo =
    profileObj.verificationStatus === 'verified'
      ? {
          verificationStatus: 'verified' as const,
          verificationType: profileObj.verificationType || 'personal',
          businessLegalName: profileObj.businessLegalName,
        }
      : verifiedUsersMap[profileObj.id];

  const followersDisplayCount =
    followLists.followerIds.length > 0 ? followLists.followerIds.length : profileObj.followersCount;
  const followingDisplayCount =
    followLists.followingIds.length > 0
      ? followLists.followingIds.length
      : profileObj.followingCount;

  const activeFollowUsers =
    followModalMode === 'followers' ? followLists.followers : followLists.following;

  const pinnedPost = rawProfilePosts.find((p) => p.isPinned) || null;
  const featuredJournal =
    filteredJournals.find(
      (j) =>
        j.status !== 'archived' &&
        (j.id === profileObj.featuredJournalId || j.is_featured)
    ) || null;
  const featuredEvent =
    filteredEvents.find(
      (ev) =>
        ev.status !== 'cancelled' &&
        (ev.id === profileObj.featuredEventId || ev.isFeatured)
    ) || null;

  const topNavSection: 'profile' | 'reels' | 'friends' = friendsModalOpen
    ? 'friends'
    : tab === 'reels'
      ? 'reels'
      : 'profile';

  const isMoreTabActive = tab === 'journals' || tab === 'events';
  const moreTabLabel =
    tab === 'journals' ? 'Nhật ký' : tab === 'events' ? 'Sự kiện' : 'Xem thêm';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="tami-profile-dark min-h-screen w-full bg-[#000000] text-white pb-28 sm:pb-32"
    >
      {/* 1. Top 5-Icon Navigation Bar */}
      <ProfileTopNavBar
        currentUser={currentUser}
        isOwnProfile={isOwner}
        activeSection={topNavSection}
        unreadNotificationsCount={unreadNotificationsCount}
        onNavigateHome={() => navigate('chat')}
        onSelectReels={() => setTab('reels')}
        onSelectFriends={() => setFriendsModalOpen(true)}
        onNavigateNotifications={() => navigate('notifications')}
        onSelectAccount={() => {
          setViewAsVisitor(false);
          setTab('all');
          if (!isOwner) {
            openUserProfile(currentUser.id);
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      {/* View-As Preview Mode Banner */}
      {effectiveIsViewAs && (
        <div className="px-4 py-2.5 bg-[#181818] border-b border-white/10 flex items-center justify-between gap-3 text-xs">
          <span className="inline-flex items-center gap-2 text-[#e4e4e7] font-semibold">
            <Eye className="w-4 h-4 text-[#FB923C] shrink-0" />
            <span>Đang xem dưới góc nhìn người khác</span>
          </span>
          <button
            type="button"
            onClick={() => setViewAsVisitor(false)}
            className="min-h-[30px] px-3 rounded-lg tami-fire-gradient text-white font-bold inline-flex items-center gap-1 shrink-0"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Thoát</span>
          </button>
        </div>
      )}

      {/* Compact Visitor Return Strip when viewing another user's profile */}
      {isOtherProfile && (
        <div className="px-4 py-2 bg-[#000000] border-b border-white/[0.06] flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => navigate('chat')}
            className="inline-flex items-center gap-1.5 font-bold text-[#d4d4d8] hover:text-white"
          >
            <ArrowLeft strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
            <span>{dict.common.backToHome}</span>
          </button>
          {isAuthenticated && (
            <button
              type="button"
              onClick={() => openUserProfile(currentUser.id)}
              className="font-bold text-[#FB923C] hover:underline"
            >
              Hồ sơ của tôi
            </button>
          )}
        </div>
      )}

      {/* 2. Cover + Overlay Controls + Music Bubble + Centered Overlapping Avatar + Identity + Action Row */}
      <ProfileHeaderHero
        profile={profileObj}
        displayName={displayProfileName}
        aliasValue={contactAliases[profileObj.id]?.alias}
        verification={profileVerInfo}
        presence={profilePresence}
        language={language}
        isOwner={isOwner}
        isOtherProfile={isOtherProfile}
        isViewAs={effectiveIsViewAs}
        isAuthenticated={isAuthenticated}
        followersCount={followersDisplayCount}
        followingCount={followingDisplayCount}
        onEditAvatar={() => setCropMode('avatar')}
        onEditCover={() => setCropMode('cover')}
        onViewAvatar={() => {
          if (profileObj.avatarUrl) setMediaViewerMode('avatar');
        }}
        onViewCover={() => {
          if (profileObj.coverUrl) setMediaViewerMode('cover');
        }}
        onOpenMusicEditor={() => setMusicModalOpen(true)}
        onOpenFollowers={() => setFollowModalMode('followers')}
        onOpenFollowing={() => setFollowModalMode('following')}
        onToggleSearch={() => setSearchOpen((v) => !v)}
        onOpenMoreMenu={() => setOptionsTriggerSignal((s) => s + 1)}
        onNavigateFeed={() => navigate('feed')}
        onToggleViewAs={() => setViewAsVisitor((v) => !v)}
        onOpenActivityLog={() => setDashboardState({ open: true, view: 'activity' })}
        onOpenPrivacySettings={() => setEditModalState({ open: true, section: 'privacy' })}
        onOpenEditProfile={() => setEditModalState({ open: true, section: 'info' })}
        aliasEditOpen={aliasEditOpen}
        aliasDraft={aliasDraft}
        onAliasDraftChange={setAliasDraft}
        onSaveAlias={async () => {
          await setAliasForContact(profileObj.id, aliasDraft);
          setAliasEditOpen(false);
        }}
        onRemoveAlias={async () => {
          await removeAliasForContact(profileObj.id);
          setAliasDraft('');
          setAliasEditOpen(false);
        }}
        actionSlot={
          <ProfileActionButtons
            profile={profileObj}
            isOwner={isOwner}
            isBusinessAdmin={isBusinessAdmin}
            adminRole={matchedAdminEntry?.role || (isOwner ? 'owner' : null)}
            isViewAs={effectiveIsViewAs}
            isAuthenticated={isAuthenticated}
            isFollowing={isFollowingViewed}
            isBlocked={isBlockedViewed}
            onOpenDashboard={() => setDashboardState({ open: true, view: 'overview' })}
            onCreatePost={() => setComposerState({ open: true, mode: 'post' })}
            onCreateReel={() => setComposerState({ open: true, mode: 'reel' })}
            onCreateMediaPost={() => setComposerState({ open: true, mode: 'media' })}
            onCreateJournal={() => {
              setEditingJournal(null);
              setJournalComposerOpen(true);
            }}
            onCreateEvent={() => {
              setTab('events');
              setCreateEventSignal((s) => s + 1);
            }}
            onEditProfile={() => setEditModalState({ open: true, section: 'info' })}
            onOpenVerification={() => setVerificationOpen(true)}
            onOpenBusinessSettings={() => setEditModalState({ open: true, section: 'business' })}
            onOpenSavedPosts={isOwnerInteractive ? () => setSavedPostsOpen(true) : undefined}
            onOpenActivityLog={
              isOwnerInteractive
                ? () => setDashboardState({ open: true, view: 'activity' })
                : undefined
            }
            onToggleViewAs={
              isOwner && isAuthenticated ? () => setViewAsVisitor((v) => !v) : undefined
            }
            onRemoveAvatar={() => void handleRemoveProfileImage('avatar')}
            onRemoveCover={() => void handleRemoveProfileImage('cover')}
            onNavigateSettings={() => navigate('settings')}
            onNavigateLogin={() => navigate('login')}
            onLogout={logoutSession}
            onToggleFollow={() => void toggleFollowUser(profileObj.id)}
            onMessage={async () => {
              if (!isAuthenticated) {
                pushToast('Vui lòng đăng nhập để nhắn tin.', 'warning');
                navigate('login');
                return;
              }
              try {
                await startDirectConversation(profileObj);
              } catch (err: any) {
                pushToast(
                  err?.message || 'Không thể mở cuộc trò chuyện với người dùng này.',
                  'error'
                );
              }
            }}
            onVoiceCall={async () => {
              if (isCallingProfile) return;
              setIsCallingProfile(true);
              try {
                await startCall(
                  profileObj.id,
                  displayProfileName,
                  false,
                  undefined,
                  profileObj.avatarUrl
                );
              } finally {
                window.setTimeout(() => setIsCallingProfile(false), 500);
              }
            }}
            onVideoCall={async () => {
              if (isCallingProfile) return;
              setIsCallingProfile(true);
              try {
                await startCall(
                  profileObj.id,
                  displayProfileName,
                  true,
                  undefined,
                  profileObj.avatarUrl
                );
              } finally {
                window.setTimeout(() => setIsCallingProfile(false), 500);
              }
            }}
            onShare={() => setShareOpen(true)}
            onCopyLink={async () => {
              const link = `${window.location.origin}/#/profile?uid=${encodeURIComponent(profileObj.id)}`;
              if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(link).catch(() => {});
              }
              pushToast('Đã sao chép liên kết hồ sơ.', 'success');
            }}
            onEditAlias={() => {
              setAliasDraft(contactAliases[profileObj.id]?.alias || '');
              setAliasEditOpen((v) => !v);
            }}
            onToggleBlock={() => {
              if (isBlockedViewed) {
                void unblockUserAccount(profileObj.id);
              } else {
                void blockUserAccount(profileObj.id);
              }
            }}
            optionsTriggerSignal={optionsTriggerSignal}
          />
        }
      />

      {/* Inline Search Bar (toggled by cover search button) */}
      {(searchOpen || normalizedSearch) && (
        <div className="px-4 py-2.5 bg-[#000000] border-t border-white/[0.08]">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#121212] border border-white/10">
            <Search strokeWidth={2} className="w-4 h-4 text-[#FB923C] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm bài viết, reels, nhật ký, sự kiện..."
              autoFocus={searchOpen}
              className="flex-1 bg-transparent text-xs text-white placeholder:text-[#71717a] focus:outline-none"
            />
            <LiquidGlassCloseButton
              size="xs"
              tone="dark"
              onClick={() => {
                setSearchQuery('');
                setSearchOpen(false);
              }}
              ariaLabel="Đóng tìm kiếm"
            />
          </div>
        </div>
      )}

      {/* 3. Content Category Tabs: Tất cả · Reels · Ảnh · Xem thêm ▾ */}
      <div className="px-4 py-2.5 bg-[#000000] border-t border-b border-white/[0.08] flex items-center gap-2 relative z-20">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`min-h-[34px] px-4 rounded-full text-[13px] font-bold transition-all ${
            tab === 'all'
              ? 'bg-[#FB923C]/18 text-[#FB923C] border border-[#FB923C]/35'
              : 'text-[#d4d4d8] hover:text-white hover:bg-white/[0.05]'
          }`}
        >
          Tất cả
        </button>

        <button
          type="button"
          onClick={() => setTab('reels')}
          className={`min-h-[34px] px-4 rounded-full text-[13px] font-bold transition-all ${
            tab === 'reels'
              ? 'bg-[#FB923C]/18 text-[#FB923C] border border-[#FB923C]/35'
              : 'text-[#d4d4d8] hover:text-white hover:bg-white/[0.05]'
          }`}
        >
          Reels
        </button>

        <button
          type="button"
          onClick={() => setTab('photos')}
          className={`min-h-[34px] px-4 rounded-full text-[13px] font-bold transition-all ${
            tab === 'photos'
              ? 'bg-[#FB923C]/18 text-[#FB923C] border border-[#FB923C]/35'
              : 'text-[#d4d4d8] hover:text-white hover:bg-white/[0.05]'
          }`}
        >
          Ảnh
        </button>

        <div ref={moreTabsRef} className="relative">
          <button
            type="button"
            onClick={() => setMoreTabsOpen((v) => !v)}
            aria-expanded={moreTabsOpen}
            className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-bold inline-flex items-center gap-1 transition-all ${
              isMoreTabActive
                ? 'bg-[#FB923C]/18 text-[#FB923C] border border-[#FB923C]/35'
                : 'text-[#d4d4d8] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <span>{moreTabLabel}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {moreTabsOpen && (
            <div className="absolute left-0 mt-2 w-56 rounded-2xl bg-[#181818]/98 backdrop-blur-xl border border-white/12 shadow-2xl p-1.5 z-40 space-y-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMoreTabsOpen(false);
                  setTab('journals');
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
              >
                <BookOpenText strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
                <span>Nhật ký cá nhân</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreTabsOpen(false);
                  setTab('events');
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
              >
                <Calendar strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FACC15]" />
                <span>Sự kiện</span>
              </button>

              {isOwnerInteractive && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreTabsOpen(false);
                      setSavedPostsOpen(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Bookmark strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-emerald-400" />
                    <span>Bài viết đã lưu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreTabsOpen(false);
                      setDashboardState({ open: true, view: 'activity' });
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Activity strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#F97316]" />
                    <span>Nhật ký hoạt động</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreTabsOpen(false);
                      setViewAsVisitor(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] flex items-center gap-2.5 font-semibold text-left text-white"
                  >
                    <Eye strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-zinc-300" />
                    <span>Xem dưới góc nhìn người khác</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. Tab Content Container */}
      <div className="bg-[#000000]">
        {tab === 'all' && (
          <>
            {/* Quick Intro Section ("Xem nhanh") */}
            <ProfileQuickIntroSection
              profile={profileObj}
              isOwnerInteractive={isOwnerInteractive}
              onEditIntro={() => setEditModalState({ open: true, section: 'info' })}
              onEditPrivacy={() => setEditModalState({ open: true, section: 'privacy' })}
            />

            {/* Friends Horizontal Strip ("Bạn bè") */}
            <ProfileFriendsSection
              profile={profileObj}
              currentUserId={currentUser.id}
              isOwnerInteractive={isOwnerInteractive}
              followers={followLists.followers}
              following={followLists.following}
              followerIds={followLists.followerIds}
              followingIds={followLists.followingIds}
              conversations={conversations}
              verifiedUsersMap={verifiedUsersMap}
              resolveDisplayName={resolveDisplayName}
              onSelectUser={(uid) => {
                setViewAsVisitor(false);
                openUserProfile(uid);
              }}
              externalOpen={friendsModalOpen}
              onExternalClose={() => setFriendsModalOpen(false)}
            />

            {/* Featured & Links (auto-hidden when empty) */}
            <div className="px-4 space-y-4">
              <ProfileFeaturedSection
                profile={profileObj}
                pinnedPost={pinnedPost}
                featuredJournal={featuredJournal}
                featuredEvent={featuredEvent}
                canManage={canPublishToProfile}
                onUnpinPost={(post) => void togglePinPost(post)}
                onOpenJournal={(j) => setDetailJournal(j)}
                onJumpToEvents={() => setTab('events')}
              />

              {(isOwnerInteractive || profileObj.profilePrivacy?.showContact !== false) && (
                <ProfileLinksSection profile={profileObj} />
              )}
            </div>

            {/* Posts Feed Section */}
            <section
              className="px-4 py-4 mt-1 border-t border-white/[0.08] space-y-3"
              aria-label="Bài viết trên hồ sơ"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-[17px] font-bold text-white tracking-tight">Bài viết</h2>
                  <span className="text-xs font-bold text-[#9ca3af] tabular-nums">
                    ({filteredPosts.length})
                  </span>
                </div>

                {canPublishToProfile && (
                  <button
                    type="button"
                    onClick={() => setComposerState({ open: true, mode: 'post' })}
                    className="min-h-[32px] px-3 rounded-xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-xs font-bold text-white inline-flex items-center gap-1.5"
                  >
                    <PenSquare className="w-3.5 h-3.5 text-[#FB923C]" />
                    <span>Đăng bài</span>
                  </button>
                )}
              </div>

              {filteredPosts.length === 0 ? (
                <EmptyState
                  icon={<MessageSquareText strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5" />}
                  title={normalizedSearch ? 'Không tìm thấy bài viết phù hợp' : dict.profile.emptyPostsTitle}
                  description={
                    normalizedSearch
                      ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem toàn bộ nội dung.'
                      : isOtherProfile || effectiveIsViewAs
                        ? 'Người dùng này chưa có bài viết công khai nào.'
                        : dict.profile.emptyPostsDesc
                  }
                  actionLabel={
                    canPublishToProfile && !normalizedSearch ? 'Đăng bài viết đầu tiên' : undefined
                  }
                  onAction={
                    canPublishToProfile && !normalizedSearch
                      ? () => setComposerState({ open: true, mode: 'post' })
                      : undefined
                  }
                />
              ) : (
                <div className="space-y-3.5">
                  {filteredPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      canManageAsBusinessAdmin={isBusinessAdmin}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'reels' && (
          <ProfileReelsTab
            posts={filteredPosts}
            canManage={canPublishToProfile}
            onCreateReel={() => setComposerState({ open: true, mode: 'reel' })}
            onToggleLike={(postId) => void toggleLikePost(postId)}
          />
        )}

        {tab === 'photos' && (
          <ProfileMediaTab posts={filteredPosts} journals={filteredJournals} />
        )}

        {tab === 'journals' && (
          <div className="px-4 py-4">
            <JournalFeedSection
              journals={filteredJournals}
              loading={loadingJournals}
              canManage={canPublishToProfile}
              showArchived={showArchivedJournals}
              onToggleShowArchived={setShowArchivedJournals}
              verification={profileVerInfo}
              onCreateJournal={() => {
                setEditingJournal(null);
                setJournalComposerOpen(true);
              }}
              onOpenDetail={(j) => setDetailJournal(j)}
              onEditJournal={(j) => {
                setEditingJournal(j);
                setJournalComposerOpen(true);
              }}
              onToggleFeature={(j) => void handleToggleJournalFeature(j)}
              onToggleArchive={(j) => void handleToggleJournalArchive(j)}
              onDeleteJournal={handleDeleteJournal}
            />
          </div>
        )}

        {tab === 'events' && (
          <div className="px-4 py-4">
            <ProfileEventsTab
              events={filteredEvents}
              loading={loadingEvents}
              targetProfile={profileObj}
              canManage={canPublishToProfile}
              isBusinessAdmin={isBusinessAdmin}
              openCreateSignal={createEventSignal}
              onEventsChange={setEvents}
            />
          </div>
        )}
      </div>

      {/* Interactive Image Cropper for Avatar / Cover */}
      <ImageCropModal
        open={cropMode !== null}
        onClose={() => setCropMode(null)}
        title={
          cropMode === 'avatar'
            ? 'Cập nhật ảnh đại diện'
            : cropMode === 'cover'
              ? 'Cập nhật ảnh bìa hồ sơ'
              : 'Cập nhật ảnh nền riêng'
        }
        aspectRatio={cropMode === 'avatar' ? 1 : cropMode === 'cover' ? 16 / 5 : 16 / 10}
        circleMask={cropMode === 'avatar'}
        outputWidth={cropMode === 'avatar' ? 640 : 1440}
        initialImageUrl={
          cropMode === 'avatar'
            ? currentUser.avatarUrl || null
            : cropMode === 'cover'
              ? currentUser.coverUrl || null
              : currentUser.customBackgroundUrl || null
        }
        onSaveCropped={handleSaveCroppedImage}
      />

      {/* Music Status Bubble Modal */}
      {isOwner && (
        <ProfileMusicModal
          open={musicModalOpen}
          onClose={() => setMusicModalOpen(false)}
          currentMusic={currentUser.musicStatus || null}
          onSave={async (musicStatus) => {
            await updateProfile({ musicStatus });
            pushToast(
              musicStatus ? 'Đã cập nhật bài hát trạng thái.' : 'Đã gỡ bài hát trạng thái.',
              'success'
            );
          }}
        />
      )}

      {/* Creator Dashboard & Activity Log Modal */}
      {isOwner && (
        <ProfileCreatorDashboardModal
          open={dashboardState.open}
          initialView={dashboardState.view}
          onClose={() => setDashboardState((s) => ({ ...s, open: false }))}
          profile={profileObj}
          posts={rawProfilePosts}
          journals={journals}
          events={events}
          followersCount={followersDisplayCount}
          followingCount={followingDisplayCount}
          onCreatePost={() => setComposerState({ open: true, mode: 'post' })}
          onCreateReel={() => setComposerState({ open: true, mode: 'reel' })}
          onOpenPrivacy={() => setEditModalState({ open: true, section: 'privacy' })}
          onToggleViewAs={() => setViewAsVisitor((v) => !v)}
        />
      )}

      {/* Post / Reel / Media Composer Modal */}
      <ProfileComposerModal
        open={composerState.open}
        initialMode={composerState.mode}
        onClose={() => setComposerState((s) => ({ ...s, open: false }))}
        targetProfile={profileObj}
        targetVerification={profileVerInfo}
        isBusinessAdmin={isBusinessAdmin}
      />

      {/* Dedicated Journal Composer Modal */}
      <JournalComposerModal
        open={journalComposerOpen}
        onClose={() => {
          setJournalComposerOpen(false);
          setEditingJournal(null);
        }}
        targetProfile={profileObj}
        targetVerification={profileVerInfo}
        isBusinessAdmin={isBusinessAdmin}
        knownConnections={knownConnections}
        journalToEdit={editingJournal}
        onSaved={handleJournalSaved}
      />

      {/* Full Journal Reader Modal */}
      <JournalDetailModal
        journal={detailJournal}
        onClose={() => setDetailJournal(null)}
        verification={profileVerInfo}
        canManage={canPublishToProfile}
        onEdit={(j) => {
          setEditingJournal(j);
          setJournalComposerOpen(true);
        }}
        onToggleFeature={(j) => void handleToggleJournalFeature(j)}
        onToggleArchive={(j) => void handleToggleJournalArchive(j)}
        onDelete={(j) => void handleDeleteJournal(j)}
      />

      {/* Edit Profile & Privacy Modal */}
      <ProfileEditModal
        open={editModalState.open}
        initialSection={editModalState.section}
        onClose={() => setEditModalState((s) => ({ ...s, open: false }))}
        profile={currentUser}
        onSave={async (patch) => {
          await updateProfile(patch);
          pushToast('Đã lưu thay đổi trang cá nhân.', 'success');
        }}
      />

      {/* Share Profile Modal */}
      <ProfileShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        profile={profileObj}
        displayName={displayProfileName}
        verification={profileVerInfo}
      />

      {/* Followers / Following Users Modal */}
      <Modal
        open={followModalMode !== null}
        onClose={() => setFollowModalMode(null)}
        title={followModalMode === 'followers' ? 'Người theo dõi' : 'Đang theo dõi'}
        maxWidthClass="max-w-md"
        darkSurface
      >
        {activeFollowUsers.length === 0 ? (
          <p className="text-sm text-[#9ca3af] text-center py-8">
            {followModalMode === 'followers'
              ? 'Chưa có người theo dõi nào.'
              : 'Chưa theo dõi tài khoản nào.'}
          </p>
        ) : (
          <div className="divide-y divide-white/[0.08] max-h-80 overflow-y-auto">
            {activeFollowUsers.map((person) => {
              const isSelf = person.id === currentUser.id;
              const isFol = followingIds.includes(person.id);
              const personVer =
                person.verificationStatus === 'verified'
                  ? {
                      verificationStatus: 'verified' as const,
                      verificationType: person.verificationType || 'personal',
                      businessLegalName: person.businessLegalName,
                    }
                  : verifiedUsersMap[person.id];

              return (
                <div
                  key={person.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFollowModalMode(null);
                      openUserProfile(person.id);
                    }}
                    className="flex items-center gap-3 min-w-0 text-left group"
                  >
                    <Avatar
                      src={person.avatarUrl}
                      name={resolveDisplayName(person.id, person.name)}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white group-hover:text-[#FB923C] truncate flex items-center gap-1">
                        <span className="truncate">
                          {resolveDisplayName(person.id, person.name)}
                        </span>
                        {personVer?.verificationStatus === 'verified' && (
                          <VerifiedGradientBadge
                            type={personVer.verificationType || 'personal'}
                            size={13}
                            businessName={personVer.businessLegalName}
                          />
                        )}
                      </p>
                      <p className="text-xs text-[#9ca3af] truncate">
                        @{person.username}
                      </p>
                    </div>
                  </button>
                  {!isSelf && isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => void toggleFollowUser(person.id)}
                      className={`min-h-[32px] px-3 rounded-xl text-xs font-bold shrink-0 ${
                        isFol
                          ? 'bg-white/[0.08] text-[#d4d4d8]'
                          : 'tami-fire-gradient text-white'
                      }`}
                    >
                      {isFol ? dict.common.following : dict.common.follow}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Owner Verification Center Modal */}
      {isOwner && (
        <Modal
          open={verificationOpen}
          onClose={() => setVerificationOpen(false)}
          title="Xác minh tài khoản Tami"
          maxWidthClass="max-w-2xl"
          darkSurface
        >
          <div className="max-h-[75vh] overflow-y-auto pr-1">
            <AccountVerificationSection />
          </div>
        </Modal>
      )}

      {/* Owner Saved Posts Drawer Modal */}
      {isOwner && (
        <Modal
          open={savedPostsOpen}
          onClose={() => setSavedPostsOpen(false)}
          title="Bài viết đã lưu"
          maxWidthClass="max-w-2xl"
          darkSurface
        >
          <div className="max-h-[75vh] overflow-y-auto pr-1 space-y-4">
            {savedPosts.length === 0 ? (
              <EmptyState
                icon={<Bookmark strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5" />}
                title={dict.profile.emptySavedTitle}
                description={dict.profile.emptySavedDesc}
              />
            ) : (
              savedPosts.map((post) => <PostCard key={post.id} post={post} />)
            )}
          </div>
        </Modal>
      )}

      {/* Profile Avatar / Cover Protected Media Viewer Modal */}
      <ProfileProtectedMediaModal
        open={mediaViewerMode !== null}
        onClose={() => setMediaViewerMode(null)}
        imageUrl={mediaViewerMode === 'cover' ? profileObj.coverUrl : profileObj.avatarUrl}
        mediaType={mediaViewerMode || 'avatar'}
        displayName={displayProfileName}
        isProtected={
          isOwner
            ? currentUser.protectProfileMedia ??
              (() => {
                try {
                  return localStorage.getItem('tami_avatar_protection') !== 'false';
                } catch {
                  return true;
                }
              })()
            : profileObj.protectProfileMedia !== false
        }
        onCaptureBlockedNotice={(msg) => pushToast(msg, 'warning')}
      />
    </motion.div>
  );
}
