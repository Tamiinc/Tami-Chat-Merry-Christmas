import React, { useState } from 'react';
import { Check, Send, Share2 } from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { Avatar } from '@/src/components/ui/Avatar';
import { MyPersonalQrCard } from '@/src/components/qr/MyPersonalQrCard';
import { TAMI_ICON_STROKE } from '@/src/components/ui/TamiIcons';
import { useAppState } from '@/src/context/AppStateContext';
import type { UserProfile, UserVerificationSummary } from '@/src/types/tami';

interface ProfileShareModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  displayName: string;
  verification?: UserVerificationSummary;
}

export function ProfileShareModal({
  open,
  onClose,
  profile,
  displayName,
  verification,
}: ProfileShareModalProps) {
  const {
    conversations,
    sendChatMessage,
    isAuthenticated,
    openQrScanner,
    pushToast,
  } = useAppState();
  const [sentConvIds, setSentConvIds] = useState<string[]>([]);

  const profileUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/#/profile?uid=${encodeURIComponent(profile.id)}`
      : `/#/profile?uid=${encodeURIComponent(profile.id)}`;

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${displayName} (@${profile.username}) trên Tami Chat`,
          text: profile.bio || `Xem hồ sơ của ${displayName} trên Tami Chat`,
          url: profileUrl,
        });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  const handleSendToChat = async (convId: string) => {
    if (!isAuthenticated) {
      pushToast('Vui lòng đăng nhập để chia sẻ vào cuộc trò chuyện.', 'warning');
      return;
    }
    try {
      await sendChatMessage(
        convId,
        `Hồ sơ ${displayName} (@${profile.username}): ${profileUrl}`
      );
      setSentConvIds((prev) => [...prev, convId]);
      pushToast('Đã gửi liên kết hồ sơ vào cuộc trò chuyện.', 'success');
    } catch {
      pushToast('Không thể gửi liên kết vào cuộc trò chuyện này.', 'error');
    }
  };

  const shareableConvs = conversations.filter((c) => !c.id.startsWith('conv-')).slice(0, 8);

  return (
    <Modal open={open} onClose={onClose} title="Chia sẻ trang cá nhân" maxWidthClass="max-w-md" darkSurface>
      <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-xs">
        <MyPersonalQrCard
          profile={profile}
          displayName={displayName}
          verification={verification}
          onCopySuccess={() => pushToast('Đã sao chép liên kết hồ sơ.', 'success')}
          onOpenScanner={() => {
            onClose();
            openQrScanner();
          }}
        />

        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="w-full min-h-[42px] px-4 rounded-2xl bg-[#181818] hover:bg-[#222222] border border-white/12 font-bold text-white inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Share2 strokeWidth={TAMI_ICON_STROKE} className="w-4 h-4 text-[#FB923C]" />
            <span>Chia sẻ qua ứng dụng khác</span>
          </button>
        )}

        {isAuthenticated && shareableConvs.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-white/10">
            <p className="font-bold text-[#d4d4d8]">
              Gửi nhanh trong tin nhắn
            </p>
            <div className="divide-y divide-white/[0.08] max-h-48 overflow-y-auto">
              {shareableConvs.map((conv) => {
                const alreadySent = sentConvIds.includes(conv.id);
                return (
                  <div
                    key={conv.id}
                    className="py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={conv.participantAvatar}
                        name={conv.participantName}
                        size="sm"
                      />
                      <span className="font-bold truncate text-white">
                        {conv.participantName}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={alreadySent}
                      onClick={() => void handleSendToChat(conv.id)}
                      className={`min-h-[34px] px-3 rounded-xl font-bold inline-flex items-center gap-1.5 shrink-0 ${
                        alreadySent
                          ? 'bg-white/[0.08] text-[#FACC15]'
                          : 'bg-[#181818] hover:bg-[#242424] border border-white/12 text-white'
                      }`}
                    >
                      {alreadySent ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5 text-[#FB923C]" />}
                      <span>{alreadySent ? 'Đã gửi' : 'Gửi'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
