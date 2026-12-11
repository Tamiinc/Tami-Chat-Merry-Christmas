import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Compass,
  ExternalLink,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Navigation,
  Pencil,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAppState } from '@/src/context/AppStateContext';
import { OsmMapView, type OsmMapMarker } from '@/src/components/map/OsmMapView';
import { Modal } from '@/src/components/ui/Modal';
import { GradientButton } from '@/src/components/ui/GradientButton';
import {
  inspectWebPushStatus,
  subscribeIncomingCallWebPush,
  type WebPushCapabilityStatus,
} from '@/src/lib/call/pushManager';
import { registerCurrentDevice } from '@/src/lib/device/deviceTrackingService';
import type { TrackedDevice } from '@/src/types/tami';

function formatRelativeTime(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return 'Chưa rõ';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 12) return 'Vừa xong';
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs} giờ trước`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays} ngày trước`;
}

function getDeviceStatusBadge(status: TrackedDevice['status']) {
  switch (status) {
    case 'lost':
      return {
        label: 'Báo mất máy',
        cls: 'bg-red-500/20 text-red-400 border-red-500/40',
      };
    case 'locked':
      return {
        label: 'Đang khóa từ xa',
        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      };
    case 'logged_out':
      return {
        label: 'Đã đăng xuất từ xa',
        cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      };
    default:
      return {
        label: 'Đang hoạt động',
        cls: 'bg-emerald-500/20 text-[#4ADE80] border-emerald-500/35',
      };
  }
}

function DeviceTypeIcon({ platform, className = 'w-5 h-5' }: { platform?: string; className?: string }) {
  const low = (platform || '').toLowerCase();
  if (low.includes('mobile') || low.includes('ios') || low.includes('android')) {
    return <Smartphone className={className} />;
  }
  if (low.includes('tablet') || low.includes('ipad')) {
    return <Tablet className={className} />;
  }
  return <Laptop className={className} />;
}

const PRESET_LOST_MESSAGES = [
  'Thiết bị này thuộc quyền sở hữu của tôi. Vui lòng liên hệ số điện thoại hoặc email để trả lại máy.',
  'Máy bị thất lạc. Xin giữ nguyên máy và nhắn tin qua tài khoản Tami Chat của tôi để nhận hậu tạ.',
  'Phiên truy cập đã bị khóa bảo mật từ xa bởi chủ sở hữu.',
];

export function LocationPage() {
  const {
    isAuthenticated,
    currentUser,
    currentDeviceId,
    trackedDevices,
    currentLiveGps,
    gpsPermission,
    requestBrowserGpsPermission,
    refreshTrackedDevices,
    captureAndBroadcastMyGps,
    pingDeviceLocation,
    executeDeviceSecurityAction,
    remoteAlarmState,
    requestRemoteAudioPermission,
    triggerRemoteDeviceSound,
    stopRemoteDeviceSound,
    navigate,
    pushToast,
  } = useAppState();

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(currentDeviceId);
  const [refreshingList, setRefreshingList] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);
  const [pingingIds, setPingingIds] = useState<Record<string, boolean>>({});
  const [soundBusyIds, setSoundBusyIds] = useState<Record<string, boolean>>({});
  const [requestingAudioPerm, setRequestingAudioPerm] = useState(false);
  const [alarmClockMs, setAlarmClockMs] = useState<number>(() => Date.now());
  const [pushStatus, setPushStatus] = useState<WebPushCapabilityStatus | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);

  const [securityModal, setSecurityModal] = useState<{
    mode: 'mark_lost' | 'remote_logout' | 'rename' | 'delete';
    device: TrackedDevice;
  } | null>(null);
  const [lostMessageInput, setLostMessageInput] = useState('');
  const [renameInput, setRenameInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadPushStatus = useCallback(async () => {
    try {
      const status = await inspectWebPushStatus();
      setPushStatus(status);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadPushStatus();
    if (isAuthenticated) {
      void refreshTrackedDevices();
    }
  }, [isAuthenticated, loadPushStatus, refreshTrackedDevices]);

  const hasAnyActiveDeviceAlarm = useMemo(() => {
    if (remoteAlarmState.active) return true;
    const now = Date.now();
    return trackedDevices.some((d) => d.activeAlarm && d.activeAlarm.endsAtMs > now);
  }, [remoteAlarmState.active, trackedDevices]);

  useEffect(() => {
    if (!hasAnyActiveDeviceAlarm) return;
    setAlarmClockMs(Date.now());
    const id = window.setInterval(() => {
      setAlarmClockMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasAnyActiveDeviceAlarm]);

  // Merge live browser GPS into the current device card if server device doesn't have a newer point
  const effectiveDevices = useMemo<TrackedDevice[]>(() => {
    if (!isAuthenticated) {
      if (!currentLiveGps) return [];
      return [
        {
          deviceId: currentDeviceId,
          uid: 'local',
          deviceName: 'Thiết bị hiện tại (Chưa đăng nhập)',
          platform: 'desktop',
          browser: 'Trình duyệt web',
          os: 'Hệ thống',
          isOnline: true,
          status: 'active',
          lostMessage: '',
          location: currentLiveGps,
          lastSeenAtMs: currentLiveGps.updatedAtMs,
          createdAtMs: currentLiveGps.updatedAtMs,
          updatedAtMs: currentLiveGps.updatedAtMs,
        },
      ];
    }

    return trackedDevices.map((dev) => {
      if (dev.deviceId !== currentDeviceId || !currentLiveGps) return dev;
      const serverTime = dev.location?.updatedAtMs || 0;
      if (currentLiveGps.updatedAtMs >= serverTime) {
        return {
          ...dev,
          isOnline: true,
          location: currentLiveGps,
          lastSeenAtMs: Math.max(dev.lastSeenAtMs || 0, currentLiveGps.updatedAtMs),
        };
      }
      return dev;
    });
  }, [currentDeviceId, currentLiveGps, isAuthenticated, trackedDevices]);

  const mapMarkers = useMemo<OsmMapMarker[]>(() => {
    return effectiveDevices
      .filter(
        (d) =>
          d.location &&
          typeof d.location.lat === 'number' &&
          typeof d.location.lng === 'number' &&
          Number.isFinite(d.location.lat) &&
          Number.isFinite(d.location.lng)
      )
      .map((d) => ({
        id: d.deviceId,
        lat: d.location!.lat,
        lng: d.location!.lng,
        accuracy: d.location?.accuracy,
        title: d.deviceId === currentDeviceId ? `${d.deviceName} (Thiết bị này)` : d.deviceName,
        subtitle:
          d.location?.address ||
          (d.city ? `Khu vực IP: ${d.city}` : `${d.os} · ${d.browser}`),
        status: d.status,
        isCurrentDevice: d.deviceId === currentDeviceId,
        isOnline: d.isOnline,
      }));
  }, [currentDeviceId, effectiveDevices]);

  useEffect(() => {
    if (selectedDeviceId && effectiveDevices.some((d) => d.deviceId === selectedDeviceId)) {
      return;
    }
    if (effectiveDevices.length > 0) {
      const selfOrFirst =
        effectiveDevices.find((d) => d.deviceId === currentDeviceId) || effectiveDevices[0];
      setSelectedDeviceId(selfOrFirst.deviceId);
    }
  }, [currentDeviceId, effectiveDevices, selectedDeviceId]);

  const selectedDevice = useMemo(
    () => effectiveDevices.find((d) => d.deviceId === selectedDeviceId) || null,
    [effectiveDevices, selectedDeviceId]
  );

  const mapCenter = useMemo<[number, number]>(() => {
    if (selectedDevice?.location) {
      return [selectedDevice.location.lat, selectedDevice.location.lng];
    }
    if (mapMarkers.length > 0) {
      return [mapMarkers[0].lat, mapMarkers[0].lng];
    }
    if (currentLiveGps) {
      return [currentLiveGps.lat, currentLiveGps.lng];
    }
    return [10.776889, 106.700806];
  }, [currentLiveGps, mapMarkers, selectedDevice]);

  const handleRefreshAll = async () => {
    setRefreshingList(true);
    try {
      await refreshTrackedDevices();
      await loadPushStatus();
    } finally {
      setRefreshingList(false);
    }
  };

  const handleUpdateMyGps = async () => {
    setCapturingGps(true);
    try {
      const pt = await captureAndBroadcastMyGps();
      if (pt) {
        setSelectedDeviceId(currentDeviceId);
        pushToast('Đã cập nhật tọa độ GPS thời gian thực lên bản đồ.', 'success');
      }
    } finally {
      setCapturingGps(false);
    }
  };

  const handleRemotePing = async (device: TrackedDevice) => {
    setPingingIds((prev) => ({ ...prev, [device.deviceId]: true }));
    try {
      if (device.deviceId === currentDeviceId) {
        await captureAndBroadcastMyGps();
      } else {
        await pingDeviceLocation(device.deviceId);
        window.setTimeout(() => {
          void refreshTrackedDevices();
        }, 2500);
      }
    } finally {
      setPingingIds((prev) => ({ ...prev, [device.deviceId]: false }));
    }
  };

  const handleToggleRemoteSound = async (device: TrackedDevice, isCurrentlyPlaying: boolean) => {
    setSoundBusyIds((prev) => ({ ...prev, [device.deviceId]: true }));
    try {
      if (isCurrentlyPlaying) {
        await stopRemoteDeviceSound(device.deviceId);
      } else {
        await triggerRemoteDeviceSound(device.deviceId);
      }
    } finally {
      setSoundBusyIds((prev) => ({ ...prev, [device.deviceId]: false }));
    }
  };

  const handleEnableBackgroundPush = async () => {
    setEnablingPush(true);
    try {
      const res = await subscribeIncomingCallWebPush();
      if (res.ok) {
        await registerCurrentDevice(true);
        await refreshTrackedDevices();
        await loadPushStatus();
        pushToast('Đã kích hoạt định vị & cảnh báo nền qua Web Push.', 'success');
      } else {
        pushToast(
          res.reason || 'Trình duyệt chưa cấp quyền thông báo hoặc chưa hỗ trợ Web Push.',
          'warning'
        );
      }
    } finally {
      setEnablingPush(false);
    }
  };

  const openSecurityModal = (
    mode: 'mark_lost' | 'remote_logout' | 'rename' | 'delete',
    device: TrackedDevice
  ) => {
    setSecurityModal({ mode, device });
    if (mode === 'mark_lost') {
      setLostMessageInput(
        device.lostMessage ||
          'Thiết bị này đã bị thất lạc. Vui lòng liên hệ lại để hoàn trả cho chủ sở hữu.'
      );
    } else if (mode === 'remote_logout') {
      setLostMessageInput(
        device.lostMessage ||
          'Thiết bị đã bị chủ sở hữu đăng xuất và khóa quyền truy cập từ xa.'
      );
    } else if (mode === 'rename') {
      setRenameInput(device.deviceName);
    }
  };

  const handleConfirmSecurityModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!securityModal || actionBusy) return;
    setActionBusy(true);
    try {
      const { mode, device } = securityModal;
      if (mode === 'rename') {
        const cleanName = renameInput.trim();
        if (!cleanName) {
          pushToast('Vui lòng nhập tên thiết bị.', 'warning');
          return;
        }
        const res = await executeDeviceSecurityAction({
          subAction: 'rename',
          targetDeviceId: device.deviceId,
          deviceName: cleanName,
        });
        if (res.ok) setSecurityModal(null);
      } else if (mode === 'mark_lost') {
        const res = await executeDeviceSecurityAction({
          subAction: 'mark_lost',
          targetDeviceId: device.deviceId,
          lostMessage: lostMessageInput.trim(),
        });
        if (res.ok) setSecurityModal(null);
      } else if (mode === 'remote_logout') {
        const res = await executeDeviceSecurityAction({
          subAction: 'remote_logout',
          targetDeviceId: device.deviceId,
          lostMessage: lostMessageInput.trim(),
        });
        if (res.ok) setSecurityModal(null);
      } else if (mode === 'delete') {
        const res = await executeDeviceSecurityAction({
          subAction: 'delete',
          targetDeviceId: device.deviceId,
        });
        if (res.ok) setSecurityModal(null);
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleUnlockDevice = async (device: TrackedDevice) => {
    setPingingIds((prev) => ({ ...prev, [`unlock:${device.deviceId}`]: true }));
    try {
      await executeDeviceSecurityAction({
        subAction: 'unlock',
        targetDeviceId: device.deviceId,
      });
    } finally {
      setPingingIds((prev) => ({ ...prev, [`unlock:${device.deviceId}`]: false }));
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-8">
      {/* Page Header */}
      <div className="tami-glass rounded-3xl p-4 sm:p-6 border border-[var(--tami-glass-specular)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl tami-gradient text-white flex items-center justify-center shrink-0 shadow-lg shadow-emerald-600/20">
              <Compass className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold tami-gradient-text tracking-tight">
                  Định vị & Bảo mật thiết bị
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-[#4ADE80] border border-emerald-500/30">
                  OpenStreetMap · Thời gian thực
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--tami-text-secondary)] mt-1">
                Theo dõi vị trí thời gian thực các thiết bị đã đăng nhập, định vị từ xa kể cả khi đang chạy nền, khóa hoặc đăng xuất máy bị mất.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <GradientButton
              type="button"
              size="sm"
              onClick={() => void handleUpdateMyGps()}
              disabled={capturingGps}
            >
              <span className="inline-flex items-center gap-1.5">
                {capturingGps ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Navigation className="w-4 h-4" />
                )}
                <span>Cập nhật GPS ngay</span>
              </span>
            </GradientButton>

            {isAuthenticated && (
              <button
                type="button"
                onClick={() => void handleRefreshAll()}
                disabled={refreshingList}
                className="px-3.5 py-2 rounded-2xl tami-glass-strong border border-[var(--tami-border)] text-xs font-semibold text-[var(--tami-text-primary)] hover:bg-[var(--tami-glass-subtle)] transition-colors inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingList ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            )}
          </div>
        </div>

        {/* Browser GPS Permission Status Banner */}
        <div className="mt-4 pt-3.5 border-t border-[var(--tami-divider)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            {gpsPermission === 'granted' ? (
              <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  gpsPermission === 'denied' ? 'text-red-400' : 'text-amber-400'
                }`}
              />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--tami-text-primary)]">
                {gpsPermission === 'granted'
                  ? 'Trình duyệt đã cấp quyền truy cập GPS thời gian thực'
                  : gpsPermission === 'denied'
                    ? 'Trình duyệt đang từ chối quyền vị trí GPS'
                    : gpsPermission === 'unsupported'
                      ? 'Trình duyệt này không hỗ trợ Geolocation GPS'
                      : 'Cần cấp quyền GPS từ trình duyệt để định vị chính xác'}
              </p>
              <p className="text-[11px] text-[var(--tami-text-muted)] leading-relaxed">
                {gpsPermission === 'granted'
                  ? 'Tọa độ thiết bị sẽ tự động đồng bộ liên tục qua OpenStreetMap và sẵn sàng phản hồi lệnh định vị từ xa.'
                  : gpsPermission === 'denied'
                    ? 'Hãy bấm vào biểu tượng ổ khóa hoặc cài đặt trang web trên thanh địa chỉ trình duyệt, chuyển Vị trí (Location) sang Cho phép rồi bấm Thử lại.'
                    : 'Bấm "Cấp quyền GPS ngay" để trình duyệt hiển thị hộp thoại xin quyền truy cập vị trí của thiết bị.'}
              </p>
            </div>
          </div>

          {gpsPermission !== 'granted' && gpsPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={async () => {
                setCapturingGps(true);
                try {
                  const res = await requestBrowserGpsPermission();
                  if (res === 'granted') {
                    pushToast('Đã cấp quyền GPS và cập nhật tọa độ thành công.', 'success');
                  } else if (res === 'denied') {
                    pushToast(
                      'Trình duyệt vẫn đang chặn GPS. Hãy mở khóa quyền Vị trí trên thanh địa chỉ.',
                      'warning'
                    );
                  }
                } finally {
                  setCapturingGps(false);
                }
              }}
              disabled={capturingGps}
              className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#DC2626] text-white text-xs font-bold shadow-md hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 self-start sm:self-center"
            >
              {capturingGps ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Navigation className="w-3.5 h-3.5" />
              )}
              <span>{gpsPermission === 'denied' ? 'Thử cấp quyền GPS lại' : 'Cấp quyền GPS ngay'}</span>
            </button>
          )}
        </div>

        {/* Browser Remote Max-Volume Audio Permission Status Banner */}
        <div className="mt-4 pt-3.5 border-t border-[var(--tami-divider)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            {remoteAlarmState.audioPermission === 'granted' ? (
              <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
            ) : (
              <Volume2
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  remoteAlarmState.audioPermission === 'blocked' ? 'text-red-400' : 'text-amber-400'
                }`}
              />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold text-[var(--tami-text-primary)]">
                {remoteAlarmState.audioPermission === 'granted'
                  ? 'Đã cấp quyền phát âm thanh từ xa (Âm lượng tối đa · Âm chờ cuộc gọi · 5 phút)'
                  : remoteAlarmState.audioPermission === 'blocked'
                    ? 'Trình duyệt đang chặn tự động phát âm thanh từ xa'
                    : 'Cấp quyền phát âm thanh từ xa để thiết bị tự đổ chuông ở mức to nhất'}
              </p>
              <p className="text-[11px] text-[var(--tami-text-muted)] leading-relaxed">
                {remoteAlarmState.audioPermission === 'granted'
                  ? 'Khi nhận lệnh phát âm thanh từ xa, trình duyệt sẽ phát âm chờ cuộc gọi liên tục 5 phút ở mức âm lượng tối đa (100% + khuếch đại) bất kể âm lượng chuông trong ứng dụng.'
                  : 'Bấm "Cấp quyền phát âm thanh ngay" để mở khóa tự động phát âm thanh trên trình duyệt khi kích hoạt tìm thiết bị từ xa.'}
              </p>
            </div>
          </div>

          {remoteAlarmState.audioPermission !== 'granted' && (
            <button
              type="button"
              onClick={async () => {
                setRequestingAudioPerm(true);
                try {
                  await requestRemoteAudioPermission();
                } finally {
                  setRequestingAudioPerm(false);
                }
              }}
              disabled={requestingAudioPerm}
              className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#16A34A] text-white text-xs font-bold shadow-md hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 self-start sm:self-center"
            >
              {requestingAudioPerm ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>
                {remoteAlarmState.audioPermission === 'blocked'
                  ? 'Thử cấp quyền âm thanh lại'
                  : 'Cấp quyền phát âm thanh ngay'}
              </span>
            </button>
          )}
        </div>

        {/* Background Remote Geolocation / Web Push Status Bar */}
        {isAuthenticated && pushStatus && (
          <div className="mt-4 pt-3.5 border-t border-[var(--tami-divider)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs">
              {pushStatus.subscribed ? (
                <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
              ) : (
                <BellRing className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <p className="font-semibold text-[var(--tami-text-primary)]">
                  {pushStatus.subscribed
                    ? 'Định vị nền (Web Push + Service Worker) đã sẵn sàng trên thiết bị này'
                    : 'Bật Web Push để định vị & khóa thiết bị từ xa ngay cả khi không mở trang web'}
                </p>
                <p className="text-[11px] text-[var(--tami-text-muted)] leading-relaxed">
                  {pushStatus.subscribed
                    ? 'Khi nhận lệnh định vị từ xa, Service Worker sẽ báo cáo ngay tọa độ mới nhất và đánh thức ứng dụng. Lưu ý: trình duyệt di động có thể giới hạn truy cập chip GPS nếu trình duyệt bị tắt hoàn toàn khỏi bộ nhớ.'
                    : pushStatus.limitationNote ||
                      'Cấp quyền thông báo nền giúp máy chủ gửi tín hiệu đánh thức thiết bị khi trang web đóng.'}
                </p>
              </div>
            </div>

            {!pushStatus.subscribed && (
              <button
                type="button"
                onClick={() => void handleEnableBackgroundPush()}
                disabled={enablingPush}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#16A34A] to-[#DC2626] text-white text-xs font-bold shadow-md hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 self-start sm:self-center"
              >
                {enablingPush ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Radio className="w-3.5 h-3.5" />
                )}
                <span>Bật định vị nền</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Guest Call-to-Action */}
      {!isAuthenticated && (
        <div className="tami-glass rounded-3xl p-4 sm:p-5 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-[var(--tami-text-primary)]">
                Bạn đang ở chế độ xem bản đồ cục bộ
              </p>
              <p className="text-xs text-[var(--tami-text-secondary)] mt-0.5">
                Đăng nhập tài khoản để đồng bộ toàn bộ thiết bị, định vị từ xa theo thời gian thực, khóa máy bị mất và đăng xuất từ xa.
              </p>
            </div>
          </div>
          <GradientButton type="button" size="sm" onClick={() => navigate('login')}>
            Đăng nhập ngay
          </GradientButton>
        </div>
      )}

      {/* Main Interactive OpenStreetMap Canvas */}
      <div className="tami-glass rounded-3xl p-3 sm:p-4 border border-[var(--tami-glass-specular)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#4ADE80]" />
            <span className="text-xs sm:text-sm font-bold text-[var(--tami-text-primary)]">
              Bản đồ vị trí thiết bị ({mapMarkers.length})
            </span>
          </div>
          {selectedDevice?.location && (
            <div className="flex items-center gap-2 text-[11px] text-[var(--tami-text-secondary)]">
              <span className="font-semibold text-[var(--tami-text-primary)] truncate max-w-[200px]">
                {selectedDevice.deviceName}
              </span>
              <span className="font-mono text-[10px] opacity-80">
                {selectedDevice.location.lat.toFixed(5)}, {selectedDevice.location.lng.toFixed(5)}
              </span>
              <a
                href={`https://www.openstreetmap.org/?mlat=${selectedDevice.location.lat}&mlon=${selectedDevice.location.lng}#map=17/${selectedDevice.location.lat}/${selectedDevice.location.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#4ADE80] hover:underline font-semibold"
              >
                <span>Mở OSM</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>

        <OsmMapView
          center={mapCenter}
          zoom={15}
          markers={mapMarkers}
          selectedMarkerId={selectedDeviceId}
          onSelectMarker={(id) => setSelectedDeviceId(id)}
          fitBounds={mapMarkers.length > 1 && !selectedDeviceId}
          heightClass="h-[340px] sm:h-[420px]"
        />

        {selectedDevice && (
          <div className="rounded-2xl bg-[var(--tami-surface-subtle)]/70 border border-[var(--tami-border)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold text-[var(--tami-text-primary)] truncate">
                {selectedDevice.deviceName}
                {selectedDevice.deviceId === currentDeviceId ? ' · Thiết bị hiện tại' : ''}
              </p>
              <p className="text-[var(--tami-text-secondary)] truncate">
                {selectedDevice.location?.address ||
                  (selectedDevice.city
                    ? `Ước lượng theo IP: ${selectedDevice.city}`
                    : 'Chưa nhận được tọa độ GPS — hãy bấm "Định vị từ xa" hoặc "Cập nhật GPS ngay".')}
              </p>
            </div>
            {selectedDevice.location && (
              <div className="flex items-center gap-2 shrink-0 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#4ADE80] font-semibold">
                  {selectedDevice.location.source === 'gps'
                    ? `GPS ±${Math.round(selectedDevice.location.accuracy || 20)}m`
                    : selectedDevice.location.source === 'sw'
                      ? 'Nền (SW)'
                      : 'IP / Mạng'}
                </span>
                <span className="text-[var(--tami-text-muted)]">
                  {formatRelativeTime(selectedDevice.location.updatedAtMs)}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tracked Devices List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base sm:text-lg font-extrabold text-[var(--tami-text-primary)] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#4ADE80]" />
            <span>Thiết bị đã đăng nhập ({effectiveDevices.length})</span>
          </h2>
          <span className="text-[11px] text-[var(--tami-text-muted)]">
            Chỉ thiết bị & tài khoản đã khóa mới mở khóa lại được
          </span>
        </div>

        {effectiveDevices.length === 0 ? (
          <div className="tami-glass rounded-3xl p-8 text-center border border-[var(--tami-border)] space-y-2">
            <Compass className="w-10 h-10 mx-auto text-[var(--tami-text-muted)] opacity-70" />
            <p className="text-sm font-bold text-[var(--tami-text-primary)]">
              Chưa ghi nhận thiết bị hoặc tọa độ nào
            </p>
            <p className="text-xs text-[var(--tami-text-secondary)]">
              Nhấn &quot;Cập nhật GPS ngay&quot; để cấp quyền vị trí và hiển thị thiết bị này trên bản đồ OpenStreetMap.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {effectiveDevices.map((dev) => {
              const isSelf = dev.deviceId === currentDeviceId;
              const isSelected = dev.deviceId === selectedDeviceId;
              const badge = getDeviceStatusBadge(dev.status);
              const isRestricted = dev.status !== 'active';
              const canUnlockHere =
                isAuthenticated &&
                isRestricted &&
                !isSelf &&
                dev.lockedByUid === currentUser.id &&
                dev.lockedByDeviceId === currentDeviceId;

              const isPinging = Boolean(pingingIds[dev.deviceId]);
              const isUnlocking = Boolean(pingingIds[`unlock:${dev.deviceId}`]);
              const isSoundBusy = Boolean(soundBusyIds[dev.deviceId]);
              const serverAlarmActive = Boolean(dev.activeAlarm && dev.activeAlarm.endsAtMs > alarmClockMs);
              const isAlarmActive = serverAlarmActive || (isSelf && remoteAlarmState.active);
              const alarmRemainingSec = isSelf && remoteAlarmState.active
                ? remoteAlarmState.remainingSec
                : dev.activeAlarm
                  ? Math.max(0, Math.ceil((dev.activeAlarm.endsAtMs - alarmClockMs) / 1000))
                  : 0;
              const alarmMmSs = `${String(Math.floor(alarmRemainingSec / 60)).padStart(2, '0')}:${String(
                alarmRemainingSec % 60
              ).padStart(2, '0')}`;

              return (
                <div
                  key={dev.deviceId}
                  onClick={() => setSelectedDeviceId(dev.deviceId)}
                  className={`tami-glass rounded-3xl p-4 sm:p-5 border transition-all cursor-pointer space-y-4 ${
                    isRestricted
                      ? 'border-red-500/45 bg-red-950/15'
                      : isSelected
                        ? 'border-[#22C55E] ring-1 ring-[#22C55E]/35 shadow-lg shadow-emerald-950/20'
                        : 'border-[var(--tami-glass-specular)] hover:border-white/25'
                  }`}
                >
                  {/* Card Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          isRestricted
                            ? 'bg-red-500/20 text-red-400 border border-red-500/35'
                            : isSelf
                              ? 'tami-gradient text-white shadow-md'
                              : 'bg-[var(--tami-glass-subtle)] text-[var(--tami-text-primary)] border border-[var(--tami-border)]'
                        }`}
                      >
                        <DeviceTypeIcon platform={dev.platform} className="w-5 h-5" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm sm:text-base font-bold text-[var(--tami-text-primary)] truncate">
                            {dev.deviceName}
                          </h3>
                          {isSelf && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-[#4ADE80] border border-emerald-500/30">
                              Thiết bị này
                            </span>
                          )}
                          {isAuthenticated && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSecurityModal('rename', dev);
                              }}
                              title="Đổi tên thiết bị"
                              className="p-1 rounded-lg hover:bg-[var(--tami-glass-subtle)] text-[var(--tami-text-muted)] hover:text-[var(--tami-text-primary)]"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap text-[11px] text-[var(--tami-text-secondary)] mt-0.5">
                          <span>
                            {dev.os} · {dev.browser}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {dev.isOnline ? (
                              <>
                                <Wifi className="w-3 h-3 text-[#4ADE80]" />
                                <span className="text-[#4ADE80] font-semibold">Trực tuyến</span>
                              </>
                            ) : (
                              <>
                                <WifiOff className="w-3 h-3 text-[var(--tami-text-muted)]" />
                                <span>{formatRelativeTime(dev.lastSeenAtMs)}</span>
                              </>
                            )}
                          </span>
                          {dev.pushSubscribed && (
                            <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                              Push nền
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {isAlarmActive && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-400/40 inline-flex items-center gap-1 animate-pulse">
                          <Volume2 className="w-3 h-3" />
                          <span>Chuông · {alarmMmSs}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Location & Network Info */}
                  <div className="rounded-2xl bg-[var(--tami-surface-subtle)]/75 border border-[var(--tami-border)] p-3 space-y-1.5 text-xs">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[var(--tami-text-primary)] leading-snug">
                          {dev.location?.address ||
                            (dev.city
                              ? `Khu vực mạng: ${dev.city}`
                              : 'Chưa có tọa độ GPS cụ thể')}
                        </p>
                        {dev.location && (
                          <p className="text-[11px] text-[var(--tami-text-muted)] font-mono mt-0.5">
                            {dev.location.lat.toFixed(5)}, {dev.location.lng.toFixed(5)}
                            {dev.location.accuracy
                              ? ` · ±${Math.round(dev.location.accuracy)}m`
                              : ''}
                            {' · '}
                            {formatRelativeTime(dev.location.updatedAtMs)}
                          </p>
                        )}
                      </div>
                    </div>

                    {(dev.ipAddress || dev.city || dev.country) && (
                      <p className="text-[11px] text-[var(--tami-text-muted)] pl-5 truncate">
                        IP: {dev.ipAddress || 'Ẩn'}
                        {dev.city ? ` · ${dev.city}` : ''}
                        {dev.country ? ` · ${dev.country}` : ''}
                      </p>
                    )}

                    {isRestricted && (
                      <div className="mt-2 pt-2 border-t border-red-500/25 text-[11px] text-red-300 space-y-1">
                        <p className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Thiết bị này đã bị mất / đang khóa</span>
                        </p>
                        {dev.lostMessage && (
                          <p className="text-red-200/90 italic">&ldquo;{dev.lostMessage}&rdquo;</p>
                        )}
                        <p className="text-[10px] text-red-200/75">
                          Khóa bởi thiết bị:{' '}
                          <span className="font-semibold">
                            {dev.lockedByDeviceName || dev.lockedByDeviceId || 'Thiết bị quản trị'}
                          </span>
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div
                    className="flex flex-wrap items-center gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDeviceId(dev.deviceId)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--tami-glass-subtle)] hover:bg-white/15 border border-[var(--tami-border)] text-xs font-semibold text-[var(--tami-text-primary)] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>Xem vị trí</span>
                    </button>

                    {isAuthenticated && (
                      <button
                        type="button"
                        onClick={() => void handleRemotePing(dev)}
                        disabled={isPinging}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-bold text-[#4ADE80] inline-flex items-center gap-1.5 transition-colors disabled:opacity-55"
                      >
                        {isPinging ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Radio className="w-3.5 h-3.5" />
                        )}
                        <span>{isSelf ? 'Lấy GPS mới' : 'Định vị từ xa'}</span>
                      </button>
                    )}

                    {isAuthenticated && (
                      <button
                        type="button"
                        onClick={() => void handleToggleRemoteSound(dev, isAlarmActive)}
                        disabled={isSoundBusy}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-55 ${
                          isAlarmActive
                            ? 'bg-red-500/25 hover:bg-red-500/35 border-red-400/50 text-red-200'
                            : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/35 text-sky-300'
                        }`}
                      >
                        {isSoundBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isAlarmActive ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>{isAlarmActive ? 'Dừng âm thanh' : 'Phát âm thanh (5 phút)'}</span>
                      </button>
                    )}

                    {isAuthenticated && !isRestricted && (
                      <>
                        <button
                          type="button"
                          onClick={() => openSecurityModal('mark_lost', dev)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-bold text-amber-300 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Báo mất / Khóa</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openSecurityModal('remote_logout', dev)}
                          className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold text-red-400 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Đăng xuất từ xa</span>
                        </button>
                      </>
                    )}

                    {isAuthenticated && isRestricted && (
                      <button
                        type="button"
                        onClick={() => void handleUnlockDevice(dev)}
                        disabled={!canUnlockHere || isUnlocking}
                        title={
                          canUnlockHere
                            ? 'Mở khóa thiết bị này'
                            : `Chỉ mở khóa được từ thiết bị đã khóa (${dev.lockedByDeviceName || dev.lockedByDeviceId || 'thiết bị khóa'})`
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                          canUnlockHere
                            ? 'bg-emerald-600 text-white border-emerald-400 hover:bg-emerald-500'
                            : 'bg-white/5 text-[var(--tami-text-muted)] border-white/10 cursor-not-allowed opacity-70'
                        }`}
                      >
                        {isUnlocking ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                        <span>Mở khóa thiết bị</span>
                      </button>
                    )}

                    {isAuthenticated && !isSelf && (
                      <button
                        type="button"
                        onClick={() => openSecurityModal('delete', dev)}
                        title="Xóa khỏi danh sách thiết bị"
                        className="ml-auto p-1.5 rounded-xl text-[var(--tami-text-muted)] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {isAuthenticated && isRestricted && !canUnlockHere && (
                    <p className="text-[11px] text-amber-300/90 leading-snug bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
                      Quy tắc bảo mật: Chỉ tài khoản đã khóa trên thiết bị gốc (
                      <span className="font-bold">
                        {dev.lockedByDeviceName || dev.lockedByDeviceId || 'thiết bị đã khóa'}
                      </span>
                      ) mới có quyền mở khóa lại thiết bị này.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Security / Rename / Mark Lost / Remote Logout Modal */}
      <Modal
        open={Boolean(securityModal)}
        onClose={() => {
          if (!actionBusy) setSecurityModal(null);
        }}
        title={
          securityModal?.mode === 'mark_lost'
            ? 'Báo mất & Khóa thiết bị từ xa'
            : securityModal?.mode === 'remote_logout'
              ? 'Đăng xuất thiết bị từ xa'
              : securityModal?.mode === 'rename'
                ? 'Đổi tên thiết bị'
                : 'Xóa thiết bị khỏi danh sách'
        }
        maxWidthClass="max-w-md"
      >
        {securityModal && (
          <form onSubmit={(e) => void handleConfirmSecurityModal(e)} className="space-y-4">
            <div className="p-3 rounded-2xl bg-[var(--tami-surface-subtle)] border border-[var(--tami-border)] flex items-center gap-3">
              <DeviceTypeIcon
                platform={securityModal.device.platform}
                className="w-5 h-5 text-[#4ADE80] shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--tami-text-primary)] truncate">
                  {securityModal.device.deviceName}
                </p>
                <p className="text-[11px] text-[var(--tami-text-muted)] truncate">
                  {securityModal.device.os} · {securityModal.device.browser}
                </p>
              </div>
            </div>

            {(securityModal.mode === 'mark_lost' || securityModal.mode === 'remote_logout') && (
              <>
                <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-200 space-y-1 leading-relaxed">
                  <p className="font-bold text-red-300">
                    Màn hình trên thiết bị mục tiêu sẽ khóa ngay lập tức:
                  </p>
                  <p>
                    Trang web sẽ chỉ hiển thị câu{' '}
                    <span className="font-bold text-white">&ldquo;Thiết bị này đã bị mất&rdquo;</span>{' '}
                    cùng dòng lời nhắn bạn nhập bên dưới.
                    {securityModal.mode === 'remote_logout' &&
                      ' Phiên đăng nhập trên thiết bị đó cũng sẽ bị đăng xuất ngay lập tức.'}
                  </p>
                  <p className="text-[11px] text-amber-300 font-semibold pt-1">
                    Lưu ý: Chỉ thiết bị hiện tại ({currentDeviceId.slice(0, 12)}…) và tài khoản này mới có thể mở khóa lại!
                  </p>
                </div>

                {securityModal.device.deviceId === currentDeviceId && (
                  <p className="text-xs font-bold text-amber-300 bg-amber-500/15 border border-amber-500/35 rounded-2xl p-3">
                    Cảnh báo: Bạn đang thao tác trên chính thiết bị hiện tại. Theo quy tắc bảo mật, thiết bị bị khóa sẽ không thể tự mở khóa cho chính nó — hãy dùng một thiết bị khác để khóa nếu bạn muốn mở khóa lại từ đây.
                  </p>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[var(--tami-text-secondary)]">
                    Dòng lời nhắn hiển thị trên màn hình khóa
                  </label>
                  <textarea
                    rows={3}
                    value={lostMessageInput}
                    onChange={(e) => setLostMessageInput(e.target.value)}
                    placeholder="Ví dụ: Thiết bị thất lạc tại Q.1 — vui lòng gọi 09xx.xxx.xxx để mình xin lại."
                    className="w-full px-3.5 py-2.5 rounded-2xl tami-glass-input text-xs resize-none"
                    maxLength={240}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {PRESET_LOST_MESSAGES.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLostMessageInput(preset)}
                        className="px-2.5 py-1 rounded-lg text-[10px] tami-glass-subtle hover:bg-white/10 text-[var(--tami-text-secondary)] transition-colors"
                      >
                        Mẫu {idx + 1}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {securityModal.mode === 'rename' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--tami-text-secondary)]">
                  Tên gợi nhớ cho thiết bị
                </label>
                <input
                  type="text"
                  value={renameInput}
                  onChange={(e) => setRenameInput(e.target.value)}
                  placeholder="Ví dụ: iPhone của Minh, Laptop văn phòng"
                  className="w-full px-3.5 py-2.5 rounded-2xl tami-glass-input text-sm"
                  maxLength={80}
                />
              </div>
            )}

            {securityModal.mode === 'delete' && (
              <p className="text-xs text-[var(--tami-text-secondary)] leading-relaxed">
                Bạn có chắc chắn muốn gỡ thiết bị{' '}
                <strong className="text-[var(--tami-text-primary)]">
                  {securityModal.device.deviceName}
                </strong>{' '}
                khỏi danh sách theo dõi? Nếu thiết bị đăng nhập lại sau này, nó sẽ xuất hiện lại.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setSecurityModal(null)}
                className="px-4 py-2 rounded-2xl tami-glass-subtle text-xs font-semibold text-[var(--tami-text-secondary)] hover:text-[var(--tami-text-primary)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className={`px-4 py-2 rounded-2xl text-xs font-bold text-white shadow-md inline-flex items-center gap-1.5 disabled:opacity-60 ${
                  securityModal.mode === 'mark_lost' ||
                  securityModal.mode === 'remote_logout' ||
                  securityModal.mode === 'delete'
                    ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C]'
                    : 'bg-gradient-to-r from-[#16A34A] to-[#DC2626]'
                }`}
              >
                {actionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {securityModal.mode === 'mark_lost'
                    ? 'Xác nhận báo mất & khóa'
                    : securityModal.mode === 'remote_logout'
                      ? 'Đăng xuất & khóa ngay'
                      : securityModal.mode === 'rename'
                        ? 'Lưu tên'
                        : 'Xóa thiết bị'}
                </span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
