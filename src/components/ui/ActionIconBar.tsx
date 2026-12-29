import React from 'react';
import { TamiGradientSpinner } from '@/src/components/ui/TamiGradientSpinner';

interface IconProps {
  className?: string;
  filledClassName?: string;
}

const BASE_SVG_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

const LIKE_PATH_D =
  'M3 11.5a1.5 1.5 0 0 1 1.5-1.5H7c2-2 3.5-5 3.8-7.5.2-1 3.7-1 3.7 2 0 1.5-.5 2.8-1 4H19.5a1.8 1.8 0 0 1 .8 3.4 1.7 1.7 0 0 1-.4 3.1 1.7 1.7 0 0 1-.9 3C18.8 21 17.5 21.5 16 21.5h-3c-2 0-3.5-1.5-6-1.5H4.5A1.5 1.5 0 0 1 3 18.5Z';

const DEFAULT_FILL_CLASSES =
  'transition-[fill,stroke] duration-150 group-aria-[pressed=true]:fill-[#111318] group-aria-[pressed=true]:stroke-[#111318] dark:group-aria-[pressed=true]:fill-white dark:group-aria-[pressed=true]:stroke-white';

export const DARK_SURFACE_FILL_CLASSES =
  'transition-[fill,stroke] duration-150 group-aria-[pressed=true]:fill-white group-aria-[pressed=true]:stroke-white';

export function ActionIconLike({
  className = 'w-5 h-5',
  filledClassName = DEFAULT_FILL_CLASSES,
}: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path className={filledClassName} d={LIKE_PATH_D} />
    </svg>
  );
}

export function ActionIconDislike({
  className = 'w-5 h-5',
  filledClassName = DEFAULT_FILL_CLASSES,
}: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path
        className={filledClassName}
        transform="rotate(180 12 12)"
        d={LIKE_PATH_D}
      />
    </svg>
  );
}

export function ActionIconReload({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36L20.5 7.5M20.5 3v4.5H16" />
    </svg>
  );
}

export function ActionIconShare({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="5" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="M7.2 10.8l8.6-4.6M7.2 13.2l8.6 4.6" />
    </svg>
  );
}

export function ActionIconCopy({
  className = 'w-5 h-5',
  filledClassName = DEFAULT_FILL_CLASSES,
}: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path d="M5 8a3 3 0 0 0-1 2.3V18a4 4 0 0 0 4 4h5a3 3 0 0 0 2.3-1" />
      <rect
        className={filledClassName}
        x="8"
        y="2"
        width="12"
        height="17"
        rx="3.5"
      />
    </svg>
  );
}

export function ActionIconMore({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`overflow-visible fill-current stroke-none ${className}`}
      aria-hidden="true"
    >
      <circle cx="4" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="20" cy="12" r="1.8" />
    </svg>
  );
}

export function ActionIconSpeak({
  className = 'w-5 h-5',
  filledClassName = DEFAULT_FILL_CLASSES,
}: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path
        className={filledClassName}
        d="M2 9.5a1 1 0 0 1 1-1h3l5-4.3a1 1 0 0 1 1.7.8v14a1 1 0 0 1-1.7.8l-5-4.3H3a1 1 0 0 1-1-1Z"
      />
      <path d="M16 8.5a5 5 0 0 1 0 7M19 5.5a9.5 9.5 0 0 1 0 13" />
    </svg>
  );
}

export function ActionIconComment({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path d="M21 12a8.2 8.2 0 0 1-8.2 8.2H8.4l-4.2 2.4.9-4.1A8.2 8.2 0 1 1 21 12Z" />
    </svg>
  );
}

export function ActionIconEye({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={`overflow-visible ${className}`}>
      <path d="M2.2 12S6 5.5 12 5.5 21.8 12 21.8 12 18 18.5 12 18.5 2.2 12 2.2 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

export interface ActionIconButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Use 'dark' on permanently dark surfaces (like Tami AI chat) for exact #e3e3e3 / #fff styling. */
  surface?: 'auto' | 'dark';
  pressed?: boolean;
  loading?: boolean;
  children: React.ReactNode;
}

export function ActionIconButton({
  surface = 'auto',
  pressed,
  loading = false,
  className = '',
  children,
  type = 'button',
  ...rest
}: ActionIconButtonProps) {
  const colorClasses =
    surface === 'dark'
      ? 'text-[#e3e3e3] hover:text-white hover:bg-white/[0.08] focus-visible:outline-white aria-[pressed=true]:text-white'
      : 'text-[#374151] dark:text-[#e3e3e3] hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] focus-visible:outline-[#111318] dark:focus-visible:outline-white aria-[pressed=true]:text-[#111318] dark:aria-[pressed=true]:text-white';

  return (
    <button
      type={type}
      aria-pressed={pressed}
      className={`group relative inline-flex items-center justify-center rounded-full bg-transparent border-0 cursor-pointer select-none transition-[transform,color,background-color] duration-[120ms] active:scale-[0.85] focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-35 disabled:pointer-events-none ${colorClasses} ${className}`}
      style={{ WebkitTapHighlightColor: 'transparent' }}
      {...rest}
    >
      {loading ? <TamiGradientSpinner size={18} /> : children}
    </button>
  );
}
