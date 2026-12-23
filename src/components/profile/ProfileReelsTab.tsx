import React, { useMemo, useState } from 'react';
import { Clapperboard, Heart, MessageCircle, Play, Plus, Video } from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { EmptyState } from '@/src/components/ui/EmptyState';
import { Avatar } from '@/src/components/ui/Avatar';
import { TAMI_ICON_STROKE } from '@/src/components/ui/TamiIcons';
import type { PostItem } from '@/src/types/tami';

interface ProfileReelsTabProps {
  posts: PostItem[];
  canManage: boolean;
  onCreateReel: () => void;
  onToggleLike?: (postId: string) => void;
}

export function ProfileReelsTab({
  posts,
  canManage,
  onCreateReel,
  onToggleLike,
}: ProfileReelsTabProps) {
  const [filterMode, setFilterMode] = useState<'reels' | 'all_videos'>('reels');
  const [activeReel, setActiveReel] = useState<PostItem | null>(null);

  const { reelsOnly, allVideoPosts } = useMemo(() => {
    const videos = posts.filter((p) =>
      p.media?.some((m) => m.type === 'video' && Boolean(m.url))
    );
    const reels = videos.filter(
      (p) =>
        p.postKind === 'reel' ||
        p.media?.some((m) => m.format === 'reel' || m.name?.startsWith('reel_'))
    );
    return {
      reelsOnly: reels,
      allVideoPosts: videos,
    };
  }, [posts]);

  const displayedList = filterMode === 'reels' ? reelsOnly : allVideoPosts;

  return (
    <div className="px-4 py-4 space-y-4 bg-[#000000]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-[#121212] border border-white/[0.08] gap-1 text-xs">
          <button
            type="button"
            onClick={() => setFilterMode('reels')}
            className={`min-h-[32px] px-3 rounded-lg font-bold transition-all ${
              filterMode === 'reels'
                ? 'tami-fire-gradient text-white shadow-sm'
                : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            Reels ({reelsOnly.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all_videos')}
            className={`min-h-[32px] px-3 rounded-lg font-bold transition-all ${
              filterMode === 'all_videos'
                ? 'tami-fire-gradient text-white shadow-sm'
                : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            Tất cả video ({allVideoPosts.length})
          </button>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={onCreateReel}
            className="min-h-[34px] px-3.5 rounded-xl tami-fire-gradient text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-[0_4px_14px_rgba(249,115,22,0.28)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo Reel</span>
          </button>
        )}
      </div>

      {displayedList.length === 0 ? (
        <EmptyState
          icon={<Clapperboard strokeWidth={TAMI_ICON_STROKE} className="w-5 h-5" />}
          title={
            filterMode === 'reels' ? 'Chưa có Reels nào' : 'Chưa có video nào'
          }
          description={
            canManage
              ? 'Đăng video ngắn theo định dạng Reels để chia sẻ khoảnh khắc nổi bật trên trang cá nhân.'
              : 'Người dùng này chưa đăng tải video ngắn nào.'
          }
          actionLabel={canManage ? 'Đăng Reel đầu tiên' : undefined}
          onAction={canManage ? onCreateReel : undefined}
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {displayedList.map((item) => {
            const videoMedia = item.media?.find((m) => m.type === 'video' && m.url);
            if (!videoMedia) return null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveReel(item)}
                className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#121212] border border-white/[0.08] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FB923C]"
              >
                <video
                  src={videoMedia.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/30 pointer-events-none" />

                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-sm border border-white/15 text-[10px] font-bold text-white inline-flex items-center gap-1">
                  <Video className="w-3 h-3 text-[#FB923C]" />
                  <span>{item.postKind === 'reel' ? 'Reel' : 'Video'}</span>
                </span>

                <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/25 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  </span>
                </span>

                <div className="absolute inset-x-0 bottom-0 p-2.5 space-y-1">
                  {item.content && (
                    <p className="text-[11.5px] font-semibold text-white line-clamp-2 leading-snug">
                      {item.content}
                    </p>
                  )}
                  <div className="flex items-center gap-3 text-[10.5px] font-bold text-[#d4d4d8] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Heart className="w-3 h-3 text-[#FB923C]" />
                      {item.likesCount ?? 0}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="w-3 h-3" />
                      {item.commentsCount ?? item.comments?.length ?? 0}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 9:16 Reels Player Modal */}
      <Modal
        open={Boolean(activeReel)}
        onClose={() => setActiveReel(null)}
        title={activeReel?.postKind === 'reel' ? 'Reels' : 'Video'}
        maxWidthClass="max-w-md"
        darkSurface
      >
        {activeReel && (() => {
          const videoMedia = activeReel.media?.find((m) => m.type === 'video' && m.url);
          return (
            <div className="space-y-3">
              {videoMedia && (
                <div className="rounded-2xl overflow-hidden bg-black border border-white/10 aspect-[9/14] max-h-[65vh] mx-auto">
                  <video
                    src={videoMedia.url}
                    controls
                    autoPlay
                    playsInline
                    loop
                    className="w-full h-full object-contain bg-black"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    src={activeReel.authorAvatar}
                    name={activeReel.authorName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">
                      {activeReel.authorName}
                    </p>
                    <p className="text-[11px] text-[#9ca3af] tabular-nums">
                      {activeReel.createdAt}
                    </p>
                  </div>
                </div>

                {onToggleLike && (
                  <button
                    type="button"
                    onClick={() => onToggleLike(activeReel.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                      activeReel.isLiked
                        ? 'tami-fire-gradient border-transparent text-white'
                        : 'bg-[#121212] border-white/12 text-white'
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${activeReel.isLiked ? 'fill-white' : ''}`}
                    />
                    <span className="tabular-nums">{activeReel.likesCount ?? 0}</span>
                  </button>
                )}
              </div>

              {activeReel.content && (
                <p className="text-sm text-[#e4e4e7] whitespace-pre-wrap leading-relaxed">
                  {activeReel.content}
                </p>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
