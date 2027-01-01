import React, { useEffect, useState } from 'react';
import { MapPin, LocateFixed, ChevronDown, Loader2 } from 'lucide-react';
import { VIETNAM_WEATHER_REGIONS, type OaUserLocation } from '@/lib/shared/oaWeatherTypes';
import { oaWeatherApi } from './OaWeatherApiClient';

interface OaWeatherLocationBarProps {
  compact?: boolean;
  variant?: 'chat' | 'panel';
  initialLocation?: OaUserLocation;
  onUpdated?: (location: OaUserLocation) => void;
  onNotify?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function OaWeatherLocationBar({
  compact = false,
  variant = 'panel',
  initialLocation,
  onUpdated,
  onNotify,
}: OaWeatherLocationBarProps) {
  const [location, setLocation] = useState<OaUserLocation | undefined>(initialLocation);
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  useEffect(() => {
    if (initialLocation) {
      setLocation(initialLocation);
      return;
    }
    let mounted = true;
    oaWeatherApi
      .getMyConsent()
      .then((res) => {
        if (!mounted) return;
        if (res?.consent?.location) {
          setLocation(res.consent.location);
        } else {
          // Auto-detect regional location silently without requiring any user click
          oaWeatherApi
            .autoDetectLocation()
            .then((autoRes) => {
              if (mounted && autoRes?.location) {
                setLocation(autoRes.location);
                onUpdated?.(autoRes.location);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        // Silent — user can still tap GPS or pick manually
      });
    return () => {
      mounted = false;
    };
  }, [initialLocation]);

  const handleSaveCoords = async (
    latitude: number,
    longitude: number,
    locationName?: string,
    source: 'gps' | 'manual' = 'manual'
  ) => {
    setSaving(true);
    try {
      const res = await oaWeatherApi.saveMyLocation({
        latitude,
        longitude,
        locationName,
        source,
      });
      setLocation(res.location);
      setShowPicker(false);
      onUpdated?.(res.location);
      onNotify?.(res.message || `Đã cập nhật vị trí: ${res.location.locationName}`, 'success');
    } catch (err: any) {
      onNotify?.(err?.message || 'Không thể lưu vị trí thời tiết.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify?.('Trình duyệt không hỗ trợ định vị GPS. Hãy chọn tỉnh/thành thủ công.', 'error');
      setShowPicker(true);
      return;
    }
    setSaving(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void handleSaveCoords(pos.coords.latitude, pos.coords.longitude, undefined, 'gps');
      },
      (err) => {
        setSaving(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Bạn chưa cấp quyền vị trí. Hãy chọn tỉnh/thành phố bên cạnh.'
            : 'Không lấy được tọa độ GPS. Hãy thử lại hoặc chọn tỉnh/thành thủ công.';
        onNotify?.(msg, 'error');
        setShowPicker(true);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  };

  const isChat = variant === 'chat';

  return (
    <div
      className={
        isChat
          ? 'px-3 sm:px-4 py-2 border-b border-white/10 bg-[#141722]/90 backdrop-blur-md text-[#E5E9F2] space-y-2'
          : 'p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 space-y-2.5'
      }
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'text-xs' : 'text-sm'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className={`w-4 h-4 shrink-0 ${isChat ? 'text-sky-400' : 'text-blue-600 dark:text-blue-400'}`} />
          <div className="min-w-0">
            <span className={`font-medium ${isChat ? 'text-[#F4F6FB]' : 'text-neutral-900 dark:text-neutral-100'}`}>
              {location ? location.locationName : 'Đang tự động nhận diện khu vực...'}
            </span>
            {location && !compact && (
              <span className={`block text-[11px] tabular-nums ${isChat ? 'text-[#8E96A8]' : 'text-neutral-500 dark:text-neutral-400'}`}>
                {location.latitude.toFixed(3)}, {location.longitude.toFixed(3)} ·{' '}
                {location.source === 'gps'
                  ? 'GPS'
                  : location.source === 'manual'
                    ? 'Chọn thủ công'
                    : 'Tự động theo khu vực'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleUseGps}
            className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
              isChat
                ? 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-400/25'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
            <span>Cập nhật GPS</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setShowPicker((v) => !v)}
            className={`min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
              isChat
                ? 'bg-white/5 hover:bg-white/10 text-[#CBD5E1] border border-white/10'
                : 'bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 border border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <span>Chọn vùng</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showPicker ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {showPicker && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 pt-1">
          {VIETNAM_WEATHER_REGIONS.map((region) => {
            const active = location?.locationName === region.name;
            return (
              <button
                key={region.name}
                type="button"
                disabled={saving}
                onClick={() =>
                  void handleSaveCoords(region.latitude, region.longitude, region.name, 'manual')
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left truncate transition-colors cursor-pointer border ${
                  active
                    ? isChat
                      ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                      : 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 text-blue-700 dark:text-blue-300'
                    : isChat
                      ? 'bg-white/5 hover:bg-white/10 border-white/10 text-[#CBD5E1]'
                      : 'bg-white dark:bg-neutral-950 hover:bg-neutral-100 dark:hover:bg-neutral-800 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                }`}
              >
                {region.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
