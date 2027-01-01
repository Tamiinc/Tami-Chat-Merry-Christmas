import React from 'react';
import type { OaAnalyticsSeriesPoint } from '@/lib/shared/oaWeatherTypes';

interface OaWeatherAnalyticsChartProps {
  series: OaAnalyticsSeriesPoint[];
}

export function OaWeatherAnalyticsChart({ series }: OaWeatherAnalyticsChartProps) {
  const safeSeries = Array.isArray(series) ? series : [];
  const maxValue = Math.max(
    1,
    ...safeSeries.map((p) => Math.max(p.sent, p.opens, p.clicks, p.failed))
  );

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 shrink-0" aria-hidden="true" />
          <span>Thành công</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 shrink-0" aria-hidden="true" />
          <span>Mở thẻ</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 shrink-0" aria-hidden="true" />
          <span>Bấm nút</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-600 shrink-0" aria-hidden="true" />
          <span>Thất bại</span>
        </span>
      </div>

      <div className="w-full grid grid-cols-7 gap-2 sm:gap-3 items-end pt-2 border-b border-neutral-200 dark:border-neutral-800 pb-3 min-h-[180px]">
        {safeSeries.map((point) => {
          const sentH = Math.round((point.sent / maxValue) * 100);
          const openH = Math.round((point.opens / maxValue) * 100);
          const clickH = Math.round((point.clicks / maxValue) * 100);
          const failH = Math.round((point.failed / maxValue) * 100);

          return (
            <div
              key={point.dateKey}
              className="flex flex-col items-center gap-2 min-w-0"
              title={`${point.label}: ${point.sent} gửi, ${point.opens} mở, ${point.clicks} bấm, ${point.failed} lỗi`}
            >
              <div className="w-full h-[132px] flex items-end justify-center gap-0.5 sm:gap-1">
                <div
                  className="w-1.5 sm:w-2.5 rounded-t-sm bg-blue-600 transition-all"
                  style={{ height: `${point.sent > 0 ? Math.max(6, sentH) : 2}%`, opacity: point.sent > 0 ? 1 : 0.16 }}
                />
                <div
                  className="w-1.5 sm:w-2.5 rounded-t-sm bg-emerald-600 transition-all"
                  style={{ height: `${point.opens > 0 ? Math.max(6, openH) : 2}%`, opacity: point.opens > 0 ? 1 : 0.16 }}
                />
                <div
                  className="w-1.5 sm:w-2.5 rounded-t-sm bg-amber-500 transition-all"
                  style={{ height: `${point.clicks > 0 ? Math.max(6, clickH) : 2}%`, opacity: point.clicks > 0 ? 1 : 0.16 }}
                />
                <div
                  className="w-1.5 sm:w-2.5 rounded-t-sm bg-red-600 transition-all"
                  style={{ height: `${point.failed > 0 ? Math.max(6, failH) : 2}%`, opacity: point.failed > 0 ? 1 : 0.16 }}
                />
              </div>
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                {point.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
