import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Newspaper, Phone, Search, Settings, Sparkles, User, X } from 'lucide-react';
import { useAppState } from '@/src/context/AppStateContext';
import type { RouteId } from '@/src/types/tami';

interface QuickDestination {
  id: RouteId;
  label: string;
  keywords: string;
  icon: React.ReactNode;
}

export function FloatingLiquidSearch() {
  const {
    route,
    navigate,
    conversations,
    posts,
    openConversation,
    isChatThreadOpen,
    isChatSidebarCollapsed,
    activeCall,
    isAuthenticated,
  } = useAppState();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const shouldHide =
    !isAuthenticated ||
    Boolean(activeCall) ||
    route === 'ai' ||
    route === 'login' ||
    route === 'register';

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('#tami-liquid-find') || target.closest('#tami-liquid-search-panel')) {
        return;
      }
      setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDownOutside);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDownOutside);
    };
  }, [isOpen]);

  // Close palette cleanly on route transitions
  useEffect(() => {
    setIsOpen(false);
  }, [route]);

  const quickDestinations: QuickDestination[] = useMemo(
    () => [
      { id: 'chat', label: 'Tin nhắn', keywords: 'chat tin nhan hoi thoai', icon: <MessageSquare className="w-4 h-4" /> },
      { id: 'ai', label: 'Tami AI', keywords: 'ai tro ly thong minh', icon: <Sparkles className="w-4 h-4" /> },
      { id: 'calls', label: 'Cuộc gọi', keywords: 'call cuoc goi video audio', icon: <Phone className="w-4 h-4" /> },
      { id: 'profile', label: 'Hồ sơ', keywords: 'ho so profile trang ca nhan', icon: <User className="w-4 h-4" /> },
      { id: 'settings', label: 'Cài đặt', keywords: 'cai dat settings liquid glass', icon: <Settings className="w-4 h-4" /> },
    ],
    []
  );

  const normalized = query.trim().toLowerCase();

  const matchedConversations = useMemo(() => {
    if (!normalized) return conversations.slice(0, 3);
    return conversations
      .filter(
        (c) =>
          c.participantName.toLowerCase().includes(normalized) ||
          c.participantUsername.toLowerCase().includes(normalized) ||
          (c.lastMessage || '').toLowerCase().includes(normalized)
      )
      .slice(0, 4);
  }, [conversations, normalized]);

  const matchedPosts = useMemo(() => {
    if (!normalized) return [];
    return posts
      .filter(
        (p) =>
          p.authorName.toLowerCase().includes(normalized) ||
          p.content.toLowerCase().includes(normalized)
      )
      .slice(0, 3);
  }, [posts, normalized]);

  const matchedRoutes = useMemo(() => {
    if (!normalized) return quickDestinations;
    return quickDestinations.filter(
      (item) =>
        item.label.toLowerCase().includes(normalized) ||
        item.keywords.includes(normalized)
    );
  }, [quickDestinations, normalized]);

  if (shouldHide) return null;

  const hideInMobileChatThread = route === 'chat' && isChatThreadOpen;
  const hideInDesktopCollapsedSidebar = route === 'chat' && isChatSidebarCollapsed;

  const handleToggleFab = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.currentTarget.getAttribute('data-lg-moved') === 'true') {
      e.currentTarget.removeAttribute('data-lg-moved');
      return;
    }
    setIsOpen((prev) => !prev);
  };

  const hasAnyResults =
    matchedConversations.length > 0 || matchedPosts.length > 0 || matchedRoutes.length > 0;

  return (
    <>
      {isOpen && (
        <div
          id="tami-liquid-search-panel"
          ref={boxRef}
          className={`fixed left-4 right-4 bottom-[calc(146px+env(safe-area-inset-bottom,0px))] z-[65] max-w-[440px] mx-auto space-y-2.5 pointer-events-auto ${
            route === 'chat'
              ? 'lg:left-4 lg:right-auto lg:mx-0 lg:w-[calc(var(--tami-chat-sidebar-width,33.333333%)-32px)] lg:max-w-[380px]'
              : ''
          } ${hideInMobileChatThread ? 'max-lg:hidden' : ''} ${
            hideInDesktopCollapsedSidebar ? 'lg:hidden' : ''
          }`}
        >
          {(normalized || hasAnyResults) && (
            <div className="tami-glass-strong tami-lg-refract rounded-[28px] p-2.5 max-h-[46vh] overflow-y-auto space-y-2">
              {!hasAnyResults ? (
                <p className="text-xs text-center py-4 text-[var(--tami-text-muted)] font-medium">
                  Không tìm thấy kết quả phù hợp.
                </p>
              ) : (
                <>
                  {matchedConversations.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2.5 pt-1 text-[11px] font-bold text-[var(--tami-text-muted)]">
                        Cuộc trò chuyện
                      </p>
                      {matchedConversations.map((conv) => (
                        <button
                          key={conv.id}
                          type="button"
                          onClick={() => {
                            openConversation(conv.id);
                            navigate('chat');
                            setIsOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-left hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                        >
                          <span className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/15 flex items-center justify-center text-xs font-bold shrink-0 overflow-hidden">
                            {conv.participantAvatar ? (
                              <img
                                src={conv.participantAvatar}
                                alt={conv.participantName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              conv.participantName.slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-bold text-[var(--tami-text-primary)] truncate">
                              {conv.participantName}
                            </span>
                            <span className="block text-[11px] text-[var(--tami-text-muted)] truncate">
                              {conv.lastMessage || `@${conv.participantUsername}`}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {matchedPosts.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2.5 pt-1 text-[11px] font-bold text-[var(--tami-text-muted)]">
                        Bài đăng
                      </p>
                      {matchedPosts.map((post) => (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() => {
                            navigate('feed');
                            setIsOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-left hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                        >
                          <Newspaper className="w-4 h-4 text-[var(--tami-accent-text)] shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-bold text-[var(--tami-text-primary)] truncate">
                              {post.authorName}
                            </span>
                            <span className="block text-[11px] text-[var(--tami-text-muted)] truncate">
                              {post.content}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {matchedRoutes.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2.5 pt-1 text-[11px] font-bold text-[var(--tami-text-muted)]">
                        Đi nhanh
                      </p>
                      <div className="flex flex-wrap gap-1.5 px-1.5 pb-1">
                        {matchedRoutes.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              navigate(item.id);
                              setIsOpen(false);
                            }}
                            className="tami-glass-btn px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 text-[var(--tami-text-primary)]"
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Pill-rounded Liquid Glass Search Input (#tami-liquid-q) */}
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--tami-text-secondary)] absolute left-4 pointer-events-none z-10" />
            <input
              id="tami-liquid-q"
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm kiếm tin nhắn, bài đăng, cài đặt..."
              aria-label="Tìm kiếm toàn ứng dụng"
              className="tami-glass-strong tami-lg-refract w-full h-12 pl-10 pr-11 text-sm font-semibold text-[var(--tami-text-primary)] placeholder:text-[var(--tami-text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Xóa từ khóa"
                className="absolute right-3 w-7 h-7 rounded-full flex items-center justify-center text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)] z-10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Floating Stretchy Search FAB (#tami-liquid-find) */}
      <div
        className={`fixed right-4 sm:right-6 bottom-[calc(80px+env(safe-area-inset-bottom,0px))] z-[64] pointer-events-none ${
          route === 'chat'
            ? 'lg:left-[calc(var(--tami-chat-sidebar-width,33.333333%)-72px)] lg:right-auto'
            : ''
        } ${hideInMobileChatThread ? 'max-lg:hidden' : ''} ${
          hideInDesktopCollapsedSidebar ? 'lg:hidden' : ''
        }`}
      >
        <button
          id="tami-liquid-find"
          type="button"
          onClick={handleToggleFab}
          aria-label={isOpen ? 'Đóng tìm kiếm' : 'Tìm kiếm nhanh'}
          aria-expanded={isOpen}
          className="pointer-events-auto tami-lg-refract"
        >
          {isOpen ? (
            <X className="w-6 h-6" strokeWidth={2.4} />
          ) : (
            <Search className="w-6 h-6" strokeWidth={2.4} />
          )}
        </button>
      </div>
    </>
  );
}
