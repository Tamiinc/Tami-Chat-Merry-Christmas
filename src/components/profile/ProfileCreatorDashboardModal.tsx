import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpenText,
  Calendar,
  Clapperboard,
  Eye,
  Heart,
  MessageCircle,
  PenSquare,
  Shield,
  Users,
} from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import type { JournalItem, PostItem, ProfileEventItem, UserProfile } from '@/src/types/tami';

interface ProfileCreatorDashboardModalProps {
  open: boolean;
  initialView?: 'overview' | 'activity';
  onClose: () => void;
  profile: UserProfile;
  posts: PostItem[];
  journals: JournalItem[];
  events: ProfileEventItem[];
  followersCount: number;
  followingCount: number;
  onCreatePost: () => void;
  onCreateReel: () => void;
  onOpenPrivacy: () => void;
  onToggleViewAs: () => void;
}

interface ActivityTimelineEntry {
  id: string;
  kind: 'post' | 'reel' | 'journal' | 'event' | 'music' | 'profile';
  title: string;
  subtitle: string;
  timestampMs: number;
}

export function ProfileCreatorDashboardModal({
  open,
  initialView = 'overview',
  onClose,
  profile,
  posts,
  journals,
  events,
  followersCount,
  followingCount,
  onCreatePost,
  onCreateReel,
  onOpenPrivacy,
  onToggleViewAs,
}: ProfileCreatorDashboardModalProps) {
  const [view, setView] = useState<'overview' | 'activity'>(initialView);

  React.useEffect(() => {
    if (open) setView(initialView);
  }, [open, initialView]);

  const metrics = useMemo(() => {
    const reelsCount = posts.filter(
      (p) =>
        p.postKind === 'reel' ||
        p.media?.some((m) => m.type === 'video' && (m.format === 'reel' || m.name?.startsWith('reel_')))
    ).length;
    const totalLikes = posts.reduce((acc, p) => acc + (p.likesCount || 0), 0);
    const totalComments = posts.reduce(
      (acc, p) => acc + (p.commentsCount ?? p.comments?.length ?? 0),
      0
    );
    const activeJournals = journals.filter((j) => j.status !== 'archived').length;
    const activeEvents = events.filter((e) => e.status !== 'cancelled').length;
    const mediaCount = posts.reduce(
      (acc, p) => acc + (p.media?.length || (p.imageUrl ? 1 : 0)),
      0
    );

    return {
      postsCount: posts.length,
      reelsCount,
      totalLikes,
      totalComments,
      activeJournals,
      activeEvents,
      mediaCount,
    };
  }, [posts, journals, events]);

  const activityTimeline = useMemo<ActivityTimelineEntry[]>(() => {
    const items: ActivityTimelineEntry[] = [];

    for (const p of posts) {
      const isReel = p.postKind === 'reel';
      items.push({
        id: `act_post_${p.id}`,
        kind: isReel ? 'reel' : 'post',
        title: isReel ? 'Đã đăng một Reel mới' : 'Đã đăng bài viết mới',
        subtitle: p.content?.trim() || `${p.media?.length || 0} tệp phương tiện · ${p.createdAt}`,
        timestampMs: p.createdAtMs || 0,
      });
    }

    for (const j of journals) {
      items.push({
        id: `act_jr_${j.id}`,
        kind: 'journal',
        title: j.status === 'archived' ? 'Nhật ký đã lưu trữ' : 'Đã viết nhật ký cá nhân',
        subtitle: j.content?.trim() || 'Nhật ký có hình ảnh / video',
        timestampMs: j.createdAtMs || 0,
      });
    }

    for (const ev of events) {
      items.push({
        id: `act_ev_${ev.id}`,
        kind: 'event',
        title: `Sự kiện: ${ev.title}`,
        subtitle: ev.location || `${ev.attendeeIds.length} người tham gia`,
        timestampMs: ev.startAtMs || 0,
      });
    }

    if (profile.musicStatus?.title) {
      items.push({
        id: 'act_music',
        kind: 'music',
        title: `Đã cập nhật bài hát: ${profile.musicStatus.title}`,
        subtitle: profile.musicStatus.artist || 'Hiển thị trên bong bóng hồ sơ',
        timestampMs: profile.musicStatus.updatedAtMs || Date.now(),
      });
    }

    return items.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 40);
  }, [posts, journals, events, profile.musicStatus]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={view === 'activity' ? 'Nhật ký hoạt động' : 'Bảng điều khiển chuyên nghiệp'}
      maxWidthClass="max-w-xl"
      darkSurface
    >
      <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1 text-xs">
        {/* Sub-view switcher */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#121212] border border-white/[0.08] gap-1">
          <button
            type="button"
            onClick={() => setView('overview')}
            className={`min-h-[34px] rounded-lg font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
              view === 'overview'
                ? 'tami-fire-gradient text-white'
                : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Tổng quan kênh</span>
          </button>
          <button
            type="button"
            onClick={() => setView('activity')}
            className={`min-h-[34px] rounded-lg font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
              view === 'activity'
                ? 'tami-fire-gradient text-white'
                : 'text-[#9ca3af] hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Nhật ký hoạt động ({activityTimeline.length})</span>
          </button>
        </div>

        {view === 'overview' ? (
          <>
            {/* Real Computed KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-1">
                <p className="text-[11px] text-[#9ca3af] font-semibold flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#FB923C]" />
                  <span>Người theo dõi</span>
                </p>
                <p className="text-xl font-bold text-white tabular-nums">{followersCount}</p>
                <p className="text-[10.5px] text-[#9ca3af] tabular-nums">
                  Đang theo dõi {followingCount}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-1">
                <p className="text-[11px] text-[#9ca3af] font-semibold flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5 text-[#EF4444]" />
                  <span>Lượt tương tác</span>
                </p>
                <p className="text-xl font-bold text-white tabular-nums">
                  {metrics.totalLikes + metrics.totalComments}
                </p>
                <p className="text-[10.5px] text-[#9ca3af] tabular-nums">
                  {metrics.totalLikes} thích · {metrics.totalComments} bình luận
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-1 col-span-2 sm:col-span-1">
                <p className="text-[11px] text-[#9ca3af] font-semibold flex items-center gap-1.5">
                  <Clapperboard className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>Nội dung đã đăng</span>
                </p>
                <p className="text-xl font-bold text-white tabular-nums">
                  {metrics.postsCount + metrics.activeJournals}
                </p>
                <p className="text-[10.5px] text-[#9ca3af] tabular-nums">
                  {metrics.reelsCount} Reels · {metrics.mediaCount} ảnh/video
                </p>
              </div>
            </div>

            {/* Content breakdown */}
            <div className="p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] space-y-2.5">
              <p className="font-bold text-white">Công cụ & Quản lý nhanh</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCreateReel();
                  }}
                  className="p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Clapperboard className="w-4 h-4 text-[#FB923C] shrink-0" />
                  <div>
                    <p className="font-bold text-white">Đăng Reel mới</p>
                    <p className="text-[10.5px] text-[#9ca3af]">Video ngắn dọc nổi bật</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCreatePost();
                  }}
                  className="p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center gap-2.5 text-left transition-colors"
                >
                  <PenSquare className="w-4 h-4 text-[#FACC15] shrink-0" />
                  <div>
                    <p className="font-bold text-white">Soạn bài viết mới</p>
                    <p className="text-[10.5px] text-[#9ca3af]">Chia sẻ lên trang cá nhân</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPrivacy();
                  }}
                  className="p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-bold text-white">Quyền riêng tư hồ sơ</p>
                    <p className="text-[10.5px] text-[#9ca3af]">Kiểm soát thông tin công khai</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onToggleViewAs();
                  }}
                  className="p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Eye className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <p className="font-bold text-white">Xem dưới góc nhìn người khác</p>
                    <p className="text-[10.5px] text-[#9ca3af]">Kiểm tra hồ sơ công khai</p>
                  </div>
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-2">
            {activityTimeline.length === 0 ? (
              <p className="text-sm text-[#9ca3af] text-center py-8">
                Chưa có hoạt động nào được ghi nhận trên trang cá nhân.
              </p>
            ) : (
              activityTimeline.map((entry) => {
                const IconComp =
                  entry.kind === 'reel'
                    ? Clapperboard
                    : entry.kind === 'journal'
                      ? BookOpenText
                      : entry.kind === 'event'
                        ? Calendar
                        : MessageCircle;
                return (
                  <div
                    key={entry.id}
                    className="p-3 rounded-2xl bg-[#121212] border border-white/[0.07] flex items-start gap-3"
                  >
                    <span className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center text-[#FB923C] shrink-0 mt-0.5">
                      <IconComp className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-white">{entry.title}</p>
                      <p className="text-[11.5px] text-[#d4d4d8] line-clamp-2 mt-0.5">
                        {entry.subtitle}
                      </p>
                      {entry.timestampMs > 0 && (
                        <p className="text-[10.5px] text-[#9ca3af] mt-1 tabular-nums">
                          {new Date(entry.timestampMs).toLocaleString('vi-VN')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
