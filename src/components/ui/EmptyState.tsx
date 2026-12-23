import React from 'react';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { GradientButton } from '@/src/components/ui/GradientButton';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  accent?: 'default' | 'fire';
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  accent = 'default',
}: EmptyStateProps) {
  if (accent === 'fire') {
    return (
      <div className="p-6 rounded-2xl bg-[#121212] border border-white/[0.08] flex flex-col items-center text-center py-10">
        <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[#FB923C] mb-3.5">
          {icon}
        </div>
        <h3 className="text-base font-bold text-white mb-1.5">{title}</h3>
        <p className="text-sm text-[#9ca3af] max-w-sm leading-relaxed mb-5">
          {description}
        </p>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="min-h-[40px] px-5 rounded-xl tami-fire-gradient text-white text-xs font-bold shadow-md hover:brightness-110 transition-all"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <GlassCard padding="lg" className="flex flex-col items-center text-center py-12">
      <div className="w-12 h-12 rounded-2xl tami-gradient-soft border border-[var(--tami-glass-border)] flex items-center justify-center text-[#16A34A] dark:text-[#4ADE80] mb-4">
        {icon}
      </div>
      <h3 className="text-base font-bold text-[var(--tami-text-primary)] mb-1.5">{title}</h3>
      <p className="text-sm text-[var(--tami-text-secondary)] max-w-sm leading-relaxed mb-5">
        {description}
      </p>
      {actionLabel && onAction && (
        <GradientButton size="sm" onClick={onAction}>
          {actionLabel}
        </GradientButton>
      )}
    </GlassCard>
  );
}
