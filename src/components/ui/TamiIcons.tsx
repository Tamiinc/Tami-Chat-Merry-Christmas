import React, { useId } from 'react';
import {
  AlertCircle,
  Bell,
  Bookmark,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Crop,
  Download,
  Edit3,
  FileText,
  Globe,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  MessageSquare,
  Mic,
  Paperclip,
  Pause,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Play,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  Sticker,
  Trash2,
  UploadCloud,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  Wallpaper,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PostPrivacy, VerificationType } from '@/src/types/tami';

/**
 * Unified Tami Chat SVG Icon System
 * Consistent rounded stroke width (2.15), crisp soft Lucide primitives, and subtle interactive micro-motion.
 */
export const TAMI_ICON_STROKE = 2.15;

export const TamiSvg = {
  User: UserRound,
  UserAdd: UserPlus,
  UserFollowing: UserCheck,
  Group: Users,
  Message: MessageSquare,
  Call: (props: { className?: string; size?: number; strokeWidth?: number }) => (
    <SolidPhoneSvgIcon size={props.size ?? 20} className={props.className} />
  ),
  CallActive: (props: { className?: string; size?: number; strokeWidth?: number }) => (
    <SolidPhoneSvgIcon size={props.size ?? 20} className={props.className} />
  ),
  CallIncoming: PhoneIncoming,
  CallOutgoing: PhoneOutgoing,
  CallMissed: PhoneMissed,
  Video: (props: { className?: string; size?: number; strokeWidth?: number }) => (
    <SolidVideoSvgIcon size={props.size ?? 22} className={props.className} />
  ),
  Image: ImageIcon,
  ImageAdd: ImagePlus,
  Wallpaper,
  File: FileText,
  Attachment: Paperclip,
  Upload: UploadCloud,
  Download,
  Settings,
  Notification: Bell,
  Mic,
  Send,
  Heart,
  Bookmark,
  Share: Share2,
  Reply,
  Edit: Edit3,
  Delete: Trash2,
  Search,
  Plus,
  Close: X,
  Crop,
  Camera,
  ZoomIn,
  ZoomOut,
  Rotate: RotateCcw,
  Play,
  Pause,
  Stop: Square,
  Sticker,
  Emoji: Smile,
  Sparkles,
  Check,
  CheckDouble: CheckCheck,
  Clock,
  Alert: AlertCircle,
  Lock,
  Shield: ShieldCheck,
  Public: Globe,
};

/**
 * Semantic SVG presence badge without arbitrary decorative pulse dots:
 * - Online: crisp emerald ring + glowing solid core SVG
 * - Offline: clean hollow stroke circle SVG
 */
export function PresenceSvgBadge({
  isOnline,
  status,
  size = 12,
  className = '',
}: {
  isOnline: boolean;
  status?: 'online' | 'busy' | 'offline' | 'unknown';
  size?: number;
  className?: string;
}) {
  const effectiveStatus = status ?? (isOnline ? 'online' : 'offline');
  if (effectiveStatus === 'unknown') {
    return null;
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-label={
        effectiveStatus === 'online'
          ? 'Trực tuyến'
          : effectiveStatus === 'busy'
            ? 'Đang bận'
            : 'Ngoại tuyến'
      }
      className={`shrink-0 transition-transform duration-150 ${className}`}
    >
      {effectiveStatus === 'online' ? (
        <>
          <circle cx="8" cy="8" r="7" fill="var(--tami-canvas)" />
          <circle cx="8" cy="8" r="5.5" fill="#10b981" />
          <circle cx="6.2" cy="6.2" r="1.5" fill="#a7f3d0" fillOpacity="0.8" />
        </>
      ) : effectiveStatus === 'busy' ? (
        <>
          <circle cx="8" cy="8" r="7" fill="var(--tami-canvas)" />
          <circle cx="8" cy="8" r="5.5" fill="#f59e0b" />
          <rect x="5" y="7.1" width="6" height="1.8" rx="0.9" fill="#fffbeb" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="6.5" fill="var(--tami-canvas)" fillOpacity="0.85" />
          <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.8" className="text-[var(--tami-text-muted)]" />
        </>
      )}
    </svg>
  );
}

/**
 * Semantic Post Privacy SVG icon (Public / Followers / Private)
 */
export function PrivacySvgIcon({
  privacy,
  className = 'w-3.5 h-3.5',
}: {
  privacy: PostPrivacy;
  className?: string;
}) {
  if (privacy === 'followers') {
    return <Users strokeWidth={TAMI_ICON_STROKE} className={className} aria-hidden="true" />;
  }
  if (privacy === 'private') {
    return <Lock strokeWidth={TAMI_ICON_STROKE} className={className} aria-hidden="true" />;
  }
  return <Globe strokeWidth={TAMI_ICON_STROKE} className={className} aria-hidden="true" />;
}

/**
 * Solid rounded handset icon (no circle container) matching Tami's redesigned call trigger UI.
 */
export function SolidPhoneSvgIcon({
  size = 20,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M7.08 3.25C8.1 3.25 8.98 3.94 9.25 4.92L9.9 7.36C10.12 8.18 9.79 9.05 9.09 9.53L7.86 10.36C8.92 12.64 10.76 14.48 13.04 15.54L13.87 14.31C14.35 13.61 15.22 13.28 16.04 13.5L18.48 14.15C19.46 14.42 20.15 15.3 20.15 16.32V18.02C20.15 19.65 18.75 20.92 17.13 20.74C9.58 19.9 3.5 13.82 2.66 6.27C2.48 4.65 3.75 3.25 5.38 3.25H7.08Z" />
    </svg>
  );
}

/**
 * Solid rounded-rectangle video camera icon with upper-right circular lens dot cutout and rounded right wedge.
 */
export function SolidVideoSvgIcon({
  size = 22,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const maskId = `tami-solid-video-mask-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="24" height="24" fill="white" />
          <circle cx="11.0" cy="9.6" r="2.0" fill="black" />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`} fill="currentColor">
        <rect x="2.2" y="5.1" width="13.8" height="13.8" rx="4.2" />
        <path d="M16.5 9.85C16.5 9.15 16.95 8.52 17.61 8.27L19.75 7.45C20.82 7.04 21.95 7.83 21.95 8.98V15.02C21.95 16.17 20.82 16.96 19.75 16.55L17.61 15.73C16.95 15.48 16.5 14.85 16.5 14.15V9.85Z" />
      </g>
    </svg>
  );
}

/**
 * Custom-designed SVG Outline Call icon for compact navigation & call triggers.
 * Balanced 1.85 stroke with soft rounded corners and active/inactive acoustic arc states.
 */
export function CallOutlineSvgIcon({
  active = false,
  className = 'w-4 h-4',
}: {
  active?: boolean;
  className?: string;
}) {
  return <SolidPhoneSvgIcon size={18} className={`${active ? 'scale-[1.03]' : ''} ${className}`} />;
}

/**
 * Official Tami Verified Badge
 * - Personal ('personal'): smooth clean round circle (red -> orange -> yellow gradient, >= 16px clear size)
 * - Business ('business'): rich golden yellow metallic seal ("xác minh doanh nghiệp")
 */
export function VerifiedGradientBadge({
  type = 'personal',
  size = 18,
  className = '',
  businessName,
}: {
  type?: VerificationType;
  size?: number;
  className?: string;
  businessName?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `tami-ver-grad-${uid}`;
  const isBusiness = type === 'business';
  // Enforce comfortable readable minimum so personal/business ticks never look tiny
  const displaySize = Math.max(size, 16);
  const label = isBusiness
    ? `Doanh nghiệp đã xác minh${businessName ? ` · ${businessName}` : ''}`
    : 'Tài khoản cá nhân đã xác minh';

  // Smooth rounded scalloped golden seal for verified businesses
  const businessGoldenSealPath =
    'M12 1.25L14.2 3.05L17.05 2.45L18.18 5.1L20.92 6.18L20.42 9.05L22.35 11.45L20.42 13.85L20.92 16.72L18.18 17.8L17.05 20.45L14.2 19.85L12 21.85L9.8 19.85L6.95 20.45L5.82 17.8L3.08 16.72L3.58 13.85L1.65 11.45L3.58 9.05L3.08 6.18L5.82 5.1L6.95 2.45L9.8 3.05L12 1.25Z';

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 align-middle drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)] ${className}`}
    >
      <svg
        width={displaySize}
        height={displaySize}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={label}
      >
        <defs>
          {isBusiness ? (
            <linearGradient id={gradId} x1="2" y1="1.5" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="38%" stopColor="#FACC15" />
              <stop offset="72%" stopColor="#EAB308" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#DC2626" />
              <stop offset="50%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
          )}
        </defs>

        {isBusiness ? (
          <>
            <path
              d={businessGoldenSealPath}
              fill={`url(#${gradId})`}
              stroke="rgba(255,251,235,0.65)"
              strokeWidth="0.65"
              strokeLinejoin="round"
            />
            <circle
              cx="12"
              cy="11.55"
              r="6.8"
              stroke="rgba(161,98,7,0.3)"
              strokeWidth="0.7"
              fill="none"
            />
            <path
              d="M8.35 11.75L10.75 14.2L15.8 9.05"
              stroke="#FFFFFF"
              strokeWidth="2.55"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <circle
              cx="12"
              cy="12"
              r="10.2"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.32)"
              strokeWidth="0.7"
            />
            <path
              d="M7.9 12.15L10.6 14.85L16.25 9.15"
              stroke="#FFFFFF"
              strokeWidth="2.55"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
      </svg>
    </span>
  );
}
