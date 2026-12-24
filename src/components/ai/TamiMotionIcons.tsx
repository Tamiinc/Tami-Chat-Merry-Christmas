import React, { useId } from 'react';
import { motion } from 'motion/react';

/**
 * Red-Orange-Yellow Gradient Tami 4-point Spark Icon
 * Matches the video's iconic spark icon style & smooth glow,
 * strictly themed in Tami Chat's red -> orange -> yellow gradient.
 */
export function TamiSparkIcon({
  size = 44,
  animated = false,
  className = '',
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  const gradId = useId();
  const glowId = useId();

  return (
    <motion.div
      animate={
        animated
          ? {
              scale: [1, 1.07, 1],
              rotate: [0, 8, -4, 0],
            }
          : undefined
      }
      transition={
        animated
          ? {
              duration: 3.4,
              repeat: Infinity,
              ease: 'easeInOut',
            }
          : undefined
      }
      className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EF4444" />
            <stop offset="50%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#FACC15" />
          </linearGradient>
          <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path
          d="M32 4C33.8 19.6 44.4 30.2 60 32C44.4 33.8 33.8 44.4 32 60C30.2 44.4 19.6 33.8 4 32C19.6 30.2 30.2 19.6 32 4Z"
          fill={`url(#${gradId})`}
          filter={animated ? `url(#${glowId})` : undefined}
        />
      </svg>
    </motion.div>
  );
}

/**
 * Live Voice Waveform + Spark Icon
 * Replaces the video's blue live button icon with a glowing red-orange-yellow gradient waveform.
 */
export function TamiLiveWaveIcon({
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
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 10V14" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M9.5 6.5V17.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M14 9V15" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
      <path
        d="M18.8 5.2C19.1 7.2 20.1 8.2 22 8.5C20.1 8.8 19.1 9.8 18.8 11.8C18.5 9.8 17.5 8.8 15.6 8.5C17.5 8.2 18.5 7.2 18.8 5.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Animated Thinking Constellation Icon (matches video's `Đang suy nghĩ` node icon)
 * Rendered in vibrant red-orange-yellow gradient.
 */
export function TamiThinkingIcon({
  size = 18,
  active = true,
  className = '',
}: {
  size?: number;
  active?: boolean;
  className?: string;
}) {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="52%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#FACC15" />
        </linearGradient>
      </defs>
      <motion.circle
        cx="6.5"
        cy="12"
        r="2.2"
        fill={`url(#${gradId})`}
        animate={active ? { opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] } : undefined}
        transition={{ duration: 1.3, repeat: Infinity, delay: 0 }}
      />
      <motion.circle
        cx="12"
        cy="6.5"
        r="2.2"
        fill={`url(#${gradId})`}
        animate={active ? { opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] } : undefined}
        transition={{ duration: 1.3, repeat: Infinity, delay: 0.25 }}
      />
      <motion.circle
        cx="17.5"
        cy="12"
        r="2.2"
        fill={`url(#${gradId})`}
        animate={active ? { opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] } : undefined}
        transition={{ duration: 1.3, repeat: Infinity, delay: 0.5 }}
      />
      <motion.circle
        cx="12"
        cy="17.5"
        r="2.2"
        fill={`url(#${gradId})`}
        animate={active ? { opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] } : undefined}
        transition={{ duration: 1.3, repeat: Infinity, delay: 0.75 }}
      />
    </svg>
  );
}

/**
 * Ambient Red-Orange-Yellow Gradient Glow Aura
 * Replaces the blue/green edge aura seen in the reference video.
 */
export function TamiAmbientGlow({
  mode = 'idle',
}: {
  mode?: 'idle' | 'listening' | 'thinking' | 'speaking' | 'locked';
}) {
  const isEnergetic = mode === 'listening' || mode === 'thinking' || mode === 'speaking';

  const gradientBg =
    mode === 'locked'
      ? 'radial-gradient(ellipse 85% 55% at 50% 108%, rgba(220,38,38,0.58), rgba(153,27,27,0.28) 42%, transparent 74%)'
      : mode === 'thinking'
        ? 'radial-gradient(ellipse 92% 62% at 50% 106%, rgba(250,204,21,0.48), rgba(249,115,22,0.52) 38%, rgba(239,68,68,0.34) 60%, transparent 78%)'
        : mode === 'speaking'
          ? 'radial-gradient(ellipse 95% 65% at 50% 105%, rgba(239,68,68,0.52), rgba(249,115,22,0.54) 36%, rgba(250,204,21,0.38) 58%, transparent 78%)'
          : mode === 'listening'
            ? 'radial-gradient(ellipse 88% 58% at 50% 106%, rgba(249,115,22,0.54), rgba(239,68,68,0.42) 40%, rgba(250,204,21,0.24) 62%, transparent 78%)'
            : 'radial-gradient(ellipse 85% 52% at 50% 108%, rgba(249,115,22,0.46), rgba(239,68,68,0.30) 40%, rgba(250,204,21,0.16) 62%, transparent 78%)';

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-0" aria-hidden="true">
      <motion.div
        className="absolute inset-0"
        style={{ background: gradientBg }}
        animate={
          isEnergetic
            ? {
                opacity: [0.68, 1, 0.72],
                scale: [1, 1.045, 1],
              }
            : {
                opacity: [0.58, 0.74, 0.58],
              }
        }
        transition={{
          duration: mode === 'speaking' ? 1.8 : mode === 'thinking' ? 2.4 : 4.2,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />
      {isEnergetic && (
        <motion.div
          className="absolute inset-x-0 top-0 h-[36vh]"
          style={{
            background:
              'radial-gradient(ellipse 75% 55% at 50% -10%, rgba(249,115,22,0.26), rgba(239,68,68,0.14) 48%, transparent 78%)',
          }}
          animate={{ opacity: [0.45, 0.9, 0.45] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
    </div>
  );
}

/**
 * Circular Spinning Ring Indicator for running Tasks in Sidebar History
 * Red-orange-yellow gradient version of the video's spinning progress ring.
 */
export function TamiTaskSpinnerRing({ size = 16 }: { size?: number }) {
  const gradId = useId();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      animate={{ rotate: 360 }}
      transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="50%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#FACC15" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.14)" strokeWidth="2.5" />
      <path
        d="M12 3a9 9 0 0 1 9 9"
        stroke={`url(#${gradId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </motion.svg>
  );
}
