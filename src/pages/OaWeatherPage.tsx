import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Plug,
  FileImage,
  CalendarClock,
  Megaphone,
  Building2,
  History,
  BarChart3,
  Settings,
  Plus,
  Trash2,
  Play,
  Pause,
  Send,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  FlaskConical,
  Search,
  ShieldCheck,
  Upload,
  X,
  CloudSun,
} from 'lucide-react';
import {
  OA_WEATHER_DEFAULT_TIMEZONE,
  OA_WEATHER_SYSTEM_ADMIN_EMAIL,
  formatVietnamDateTime,
  renderTemplateString,
  sanitizeAccentColor,
  type OaAccount,
  type OaApiCategory,
  type OaApiConnectionView,
  type OaCampaign,
  type OaDeliveryStatus,
  type OaHttpMethod,
  type OaRichCard,
  type OaRichCardAction,
  type OaRichCardField,
  type OaSchedule,
  type OaScheduleMode,
  type OaSystemSettings,
  type OaTemplate,
  type OaUserNotificationConsent,
  type OaWeatherBootstrap,
} from '@/lib/shared/oaWeatherTypes';
import { oaWeatherApi } from '@/src/components/oa/OaWeatherApiClient';
import { OaRichMessageCard } from '@/src/components/chat/OaRichMessageCard';
import { OaWeatherAnalyticsChart } from '@/src/components/oa/OaWeatherAnalyticsChart';
import { OaWeatherConfirmDialog } from '@/src/components/oa/OaWeatherConfirmDialog';
import { OaWeatherLocationBar } from '@/src/components/oa/OaWeatherLocationBar';
import { useAppState } from '@/src/context/AppStateContext';

type OaSectionId =
  | 'overview'
  | 'apis'
  | 'templates'
  | 'schedules'
  | 'campaigns'
  | 'oas'
  | 'history'
  | 'analytics'
  | 'settings';

const NAV_ITEMS: Array<{ id: OaSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'apis', label: 'Quản lý API', icon: Plug },
  { id: 'templates', label: 'Mẫu thông báo', icon: FileImage },
  { id: 'schedules', label: 'Lịch gửi', icon: CalendarClock },
  { id: 'campaigns', label: 'Chiến dịch', icon: Megaphone },
  { id: 'oas', label: 'Tài khoản OA', icon: Building2 },
  { id: 'history', label: 'Lịch sử gửi', icon: History },
  { id: 'analytics', label: 'Thống kê', icon: BarChart3 },
  { id: 'settings', label: 'Cài đặt hệ thống', icon: Settings },
];

const CATEGORY_LABELS: Record<OaApiCategory, string> = {
  weather: 'Thời tiết',
  news: 'Tin tức',
  currency: 'Tỷ giá tiền tệ',
  business: 'Doanh nghiệp',
  custom: 'API tùy chỉnh',
};

const STATUS_LABELS: Record<OaDeliveryStatus, string> = {
  pending: 'Đang chờ',
  processing: 'Đang gửi',
  sent: 'Thành công',
  partial: 'Thành công một phần',
  failed: 'Thất bại',
  skipped: 'Bỏ qua (trùng/tắt nhận)',
};

const DAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const TEMPLATE_VARIABLES = [
  '{{temperature}}',
  '{{condition}}',
  '{{rainChance}}',
  '{{humidity}}',
  '{{windSpeed}}',
  '{{forecast}}',
  '{{location}}',
  '{{updatedAt}}',
];

const BUSINESS_TEMPLATE_VARIABLES = [
  '{{headline}}',
  '{{summary}}',
  '{{value}}',
  '{{updatedAt}}',
];

const ACCENT_PRESETS = [
  { color: '#ff6500', label: 'Cam Tami' },
  { color: '#e11d48', label: 'Đỏ' },
  { color: '#2563eb', label: 'Xanh dương' },
  { color: '#059669', label: 'Xanh ngọc' },
  { color: '#7c3aed', label: 'Tím' },
  { color: '#d97706', label: 'Vàng cam' },
  { color: '#171717', label: 'Đen tối giản' },
];

const INPUT_CLS =
  'w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-600 transition-colors';

const TEXTAREA_CLS =
  'w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-600 transition-colors resize-y leading-relaxed';

const BTN_PRIMARY =
  'min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap';

const BTN_SECONDARY =
  'min-h-[42px] px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap';

export function OaWeatherPage() {
  const { navigate, pushToast } = useAppState();
  const [section, setSection] = useState<OaSectionId>('overview');
  const [data, setData] = useState<OaWeatherBootstrap | null>(null);
  const [selectedOaId, setSelectedOaId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // API form state
  const [editingApiId, setEditingApiId] = useState<string | null>(null);
  const [apiName, setApiName] = useState('');
  const [apiCategory, setApiCategory] = useState<OaApiCategory>('weather');
  const [apiEndpoint, setApiEndpoint] = useState('');
  const [apiMethod, setApiMethod] = useState<OaHttpMethod>('GET');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKeyPlacement, setApiKeyPlacement] = useState<'header' | 'query' | 'bearer'>('header');
  const [apiKeyParamName, setApiKeyParamName] = useState('x-api-key');
  const [apiHeadersText, setApiHeadersText] = useState('{}');
  const [apiBodyTemplate, setApiBodyTemplate] = useState('');
  const [apiJsonMapText, setApiJsonMapText] = useState(
    '{\n  "temperature": "current.temperature_2m",\n  "humidity": "current.relative_humidity_2m",\n  "windSpeed": "current.wind_speed_10m",\n  "condition": "current.weather_code",\n  "rainChance": "daily.precipitation_probability_max[0]"\n}'
  );
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; rawSnippet?: string; variables?: Record<string, string> } | null>(null);

  // Template form state
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('Bản tin thời tiết buổi sáng');
  const [tplCategory, setTplCategory] = useState<OaApiCategory>('weather');
  const [tplCoverUrl, setTplCoverUrl] = useState('');
  const [tplClearCover, setTplClearCover] = useState(false);
  const [tplEmoji, setTplEmoji] = useState('☀️');
  const [tplTitle, setTplTitle] = useState('BẢN TIN THỜI TIẾT HÔM NAY');
  const [tplBody, setTplBody] = useState(
    'Chào buổi sáng!\nDưới đây là thông tin thời tiết hôm nay tại {{location}}.\nChúc bạn một ngày tốt lành!'
  );
  const [tplAccent, setTplAccent] = useState('#2563EB');
  const [tplSource, setTplSource] = useState('Nguồn: Open-Meteo');
  const [tplFields, setTplFields] = useState<OaRichCardField[]>([
    { label: 'Nhiệt độ', value: '{{temperature}}', emoji: '🌡️' },
    { label: 'Khả năng mưa', value: '{{rainChance}}', emoji: '🌧️' },
    { label: 'Độ ẩm', value: '{{humidity}}', emoji: '💧' },
  ]);
  const [tplActions, setTplActions] = useState<OaRichCardAction[]>([
    { id: 'act_view', label: 'Xem chi tiết', kind: 'internal', target: '#/oa-weather', style: 'primary' },
  ]);

  // Schedule form state
  const [editingSchId, setEditingSchId] = useState<string | null>(null);
  const [schName, setSchName] = useState('');
  const [schApiId, setSchApiId] = useState('');
  const [schTplId, setSchTplId] = useState('');
  const [schMode, setSchMode] = useState<OaScheduleMode>('daily');
  const [schTime, setSchTime] = useState('07:00');
  const [schDate, setSchDate] = useState('');
  const [schDays, setSchDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [schInterval, setSchInterval] = useState(60);

  // Campaign form state
  const [editingCmpId, setEditingCmpId] = useState<string | null>(null);
  const [cmpName, setCmpName] = useState('');
  const [cmpApiId, setCmpApiId] = useState('');
  const [cmpTplId, setCmpTplId] = useState('');

  // OA Account form state
  const [editingOaId, setEditingOaId] = useState<string | null>(null);
  const [oaName, setOaName] = useState('');
  const [oaDesc, setOaDesc] = useState('');
  const [oaCategory, setOaCategory] = useState<OaApiCategory>('weather');
  const [oaAccent, setOaAccent] = useState('#2563EB');
  const [oaAvatarUrl, setOaAvatarUrl] = useState('');
  const [oaClearAvatar, setOaClearAvatar] = useState(false);
  const [oaCoverUrl, setOaCoverUrl] = useState('');
  const [oaOwnerEmail, setOaOwnerEmail] = useState('');
  const [oaStatus, setOaStatus] = useState<'active' | 'paused'>('active');

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | OaDeliveryStatus>('all');

  // System settings & consent form
  const [sysSettings, setSysSettings] = useState<OaSystemSettings | null>(null);
  const [userConsent, setUserConsent] = useState<OaUserNotificationConsent | null>(null);

  const loadBootstrap = useCallback(async (targetOaId?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await oaWeatherApi.bootstrap(targetOaId);
      setData(res);
      setSelectedOaId(res.selectedOaId);
      setSysSettings(res.settings);
      setUserConsent(res.userConsent);
      if (!schApiId && res.apis[0]) setSchApiId(res.apis[0].id);
      if (!schTplId && res.templates[0]) setSchTplId(res.templates[0].id);
      if (!cmpApiId && res.apis[0]) setCmpApiId(res.apis[0].id);
      if (!cmpTplId && res.templates[0]) setCmpTplId(res.templates[0].id);
      if (res.templates[0]) {
        const activeTpl = res.templates.find((t) => t.id === editingTplId) || res.templates[0];
        if (!editingTplId || !res.templates.some((t) => t.id === editingTplId)) {
          setEditingTplId(activeTpl.id);
          setTplName(activeTpl.name);
          setTplCategory(activeTpl.category);
          setTplCoverUrl(activeTpl.coverUrl || '');
          setTplEmoji(activeTpl.emoji || '');
          setTplTitle(activeTpl.title);
          setTplBody(activeTpl.body);
          setTplAccent(sanitizeAccentColor(activeTpl.accentColor));
          setTplSource(activeTpl.sourceLabel || '');
          setTplFields(activeTpl.fields.length ? activeTpl.fields : []);
          setTplActions(activeTpl.actions.length ? activeTpl.actions : []);
        } else {
          setTplAccent(sanitizeAccentColor(activeTpl.accentColor));
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải dữ liệu Tami OA Weather.');
    } finally {
      setLoading(false);
    }
  }, [schApiId, schTplId, cmpApiId, cmpTplId, editingTplId]);

  useEffect(() => {
    void loadBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isExclusiveWeather = Boolean(data?.canUseExclusiveWeather ?? data?.isSystemAdmin);
  const availableCategories = useMemo<OaApiCategory[]>(
    () =>
      isExclusiveWeather
        ? ['weather', 'news', 'currency', 'business', 'custom']
        : ['business', 'news', 'currency', 'custom'],
    [isExclusiveWeather]
  );
  const consoleTitle = isExclusiveWeather ? 'Tami OA Weather' : 'Công cụ OA';

  useEffect(() => {
    if (!data || isExclusiveWeather) return;
    if (apiCategory === 'weather') setApiCategory('business');
    if (tplCategory === 'weather') setTplCategory('business');
    if (oaCategory === 'weather') setOaCategory('business');
  }, [data, isExclusiveWeather, apiCategory, tplCategory, oaCategory]);

  const currentOa = useMemo(
    () => data?.oaAccounts.find((o) => o.id === selectedOaId) || data?.oaAccounts[0] || null,
    [data, selectedOaId]
  );

  const previewCard: OaRichCard = useMemo(() => {
    const sampleApiVars = data?.apis.find((a) => a.lastSampleData)?.lastSampleData;
    const vars: Record<string, string> = sampleApiVars || (
      isExclusiveWeather
        ? {
            location: sysSettings?.defaultLocationName || 'TP. Hồ Chí Minh',
            temperature: '31°C',
            condition: 'Mây rải rác',
            rainChance: '30%',
            humidity: '72%',
            windSpeed: '11.4 km/h',
            forecast: '25°C – 33°C · Mây rải rác',
            updatedAt: formatVietnamDateTime(Date.now(), sysSettings?.timezone || OA_WEATHER_DEFAULT_TIMEZONE).label,
          }
        : {
            headline: 'Cập nhật mới nhất từ doanh nghiệp',
            summary: 'Bản tin tự động gửi trực tiếp tới khách hàng qua Tami Chat.',
            value: 'Đang hoạt động',
            updatedAt: formatVietnamDateTime(Date.now(), sysSettings?.timezone || OA_WEATHER_DEFAULT_TIMEZONE).label,
          }
    );
    return {
      id: 'preview_card',
      oaId: currentOa?.id || 'preview',
      oaName: currentOa?.name || consoleTitle,
      oaAvatarUrl: currentOa?.avatarUrl,
      category: tplCategory,
      coverUrl: tplCoverUrl || currentOa?.coverUrl || undefined,
      title: renderTemplateString(tplTitle, vars) || 'Tiêu đề thông báo',
      body: renderTemplateString(tplBody, vars),
      emoji: tplEmoji,
      accentColor: sanitizeAccentColor(tplAccent, currentOa?.accentColor || '#2563EB'),
      sourceLabel: renderTemplateString(tplSource, vars),
      sentAtIso: new Date().toISOString(),
      sentAtLabel: formatVietnamDateTime(Date.now(), OA_WEATHER_DEFAULT_TIMEZONE).label,
      fields: tplFields.map((f) => ({
        ...f,
        label: renderTemplateString(f.label, vars),
        value: renderTemplateString(f.value, vars) || '—',
      })),
      actions: tplActions,
    };
  }, [data, currentOa, sysSettings, tplCategory, tplCoverUrl, tplTitle, tplBody, tplEmoji, tplAccent, tplSource, tplFields, tplActions]);

  const filteredLogs = useMemo(() => {
    const logs = data?.logs || [];
    const term = historySearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (historyStatusFilter !== 'all' && log.status !== historyStatusFilter) return false;
      if (term) {
        return (
          log.title.toLowerCase().includes(term) ||
          log.oaName.toLowerCase().includes(term) ||
          (log.errorMessage || '').toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [data?.logs, historySearch, historyStatusFilter]);

  const canManage = data?.role === 'system_admin' || data?.role === 'oa_owner';

  const handleSaveApi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentOa) return;
    let headersObj: Record<string, string> = {};
    let jsonMapObj: Record<string, string> = {};
    try {
      headersObj = JSON.parse(apiHeadersText || '{}');
      jsonMapObj = JSON.parse(apiJsonMapText || '{}');
    } catch {
      pushToast('Headers hoặc bản đồ JSON không đúng định dạng JSON.', 'error');
      return;
    }
    setBusy(true);
    try {
      await oaWeatherApi.saveApi({
        id: editingApiId || undefined,
        oaId: currentOa.id,
        name: apiName.trim() || 'Kết nối API',
        category: apiCategory,
        endpoint: apiEndpoint.trim(),
        method: apiMethod,
        apiKey: apiKeyInput.trim() || undefined,
        apiKeyPlacement,
        apiKeyParamName: apiKeyParamName.trim() || 'x-api-key',
        headers: headersObj,
        bodyTemplate: apiBodyTemplate,
        jsonMap: jsonMapObj,
      });
      setApiKeyInput('');
      setEditingApiId(null);
      pushToast('Đã lưu cấu hình API (API Key được mã hóa ở máy chủ).', 'success');
      await loadBootstrap(currentOa.id);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể lưu API.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEditApi = (api: OaApiConnectionView) => {
    setEditingApiId(api.id);
    setApiName(api.name);
    setApiCategory(api.category);
    setApiEndpoint(api.endpoint);
    setApiMethod(api.method);
    setApiKeyInput('');
    setApiKeyPlacement(api.apiKeyPlacement);
    setApiKeyParamName(api.apiKeyParamName);
    setApiHeadersText(JSON.stringify(api.headers || {}, null, 2));
    setApiBodyTemplate(api.bodyTemplate || '');
    setApiJsonMapText(JSON.stringify(api.jsonMap || {}, null, 2));
    setTestResult(null);
  };

  const handleTestApi = async (apiId: string) => {
    setBusy(true);
    setTestResult(null);
    try {
      const res = await oaWeatherApi.testApi(apiId);
      setTestResult(res);
      pushToast(res.ok ? 'Kết nối API thành công.' : res.message, res.ok ? 'success' : 'error');
      await loadBootstrap(currentOa?.id);
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message || 'Lỗi kiểm tra API.' });
      pushToast(err?.message || 'Lỗi kiểm tra API.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCoverFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      pushToast('Chỉ hỗ trợ ảnh bìa PNG, JPG, WEBP hoặc GIF.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 800;
        const maxH = 450;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          pushToast('Không thể xử lý ảnh bìa.', 'error');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const webp = canvas.toDataURL('image/webp', 0.8);
        let finalUrl = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.78);
        if (finalUrl.length > 480_000) {
          finalUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (finalUrl.length > 560_000) {
          pushToast('Ảnh bìa quá lớn sau khi nén. Vui lòng chọn ảnh nhẹ hơn.', 'error');
          return;
        }
        setTplCoverUrl(finalUrl);
        setTplClearCover(false);
        pushToast('Đã chọn ảnh bìa mới. Nhấn "Lưu mẫu" để áp dụng.', 'info');
      };
      img.onerror = () => pushToast('Không thể đọc tệp ảnh bìa.', 'error');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => pushToast('Không thể đọc tệp ảnh bìa.', 'error');
    reader.readAsDataURL(file);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentOa) return;
    setBusy(true);
    try {
      const normalizedAccent = sanitizeAccentColor(tplAccent, currentOa.accentColor || '#2563EB');
      const res = await oaWeatherApi.saveTemplate({
        id: editingTplId || undefined,
        oaId: currentOa.id,
        name: tplName.trim() || 'Mẫu Rich Message',
        category: tplCategory,
        coverUrl: tplClearCover ? '' : tplCoverUrl.trim(),
        clearCover: tplClearCover,
        emoji: tplEmoji,
        title: tplTitle.trim(),
        body: tplBody,
        accentColor: normalizedAccent,
        sourceLabel: tplSource.trim(),
        fields: tplFields,
        actions: tplActions,
      });
      setEditingTplId(res.template.id);
      setTplAccent(res.template.accentColor);
      setTplCoverUrl(res.template.coverUrl || '');
      setTplClearCover(false);
      pushToast(`Đã lưu mẫu Rich Message (màu ${res.template.accentColor}).`, 'success');
      await loadBootstrap(currentOa.id);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể lưu mẫu.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEditTemplate = (tpl: OaTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplCategory(tpl.category);
    setTplCoverUrl(tpl.coverUrl || '');
    setTplClearCover(false);
    setTplEmoji(tpl.emoji || '');
    setTplTitle(tpl.title);
    setTplBody(tpl.body);
    setTplAccent(sanitizeAccentColor(tpl.accentColor, currentOa?.accentColor || '#2563EB'));
    setTplSource(tpl.sourceLabel || '');
    setTplFields(tpl.fields.length ? tpl.fields : []);
    setTplActions(tpl.actions.length ? tpl.actions : []);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentOa) return;
    setBusy(true);
    try {
      await oaWeatherApi.saveSchedule({
        id: editingSchId || undefined,
        oaId: currentOa.id,
        name: schName.trim() || `Lịch gửi ${schTime}`,
        apiId: schApiId || data?.apis[0]?.id || '',
        templateId: schTplId || data?.templates[0]?.id || '',
        mode: schMode,
        timeOfDay: schTime,
        specificDate: schMode === 'date' ? schDate : undefined,
        daysOfWeek: schDays,
        intervalMinutes: schMode === 'interval' ? schInterval : undefined,
        timezone: OA_WEATHER_DEFAULT_TIMEZONE,
        enabled: true,
      });
      setEditingSchId(null);
      setSchName('');
      pushToast('Đã lưu lịch gửi tự động (UTC+7).', 'success');
      await loadBootstrap(currentOa.id);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể lưu lịch gửi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentOa) return;
    setBusy(true);
    try {
      await oaWeatherApi.saveCampaign({
        id: editingCmpId || undefined,
        oaId: currentOa.id,
        name: cmpName.trim() || 'Chiến dịch mới',
        apiId: cmpApiId || data?.apis[0]?.id || '',
        templateId: cmpTplId || data?.templates[0]?.id || '',
      });
      setEditingCmpId(null);
      setCmpName('');
      pushToast('Đã lưu chiến dịch thông báo.', 'success');
      await loadBootstrap(currentOa.id);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể lưu chiến dịch.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      pushToast('Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 256;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          pushToast('Không thể xử lý ảnh đại diện.', 'error');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/webp', 0.86);
        const finalUrl =
          dataUrl.startsWith('data:image/webp') && dataUrl.length < 400_000
            ? dataUrl
            : canvas.toDataURL('image/jpeg', 0.84);
        if (finalUrl.length > 420_000) {
          pushToast('Ảnh quá lớn sau khi nén. Vui lòng chọn ảnh nhỏ hơn.', 'error');
          return;
        }
        setOaAvatarUrl(finalUrl);
        setOaClearAvatar(false);
        pushToast('Đã chọn ảnh đại diện mới. Nhấn "Lưu thay đổi" để cập nhật.', 'info');
      };
      img.onerror = () => pushToast('Không thể đọc tệp ảnh.', 'error');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => pushToast('Không thể đọc tệp ảnh.', 'error');
    reader.readAsDataURL(file);
  };

  const handleSaveOa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const normalizedAccent = sanitizeAccentColor(oaAccent);
      const res = await oaWeatherApi.saveOa({
        id: editingOaId || undefined,
        name: oaName.trim(),
        description: oaDesc.trim(),
        category: oaCategory,
        accentColor: normalizedAccent,
        avatarUrl: oaClearAvatar ? undefined : oaAvatarUrl.trim() || undefined,
        clearAvatar: oaClearAvatar,
        coverUrl: oaCoverUrl.trim() || undefined,
        ownerEmail: data?.isSystemAdmin && oaOwnerEmail.trim() ? oaOwnerEmail.trim() : undefined,
        status: oaStatus,
      });
      if (res.oa?.accentColor) {
        setOaAccent(res.oa.accentColor);
        if (!selectedOaId || res.oa.id === selectedOaId) {
          setTplAccent(res.oa.accentColor);
        }
      }
      setEditingOaId(null);
      setOaName('');
      setOaDesc('');
      setOaOwnerEmail('');
      setOaAvatarUrl('');
      setOaClearAvatar(false);
      pushToast(`Đã lưu tài khoản OA (màu ${res.oa?.accentColor || normalizedAccent}).`, 'success');
      await loadBootstrap(res.oa?.id || selectedOaId);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể lưu tài khoản OA.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSendToSelf = async () => {
    if (!currentOa) return;
    setBusy(true);
    try {
      let targetTemplateId = editingTplId || data?.templates[0]?.id;
      // Save current template edits before sending a test so color & cover match live preview
      if (section === 'templates') {
        const savedTpl = await oaWeatherApi.saveTemplate({
          id: editingTplId || undefined,
          oaId: currentOa.id,
          name: tplName.trim() || 'Mẫu Rich Message',
          category: tplCategory,
          coverUrl: tplClearCover ? '' : tplCoverUrl.trim(),
          clearCover: tplClearCover,
          emoji: tplEmoji,
          title: tplTitle.trim() || currentOa.name,
          body: tplBody,
          accentColor: sanitizeAccentColor(tplAccent, currentOa.accentColor || '#2563EB'),
          sourceLabel: tplSource.trim(),
          fields: tplFields,
          actions: tplActions,
        });
        targetTemplateId = savedTpl.template.id;
        setEditingTplId(savedTpl.template.id);
        setTplAccent(savedTpl.template.accentColor);
        setTplCoverUrl(savedTpl.template.coverUrl || '');
        setTplClearCover(false);
      }
      const res = await oaWeatherApi.sendTestToSelf({
        oaId: currentOa.id,
        apiId: data?.apis[0]?.id,
        templateId: targetTemplateId,
      });
      pushToast(res.message, res.ok ? 'success' : 'error');
      await loadBootstrap(currentOa.id);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể gửi thử.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcastAll = async () => {
    if (!currentOa) return;
    setBusy(true);
    try {
      let targetTemplateId = editingTplId || data?.templates[0]?.id;
      if (section === 'templates') {
        const savedTpl = await oaWeatherApi.saveTemplate({
          id: editingTplId || undefined,
          oaId: currentOa.id,
          name: tplName.trim() || 'Mẫu Rich Message',
          category: tplCategory,
          coverUrl: tplClearCover ? '' : tplCoverUrl.trim(),
          clearCover: tplClearCover,
          emoji: tplEmoji,
          title: tplTitle.trim() || currentOa.name,
          body: tplBody,
          accentColor: sanitizeAccentColor(tplAccent, currentOa.accentColor || '#2563EB'),
          sourceLabel: tplSource.trim(),
          fields: tplFields,
          actions: tplActions,
        });
        targetTemplateId = savedTpl.template.id;
        setEditingTplId(savedTpl.template.id);
        setTplAccent(savedTpl.template.accentColor);
        setTplCoverUrl(savedTpl.template.coverUrl || '');
        setTplClearCover(false);
      }
      const res = await oaWeatherApi.broadcastNow({
        oaId: currentOa.id,
        apiId: data?.apis[0]?.id,
        templateId: targetTemplateId,
      });
      pushToast(res.message, res.ok && (res.failedCount || 0) === 0 ? 'success' : res.ok ? 'info' : 'error');
      await loadBootstrap(currentOa.id);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể gửi tới tất cả tài khoản.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sysSettings) return;
    setBusy(true);
    try {
      await oaWeatherApi.saveSettings(sysSettings);
      pushToast('Đã lưu cài đặt hệ thống.', 'success');
      await loadBootstrap(selectedOaId);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể lưu cài đặt hệ thống.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConsent = async (next: OaUserNotificationConsent) => {
    setUserConsent(next);
    try {
      await oaWeatherApi.saveMyConsent(next);
      pushToast('Đã cập nhật tùy chọn nhận bản tin OA của bạn.', 'success');
      await loadBootstrap(selectedOaId);
    } catch (err: any) {
      pushToast(err?.message || 'Không thể cập nhật tùy chọn.', 'error');
    }
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label || 'Tổng quan';

  return (
    <div className="w-full min-h-[calc(100dvh-2rem)] bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-x-hidden">
      {/* Top Bar */}
      <header className="w-full px-4 sm:px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('settings')}
            aria-label="Quay lại Cài đặt"
            className="w-10 h-10 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 break-words leading-tight">
              {consoleTitle}
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words mt-0.5">
              {activeNavLabel}
              {currentOa ? ` · ${currentOa.name}` : ''}
              {data?.serverTimeLabel ? ` · ${data.serverTimeLabel} (UTC+7)` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && data.oaAccounts.length > 1 && (
            <select
              aria-label="Chọn tài khoản OA"
              value={selectedOaId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedOaId(nextId);
                void loadBootstrap(nextId);
              }}
              className="min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 max-w-full"
            >
              {data.oaAccounts.map((oa) => (
                <option key={oa.id} value={oa.id}>
                  {oa.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void loadBootstrap(selectedOaId)}
            disabled={loading}
            className={BTN_SECONDARY}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          {canManage && currentOa && (
            <>
              <button
                type="button"
                onClick={() => void handleTestSendToSelf()}
                disabled={busy}
                className={BTN_SECONDARY}
              >
                <Send className="w-4 h-4" />
                <span>Gửi thử</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: 'Gửi tới tất cả tài khoản Tami Chat?',
                    description: `Hệ thống sẽ lấy dữ liệu mới nhất theo khu vực từng người dùng và gửi thông báo từ "${currentOa.name}" tới khoảng ${data?.eligibleRecipientCount || 0} tài khoản (tự hiện lại và nhảy lên đầu kể cả khi người dùng từng xóa đoạn chat).`,
                    confirmLabel: 'Gửi tất cả ngay',
                    onConfirm: handleBroadcastAll,
                  })
                }
                disabled={busy}
                className={BTN_PRIMARY}
              >
                <Send className="w-4 h-4" />
                <span>Gửi tất cả</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Layout: Sidebar (desktop) + Horizontal Nav (mobile) + Content */}
      <div className="flex flex-col lg:flex-row min-w-0">
        {/* Navigation */}
        <nav
          aria-label={`Điều hướng ${consoleTitle}`}
          className="lg:w-[240px] lg:shrink-0 border-b lg:border-b-0 lg:border-r border-neutral-200 dark:border-neutral-800 p-2 sm:p-3 overflow-x-auto lg:overflow-x-visible"
        >
          <div className="flex lg:flex-col gap-1 min-w-max lg:min-w-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2.5 text-left transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Content Viewport */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 space-y-6">
          {errorMsg && (
            <div className="p-4 rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold">Không thể tải dữ liệu</p>
                <p className="text-sm break-words leading-relaxed">{errorMsg}</p>
              </div>
            </div>
          )}

          {loading && !data ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-24 rounded-xl bg-neutral-100 dark:bg-neutral-900 animate-pulse border border-neutral-200 dark:border-neutral-800"
                />
              ))}
            </div>
          ) : null}

          {data && !canManage && section !== 'settings' && (
            <div className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1.5">
                  <h2 className="text-base font-semibold">Chưa có quyền truy cập Công cụ OA</h2>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed break-words">
                    Tính năng <strong>Công cụ OA</strong> được cấp tự động cho các tài khoản OA đã được xác minh là doanh nghiệp trên Tami Chat. Hệ thống thời tiết độc quyền <strong>Tami OA Weather</strong> chỉ dành riêng cho tài khoản quản trị được chỉ định.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => navigate('settings')} className={BTN_PRIMARY}>
                  <span>Quay lại Cài đặt</span>
                </button>
                <button type="button" onClick={() => setSection('settings')} className={BTN_SECONDARY}>
                  <span>Quản lý nhận thông báo</span>
                </button>
              </div>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {data && canManage && section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  { label: 'Tổng thông báo đã gửi', value: data.stats.totalSent },
                  { label: 'Gửi thành công', value: data.stats.totalSuccess },
                  { label: 'Lượt mở thẻ', value: `${data.stats.totalOpens} (${data.stats.openRate}%)` },
                  isExclusiveWeather
                    ? {
                        label: 'Người nhận / Đã có vị trí',
                        value: `${data.eligibleRecipientCount} / ${data.locatedRecipientCount ?? 0}`,
                      }
                    : {
                        label: 'Người nhận đủ điều kiện',
                        value: data.eligibleRecipientCount,
                      },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-1.5 min-w-0"
                  >
                    <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 break-words">
                      {kpi.label}
                    </p>
                    <p className="text-2xl font-bold tracking-tight tabular-nums break-words">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold">Xu hướng 7 ngày gần nhất</h2>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">
                      Múi giờ Việt Nam (UTC+7)
                    </span>
                  </div>
                  <OaWeatherAnalyticsChart series={data.stats.dailySeries} />
                </div>

                <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4 min-w-0">
                  <h2 className="text-base font-semibold">Trạng thái vận hành</h2>
                  <dl className="space-y-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-neutral-500 dark:text-neutral-400">Tài khoản OA</dt>
                      <dd className="font-semibold tabular-nums">{data.oaAccounts.length}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-neutral-500 dark:text-neutral-400">API đang kết nối</dt>
                      <dd className="font-semibold tabular-nums">{data.apis.length}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-neutral-500 dark:text-neutral-400">Lịch đang chạy</dt>
                      <dd className="font-semibold tabular-nums">
                        {data.schedules.filter((s) => s.enabled).length} / {data.schedules.length}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-neutral-500 dark:text-neutral-400">Chế độ lưu trữ</dt>
                      <dd className="font-semibold text-right break-words">
                        {data.storageMode === 'firestore' ? 'Firestore Cloud' : 'Lưu cục bộ (Preview)'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="text-neutral-500 dark:text-neutral-400">Cron bảo mật</dt>
                      <dd className="font-semibold text-right">
                        {data.cronConfigured ? 'Đã cấu hình' : 'Chưa đặt CRON_SECRET'}
                      </dd>
                    </div>
                  </dl>
                  <div className="pt-2 flex flex-col gap-2">
                    <button type="button" onClick={() => setSection('apis')} className={BTN_SECONDARY}>
                      Quản lý kết nối API
                    </button>
                    <button type="button" onClick={() => setSection('templates')} className={BTN_SECONDARY}>
                      Chỉnh mẫu Rich Message
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Lịch sử gửi gần đây</h2>
                  <button
                    type="button"
                    onClick={() => setSection('history')}
                    className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Xem tất cả
                  </button>
                </div>
                {data.logs.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 py-6 text-center border border-dashed border-neutral-300 dark:border-neutral-800 rounded-xl">
                    Chưa có lượt gửi nào. Bấm &quot;Gửi thử&quot; ở góc trên để xem thẻ Rich Message thực tế trong Chat.
                  </p>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                    {data.logs.slice(0, 5).map((log) => (
                      <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold break-words">{log.title}</p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words tabular-nums">
                            {log.oaName} · {log.sentAtLabel} · {STATUS_LABELS[log.status]}
                          </p>
                        </div>
                        <div className="text-xs text-neutral-600 dark:text-neutral-300 tabular-nums shrink-0">
                          {log.successCount} thành công · {log.failedCount} lỗi · {log.openCount} mở
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. API CONNECTIONS */}
          {data && canManage && section === 'apis' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              <div className="space-y-4 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Danh sách kết nối API ({data.apis.length})</h2>
                  {isExclusiveWeather && (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingApiId(null);
                          setApiName('Open-Meteo Thời tiết (Miễn phí)');
                          setApiCategory('weather');
                          setApiEndpoint(
                            'https://api.open-meteo.com/v1/forecast?latitude=10.8231&longitude=106.6297&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=Asia%2FHo_Chi_Minh&forecast_days=1'
                          );
                          setApiMethod('GET');
                          setApiKeyPlacement('query');
                          setApiKeyParamName('apikey');
                          setApiKeyInput('');
                        }}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Mẫu Open-Meteo (miễn phí)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingApiId(null);
                          setApiName('Open-Meteo Thời tiết (Có API Key)');
                          setApiCategory('weather');
                          setApiEndpoint(
                            'https://customer-api.open-meteo.com/v1/forecast?latitude=10.8231&longitude=106.6297&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=Asia%2FHo_Chi_Minh&forecast_days=1'
                          );
                          setApiMethod('GET');
                          setApiKeyPlacement('query');
                          setApiKeyParamName('apikey');
                          setApiKeyInput('');
                        }}
                        className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Mẫu Open-Meteo (API Key)
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  {isExclusiveWeather ? (
                    <>
                      Khi gửi bản tin thời tiết, máy chủ sẽ tự động thay tọa độ <span className="font-mono">latitude</span> / <span className="font-mono">longitude</span> theo vị trí từng người dùng lưu trong cơ sở dữ liệu (gom nhóm theo vùng để gọi Open-Meteo nhanh và chính xác).
                    </>
                  ) : (
                    'Kết nối API tin tức, tỷ giá, dữ liệu doanh nghiệp hoặc API tùy chỉnh (HTTPS). Khóa API được mã hóa an toàn trên máy chủ.'
                  )}
                </p>

                {data.apis.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 p-6 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-xl text-center">
                    Chưa có kết nối API nào cho OA này.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.apis.map((api) => (
                      <div
                        key={api.id}
                        className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3 min-w-0"
                      >
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-sm font-semibold break-words">{api.name}</h3>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words">
                            {CATEGORY_LABELS[api.category]} · {api.method} ·{' '}
                            {api.hasApiKey ? `Đã lưu khóa (${api.apiKeyMask || '••••'})` : 'Không dùng API Key'}
                          </p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 break-all font-mono">
                            {api.endpoint}
                          </p>
                          {api.lastTestMessage && (
                            <p
                              className={`text-xs font-medium break-words pt-1 ${
                                api.lastTestOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {api.lastTestOk ? 'Kiểm tra gần nhất: ' : 'Lỗi kiểm tra: '}
                              {api.lastTestMessage}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => void handleTestApi(api.id)} disabled={busy} className={BTN_SECONDARY}>
                            <FlaskConical className="w-4 h-4" />
                            <span>Kiểm tra</span>
                          </button>
                          <button type="button" onClick={() => handleEditApi(api)} className={BTN_SECONDARY}>
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: 'Xóa kết nối API?',
                                description: `Bạn có chắc muốn xóa "${api.name}"? Các lịch gửi dùng API này sẽ tạm ngừng hoạt động.`,
                                confirmLabel: 'Xóa API',
                                destructive: true,
                                onConfirm: async () => {
                                  await oaWeatherApi.deleteApi(api.id);
                                  pushToast('Đã xóa kết nối API.', 'success');
                                  await loadBootstrap(currentOa?.id);
                                },
                              })
                            }
                            className="min-h-[42px] px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-sm font-medium hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {testResult && (
                  <div
                    className={`p-4 rounded-xl border text-sm space-y-2 min-w-0 ${
                      testResult.ok
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30'
                        : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30'
                    }`}
                  >
                    <p className="font-semibold flex items-center gap-2 break-words">
                      {testResult.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />}
                      <span>{testResult.message}</span>
                    </p>
                    {testResult.variables && Object.keys(testResult.variables).length > 0 && (
                      <pre className="text-xs font-mono bg-white/80 dark:bg-black/40 p-3 rounded-lg overflow-x-auto max-h-48 whitespace-pre-wrap break-all">
                        {JSON.stringify(testResult.variables, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveApi} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4 min-w-0">
                <h2 className="text-base font-semibold">
                  {editingApiId ? 'Chỉnh sửa kết nối API' : 'Thêm kết nối API mới'}
                </h2>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tên kết nối</label>
                  <input required value={apiName} onChange={(e) => setApiName(e.target.value)} placeholder="VD: OpenWeather Hà Nội" className={INPUT_CLS} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Loại dữ liệu</label>
                    <select value={apiCategory} onChange={(e) => setApiCategory(e.target.value as OaApiCategory)} className={INPUT_CLS}>
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Phương thức HTTP</label>
                    <select value={apiMethod} onChange={(e) => setApiMethod(e.target.value as OaHttpMethod)} className={INPUT_CLS}>
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Endpoint URL (HTTPS)</label>
                  <input required value={apiEndpoint} onChange={(e) => setApiEndpoint(e.target.value)} placeholder="https://api.open-meteo.com/v1/forecast?..." className={INPUT_CLS} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Vị trí đặt API Key</label>
                    <select value={apiKeyPlacement} onChange={(e) => setApiKeyPlacement(e.target.value as 'header' | 'query' | 'bearer')} className={INPUT_CLS}>
                      <option value="header">Header tùy chỉnh</option>
                      <option value="bearer">Authorization Bearer</option>
                      <option value="query">Query parameter</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tên header / param</label>
                    <input value={apiKeyParamName} onChange={(e) => setApiKeyParamName(e.target.value)} placeholder="x-api-key" className={INPUT_CLS} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    API Key (chỉ lưu mã hóa tại máy chủ{editingApiId ? ', để trống nếu giữ khóa cũ' : ''})
                  </label>
                  <input type="password" value={apiKeyInput} onChange={(e) => setApiKeyInput(e.target.value)} placeholder="Nhập API Key mới..." className={INPUT_CLS} autoComplete="off" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Headers (JSON)</label>
                  <textarea rows={2} value={apiHeadersText} onChange={(e) => setApiHeadersText(e.target.value)} className={`${TEXTAREA_CLS} font-mono text-xs`} />
                </div>
                {apiMethod === 'POST' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Body JSON (POST)</label>
                    <textarea rows={2} value={apiBodyTemplate} onChange={(e) => setApiBodyTemplate(e.target.value)} className={`${TEXTAREA_CLS} font-mono text-xs`} />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Ánh xạ trường dữ liệu JSON</label>
                  <textarea rows={4} value={apiJsonMapText} onChange={(e) => setApiJsonMapText(e.target.value)} className={`${TEXTAREA_CLS} font-mono text-xs`} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    {editingApiId ? 'Cập nhật API' : 'Lưu kết nối API'}
                  </button>
                  {editingApiId && (
                    <button type="button" onClick={() => { setEditingApiId(null); setApiName(''); setApiEndpoint(''); setApiKeyInput(''); }} className={BTN_SECONDARY}>
                      Hủy chỉnh sửa
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* 3. RICH MESSAGE TEMPLATES */}
          {data && canManage && section === 'templates' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <form onSubmit={handleSaveTemplate} className="xl:col-span-7 space-y-4 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Soạn mẫu Rich Message</h2>
                  <button
                    type="button"
                    onClick={() => { setEditingTplId(null); setTplName('Mẫu thông báo mới'); }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    + Tạo mẫu mới
                  </button>
                </div>

                {data.templates.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {data.templates.map((tpl) => (
                      <div key={tpl.id} className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-1">
                        <button
                          type="button"
                          onClick={() => handleEditTemplate(tpl)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                            editingTplId === tpl.id
                              ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                              : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: sanitizeAccentColor(tpl.accentColor) }}
                          />
                          <span>{tpl.name}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa mẫu ${tpl.name}`}
                          onClick={() =>
                            setConfirmState({
                              title: 'Xóa mẫu Rich Message?',
                              description: `Xóa mẫu "${tpl.name}" khỏi ${currentOa?.name}?`,
                              confirmLabel: 'Xóa mẫu',
                              destructive: true,
                              onConfirm: async () => {
                                await oaWeatherApi.deleteTemplate(tpl.id);
                                pushToast('Đã xóa mẫu thông báo.', 'success');
                                await loadBootstrap(currentOa?.id);
                              },
                            })
                          }
                          className="p-1.5 text-neutral-500 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tên mẫu</label>
                      <input required value={tplName} onChange={(e) => setTplName(e.target.value)} className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Màu nhấn</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={sanitizeAccentColor(tplAccent)}
                          onChange={(e) => setTplAccent(e.target.value)}
                          className="w-11 h-[42px] rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent cursor-pointer shrink-0"
                        />
                        <input
                          value={tplAccent}
                          onChange={(e) => setTplAccent(e.target.value)}
                          placeholder="#ff6500"
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {ACCENT_PRESETS.map((p) => (
                          <button
                            key={p.color}
                            type="button"
                            title={p.label}
                            onClick={() => setTplAccent(p.color)}
                            className={`w-6 h-6 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                              sanitizeAccentColor(tplAccent) === p.color
                                ? 'border-neutral-900 dark:border-white ring-2 ring-offset-1 ring-neutral-400'
                                : 'border-black/15'
                            }`}
                            style={{ backgroundColor: p.color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Emoji</label>
                      <input value={tplEmoji} onChange={(e) => setTplEmoji(e.target.value)} className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-3">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tiêu đề nổi bật</label>
                      <input required value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} className={INPUT_CLS} />
                    </div>
                  </div>

                  <div className="space-y-3 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block">
                      Ảnh bìa thông báo (16:9)
                    </label>
                    {tplCoverUrl && !tplClearCover ? (
                      <div className="relative w-full max-w-[320px] aspect-[16/9] rounded-xl overflow-hidden border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800">
                        <img
                          src={tplCoverUrl}
                          alt="Xem trước ảnh bìa"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <label className={`${BTN_SECONDARY} cursor-pointer`}>
                        <Upload className="w-4 h-4" />
                        <span>Tải ảnh bìa từ máy</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={handleCoverFileChange}
                        />
                      </label>
                      {tplCoverUrl && !tplClearCover && (
                        <button
                          type="button"
                          onClick={() => {
                            setTplCoverUrl('');
                            setTplClearCover(true);
                          }}
                          className={BTN_SECONDARY}
                        >
                          <X className="w-4 h-4" />
                          <span>Xóa ảnh bìa</span>
                        </button>
                      )}
                    </div>
                    <input
                      value={tplCoverUrl.startsWith('data:') ? '' : tplCoverUrl}
                      onChange={(e) => {
                        setTplCoverUrl(e.target.value);
                        setTplClearCover(false);
                      }}
                      placeholder={
                        tplCoverUrl.startsWith('data:')
                          ? 'Đang dùng ảnh bìa tải từ máy'
                          : 'Hoặc dán link ảnh bìa HTTPS (tùy chọn)'
                      }
                      className={INPUT_CLS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Nội dung nhiều dòng</label>
                    <textarea rows={4} value={tplBody} onChange={(e) => setTplBody(e.target.value)} className={TEXTAREA_CLS} />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(isExclusiveWeather ? TEMPLATE_VARIABLES : BUSINESS_TEMPLATE_VARIABLES).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setTplBody((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${v}`)}
                          className="px-2 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 text-[11px] font-mono text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Nguồn dữ liệu hiển thị</label>
                    <input value={tplSource} onChange={(e) => setTplSource(e.target.value)} placeholder="Nguồn: Open-Meteo" className={INPUT_CLS} />
                  </div>

                  {/* Fields editor */}
                  <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">Dòng thông số bổ sung</label>
                      <button
                        type="button"
                        onClick={() => setTplFields((p) => [...p, { label: 'Chỉ số mới', value: '{{temperature}}', emoji: '📌' }])}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        + Thêm dòng
                      </button>
                    </div>
                    {tplFields.map((field, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <input value={field.emoji || ''} onChange={(e) => setTplFields((p) => p.map((f, i) => (i === idx ? { ...f, emoji: e.target.value } : f)))} placeholder="🌡️" className={`${INPUT_CLS} col-span-2 px-2 text-center`} />
                        <input value={field.label} onChange={(e) => setTplFields((p) => p.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f)))} placeholder="Nhãn" className={`${INPUT_CLS} col-span-4`} />
                        <input value={field.value} onChange={(e) => setTplFields((p) => p.map((f, i) => (i === idx ? { ...f, value: e.target.value } : f)))} placeholder="{{temperature}}" className={`${INPUT_CLS} col-span-5`} />
                        <button type="button" onClick={() => setTplFields((p) => p.filter((_, i) => i !== idx))} aria-label="Xóa dòng" className="col-span-1 h-10 flex items-center justify-center text-neutral-500 hover:text-red-600 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Action buttons editor */}
                  <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">Nút hành động (tối đa 4)</label>
                      {tplActions.length < 4 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTplActions((p) => [
                              ...p,
                              { id: `act_${Date.now()}`, label: 'Mở liên kết', kind: 'url', target: 'https://open-meteo.com/', style: 'secondary' },
                            ])
                          }
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          + Thêm nút
                        </button>
                      )}
                    </div>
                    {tplActions.map((act, idx) => (
                      <div key={act.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 rounded-xl bg-neutral-50 dark:bg-neutral-900">
                        <input value={act.label} onChange={(e) => setTplActions((p) => p.map((a, i) => (i === idx ? { ...a, label: e.target.value } : a)))} placeholder="Tên nút" className={`${INPUT_CLS} sm:col-span-4`} />
                        <select value={act.kind} onChange={(e) => setTplActions((p) => p.map((a, i) => (i === idx ? { ...a, kind: e.target.value as 'url' | 'internal' } : a)))} className={`${INPUT_CLS} sm:col-span-3`}>
                          <option value="url">Web ngoài</option>
                          <option value="internal">Trang Tami</option>
                        </select>
                        <input value={act.target} onChange={(e) => setTplActions((p) => p.map((a, i) => (i === idx ? { ...a, target: e.target.value } : a)))} placeholder={act.kind === 'internal' ? '#/oa-weather' : 'https://...'} className={`${INPUT_CLS} sm:col-span-4`} />
                        <button type="button" onClick={() => setTplActions((p) => p.filter((_, i) => i !== idx))} aria-label="Xóa nút" className="sm:col-span-1 h-10 flex items-center justify-center text-neutral-500 hover:text-red-600 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                      Lưu mẫu Rich Message
                    </button>
                    <button type="button" onClick={() => void handleTestSendToSelf()} disabled={busy} className={BTN_SECONDARY}>
                      <Send className="w-4 h-4" />
                      <span>Gửi thử vào Chat</span>
                    </button>
                  </div>
                </div>
              </form>

              <div className="xl:col-span-5 space-y-3 min-w-0">
                <h2 className="text-base font-semibold">Xem trước thẻ trong Chat</h2>
                <div className="p-4 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex justify-center">
                  <OaRichMessageCard card={previewCard} messageId="preview" preview />
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Thẻ hiển thị nguyên bản trong cuộc trò chuyện riêng của từng OA, tự động xuống dòng khi nội dung dài và không bị rút gọn thành tin nhắn văn bản thường.
                </p>
              </div>
            </div>
          )}

          {/* 4. SCHEDULES */}
          {data && canManage && section === 'schedules' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              <div className="space-y-3 min-w-0">
                <h2 className="text-base font-semibold">Lịch gửi tự động (UTC+7)</h2>
                {data.schedules.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 p-6 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-xl text-center">
                    Chưa có lịch gửi nào.
                  </p>
                ) : (
                  data.schedules.map((sch) => (
                    <div key={sch.id} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3 min-w-0">
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm font-semibold break-words">{sch.name}</h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words tabular-nums">
                          {sch.nextRunLabel} · {sch.enabled ? 'Đang kích hoạt' : 'Đang tạm dừng'}
                          {sch.lastStatus ? ` · Lần cuối: ${STATUS_LABELS[sch.lastStatus]}` : ''}
                        </p>
                        {sch.lastError && (
                          <p className="text-xs text-red-600 dark:text-red-400 break-words">{sch.lastError}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await oaWeatherApi.toggleSchedule(sch.id, !sch.enabled);
                            pushToast(sch.enabled ? 'Đã tạm dừng lịch gửi.' : 'Đã kích hoạt lịch gửi.', 'success');
                            await loadBootstrap(currentOa?.id);
                          }}
                          className={BTN_SECONDARY}
                        >
                          {sch.enabled ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                          <span>{sch.enabled ? 'Tạm dừng' : 'Kích hoạt'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Chạy lịch gửi ngay lập tức?',
                              description: `Hệ thống sẽ lấy dữ liệu API mới nhất và gửi "${sch.name}" tới tất cả người dùng Tami đã bật nhận bản tin OA.`,
                              confirmLabel: 'Gửi ngay',
                              onConfirm: async () => {
                                const res = await oaWeatherApi.runScheduleNow(sch.id);
                                pushToast(
                                  res.ok
                                    ? `Đã đưa ${res.queuedCount} thông báo vào hàng đợi gửi.`
                                    : res.error || 'Lỗi chạy lịch.',
                                  res.ok ? 'success' : 'error'
                                );
                                await loadBootstrap(currentOa?.id);
                              },
                            })
                          }
                          className={BTN_PRIMARY}
                        >
                          <Send className="w-4 h-4" />
                          <span>Gửi ngay</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Xóa lịch gửi?',
                              description: `Xóa lịch "${sch.name}"?`,
                              confirmLabel: 'Xóa',
                              destructive: true,
                              onConfirm: async () => {
                                await oaWeatherApi.deleteSchedule(sch.id);
                                pushToast('Đã xóa lịch gửi.', 'success');
                                await loadBootstrap(currentOa?.id);
                              },
                            })
                          }
                          className={BTN_SECONDARY}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSaveSchedule} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                <h2 className="text-base font-semibold">Tạo lịch gửi mới</h2>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: '07:00 Sáng', time: '07:00' },
                    { label: '12:00 Trưa', time: '12:00' },
                    { label: '18:00 Tối', time: '18:00' },
                  ].map((p) => (
                    <button
                      key={p.time}
                      type="button"
                      onClick={() => {
                        setSchTime(p.time);
                        setSchMode('daily');
                        if (!schName) setSchName(`Bản tin ${p.label}`);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tên lịch</label>
                  <input required value={schName} onChange={(e) => setSchName(e.target.value)} placeholder="VD: Bản tin thời tiết 07:00" className={INPUT_CLS} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Nguồn API</label>
                    <select value={schApiId} onChange={(e) => setSchApiId(e.target.value)} className={INPUT_CLS}>
                      {data.apis.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Mẫu thông báo</label>
                    <select value={schTplId} onChange={(e) => setSchTplId(e.target.value)} className={INPUT_CLS}>
                      {data.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Chế độ lặp</label>
                    <select value={schMode} onChange={(e) => setSchMode(e.target.value as OaScheduleMode)} className={INPUT_CLS}>
                      <option value="daily">Hằng ngày</option>
                      <option value="weekly">Theo thứ trong tuần</option>
                      <option value="interval">Theo chu kỳ (phút)</option>
                      <option value="date">Ngày cụ thể</option>
                      <option value="once">Chạy một lần</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Giờ gửi (UTC+7)</label>
                    <input type="time" value={schTime} onChange={(e) => setSchTime(e.target.value)} className={INPUT_CLS} />
                  </div>
                </div>
                {schMode === 'date' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Ngày gửi</label>
                    <input type="date" value={schDate} onChange={(e) => setSchDate(e.target.value)} className={INPUT_CLS} />
                  </div>
                )}
                {schMode === 'interval' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Chu kỳ (tối thiểu 15 phút)</label>
                    <input type="number" min={15} max={1440} value={schInterval} onChange={(e) => setSchInterval(Number(e.target.value || 60))} className={INPUT_CLS} />
                  </div>
                )}
                {schMode === 'weekly' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Chọn ngày trong tuần</label>
                    <div className="flex flex-wrap gap-1.5">
                      {DAY_LABELS.map((dLabel, idx) => {
                        const selected = schDays.includes(idx);
                        return (
                          <button
                            key={dLabel}
                            type="button"
                            onClick={() =>
                              setSchDays((p) => (p.includes(idx) ? p.filter((x) => x !== idx) : [...p, idx]))
                            }
                            className={`min-w-[40px] min-h-[38px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              selected
                                ? 'bg-blue-600 text-white'
                                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                            }`}
                          >
                            {dLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <button type="submit" disabled={busy || data.apis.length === 0 || data.templates.length === 0} className={BTN_PRIMARY}>
                  Lưu lịch gửi
                </button>
              </form>
            </div>
          )}

          {/* 5. CAMPAIGNS */}
          {data && canManage && section === 'campaigns' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              <div className="space-y-3 min-w-0">
                <h2 className="text-base font-semibold">Chiến dịch thông báo ({data.campaigns.length})</h2>
                {data.campaigns.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 p-6 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-xl text-center">
                    Chưa có chiến dịch nào. Tạo chiến dịch để quản lý và phát thông báo theo đợt.
                  </p>
                ) : (
                  data.campaigns.map((cmp) => (
                    <div key={cmp.id} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3 min-w-0">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold break-words">{cmp.name}</h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums break-words">
                          Trạng thái: {cmp.status} · {cmp.sentCount} gửi · {cmp.openCount} mở · {cmp.clickCount} bấm nút
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Phát chiến dịch tới người dùng?',
                              description: `Chiến dịch "${cmp.name}" sẽ được gửi tới khoảng ${data.eligibleRecipientCount} người dùng Tami đã đồng ý nhận bản tin OA.`,
                              confirmLabel: 'Phát chiến dịch',
                              onConfirm: async () => {
                                const res = await oaWeatherApi.sendCampaign(cmp.id);
                                pushToast(
                                  res.ok ? `Đã xếp hàng gửi ${res.queuedCount} thông báo.` : res.error || 'Lỗi phát chiến dịch.',
                                  res.ok ? 'success' : 'error'
                                );
                                await loadBootstrap(currentOa?.id);
                              },
                            })
                          }
                          className={BTN_PRIMARY}
                        >
                          <Send className="w-4 h-4" />
                          <span>Phát ngay</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Xóa chiến dịch?',
                              description: `Xóa chiến dịch "${cmp.name}"?`,
                              confirmLabel: 'Xóa',
                              destructive: true,
                              onConfirm: async () => {
                                await oaWeatherApi.deleteCampaign(cmp.id);
                                pushToast('Đã xóa chiến dịch.', 'success');
                                await loadBootstrap(currentOa?.id);
                              },
                            })
                          }
                          className={BTN_SECONDARY}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSaveCampaign} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                <h2 className="text-base font-semibold">Tạo chiến dịch mới</h2>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tên chiến dịch</label>
                  <input required value={cmpName} onChange={(e) => setCmpName(e.target.value)} placeholder="VD: Cảnh báo mưa chiều nay" className={INPUT_CLS} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Nguồn API</label>
                  <select value={cmpApiId} onChange={(e) => setCmpApiId(e.target.value)} className={INPUT_CLS}>
                    {data.apis.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Mẫu Rich Message</label>
                  <select value={cmpTplId} onChange={(e) => setCmpTplId(e.target.value)} className={INPUT_CLS}>
                    {data.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Đối tượng nhận: Tất cả người dùng Tami đã bật nhận bản tin OA ({data.eligibleRecipientCount} tài khoản đủ điều kiện).
                </p>
                <button type="submit" disabled={busy || data.apis.length === 0 || data.templates.length === 0} className={BTN_PRIMARY}>
                  Tạo chiến dịch
                </button>
              </form>
            </div>
          )}

          {/* 6. OA ACCOUNTS */}
          {data && canManage && section === 'oas' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              <div className="space-y-3 min-w-0">
                <h2 className="text-base font-semibold">Danh sách tài khoản OA ({data.oaAccounts.length})</h2>
                {data.oaAccounts.map((oa) => (
                  <div key={oa.id} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-3 min-w-0">
                      <div className="flex items-center gap-3 min-w-0">
                        {oa.avatarUrl ? (
                          <img
                            src={oa.avatarUrl}
                            alt={oa.name}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                          />
                        ) : (
                          <span
                            className="w-11 h-11 rounded-full inline-flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: oa.accentColor || '#2563EB' }}
                          >
                            <CloudSun className="w-5 h-5" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold break-words flex items-center gap-2">
                            <span>{oa.name}</span>
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              title={`Màu nhấn: ${sanitizeAccentColor(oa.accentColor)}`}
                              style={{ backgroundColor: sanitizeAccentColor(oa.accentColor) }}
                            />
                          </h3>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words">
                            {CATEGORY_LABELS[oa.category]} · {oa.status === 'active' ? 'Đang hoạt động' : 'Tạm dừng'} ·{' '}
                            <span className="font-mono">{sanitizeAccentColor(oa.accentColor)}</span>
                            {oa.ownerEmail ? ` · ${oa.ownerEmail}` : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                    {oa.description && (
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed break-words">
                        {oa.description}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOaId(oa.id);
                          void loadBootstrap(oa.id);
                          pushToast(`Đang quản lý: ${oa.name}`, 'info');
                        }}
                        className={BTN_SECONDARY}
                      >
                        Chọn làm việc
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOaId(oa.id);
                          setOaName(oa.name);
                          setOaDesc(oa.description);
                          setOaCategory(oa.category);
                          setOaAccent(oa.accentColor);
                          setOaAvatarUrl(oa.avatarUrl || '');
                          setOaClearAvatar(false);
                          setOaCoverUrl(oa.coverUrl || '');
                          setOaOwnerEmail(oa.ownerEmail || '');
                          setOaStatus(oa.status);
                        }}
                        className={BTN_SECONDARY}
                      >
                        Sửa / Đổi ảnh đại diện
                      </button>
                      {data.isSystemAdmin && oa.id !== 'tami_weather_official' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Xóa tài khoản OA?',
                              description: `Xóa "${oa.name}" cùng toàn bộ cấu hình API, mẫu và lịch gửi của OA này?`,
                              confirmLabel: 'Xóa OA',
                              destructive: true,
                              onConfirm: async () => {
                                await oaWeatherApi.deleteOa(oa.id);
                                pushToast('Đã xóa OA.', 'success');
                                await loadBootstrap();
                              },
                            })
                          }
                          className={BTN_SECONDARY}
                        >
                          <Trash2 className="w-4 h-4 text-red-600" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSaveOa} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                <h2 className="text-base font-semibold">
                  {editingOaId
                    ? 'Cập nhật tài khoản OA'
                    : isExclusiveWeather
                      ? 'Đăng ký tài khoản OA mới'
                      : 'Chọn "Sửa / Đổi ảnh đại diện" để cập nhật OA'}
                </h2>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tên OA</label>
                  <input required value={oaName} onChange={(e) => setOaName(e.target.value)} placeholder="VD: Tami Tin Tức 24h" className={INPUT_CLS} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Mô tả</label>
                  <textarea rows={2} value={oaDesc} onChange={(e) => setOaDesc(e.target.value)} className={TEXTAREA_CLS} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Danh mục</label>
                    <select value={oaCategory} onChange={(e) => setOaCategory(e.target.value as OaApiCategory)} className={INPUT_CLS}>
                      {availableCategories.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Trạng thái</label>
                    <select value={oaStatus} onChange={(e) => setOaStatus(e.target.value as 'active' | 'paused')} className={INPUT_CLS}>
                      <option value="active">Hoạt động</option>
                      <option value="paused">Tạm dừng</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-3 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/50">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block">
                    Ảnh đại diện / Logo tài khoản OA
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    {oaAvatarUrl && !oaClearAvatar ? (
                      <img
                        src={oaAvatarUrl}
                        alt={oaName || 'Avatar OA'}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-full object-cover border border-neutral-300 dark:border-neutral-700 shrink-0"
                      />
                    ) : (
                      <span
                        className="w-14 h-14 rounded-full inline-flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: oaAccent || '#2563EB' }}
                      >
                        <CloudSun className="w-6 h-6" />
                      </span>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <label className={`${BTN_SECONDARY} cursor-pointer`}>
                        <Upload className="w-4 h-4" />
                        <span>Tải ảnh từ máy</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={handleAvatarFileChange}
                        />
                      </label>
                      {(oaAvatarUrl && !oaClearAvatar) && (
                        <button
                          type="button"
                          onClick={() => {
                            setOaAvatarUrl('');
                            setOaClearAvatar(true);
                          }}
                          className={BTN_SECONDARY}
                        >
                          <X className="w-4 h-4" />
                          <span>Xóa ảnh</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Hoặc dán link ảnh (HTTPS)</label>
                      <input
                        value={oaAvatarUrl.startsWith('data:') ? '' : oaAvatarUrl}
                        onChange={(e) => {
                          setOaAvatarUrl(e.target.value);
                          setOaClearAvatar(false);
                        }}
                        placeholder={oaAvatarUrl.startsWith('data:') ? 'Đang dùng ảnh tải từ máy' : 'https://...'}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Màu nhấn</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={sanitizeAccentColor(oaAccent)}
                          onChange={(e) => setOaAccent(e.target.value)}
                          className="w-11 h-[42px] rounded-xl border border-neutral-300 dark:border-neutral-700 bg-transparent cursor-pointer shrink-0"
                        />
                        <input
                          value={oaAccent}
                          onChange={(e) => setOaAccent(e.target.value)}
                          placeholder="#ff6500"
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {ACCENT_PRESETS.map((p) => (
                          <button
                            key={p.color}
                            type="button"
                            title={p.label}
                            onClick={() => setOaAccent(p.color)}
                            className={`w-6 h-6 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                              sanitizeAccentColor(oaAccent) === p.color
                                ? 'border-neutral-900 dark:border-white ring-2 ring-offset-1 ring-neutral-400'
                                : 'border-black/15'
                            }`}
                            style={{ backgroundColor: p.color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                {data.isSystemAdmin && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Email chủ OA (chỉ quản trị viên hệ thống)</label>
                    <input value={oaOwnerEmail} onChange={(e) => setOaOwnerEmail(e.target.value)} placeholder="owner@example.com" className={INPUT_CLS} />
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    {editingOaId ? 'Lưu thay đổi' : 'Tạo tài khoản OA'}
                  </button>
                  {editingOaId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOaId(null);
                        setOaName('');
                        setOaDesc('');
                        setOaAvatarUrl('');
                        setOaClearAvatar(false);
                      }}
                      className={BTN_SECONDARY}
                    >
                      Hủy
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* 7. HISTORY */}
          {data && canManage && section === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Tìm theo tiêu đề, OA hoặc lỗi..."
                    className={`${INPUT_CLS} pl-9`}
                  />
                </div>
                <select
                  value={historyStatusFilter}
                  onChange={(e) => setHistoryStatusFilter(e.target.value as 'all' | OaDeliveryStatus)}
                  className={`${INPUT_CLS} sm:w-52`}
                >
                  <option value="all">Tất cả trạng thái</option>
                  {(Object.keys(STATUS_LABELS) as OaDeliveryStatus[]).map((st) => (
                    <option key={st} value={st}>{STATUS_LABELS[st]}</option>
                  ))}
                </select>
              </div>

              {filteredLogs.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400 p-8 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-xl text-center">
                  Không có bản ghi lịch sử phù hợp.
                </p>
              ) : (
                <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                  {filteredLogs.map((log) => (
                    <div key={log.id} className="p-4 space-y-1.5 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold break-words">
                            {log.title} {log.isTest ? '(Gửi thử)' : ''}
                          </p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words tabular-nums">
                            {log.oaName} · {log.sentAtLabel} · {STATUS_LABELS[log.status]}
                          </p>
                        </div>
                        <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300 tabular-nums shrink-0">
                          Nhận: {log.totalRecipients} · Thành công: {log.successCount} · Lỗi: {log.failedCount} · Mở: {log.openCount} · Bấm: {log.clickCount}
                        </div>
                      </div>
                      {log.errorMessage && (
                        <p className="text-xs text-red-600 dark:text-red-400 break-words">{log.errorMessage}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8. ANALYTICS */}
          {data && canManage && section === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { label: 'Tổng thông báo gửi', value: data.stats.totalSent },
                  { label: 'Thành công', value: data.stats.totalSuccess },
                  { label: 'Thất bại', value: data.stats.totalFailed },
                  { label: 'Số lượt mở thẻ', value: `${data.stats.totalOpens} (${data.stats.openRate}%)` },
                  { label: 'Số lượt bấm nút hành động', value: `${data.stats.totalClicks} (${data.stats.clickRate}%)` },
                  { label: 'Người nhận hợp lệ', value: data.eligibleRecipientCount },
                ].map((m) => (
                  <div key={m.label} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-1">
                    <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{m.label}</p>
                    <p className="text-2xl font-bold tabular-nums">{m.value}</p>
                  </div>
                ))}
              </div>
              <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                <h2 className="text-base font-semibold">Biểu đồ hoạt động 7 ngày</h2>
                <OaWeatherAnalyticsChart series={data.stats.dailySeries} />
              </div>
            </div>
          )}

          {/* 9. SYSTEM SETTINGS & USER CONSENT */}
          {data && section === 'settings' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
              {/* User's own OA Notification Consent */}
              {userConsent && (
                <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold">Tùy chọn nhận bản tin OA của bạn</h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                      Hệ thống tuyệt đối không gửi bản tin quảng cáo hoặc nội dung ngoài danh mục bạn đã đồng ý.
                    </p>
                  </div>
                  <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                    <span className="text-sm font-medium">Nhận bản tin OA tự động</span>
                    <input
                      type="checkbox"
                      checked={userConsent.enabled}
                      onChange={(e) => void handleSaveConsent({ ...userConsent, enabled: e.target.checked })}
                      className="w-5 h-5 accent-blue-600 cursor-pointer"
                    />
                  </label>
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                    {(Object.keys(CATEGORY_LABELS) as OaApiCategory[]).map((cat) => (
                      <label key={cat} className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-sm text-neutral-700 dark:text-neutral-300">{CATEGORY_LABELS[cat]}</span>
                        <input
                          type="checkbox"
                          disabled={!userConsent.enabled}
                          checked={userConsent.categories[cat] !== false}
                          onChange={(e) =>
                            void handleSaveConsent({
                              ...userConsent,
                              categories: { ...userConsent.categories, [cat]: e.target.checked },
                            })
                          }
                          className="w-4 h-4 accent-blue-600 cursor-pointer disabled:opacity-40"
                        />
                      </label>
                    ))}
                  </div>
                  {isExclusiveWeather && (
                    <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                      <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Vị trí nhận dự báo thời tiết chính xác của bạn
                      </p>
                      <OaWeatherLocationBar
                        variant="panel"
                        initialLocation={userConsent.location}
                        onUpdated={(loc) => setUserConsent({ ...userConsent, location: loc })}
                        onNotify={(msg, type) => pushToast(msg, type)}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* System Admin Config */}
              {data.isSystemAdmin && sysSettings && (
                <form onSubmit={handleSaveSystemSettings} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                  <h2 className="text-base font-semibold">Cấu hình hệ thống (Quản trị viên)</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Kích thước lô gửi</label>
                      <input type="number" min={5} max={200} value={sysSettings.batchSize} onChange={(e) => setSysSettings({ ...sysSettings, batchSize: Number(e.target.value || 50) })} className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Giới hạn gửi / phút</label>
                      <input type="number" min={10} max={1000} value={sysSettings.rateLimitPerMinute} onChange={(e) => setSysSettings({ ...sysSettings, rateLimitPerMinute: Number(e.target.value || 240) })} className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Số lần thử lại (retry)</label>
                      <input type="number" min={1} max={5} value={sysSettings.maxRetries} onChange={(e) => setSysSettings({ ...sysSettings, maxRetries: Number(e.target.value || 3) })} className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Khu vực mặc định</label>
                      <input value={sysSettings.defaultLocationName} onChange={(e) => setSysSettings({ ...sysSettings, defaultLocationName: e.target.value })} className={INPUT_CLS} />
                    </div>
                  </div>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm">Bật bộ lập lịch tự động (UTC+7)</span>
                    <input type="checkbox" checked={sysSettings.schedulerEnabled} onChange={(e) => setSysSettings({ ...sysSettings, schedulerEnabled: e.target.checked })} className="w-5 h-5 accent-blue-600" />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm">Bắt buộc người dùng đồng ý nhận tin</span>
                    <input type="checkbox" checked={sysSettings.requireUserConsent} onChange={(e) => setSysSettings({ ...sysSettings, requireUserConsent: e.target.checked })} className="w-5 h-5 accent-blue-600" />
                  </label>
                  <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                    Lưu cài đặt hệ thống
                  </button>
                </form>
              )}

              {/* Audit Logs */}
              <div className="xl:col-span-2 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
                <h2 className="text-base font-semibold">Nhật ký hoạt động ({data.auditLogs.length})</h2>
                {data.auditLogs.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">Chưa có hoạt động nào.</p>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {data.auditLogs.slice(0, 20).map((log) => (
                      <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                        <span className="text-neutral-800 dark:text-neutral-200 break-words">
                          <span className="font-semibold">{log.action}</span> · {log.summary}
                        </span>
                        <span className="text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                          {formatVietnamDateTime(log.createdAtMs, OA_WEATHER_DEFAULT_TIMEZONE).label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <OaWeatherConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Xác nhận'}
        destructive={confirmState?.destructive}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          setBusy(true);
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } catch (err: any) {
            pushToast(err?.message || 'Thao tác thất bại.', 'error');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
