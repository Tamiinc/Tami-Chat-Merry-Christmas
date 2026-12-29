import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  Check,
  Download,
  Edit3,
  FileText,
  Pin,
  Reply,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  ActionIconButton,
  ActionIconComment,
  ActionIconCopy,
  ActionIconDislike,
  ActionIconEye,
  ActionIconLike,
  ActionIconMore,
  ActionIconShare,
  ActionIconSpeak,
} from '@/src/components/ui/ActionIconBar';
import { TamiFormatToolbar, TamiRichText } from '@/src/components/ui/TamiRichText';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { LiquidGlassCloseButton } from '@/src/components/ui/LiquidGlassCloseButton';
import { Avatar } from '@/src/components/ui/Avatar';
import { SmartImage } from '@/src/components/ui/SmartImage';
import {
  PrivacySvgIcon,
  TAMI_ICON_STROKE,
  VerifiedGradientBadge,
} from '@/src/components/ui/TamiIcons';
import { useAppState } from '@/src/context/AppStateContext';
import { useLanguage } from '@/src/context/LanguageContext';
import {
  recordFirestorePostView,
  subscribePostComments,
} from '@/src/lib/firebase/socialService';
import { formatFileSize, getFileCategoryMeta } from '@/src/lib/firebase/storageService';
import type { PostComment, PostItem, PostMediaItem, PostPrivacy } from '@/src/types/tami';

interface PostCardProps {
  post: PostItem;
  compact?: boolean;
  canManageAsBusinessAdmin?: boolean;
}

export function PostCard({
  post,
  compact = false,
  canManageAsBusinessAdmin = false,
}: PostCardProps) {
  const {
    isAuthenticated,
    followingIds,
    toggleFollowUser,
    toggleLikePost,
    toggleSavePost,
    addCommentToPost,
    deleteCommentFromPost,
    editPost,
    togglePinPost,
    removePost,
    sharePost,
    openUserProfile,
    currentUser,
    verifiedUsersMap,
    navigate,
    openCommunity,
  } = useAppState();
  const { dict } = useLanguage();

  const [showComments, setShowComments] = useState(false);
  const [liveComments, setLiveComments] = useState<PostComment[]>(post.comments || []);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    parentId: string;
    replyToName: string;
  } | null>(null);

  const [expandedText, setExpandedText] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);
  const [editPrivacy, setEditPrivacy] = useState<PostPrivacy>(post.privacy || 'public');
  const [editMedia, setEditMedia] = useState<PostMediaItem[]>(post.media || []);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [optimisticViewAdded, setOptimisticViewAdded] = useState(false);
  const [dislikedPost, setDislikedPost] = useState(false);
  const [copiedPost, setCopiedPost] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [speakingPost, setSpeakingPost] = useState(false);
  const [copyPostTimerRef, moreMenuRef, cardAnchorRef] = [
    useRef<number | null>(null),
    useRef<HTMLDivElement | null>(null),
    useRef<HTMLDivElement | null>(null),
  ];
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isOwnPost = isAuthenticated && post.authorId === currentUser.id;
  const canManagePost = isOwnPost || (isAuthenticated && canManageAsBusinessAdmin);
  const isFollowingAuthor = followingIds.includes(post.authorId);
  const displayAuthorName = isOwnPost ? currentUser.name : post.authorName;
  const displayAuthorUsername = isOwnPost ? currentUser.username : post.authorUsername;
  const displayAuthorAvatar = isOwnPost ? currentUser.avatarUrl : post.authorAvatar;
  const authorVerification = isOwnPost
    ? currentUser.verificationStatus === 'verified'
      ? {
          verificationStatus: 'verified' as const,
          verificationType: currentUser.verificationType || 'personal',
          businessLegalName: currentUser.businessLegalName,
        }
      : undefined
    : verifiedUsersMap[post.authorId];

  useEffect(() => {
    if (!showComments) return;
    const unsub = subscribePostComments(post.id, setLiveComments);
    return () => unsub();
  }, [showComments, post.id]);

  useEffect(() => {
    if (post.isLiked && dislikedPost) {
      setDislikedPost(false);
    }
  }, [post.isLiked, dislikedPost]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (moreMenuRef.current && target && moreMenuRef.current.contains(target)) return;
      setMoreMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  useEffect(() => {
    return () => {
      if (copyPostTimerRef.current !== null) {
        window.clearTimeout(copyPostTimerRef.current);
      }
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const isInteractiveTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(
      target.closest(
        'button, a, input, textarea, select, video, audio, [role="button"], [role="menuitem"], [data-no-long-press]'
      )
    );
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button && e.button !== 0) return;
    if (editing || confirmDelete || moreMenuOpen || lightboxUrl) return;
    if (isInteractiveTarget(e.target)) return;
    cancelLongPress();
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressOriginRef.current = null;
      try {
        navigator.vibrate?.(18);
      } catch {
        // Ignore haptics unsupported
      }
      setMoreMenuOpen(true);
    }, 450);
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) {
      cancelLongPress();
    }
  };

  const handleCardContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (editing || confirmDelete || lightboxUrl) return;
    if (isInteractiveTarget(e.target)) return;
    const selectedText = window.getSelection?.()?.toString().trim();
    if (selectedText) return;
    e.preventDefault();
    setMoreMenuOpen(true);
  };

  // Real deduplicated view recording after post stays >= 50% visible for 800ms
  useEffect(() => {
    if (!isAuthenticated || !currentUser.id || !post.id || post.id.startsWith('post-')) {
      return;
    }
    const target = cardAnchorRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    let timerId: number | null = null;
    let settled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || settled) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
          if (timerId === null) {
            timerId = window.setTimeout(() => {
              settled = true;
              observer.disconnect();
              void recordFirestorePostView(post.id).then((added) => {
                if (added) setOptimisticViewAdded(true);
              });
            }, 800);
          }
        } else if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
      },
      { threshold: [0.45] }
    );

    observer.observe(target);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      observer.disconnect();
    };
  }, [isAuthenticated, currentUser.id, post.id]);

  const privacyLabel =
    post.privacy === 'followers'
      ? dict.home.privacyFollowers
      : post.privacy === 'private'
        ? dict.home.privacyPrivate
        : dict.home.privacyPublic;

  const mediaList = useMemo(() => {
    if (post.media && post.media.length > 0) return post.media;
    if (post.imageUrl) {
      return [{ id: 'single-img', url: post.imageUrl, type: 'image' as const }];
    }
    return [];
  }, [post.media, post.imageUrl]);

  const topComments = useMemo(
    () => liveComments.filter((c) => !c.parentId),
    [liveComments]
  );

  const repliesByParent = useMemo(() => {
    const map = new Map<string, PostComment[]>();
    for (const c of liveComments) {
      if (c.parentId) {
        const list = map.get(c.parentId) || [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    return map;
  }, [liveComments]);

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    const text = commentText.trim();
    const target = replyTarget;
    setCommentText('');
    setReplyTarget(null);
    setShowComments(true);
    await addCommentToPost(post.id, text, target?.parentId, target?.replyToName);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editContent.trim() && editMedia.length === 0) {
      setEditError('Bài viết cần có nội dung văn bản hoặc ít nhất 1 tệp đính kèm.');
      return;
    }
    setEditError('');
    setSavingEdit(true);
    try {
      await editPost(post.id, {
        content: editContent.trim(),
        privacy: editPrivacy,
        media: editMedia,
      });
      setEditing(false);
    } catch (err: any) {
      setEditError(err?.message || 'Không thể lưu thay đổi bài viết.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmRemovePost = async () => {
    setDeletingPost(true);
    setEditError('');
    try {
      await removePost(post.id);
    } catch (err: any) {
      setEditError(err?.message || 'Không thể xóa bài viết.');
    } finally {
      setDeletingPost(false);
    }
  };

  const safeContent = typeof post.content === 'string' ? post.content : '';
  const shouldTruncate = !expandedText && safeContent.length > 360;
  const visibleText = useMemo(() => {
    if (!shouldTruncate) return safeContent;
    let slice = safeContent.slice(0, 360).trimEnd();
    // Avoid breaking an inline <badge ...>...</badge> tag
    const lastOpenBadge = slice.lastIndexOf('<badge');
    if (lastOpenBadge !== -1 && slice.indexOf('</badge>', lastOpenBadge) === -1) {
      const closeInFull = safeContent.indexOf('</badge>', lastOpenBadge);
      if (closeInFull !== -1) {
        slice = safeContent.slice(0, closeInFull + '</badge>'.length);
      }
    }
    // Avoid leaving an unclosed fenced code block
    const fenceCount = (slice.match(/```/g) || []).length;
    if (fenceCount % 2 === 1) {
      slice += '\n```';
    }
    return `${slice}...`;
  }, [safeContent, shouldTruncate]);

  const handleCopyPost = async () => {
    const fallbackUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/?post=${post.id}` : '';
    const textToCopy = safeContent.trim() || fallbackUrl;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedPost(true);
      if (copyPostTimerRef.current !== null) {
        window.clearTimeout(copyPostTimerRef.current);
      }
      copyPostTimerRef.current = window.setTimeout(() => {
        setCopiedPost(false);
        copyPostTimerRef.current = null;
      }, 600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleToggleSpeakPost = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingPost) {
      window.speechSynthesis.cancel();
      setSpeakingPost(false);
      return;
    }
    const text = safeContent.trim();
    if (!text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'vi-VN';
    utterance.onend = () => setSpeakingPost(false);
    utterance.onerror = () => setSpeakingPost(false);
    setSpeakingPost(true);
    window.speechSynthesis.speak(utterance);
  };

  const displayedViews = useMemo(() => {
    const base = Math.max(0, post.viewsCount ?? 0);
    return optimisticViewAdded && base === 0 ? 1 : base;
  }, [post.viewsCount, optimisticViewAdded]);

  const visualMedia = useMemo(
    () => mediaList.filter((m) => m.type === 'image' || m.type === 'video'),
    [mediaList]
  );
  const fileMedia = useMemo(
    () => mediaList.filter((m) => m.type === 'file'),
    [mediaList]
  );

  return (
    <GlassCard
      padding={compact ? 'sm' : 'md'}
      className="space-y-4 select-text"
      onPointerDown={handleCardPointerDown}
      onPointerMove={handleCardPointerMove}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onContextMenu={handleCardContextMenu}
    >
      <div ref={cardAnchorRef} className="sr-only" aria-hidden="true" />
      {post.isPinned && (
        <div className="tami-post-pin-badge inline-flex items-center gap-1.5 text-[11px] font-bold text-[#B91C1C] dark:text-[#FBBF24] bg-[#DC2626]/12 border border-[#F59E0B]/30 px-2.5 py-1 rounded-lg">
          <Pin strokeWidth={TAMI_ICON_STROKE} className="w-3 h-3" />
          <span>Bài viết đã ghim</span>
        </div>
      )}
      {/* Header: Author, Timestamp, Privacy & Owner / Follow Actions */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => openUserProfile(post.authorId)}
            className="rounded-full focus:outline-none focus:ring-2 focus:ring-[#F59E0B] shrink-0 transition-transform hover:scale-105"
            aria-label={displayAuthorName}
          >
            <Avatar src={displayAuthorAvatar} name={displayAuthorName} size="md" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0 flex-nowrap whitespace-nowrap overflow-hidden">
              <button
                type="button"
                onClick={() => openUserProfile(post.authorId)}
                className="text-[14.5px] font-bold text-[var(--tami-text-primary)] hover:text-[var(--tami-accent-text)] transition-colors truncate min-w-0 text-left leading-tight"
              >
                {displayAuthorName}
              </button>
              {authorVerification?.verificationStatus === 'verified' && (
                <VerifiedGradientBadge
                  type={authorVerification.verificationType || 'personal'}
                  size={18}
                  businessName={authorVerification.businessLegalName}
                />
              )}
              <span className="hidden sm:inline text-xs text-[var(--tami-text-muted)] truncate min-w-0 shrink">
                @{displayAuthorUsername}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[var(--tami-text-muted)] flex-nowrap whitespace-nowrap overflow-hidden mt-0.5 leading-tight">
              <span className="shrink-0">{post.createdAt}</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span
                className="inline-flex items-center gap-1 text-[var(--tami-text-secondary)] shrink-0"
                title={privacyLabel}
              >
                <PrivacySvgIcon privacy={post.privacy || 'public'} className="w-3.5 h-3.5 shrink-0" />
                <span className="sr-only sm:not-sr-only">{privacyLabel}</span>
              </span>
              {post.communityName && (
                <>
                  <span aria-hidden="true" className="shrink-0">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      post.communityId ? openCommunity(post.communityId) : navigate('community')
                    }
                    className="font-semibold text-[var(--tami-text-secondary)] hover:text-[var(--tami-accent-text)] transition-colors truncate min-w-0"
                  >
                    {post.communityName}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center shrink-0">
          <ActionIconButton
            aria-label="Tùy chọn bài viết"
            title="Nhấn giữ bài viết hoặc bấm để xem tùy chọn"
            aria-haspopup="dialog"
            aria-expanded={moreMenuOpen}
            onClick={() => setMoreMenuOpen(true)}
            className="w-9 h-9 p-2"
          >
            <ActionIconMore className="w-[19px] h-[19px]" />
          </ActionIconButton>
        </div>
      </div>

      {/* Inline Delete Confirmation */}
      {confirmDelete && canManagePost && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs">
          <span className="font-semibold text-red-500">Xác nhận xóa vĩnh viễn bài viết này?</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-1.5 rounded-lg tami-glass-subtle font-bold text-[var(--tami-text-secondary)]"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deletingPost}
              onClick={() => void handleConfirmRemovePost()}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {deletingPost ? 'Đang xóa...' : 'Xóa'}
            </button>
          </div>
        </div>
      )}

      {/* Inline Post Editor */}
      {editing && canManagePost ? (
        <form onSubmit={handleSaveEdit} className="space-y-3 tami-glass-subtle p-3.5 rounded-2xl">
          <TamiFormatToolbar
            value={editContent}
            onChange={setEditContent}
            textareaRef={editTextareaRef}
          />
          <textarea
            ref={editTextareaRef}
            rows={3}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            className="w-full rounded-2xl p-2.5 bg-black/10 dark:bg-white/5 text-sm text-[var(--tami-text-primary)] resize-none focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
          />
          {editMedia.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {editMedia.map((m) => (
                <div
                  key={m.id}
                  className="relative w-20 h-20 rounded-xl overflow-hidden border border-[var(--tami-glass-border)] bg-black/30 flex items-center justify-center"
                >
                  {m.type === 'video' ? (
                    <video src={m.url} className="w-full h-full object-cover" />
                  ) : m.type === 'file' ? (
                    <div className="p-1.5 text-center text-[10px] text-[var(--tami-text-secondary)] truncate w-full">
                      <FileText className="w-5 h-5 mx-auto mb-0.5 text-[#F59E0B]" />
                      <span className="truncate block">{m.name || 'Tệp'}</span>
                    </div>
                  ) : (
                    <img src={m.url} alt={m.name || 'media'} className="w-full h-full object-cover" />
                  )}
                  <LiquidGlassCloseButton
                    size="xs"
                    tone="dark"
                    accent="danger"
                    onClick={() => setEditMedia((prev) => prev.filter((item) => item.id !== m.id))}
                    ariaLabel="Gỡ tệp đính kèm"
                    className="!absolute top-1 right-1"
                  />
                </div>
              ))}
            </div>
          )}
          {editError && (
            <p className="text-xs font-semibold text-red-400" role="alert">
              {editError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={editPrivacy}
              onChange={(e) => setEditPrivacy(e.target.value as PostPrivacy)}
              aria-label="Quyền riêng tư bài viết"
              className="min-h-[36px] px-3 rounded-xl tami-glass-subtle text-xs font-semibold text-[var(--tami-text-primary)]"
            >
              <option value="public" className="bg-[var(--tami-canvas-elevated)]">
                {dict.home.privacyPublic}
              </option>
              <option value="followers" className="bg-[var(--tami-canvas-elevated)]">
                {dict.home.privacyFollowers}
              </option>
              <option value="private" className="bg-[var(--tami-canvas-elevated)]">
                {dict.home.privacyPrivate}
              </option>
            </select>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setEditError('');
                }}
                className="min-h-[36px] px-3 rounded-xl tami-glass-subtle text-xs font-bold text-[var(--tami-text-secondary)]"
              >
                {dict.common.cancel}
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[36px] px-3.5 rounded-xl tami-gradient text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Check strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                <span>{savingEdit ? 'Đang lưu...' : dict.common.save}</span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        safeContent && (
          <div className="space-y-1.5">
            <TamiRichText
              text={visibleText}
              tone="auto"
              className="text-[var(--tami-text-primary)]"
            />
            {safeContent.length > 360 && (
              <button
                type="button"
                onClick={() => setExpandedText((v) => !v)}
                className="text-xs font-bold text-[var(--tami-accent-text)] hover:underline"
              >
                {expandedText ? 'Thu gọn' : 'Xem thêm'}
              </button>
            )}
          </div>
        )
      )}

      {/* Multi-Media Gallery (Images + Videos) */}
      {visualMedia.length > 0 && (
        <div
          className={`grid gap-2 ${
            visualMedia.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {visualMedia.map((m) =>
            m.type === 'video' ? (
              <div
                key={m.id}
                className="overflow-hidden rounded-xl border border-[var(--tami-glass-border)] bg-black"
              >
                <video
                  src={m.url}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-80 object-contain"
                />
              </div>
            ) : (
              <button
                key={m.id}
                type="button"
                onClick={() => setLightboxUrl(m.url)}
                className="overflow-hidden rounded-xl border border-[var(--tami-glass-border)] block w-full text-left group focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              >
                <SmartImage
                  src={m.url}
                  alt={m.name || post.authorName}
                  className="w-full h-56 sm:h-72 object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  fallbackLabel={post.communityName || post.authorName}
                />
              </button>
            )
          )}
        </div>
      )}

      {/* Safe Document / File Attachments */}
      {fileMedia.length > 0 && (
        <div className="space-y-2">
          {fileMedia.map((fileItem) => {
            const meta = getFileCategoryMeta(fileItem.name, fileItem.mimeType);
            const safeHref = /^https?:\/\//i.test(fileItem.url) ? fileItem.url : '#';
            return (
              <a
                key={fileItem.id}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                download={fileItem.name || 'tami-attachment'}
                className="flex items-center justify-between gap-3 p-3 rounded-xl tami-glass-subtle border border-[var(--tami-glass-border)] hover:border-[#F59E0B]/45 transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border shrink-0 ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate group-hover:text-[var(--tami-accent-text)]">
                      {fileItem.name || 'Tài liệu đính kèm'}
                    </p>
                    {typeof fileItem.size === 'number' && fileItem.size > 0 && (
                      <p className="text-[11px] text-[var(--tami-text-muted)]">
                        {formatFileSize(fileItem.size)}
                      </p>
                    )}
                  </div>
                </div>
                <Download
                  strokeWidth={TAMI_ICON_STROKE}
                  className="w-4 h-4 text-[var(--tami-text-muted)] group-hover:text-[#F59E0B] shrink-0"
                />
              </a>
            );
          })}
        </div>
      )}

      {/* Action Bar */}
      <div className="pt-2 border-t border-[var(--tami-divider)] flex items-center justify-between gap-1 flex-nowrap">
        <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
          <ActionIconButton
            pressed={Boolean(post.isLiked)}
            onClick={() => {
              if (!post.isLiked) setDislikedPost(false);
              void toggleLikePost(post.id);
            }}
            aria-label={dict.common.like}
            title={dict.common.like}
            className="min-h-[38px] px-2 sm:px-2.5 gap-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <ActionIconLike className="w-[19px] h-[19px] shrink-0" />
            <span className="tabular-nums">{post.likesCount}</span>
          </ActionIconButton>

          <ActionIconButton
            pressed={dislikedPost}
            onClick={() => {
              const next = !dislikedPost;
              setDislikedPost(next);
              if (next && post.isLiked) {
                void toggleLikePost(post.id);
              }
            }}
            aria-label="Không thích"
            title="Không thích"
            className="min-w-[36px] min-h-[38px] p-2 shrink-0"
          >
            <ActionIconDislike className="w-[19px] h-[19px]" />
          </ActionIconButton>

          <ActionIconButton
            pressed={showComments}
            onClick={() => setShowComments((prev) => !prev)}
            aria-label={dict.common.comment}
            title={dict.common.comment}
            className="min-h-[38px] px-2 sm:px-2.5 gap-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <ActionIconComment className="w-[19px] h-[19px] shrink-0" />
            <span className="tabular-nums">{post.commentsCount}</span>
          </ActionIconButton>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <div
            className="min-h-[36px] px-1.5 sm:px-2 inline-flex items-center gap-1 text-xs font-medium text-[#6b7280] dark:text-[#b5b8c2] whitespace-nowrap"
            title={`${displayedViews.toLocaleString('vi-VN')} lượt xem`}
            aria-label={`${displayedViews} lượt xem`}
          >
            <ActionIconEye className="w-[18px] h-[18px] shrink-0" />
            <span className="tabular-nums">{displayedViews.toLocaleString('vi-VN')}</span>
          </div>

          <ActionIconButton
            onClick={() => void sharePost(post)}
            aria-label={dict.common.share}
            title={dict.common.share}
            className="min-h-[38px] px-2 gap-1 text-xs font-semibold whitespace-nowrap"
          >
            <ActionIconShare className="w-[19px] h-[19px] shrink-0" />
            <span className="tabular-nums">{post.sharesCount}</span>
          </ActionIconButton>

          <ActionIconButton
            pressed={copiedPost}
            onClick={() => void handleCopyPost()}
            aria-label="Sao chép"
            title="Sao chép"
            className="min-w-[36px] min-h-[38px] p-2 shrink-0"
          >
            <ActionIconCopy className="w-[19px] h-[19px]" />
          </ActionIconButton>
        </div>
      </div>

      {/* Real-time Comments & Nested Replies */}
      {showComments && (
        <div className="pt-3 border-t border-[var(--tami-divider)] space-y-3">
          {topComments.length === 0 ? (
            <p className="text-xs text-[var(--tami-text-muted)]">
              Chưa có bình luận nào. Hãy là người đầu tiên bình luận.
            </p>
          ) : (
            <div className="space-y-3">
              {topComments.map((comment) => {
                const replies = repliesByParent.get(comment.id) || [];
                const canDeleteTop =
                  isAuthenticated &&
                  (comment.authorId === currentUser.id || post.authorId === currentUser.id || canManageAsBusinessAdmin);
                const commentVerif =
                  comment.authorId === currentUser.id && currentUser.verificationStatus === 'verified'
                    ? {
                        verificationStatus: 'verified' as const,
                        verificationType: currentUser.verificationType || 'personal',
                        businessLegalName: currentUser.businessLegalName,
                      }
                    : verifiedUsersMap[comment.authorId];

                return (
                  <div key={comment.id} className="space-y-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => openUserProfile(comment.authorId)}
                        className="shrink-0 rounded-full"
                      >
                        <Avatar src={comment.authorAvatar} name={comment.authorName} size="sm" />
                      </button>
                      <div className="flex-1 min-w-0 text-sm rounded-2xl tami-glass-subtle px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs min-w-0 flex-nowrap whitespace-nowrap overflow-hidden">
                            <button
                              type="button"
                              onClick={() => openUserProfile(comment.authorId)}
                              className="font-bold text-[var(--tami-text-primary)] hover:text-[var(--tami-accent-text)] truncate min-w-0"
                            >
                              {comment.authorName}
                            </button>
                            {commentVerif?.verificationStatus === 'verified' && (
                              <VerifiedGradientBadge
                                type={commentVerif.verificationType || 'personal'}
                                size={16}
                                businessName={commentVerif.businessLegalName}
                              />
                            )}
                            <span className="text-[var(--tami-text-muted)] shrink-0">
                              · {comment.createdAt}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setReplyTarget({
                                  parentId: comment.id,
                                  replyToName: comment.authorName,
                                })
                              }
                              className="p-1 rounded-lg text-[var(--tami-text-muted)] hover:text-[var(--tami-accent-text)]"
                              title="Trả lời"
                              aria-label="Trả lời bình luận"
                            >
                              <Reply strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                            </button>
                            {canDeleteTop && (
                              <button
                                type="button"
                                onClick={() => void deleteCommentFromPost(post, comment.id)}
                                className="p-1 rounded-lg text-[var(--tami-text-muted)] hover:text-red-500"
                                title="Xóa bình luận"
                                aria-label="Xóa bình luận"
                              >
                                <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-[var(--tami-text-secondary)] text-sm mt-1 leading-snug break-words">
                          {comment.content}
                        </p>
                      </div>
                    </div>

                    {replies.length > 0 && (
                      <div className="pl-9 space-y-2 border-l border-[var(--tami-divider)] ml-3.5">
                        {replies.map((rep) => {
                          const canDeleteRep =
                            isAuthenticated &&
                            (rep.authorId === currentUser.id || post.authorId === currentUser.id || canManageAsBusinessAdmin);
                          const repVerif =
                            rep.authorId === currentUser.id && currentUser.verificationStatus === 'verified'
                              ? {
                                  verificationStatus: 'verified' as const,
                                  verificationType: currentUser.verificationType || 'personal',
                                  businessLegalName: currentUser.businessLegalName,
                                }
                              : verifiedUsersMap[rep.authorId];
                          return (
                            <div key={rep.id} className="flex items-start gap-2">
                              <button
                                type="button"
                                onClick={() => openUserProfile(rep.authorId)}
                                className="shrink-0 rounded-full"
                              >
                                <Avatar src={rep.authorAvatar} name={rep.authorName} size="sm" />
                              </button>
                              <div className="flex-1 min-w-0 text-sm rounded-2xl tami-glass-subtle px-3 py-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-nowrap whitespace-nowrap overflow-hidden">
                                    <button
                                      type="button"
                                      onClick={() => openUserProfile(rep.authorId)}
                                      className="font-bold text-[var(--tami-text-primary)] hover:text-[var(--tami-accent-text)] truncate min-w-0"
                                    >
                                      {rep.authorName}
                                    </button>
                                    {repVerif?.verificationStatus === 'verified' && (
                                      <VerifiedGradientBadge
                                        type={repVerif.verificationType || 'personal'}
                                        size={16}
                                        businessName={repVerif.businessLegalName}
                                      />
                                    )}
                                    {rep.replyToName && (
                                      <span className="text-[var(--tami-accent-text)] font-semibold truncate min-w-0 shrink">
                                        @{rep.replyToName}
                                      </span>
                                    )}
                                    <span className="text-[var(--tami-text-muted)]">
                                      · {rep.createdAt}
                                    </span>
                                  </div>
                                  {canDeleteRep && (
                                    <button
                                      type="button"
                                      onClick={() => void deleteCommentFromPost(post, rep.id)}
                                      className="p-1 rounded-lg text-[var(--tami-text-muted)] hover:text-red-500 shrink-0"
                                      title="Xóa phản hồi"
                                      aria-label="Xóa phản hồi"
                                    >
                                      <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <p className="text-[var(--tami-text-secondary)] text-sm mt-0.5 leading-snug break-words">
                                  {rep.content}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {replyTarget && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl tami-glass-subtle text-xs">
              <span className="text-[var(--tami-text-secondary)] truncate">
                Đang trả lời <strong className="text-[var(--tami-accent-text)]">{replyTarget.replyToName}</strong>
              </span>
              <LiquidGlassCloseButton
                size="xs"
                onClick={() => setReplyTarget(null)}
                ariaLabel="Hủy trả lời"
              />
            </div>
          )}

          <form onSubmit={handleCommentSubmit} className="flex items-center gap-2 pt-1">
            <Avatar src={currentUser.avatarUrl} name={currentUser.name} size="sm" />
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={
                replyTarget
                  ? `Phản hồi ${replyTarget.replyToName}...`
                  : dict.home.commentPlaceholder
              }
              className="flex-1 min-h-[40px] px-3.5 rounded-xl tami-glass-subtle text-sm text-[var(--tami-text-primary)] placeholder:text-[var(--tami-text-muted)] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            />
            <button
              type="submit"
              disabled={!commentText.trim()}
              aria-label={dict.common.send}
              className="min-w-[40px] min-h-[40px] rounded-xl tami-gradient text-white flex items-center justify-center disabled:opacity-40 transition-all active:scale-95 shrink-0"
            >
              <Send strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <LiquidGlassCloseButton
            size="md"
            tone="dark"
            onClick={() => setLightboxUrl(null)}
            ariaLabel="Đóng ảnh"
            className="!absolute top-4 right-4"
          />
          <img
            src={lightboxUrl}
            alt={post.authorName}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88dvh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
      {/* Unified Long-Press & More Bottom Action Sheet */}
      {moreMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-[2px] flex items-end justify-center p-2 sm:p-4 sm:items-center"
            onClick={() => setMoreMenuOpen(false)}
          >
            <div
              ref={moreMenuRef}
              role="dialog"
              aria-modal="true"
              aria-label="Tùy chọn bài viết"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] rounded-[28px] bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] shadow-[0_20px_60px_rgba(0,0,0,0.45)] p-3 pb-[calc(14px+env(safe-area-inset-bottom,0px))] space-y-2.5 text-[var(--tami-text-primary)]"
            >
              <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mb-1" />

              {/* Primary actions group */}
              <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] overflow-hidden divide-y divide-[var(--tami-divider)]">
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void toggleSavePost(post.id);
                  }}
                  className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                >
                  <Bookmark
                    strokeWidth={TAMI_ICON_STROKE}
                    className={`w-5 h-5 shrink-0 ${post.isSaved ? 'fill-current text-[var(--tami-accent-text)]' : ''}`}
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold leading-tight">
                      {post.isSaved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}
                    </p>
                    <p className="text-xs text-[var(--tami-text-muted)] mt-0.5">
                      {post.isSaved
                        ? 'Xóa khỏi danh sách đã lưu.'
                        : 'Thêm vào danh sách các mục đã lưu.'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void sharePost(post);
                  }}
                  className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                >
                  <ActionIconShare className="w-5 h-5 shrink-0" />
                  <span className="text-[14px] font-semibold">Chia sẻ bài viết</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleCopyPost();
                  }}
                  className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                >
                  <ActionIconCopy className="w-5 h-5 shrink-0" />
                  <span className="text-[14px] font-semibold">Sao chép nội dung</span>
                </button>

                {safeContent.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleToggleSpeakPost();
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                  >
                    <ActionIconSpeak className="w-5 h-5 shrink-0" />
                    <span className="text-[14px] font-semibold">
                      {speakingPost ? 'Dừng đọc' : 'Đọc to bài viết'}
                    </span>
                  </button>
                )}

                {!isOwnPost && isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      void toggleFollowUser(post.authorId);
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                  >
                    {isFollowingAuthor ? (
                      <UserCheck strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5 shrink-0" />
                    ) : (
                      <UserPlus strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5 shrink-0" />
                    )}
                    <span className="text-[14px] font-semibold">
                      {isFollowingAuthor ? `Bỏ theo dõi ${displayAuthorName}` : `Theo dõi ${displayAuthorName}`}
                    </span>
                  </button>
                )}
              </div>

              {/* Owner / Business Admin actions group */}
              {canManagePost && (
                <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] overflow-hidden divide-y divide-[var(--tami-divider)]">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      void togglePinPost(post);
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                  >
                    <Pin strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5 shrink-0" />
                    <span className="text-[14px] font-semibold">
                      {post.isPinned ? 'Bỏ ghim bài viết' : 'Ghim bài viết'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setEditContent(post.content);
                      setEditPrivacy(post.privacy || 'public');
                      setEditMedia(mediaList);
                      setEditError('');
                      setEditing((v) => !v);
                      setConfirmDelete(false);
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.07] active:scale-[0.99] transition"
                  >
                    <Edit3 strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5 shrink-0" />
                    <span className="text-[14px] font-semibold">Chỉnh sửa bài viết</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setConfirmDelete(true);
                    }}
                    className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left text-red-500 hover:bg-red-500/10 active:scale-[0.99] transition"
                  >
                    <Trash2 strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5 shrink-0" />
                    <span className="text-[14px] font-semibold">Xóa bài viết</span>
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </GlassCard>
  );
}
