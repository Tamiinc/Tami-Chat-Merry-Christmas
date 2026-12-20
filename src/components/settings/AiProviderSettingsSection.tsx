import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  TAMI_AI_MODELS,
  TAMI_AI_PROVIDER_GUIDES,
  type ProviderGuideSpec,
  type TamiAiProviderId,
} from '@/lib/shared/tamiAiConfig';
import {
  deleteAiProviderAdmin,
  fetchAiProvidersAdmin,
  saveAiProviderAdmin,
  testAiProviderAdmin,
  type AdminProvidersResponse,
  type MaskedProviderClientStatus,
} from '@/src/lib/ai/tamiAiClient';
import { GlassCard } from '@/src/components/ui/GlassCard';
import { useAppState } from '@/src/context/AppStateContext';

interface AiProviderSettingsSectionProps {
  /** If true, renders dark midnight styling suitable inside Tami AI modal */
  darkSurface?: boolean;
  /** If true, shows a message if caller is non-admin instead of hiding completely */
  showNonAdminMessage?: boolean;
  onStatusChanged?: (hasAnyConfigured: boolean) => void;
}

const PROVIDER_ACCENTS: Record<TamiAiProviderId, string> = {
  cloudflare: 'text-sky-400 bg-sky-500/10 border-sky-400/25',
  openrouter: 'text-indigo-400 bg-indigo-500/10 border-indigo-400/25',
  groq: 'text-cyan-400 bg-cyan-500/10 border-cyan-400/25',
};

const PERSISTENCE_LABELS: Record<MaskedProviderClientStatus['persistenceMode'], string> = {
  env: 'Biến môi trường (Env)',
  firestore_encrypted: 'Mã hóa AES-256 (Firestore)',
  memory_only: 'Bộ nhớ tạm server',
  none: 'Chưa lưu',
};

export function AiProviderSettingsSection({
  darkSurface = false,
  showNonAdminMessage = false,
  onStatusChanged,
}: AiProviderSettingsSectionProps) {
  const { pushToast, isAuthenticated } = useAppState();
  const [loading, setLoading] = useState(true);
  const [isForbidden, setIsForbidden] = useState(false);
  const [data, setData] = useState<AdminProvidersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [expandedGuides, setExpandedGuides] = useState<Record<TamiAiProviderId, boolean>>({
    cloudflare: false,
    openrouter: false,
    groq: false,
  });
  const [showKeyFields, setShowKeyFields] = useState<Record<TamiAiProviderId, boolean>>({
    cloudflare: false,
    openrouter: false,
    groq: false,
  });
  const [drafts, setDrafts] = useState<{
    cloudflare: { accountId: string; apiToken: string };
    openrouter: { apiKey: string };
    groq: { apiKey: string };
  }>({
    cloudflare: { accountId: '', apiToken: '' },
    openrouter: { apiKey: '' },
    groq: { apiKey: '' },
  });
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<TamiAiProviderId | null>(null);

  const loadProviders = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await fetchAiProvidersAdmin();
    if (!res.ok) {
      if (res.status === 403) {
        setIsForbidden(true);
      } else {
        setError(res.error);
      }
      setLoading(false);
      return;
    }
    setIsForbidden(false);
    setData(res.data);
    onStatusChanged?.(res.data.hasAnyConfigured);
    setLoading(false);
  }, [isAuthenticated, onStatusChanged]);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  if (!isAuthenticated) return null;
  if (isForbidden) {
    if (!showNonAdminMessage) return null;
    return (
      <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] text-sm text-slate-300 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0" />
        <span>Chỉ tài khoản quản trị viên mới có quyền cấu hình kết nối API cho hệ thống Tami AI.</span>
      </div>
    );
  }

  const handleSave = async (provider: TamiAiProviderId) => {
    const busyKey = `${provider}:save`;
    setBusyMap((prev) => ({ ...prev, [busyKey]: true }));
    try {
      const payload =
        provider === 'cloudflare'
          ? {
              provider,
              accountId: drafts.cloudflare.accountId.trim(),
              apiToken: drafts.cloudflare.apiToken.trim(),
            }
          : provider === 'openrouter'
            ? { provider, apiKey: drafts.openrouter.apiKey.trim() }
            : { provider, apiKey: drafts.groq.apiKey.trim() };

      const res = await saveAiProviderAdmin(payload);
      if (!res.ok) {
        pushToast(res.error, 'error');
        return;
      }
      setData(res.data);
      onStatusChanged?.(res.data.hasAnyConfigured);
      // Immediately clear plaintext inputs from client state
      setDrafts((prev) => ({
        ...prev,
        [provider]: provider === 'cloudflare' ? { accountId: '', apiToken: '' } : { apiKey: '' },
      }));
      pushToast(res.data.message || 'Đã lưu kết nối an toàn trên backend.', 'success');
    } finally {
      setBusyMap((prev) => ({ ...prev, [busyKey]: false }));
    }
  };

  const handleTest = async (provider: TamiAiProviderId) => {
    const busyKey = `${provider}:test`;
    setBusyMap((prev) => ({ ...prev, [busyKey]: true }));
    try {
      const payload =
        provider === 'cloudflare'
          ? {
              provider,
              ...(drafts.cloudflare.accountId.trim()
                ? { accountId: drafts.cloudflare.accountId.trim() }
                : {}),
              ...(drafts.cloudflare.apiToken.trim()
                ? { apiToken: drafts.cloudflare.apiToken.trim() }
                : {}),
            }
          : provider === 'openrouter'
            ? {
                provider,
                ...(drafts.openrouter.apiKey.trim() ? { apiKey: drafts.openrouter.apiKey.trim() } : {}),
              }
            : {
                provider,
                ...(drafts.groq.apiKey.trim() ? { apiKey: drafts.groq.apiKey.trim() } : {}),
              };

      const res = await testAiProviderAdmin(payload);
      if (res.data) {
        setData(res.data);
        onStatusChanged?.(res.data.hasAnyConfigured);
      }
      if (!res.ok) {
        pushToast(`Kiểm tra thất bại: ${res.error}`, 'error');
        return;
      }
      const latency = res.data.testResult?.latencyMs;
      pushToast(
        `Kết nối ${provider.toUpperCase()} thành công${typeof latency === 'number' ? ` (${latency} ms)` : ''}!`,
        'success'
      );
    } finally {
      setBusyMap((prev) => ({ ...prev, [busyKey]: false }));
    }
  };

  const handleDelete = async (provider: TamiAiProviderId) => {
    const busyKey = `${provider}:delete`;
    setBusyMap((prev) => ({ ...prev, [busyKey]: true }));
    try {
      const res = await deleteAiProviderAdmin(provider);
      if (!res.ok) {
        pushToast(res.error, 'error');
        return;
      }
      setData(res.data);
      setConfirmDeleteId(null);
      onStatusChanged?.(res.data.hasAnyConfigured);
      pushToast(res.data.message || 'Đã xóa thông tin xác thực đã lưu.', 'success');
    } finally {
      setBusyMap((prev) => ({ ...prev, [busyKey]: false }));
    }
  };

  const cardBg = darkSurface
    ? 'bg-[#0b1222]/90 border border-white/10 text-white'
    : 'tami-glass-subtle border border-[var(--tami-glass-border)]';
  const textPrimary = darkSurface ? 'text-white' : 'text-[var(--tami-text-primary)]';
  const textSecondary = darkSurface ? 'text-slate-300' : 'text-[var(--tami-text-secondary)]';
  const textMuted = darkSurface ? 'text-slate-400' : 'text-[var(--tami-text-muted)]';
  const inputClass = darkSurface
    ? 'w-full h-11 rounded-xl bg-black/40 border border-white/15 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70'
    : 'w-full h-11 rounded-xl bg-[var(--tami-canvas-elevated)] border border-[var(--tami-glass-border)] px-3.5 text-sm text-[var(--tami-text-primary)] placeholder:text-[var(--tami-text-muted)] focus:outline-none focus:border-sky-500/70';

  const guides: readonly ProviderGuideSpec[] = data?.guides || TAMI_AI_PROVIDER_GUIDES;

  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={`text-base font-bold flex items-center gap-2 ${textPrimary}`}>
            <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Quản trị kết nối API Tami AI</span>
          </h2>
          <p className={`text-xs mt-1 leading-relaxed ${textSecondary}`}>
            Khu vực dành riêng cho Quản trị viên. API Key được mã hóa ở backend, không lưu vào{' '}
            <code className="font-mono text-[11px]">localStorage</code> và không bao giờ hiển thị cho người dùng cuối.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadProviders()}
          disabled={loading}
          className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
            darkSurface
              ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
              : 'tami-glass-subtle border-[var(--tami-glass-border)] text-[var(--tami-text-primary)]'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {data && !data.firestoreSecretsAvailable && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-300 flex items-start gap-2.5 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Máy chủ chưa có <strong>FIREBASE_SERVICE_ACCOUNT_JSON</strong> nên key nhập qua giao diện chỉ lưu tạm trong bộ nhớ server. Để bền vững vĩnh viễn trên Vercel, hãy khai báo trực tiếp các biến môi trường bên dưới.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-400/30 text-xs text-red-400">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
          <span>Đang kiểm tra trạng thái kết nối nhà cung cấp...</span>
        </div>
      ) : (
        <div className="space-y-3.5">
          {guides.map((guide) => {
            const status = data?.providers.find((p) => p.id === guide.id);
            const testResult = status?.metrics.lastHealthTest || null;
            const hasTestError = testResult ? !testResult.ok : Boolean(status?.metrics.lastError);
            const configured = Boolean(status?.configured);

            const statusBadge =
              testResult?.ok || (configured && !hasTestError)
                ? {
                    label: testResult?.ok ? 'Kết nối tốt' : 'Đã kết nối',
                    cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-400/30',
                    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                  }
                : configured && hasTestError
                  ? {
                      label: 'Lỗi kết nối',
                      cls: 'bg-red-500/15 text-red-400 border-red-400/30',
                      icon: <AlertCircle className="w-3.5 h-3.5" />,
                    }
                  : {
                      label: 'Chưa kết nối',
                      cls: 'bg-slate-500/15 text-slate-400 border-slate-400/25',
                      icon: <KeyRound className="w-3.5 h-3.5" />,
                    };

            const modelList = data?.models?.[guide.id] || TAMI_AI_MODELS[guide.id];
            const isGuideOpen = expandedGuides[guide.id];
            const showSecret = showKeyFields[guide.id];
            const isSaving = Boolean(busyMap[`${guide.id}:save`]);
            const isTesting = Boolean(busyMap[`${guide.id}:test`]);
            const isDeleting = Boolean(busyMap[`${guide.id}:delete`]);

            return (
              <div key={guide.id} className={`rounded-2xl p-4 space-y-3.5 ${cardBg}`}>
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${PROVIDER_ACCENTS[guide.id]}`}
                      >
                        {guide.id === 'cloudflare'
                          ? 'Cloudflare'
                          : guide.id === 'openrouter'
                            ? 'OpenRouter'
                            : 'GroqCloud'}
                      </span>
                      <h3 className={`text-sm font-bold ${textPrimary}`}>{guide.name}</h3>
                    </div>
                    <p className={`text-xs mt-1 leading-relaxed ${textMuted}`}>{guide.tagline}</p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold shrink-0 ${statusBadge.cls}`}
                  >
                    {statusBadge.icon}
                    <span>{statusBadge.label}</span>
                  </span>
                </div>

                {/* Masked Secret Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className={`px-3 py-2 rounded-xl border ${darkSurface ? 'bg-black/30 border-white/10' : 'bg-black/5 dark:bg-white/5 border-[var(--tami-glass-border)]'}`}>
                    <span className={`block text-[10px] uppercase tracking-wider ${textMuted}`}>
                      Nguồn & Bảo mật
                    </span>
                    <span className={`font-semibold ${textPrimary}`}>
                      {status ? PERSISTENCE_LABELS[status.persistenceMode] : 'Chưa lưu'}
                    </span>
                  </div>
                  <div className={`px-3 py-2 rounded-xl border ${darkSurface ? 'bg-black/30 border-white/10' : 'bg-black/5 dark:bg-white/5 border-[var(--tami-glass-border)]'}`}>
                    <span className={`block text-[10px] uppercase tracking-wider ${textMuted}`}>
                      Khóa đang dùng (đã ẩn)
                    </span>
                    <span className={`font-mono font-semibold ${textPrimary}`}>
                      {guide.id === 'cloudflare'
                        ? status?.accountIdMasked || status?.apiKeyMasked
                          ? `${status.accountIdMasked || '—'} · ${status.apiKeyMasked || '—'}`
                          : 'Chưa cấu hình'
                        : status?.apiKeyMasked || 'Chưa cấu hình'}
                    </span>
                  </div>
                </div>

                {/* Input Form */}
                <div className="space-y-2.5">
                  {guide.id === 'cloudflare' && (
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${textSecondary}`}>
                        CLOUDFLARE_ACCOUNT_ID
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={drafts.cloudflare.accountId}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            cloudflare: { ...prev.cloudflare, accountId: e.target.value },
                          }))
                        }
                        placeholder="Nhập Account ID (32 ký tự hex)"
                        className={inputClass}
                      />
                    </div>
                  )}

                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${textSecondary}`}>
                      {guide.id === 'cloudflare'
                        ? 'CLOUDFLARE_API_TOKEN'
                        : guide.id === 'openrouter'
                          ? 'OPENROUTER_API_KEY'
                          : 'GROQ_API_KEY'}
                    </label>
                    <div className="relative">
                      <input
                        type={showSecret ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={
                          guide.id === 'cloudflare'
                            ? drafts.cloudflare.apiToken
                            : guide.id === 'openrouter'
                              ? drafts.openrouter.apiKey
                              : drafts.groq.apiKey
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setDrafts((prev) =>
                            guide.id === 'cloudflare'
                              ? { ...prev, cloudflare: { ...prev.cloudflare, apiToken: val } }
                              : guide.id === 'openrouter'
                                ? { ...prev, openrouter: { apiKey: val } }
                                : { ...prev, groq: { apiKey: val } }
                          );
                        }}
                        placeholder={
                          configured
                            ? 'Nhập khóa mới nếu muốn thay thế...'
                            : guide.id === 'openrouter'
                              ? 'sk-or-v1-...'
                              : guide.id === 'groq'
                                ? 'gsk_...'
                                : 'Nhập API Token Workers AI...'
                        }
                        className={`${inputClass} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowKeyFields((prev) => ({ ...prev, [guide.id]: !prev[guide.id] }))
                        }
                        aria-label={showSecret ? 'Ẩn khóa' : 'Hiện khóa'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
                      >
                        {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSave(guide.id)}
                    className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Lưu kết nối</span>
                  </button>

                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => void handleTest(guide.id)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors disabled:opacity-50 ${
                      darkSurface
                        ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                        : 'bg-black/5 dark:bg-white/10 border-[var(--tami-glass-border)] text-[var(--tami-text-primary)]'
                    }`}
                  >
                    {isTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 text-sky-400" />
                    )}
                    <span>Kiểm tra API</span>
                  </button>

                  {status?.source === 'saved' && confirmDeleteId !== guide.id && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteId(guide.id)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-400/25 text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa key</span>
                    </button>
                  )}

                  {confirmDeleteId === guide.id && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(guide.id)}
                        className="min-h-[40px] px-3 rounded-xl bg-red-600 text-white text-xs font-bold"
                      >
                        {isDeleting ? 'Đang xóa...' : 'Xác nhận xóa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold ${textMuted}`}
                      >
                        Hủy
                      </button>
                    </div>
                  )}

                  <a
                    href={guide.consoleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`ml-auto text-xs font-semibold inline-flex items-center gap-1 hover:underline ${
                      darkSurface ? 'text-sky-400' : 'text-[var(--tami-accent-text)]'
                    }`}
                  >
                    <span>Mở trang tạo key</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* Live Health & Metrics */}
                {(status?.metrics.totalCalls || testResult || status?.metrics.lastError) && (
                  <div className={`p-3 rounded-xl border text-xs space-y-1.5 ${darkSurface ? 'bg-black/35 border-white/10' : 'bg-black/5 dark:bg-white/5 border-[var(--tami-glass-border)]'}`}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className={textMuted}>
                        Tổng gọi: <strong className={textPrimary}>{status?.metrics.totalCalls || 0}</strong>
                      </span>
                      <span className={textMuted}>
                        Thành công: <strong className="text-emerald-400">{status?.metrics.successCalls || 0}</strong>
                      </span>
                      <span className={textMuted}>
                        Lỗi: <strong className="text-red-400">{status?.metrics.errorCalls || 0}</strong>
                      </span>
                      {typeof status?.metrics.avgLatencyMs === 'number' && (
                        <span className={textMuted}>
                          Độ trễ TB: <strong className={textPrimary}>{status.metrics.avgLatencyMs} ms</strong>
                        </span>
                      )}
                    </div>
                    {testResult && (
                      <p className={testResult.ok ? 'text-emerald-400' : 'text-red-400'}>
                        {testResult.ok
                          ? `Kiểm tra thực tế đạt (${testResult.latencyMs} ms) · Khớp ${testResult.matchedConfiguredModels.length} model cấu hình / ${testResult.availableModels.length} model khả dụng.`
                          : `Lỗi kiểm tra: ${testResult.error || 'Không thể kết nối'}`}
                      </p>
                    )}
                    {testResult?.ok && testResult.quotaInfo && (
                      <p className={`font-mono text-[11px] break-all ${textMuted}`}>
                        Thông tin hạn mức từ API: {JSON.stringify(testResult.quotaInfo)}
                      </p>
                    )}
                    {status?.metrics.lastError && !testResult?.ok && (
                      <p className="text-red-400 break-words">Lỗi gần nhất: {status.metrics.lastError}</p>
                    )}
                  </div>
                )}

                {/* Configured Models Preview */}
                <div className="flex flex-wrap gap-1.5">
                  {modelList.map((m) => (
                    <span
                      key={m.model}
                      className={`px-2 py-0.5 rounded-md font-mono text-[10px] border ${
                        darkSurface
                          ? 'bg-white/[0.04] border-white/10 text-slate-300'
                          : 'bg-black/5 dark:bg-white/5 border-[var(--tami-glass-border)] text-[var(--tami-text-secondary)]'
                      }`}
                    >
                      {m.model}
                    </span>
                  ))}
                </div>

                {/* Collapsible Step-by-Step Guide */}
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGuides((prev) => ({ ...prev, [guide.id]: !prev[guide.id] }))
                  }
                  className={`w-full pt-2 border-t flex items-center justify-between text-xs font-semibold ${
                    darkSurface ? 'border-white/10 text-sky-300' : 'border-[var(--tami-divider)] text-[var(--tami-accent-text)]'
                  }`}
                >
                  <span>Hướng dẫn lấy API Key {guide.name} từng bước</span>
                  {isGuideOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {isGuideOpen && (
                  <div className={`space-y-2 text-xs leading-relaxed ${textSecondary}`}>
                    <ol className="list-decimal list-inside space-y-1.5">
                      {guide.steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                    <div className="pt-1.5 space-y-1">
                      <p className={`font-semibold ${textPrimary}`}>Biến môi trường:</p>
                      {guide.envVars.map((ev) => (
                        <p key={ev.name} className="font-mono text-[11px]">
                          <span className="text-sky-400">{ev.name}</span>{' '}
                          <span className={textMuted}>
                            ({ev.required ? 'Bắt buộc' : 'Tùy chọn'}) — {ev.description}
                          </span>
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Verification Checklist Steps 1-6 */}
          <div className={`rounded-2xl p-4 space-y-2 text-xs leading-relaxed ${cardBg}`}>
            <p className={`font-bold ${textPrimary}`}>
              Quy trình triển khai & xác minh kết nối (Bước 1–6)
            </p>
            <ol className={`list-decimal list-inside space-y-1 ${textSecondary}`}>
              <li>Đăng ký & lấy khóa tại Cloudflare Workers AI, OpenRouter và GroqCloud.</li>
              <li>Khai báo <code className="font-mono">CLOUDFLARE_ACCOUNT_ID</code>, <code className="font-mono">CLOUDFLARE_API_TOKEN</code>, <code className="font-mono">OPENROUTER_API_KEY</code>, <code className="font-mono">GROQ_API_KEY</code> (và tùy chọn <code className="font-mono">AI_SECRETS_ENCRYPTION_KEY</code>) vào môi trường server/Vercel.</li>
              <li>Không bao giờ thêm tiền tố <code className="font-mono">VITE_</code> cho API Key.</li>
              <li>Quay lại đây bấm <strong>Kiểm tra API</strong> cho từng nhà cung cấp để xác nhận kết nối thật.</li>
              <li>Mở trang <strong>Tami AI</strong>, thử gửi câu hỏi ở chế độ Hydrogen, Neon và Carbon để kiểm tra điều phối tự động.</li>
              <li>Kiểm tra chế độ Titanium: sau 1 lượt thành công, cả 5 chế độ sẽ khóa đồng bộ trong 5 giờ kèm đếm ngược trực tiếp.</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );

  if (darkSurface) return content;

  return <GlassCard padding="md">{content}</GlassCard>;
}
