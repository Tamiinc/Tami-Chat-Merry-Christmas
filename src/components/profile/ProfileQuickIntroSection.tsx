import React, { useState } from 'react';
import {
  Briefcase,
  Cake,
  ChevronRight,
  ExternalLink,
  Globe,
  GraduationCap,
  Home,
  Mail,
  MapPin,
  Pencil,
} from 'lucide-react';
import { Modal } from '@/src/components/ui/Modal';
import { sanitizeProfileHttpUrl } from '@/src/lib/firebase/authService';
import type { UserProfile } from '@/src/types/tami';

interface ProfileQuickIntroSectionProps {
  profile: UserProfile;
  isOwnerInteractive: boolean;
  onEditIntro: () => void;
  onEditPrivacy: () => void;
}

interface IntroRowItem {
  id: string;
  icon: React.ReactNode;
  prefix: string;
  value: string;
  href?: string;
}

export function ProfileQuickIntroSection({
  profile,
  isOwnerInteractive,
  onEditIntro,
  onEditPrivacy,
}: ProfileQuickIntroSectionProps) {
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);

  const privacy = profile.profilePrivacy || {};
  const canShow = (flag: boolean | undefined) => isOwnerInteractive || flag !== false;

  const rows: IntroRowItem[] = [];

  if (canShow(privacy.showLocation) && profile.location?.trim()) {
    rows.push({
      id: 'location',
      icon: <MapPin className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: 'Sống tại ',
      value: profile.location.trim(),
    });
  }

  if (canShow(privacy.showHometown) && profile.hometown?.trim()) {
    rows.push({
      id: 'hometown',
      icon: <Home className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: 'Từ ',
      value: profile.hometown.trim(),
    });
  }

  if (canShow(privacy.showBirthday) && profile.birthday?.trim()) {
    rows.push({
      id: 'birthday',
      icon: <Cake className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: 'Ngày sinh ',
      value: profile.birthday.trim(),
    });
  }

  if (canShow(privacy.showWork) && profile.work?.trim()) {
    rows.push({
      id: 'work',
      icon: <Briefcase className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: 'Làm việc tại ',
      value: profile.work.trim(),
    });
  }

  if (canShow(privacy.showEducation) && profile.education?.trim()) {
    rows.push({
      id: 'education',
      icon: <GraduationCap className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: 'Học tại ',
      value: profile.education.trim(),
    });
  }

  const safeWebsite = sanitizeProfileHttpUrl(profile.website);
  if (canShow(privacy.showContact) && safeWebsite) {
    rows.push({
      id: 'website',
      icon: <Globe className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: '',
      value: safeWebsite.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
      href: safeWebsite,
    });
  }

  if (canShow(privacy.showContact) && profile.publicContact?.trim()) {
    rows.push({
      id: 'contact',
      icon: <Mail className="w-[18px] h-[18px] text-[#d4d4d8]" strokeWidth={1.9} />,
      prefix: 'Liên hệ ',
      value: profile.publicContact.trim(),
    });
  }

  if (rows.length === 0 && !isOwnerInteractive) {
    return null;
  }

  const visiblePreviewRows = rows.slice(0, 4);

  return (
    <section
      className="px-4 py-4 border-t border-white/[0.08] bg-[#000000] space-y-3"
      aria-label="Xem nhanh thông tin cá nhân"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold text-white tracking-tight">Xem nhanh</h2>
        <button
          type="button"
          onClick={() => {
            if (rows.length > 0) {
              setDetailsModalOpen(true);
            } else if (isOwnerInteractive) {
              onEditIntro();
            }
          }}
          className="text-[13px] font-semibold text-[#FB923C] hover:text-[#FACC15] transition-colors"
        >
          Xem tất cả
        </button>
      </div>

      {rows.length === 0 ? (
        <button
          type="button"
          onClick={onEditIntro}
          className="w-full p-3.5 rounded-2xl bg-[#121212] border border-white/[0.08] hover:border-white/20 flex items-center justify-between gap-3 text-left transition-colors"
        >
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-white">Thêm thông tin giới thiệu</p>
            <p className="text-[11px] text-[#9ca3af]">
              Nơi sống, quê quán, ngày sinh, công việc và học vấn của bạn.
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-[#9ca3af] shrink-0" />
        </button>
      ) : (
        <div className="space-y-2.5">
          {visiblePreviewRows.map((row) => (
            <div key={row.id} className="flex items-center gap-3 text-[14px] leading-snug">
              <span className="w-6 flex items-center justify-center shrink-0">{row.icon}</span>
              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#FB923C] font-bold hover:underline inline-flex items-center gap-1 min-w-0 truncate"
                >
                  <span className="truncate">{row.value}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              ) : (
                <p className="text-[#d4d4d8] min-w-0 break-words">
                  <span>{row.prefix}</span>
                  <strong className="font-bold text-white">{row.value}</strong>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Full Intro Modal */}
      <Modal
        open={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        title="Chi tiết giới thiệu"
        maxWidthClass="max-w-md"
        darkSurface
      >
        <div className="space-y-3.5 text-sm max-h-[70vh] overflow-y-auto pr-1">
          {profile.bio?.trim() && (
            <div className="p-3 rounded-2xl bg-[#121212] border border-white/[0.08]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9ca3af] mb-1">
                Tiểu sử
              </p>
              <p className="text-sm text-[#e4e4e7] whitespace-pre-wrap leading-relaxed">
                {profile.bio.trim()}
              </p>
            </div>
          )}

          <div className="space-y-3">
            {rows.map((row) => (
              <div key={row.id} className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                  {row.icon}
                </span>
                {row.href ? (
                  <a
                    href={row.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#FB923C] font-bold hover:underline inline-flex items-center gap-1 min-w-0 truncate"
                  >
                    <span className="truncate">{row.value}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                ) : (
                  <p className="text-[#d4d4d8] min-w-0 break-words">
                    <span>{row.prefix}</span>
                    <strong className="font-bold text-white">{row.value}</strong>
                  </p>
                )}
              </div>
            ))}

            {profile.joinedAt && (
              <p className="text-xs text-[#9ca3af] pt-2 border-t border-white/[0.08]">
                Tham gia Tami Chat từ {profile.joinedAt}
              </p>
            )}
          </div>

          {isOwnerInteractive && (
            <div className="pt-3 border-t border-white/[0.08] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDetailsModalOpen(false);
                  onEditIntro();
                }}
                className="flex-1 min-h-[38px] px-3 rounded-xl tami-fire-gradient text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Chỉnh sửa chi tiết</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDetailsModalOpen(false);
                  onEditPrivacy();
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.07] border border-white/10 text-white text-xs font-bold"
              >
                Quyền riêng tư
              </button>
            </div>
          )}
        </div>
      </Modal>
    </section>
  );
}
