import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, ArrowRight, CloudSun, Newspaper, Coins, Building2, Radio } from 'lucide-react';
import {
  sanitizeAccentColor,
  sanitizeOaActionUrl,
  type OaApiCategory,
  type OaRichCard,
  type OaRichCardAction,
} from '@/lib/shared/oaWeatherTypes';
import { oaWeatherApi } from '@/src/components/oa/OaWeatherApiClient';

interface OaRichMessageCardProps {
  card: OaRichCard;
  messageId: string;
  preview?: boolean;
  onNavigateInternal?: (hashRoute: string) => void;
}

function getCategoryIcon(category?: OaApiCategory) {
  switch (category) {
    case 'news':
      return Newspaper;
    case 'currency':
      return Coins;
    case 'business':
      return Building2;
    case 'custom':
      return Radio;
    case 'weather':
    default:
      return CloudSun;
  }
}

export function OaRichMessageCard({
  card,
  messageId,
  preview = false,
  onNavigateInternal,
}: OaRichMessageCardProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const trackedOpenRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const accent = sanitizeAccentColor(card.accentColor);
  const CategoryIcon = getCategoryIcon(card.category);

  useEffect(() => {
    setCoverFailed(false);
  }, [card.coverUrl]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [card.oaAvatarUrl]);

  useEffect(() => {
    if (preview || trackedOpenRef.current || !rootRef.current) return;
    const node = rootRef.current;
    if (typeof IntersectionObserver === 'undefined') {
      trackedOpenRef.current = true;
      void oaWeatherApi.trackEvent({
        oaId: card.oaId,
        messageId,
        type: 'open',
        campaignId: card.campaignId,
        scheduleId: card.scheduleId,
      });
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !trackedOpenRef.current) {
          trackedOpenRef.current = true;
          void oaWeatherApi.trackEvent({
            oaId: card.oaId,
            messageId,
            type: 'open',
            campaignId: card.campaignId,
            scheduleId: card.scheduleId,
          });
          observer.disconnect();
        }
      },
      { threshold: 0.35 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [preview, card.oaId, card.campaignId, card.scheduleId, messageId]);

  const handleActionClick = (action: OaRichCardAction) => {
    if (preview) return;
    const safeUrl = sanitizeOaActionUrl(action.kind, action.target);
    if (!safeUrl) return;

    void oaWeatherApi.trackEvent({
      oaId: card.oaId,
      messageId,
      type: 'click',
      actionId: action.id,
      campaignId: card.campaignId,
      scheduleId: card.scheduleId,
    });

    if (action.kind === 'internal') {
      if (onNavigateInternal) {
        onNavigateInternal(safeUrl);
      } else if (typeof window !== 'undefined') {
        window.location.hash = safeUrl.startsWith('#') ? safeUrl : `#/${safeUrl.replace(/^\/+/, '')}`;
      }
      return;
    }

    if (typeof window !== 'undefined') {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const hasCover = Boolean(card.coverUrl && !coverFailed);

  return (
    <article
      ref={rootRef}
      className="w-full max-w-[400px] rounded-2xl overflow-hidden bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm text-neutral-900 dark:text-neutral-100"
    >
      {/* Large Cover Banner (16:9) with resilient fallback */}
      <div className="relative w-full aspect-[16/9] bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
        {hasCover ? (
          <img
            src={card.coverUrl}
            alt={card.title}
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-2 px-6 text-center text-white"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, #0f172a 100%)`,
            }}
          >
            <CategoryIcon className="w-9 h-9 opacity-90 shrink-0" />
            <span className="text-sm font-semibold tracking-tight opacity-95 break-words max-w-full">
              {card.oaName}
            </span>
          </div>
        )}
      </div>
      {/* Accent Color Stripe (ensures OA/template accent color is always visible) */}
      <div className="h-1 w-full" style={{ backgroundColor: accent }} />

      {/* Card Body */}
      <div className="p-4 space-y-3 min-w-0">
        {/* OA Header Metadata */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
          {card.oaAvatarUrl && !avatarFailed ? (
            <img
              src={card.oaAvatarUrl}
              alt={card.oaName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-6 h-6 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
            />
          ) : (
            <span
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: accent }}
            >
              <CategoryIcon className="w-3.5 h-3.5" />
            </span>
          )}
          <span className="font-semibold text-neutral-700 dark:text-neutral-200 break-words">
            {card.oaName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{card.sentAtLabel}</span>
        </div>

        {/* Prominent Title */}
        <h3 className="text-base sm:text-[17px] font-bold leading-snug tracking-tight text-neutral-900 dark:text-neutral-50 break-words [overflow-wrap:anywhere]">
          {card.emoji ? <span className="mr-1.5">{card.emoji}</span> : null}
          {card.title}
        </h3>

        {/* Multi-line Body */}
        {card.body && (
          <p className="text-[13.5px] leading-relaxed text-neutral-700 dark:text-neutral-300 whitespace-pre-line break-words [overflow-wrap:anywhere]">
            {card.body}
          </p>
        )}

        {/* Structured Info Fields */}
        {Array.isArray(card.fields) && card.fields.length > 0 && (
          <dl className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
            {card.fields.map((field, idx) => (
              <div
                key={`${field.label}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 text-[13px] leading-snug"
              >
                <dt className="text-neutral-500 dark:text-neutral-400 font-medium break-words min-w-0">
                  {field.emoji ? <span className="mr-1.5">{field.emoji}</span> : null}
                  {field.label}
                </dt>
                <dd className="font-semibold text-neutral-900 dark:text-neutral-100 text-right tabular-nums break-words [overflow-wrap:anywhere] max-w-full">
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* Source Footer */}
        {card.sourceLabel && (
          <p className="pt-1 text-[11.5px] text-neutral-500 dark:text-neutral-400 break-words">
            {card.sourceLabel}
          </p>
        )}

        {/* Action Buttons */}
        {Array.isArray(card.actions) && card.actions.length > 0 && (
          <div className="pt-2 flex flex-col gap-2">
            {card.actions.map((action) => {
              const isPrimary = action.style !== 'secondary';
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => handleActionClick(action)}
                  className={`w-full min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 active:scale-[0.99] cursor-pointer text-center leading-tight ${
                    isPrimary
                      ? 'text-white'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700'
                  }`}
                  style={isPrimary ? { backgroundColor: accent } : undefined}
                >
                  <span className="break-words">{action.label}</span>
                  {action.kind === 'internal' ? (
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}
