import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  FolderGit2,
  HardDrive,
  Info,
  Loader2,
  LogOut,
  Puzzle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  TAMI_PLUGIN_DEFINITIONS,
  type EnabledPluginsMap,
  type TamiPluginId,
} from '@/src/lib/plugins/registry';
import type { GoogleWorkspaceAuthState } from '@/src/lib/plugins/googleWorkspaceAuth';
import type { GithubAuthStatus } from '@/src/lib/plugins/githubPlugin';
import { GoogleOfficialSignInButton } from './TamiPluginConfirmCard';

interface TamiPluginManagerProps {
  enabledPlugins: EnabledPluginsMap;
  onTogglePlugin: (id: TamiPluginId, enabled: boolean) => void;
  googleState: GoogleWorkspaceAuthState;
  githubState: GithubAuthStatus;
  onConnectGoogle: () => Promise<boolean>;
  onDisconnectGoogle: () => Promise<void>;
  onConnectGithub: () => Promise<boolean>;
  onDisconnectGithub: () => Promise<void>;
  onTryPromptInChat: (prompt: string) => void;
  onBackToChat: () => void;
}

const SAMPLE_PROMPTS_BY_PLUGIN: Record<TamiPluginId, string> = {
  drive: 'Xem các tệp gần đây hoặc tải một ghi chú mới lên Google Drive',
  calendar: 'Xem các sự kiện sắp tới trên Google Calendar của tôi',
  github: 'Liệt kê các repository GitHub của tôi',
};

export function TamiPluginManager({
  enabledPlugins,
  onTogglePlugin,
  googleState,
  githubState,
  onConnectGoogle,
  onDisconnectGoogle,
  onConnectGithub,
  onDisconnectGithub,
  onTryPromptInChat,
  onBackToChat,
}: TamiPluginManagerProps) {
  const [googleBusy, setGoogleBusy] = useState(false);
  const [githubBusy, setGithubBusy] = useState(false);
  const [showGithubGuide, setShowGithubGuide] = useState(!githubState.configured);

  const enabledCount = Object.values(enabledPlugins).filter(Boolean).length;

  const handleGoogleConnect = async () => {
    setGoogleBusy(true);
    try {
      await onConnectGoogle();
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGithubConnect = async () => {
    setGithubBusy(true);
    try {
      const ok = await onConnectGithub();
      if (!ok && !githubState.configured) {
        setShowGithubGuide(true);
      }
    } finally {
      setGithubBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-6 space-y-5 pb-10">
      {/* Header Banner with Heavy Upper Rounded Corners & Red-Orange-Yellow Gradient */}
      <div className="rounded-t-[36px] rounded-b-[22px] bg-[#170e09]/95 border border-orange-400/25 overflow-hidden shadow-2xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-red-600 via-orange-500 to-amber-300" />
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-[20px] bg-gradient-to-br from-red-600 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 shadow-lg shadow-orange-950/50">
              <Puzzle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-red-400 via-orange-300 to-amber-200 bg-clip-text text-transparent">
                Quản lý Plugin Tami AI
              </h1>
              <p className="text-xs sm:text-[13px] text-orange-100/75 leading-relaxed">
                Đang bật <strong className="text-amber-200">{enabledCount}/3</strong> plugin. Mọi thao tác ghi hoặc sửa dữ liệu đều yêu cầu bấm nút{' '}
                <strong className="text-white">Xác nhận</strong> trước khi chạy.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToChat}
            className="h-10 px-4 rounded-full bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 text-[#1a0905] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md hover:brightness-105 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại khung chat</span>
          </button>
        </div>
      </div>

      {/* OAuth Accounts Section */}
      <section className="rounded-t-[32px] rounded-b-[22px] bg-[#160e0a]/90 border border-orange-300/20 p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
          <h2 className="text-sm font-bold text-white">Kết nối tài khoản bảo mật (OAuth)</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Google Workspace OAuth Card */}
          <div className="rounded-t-[26px] rounded-b-[18px] bg-white/[0.04] border border-orange-200/15 p-4 flex flex-col justify-between gap-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-white">Google (Drive &amp; Calendar)</p>
                {googleState.connected && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Đã kết nối</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-orange-100/70 leading-relaxed">
                {googleState.connected
                  ? `Tài khoản: ${googleState.email || googleState.displayName || 'Google Workspace'}`
                  : 'Chỉ xin 2 quyền tối thiểu: drive.file (tệp do Tami tạo/tải) và calendar.events.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {googleState.connected ? (
                <button
                  type="button"
                  onClick={() => void onDisconnectGoogle()}
                  className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-red-500/20 border border-white/10 text-xs font-semibold text-orange-100 hover:text-red-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Ngắt kết nối Google</span>
                </button>
              ) : (
                <GoogleOfficialSignInButton
                  busy={googleBusy}
                  onClick={() => void handleGoogleConnect()}
                />
              )}
            </div>
          </div>

          {/* GitHub OAuth Card */}
          <div className="rounded-t-[26px] rounded-b-[18px] bg-white/[0.04] border border-orange-200/15 p-4 flex flex-col justify-between gap-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-white">GitHub Repository</p>
                {githubState.connected && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Đã kết nối</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-orange-100/70 leading-relaxed">
                {githubState.connected
                  ? `Đang kết nối: @${githubState.user?.login || 'github'}`
                  : githubState.configured
                    ? 'Đăng nhập GitHub để Tami AI đọc, tạo và cập nhật tệp trong repo của bạn.'
                    : 'Cần cấu hình GitHub Client ID & Secret trong phần Cài đặt Secrets.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {githubState.connected ? (
                <button
                  type="button"
                  onClick={() => void onDisconnectGithub()}
                  className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-red-500/20 border border-white/10 text-xs font-semibold text-orange-100 hover:text-red-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Ngắt kết nối GitHub</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={githubBusy}
                  onClick={() => void handleGithubConnect()}
                  className="h-10 px-4 rounded-full bg-[#24292f] hover:bg-[#32383f] border border-white/15 text-white text-[13px] font-semibold inline-flex items-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {githubBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderGit2 className="w-4 h-4 text-amber-300" />
                  )}
                  <span>Kết nối GitHub</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowGithubGuide((v) => !v)}
                className="h-9 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-amber-200 inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{showGithubGuide ? 'Ẩn hướng dẫn' : 'Hướng dẫn cài đặt'}</span>
              </button>
            </div>
          </div>
        </div>

        {showGithubGuide && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 text-xs text-orange-100/90 space-y-2 leading-relaxed">
            <p className="font-bold text-amber-200">
              Cách tự bật GitHub OAuth (3 bước đơn giản):
            </p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>
                Mở GitHub → <strong>Settings → Developer settings → OAuth Apps → New OAuth App</strong>.
              </li>
              <li>
                Điền <strong>Authorization callback URL</strong> là{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 select-all">
                  {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback'}
                </code>
              </li>
              <li>
                Lấy <strong>Client ID</strong> và tạo <strong>Client Secret</strong>, sau đó nhập vào hai biến{' '}
                <code className="px-1 py-0.5 rounded bg-black/40 text-amber-200">GITHUB_CLIENT_ID</code> và{' '}
                <code className="px-1 py-0.5 rounded bg-black/40 text-amber-200">GITHUB_CLIENT_SECRET</code>{' '}
                trong phần <strong>Settings → Secrets</strong>.
              </li>
            </ol>
          </div>
        )}
      </section>

      {/* Modular Plugin Toggle Cards */}
      <section className="space-y-3">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Danh sách Plugin mở rộng</h2>
          <span className="text-[11px] text-orange-200/60">
            Bật hoặc tắt để kiểm soát công cụ Gemini được phép sử dụng
          </span>
        </div>

        <div className="space-y-3">
          {TAMI_PLUGIN_DEFINITIONS.map((plugin) => {
            const enabled = Boolean(enabledPlugins[plugin.id]);
            const Icon =
              plugin.id === 'drive'
                ? HardDrive
                : plugin.id === 'calendar'
                  ? Calendar
                  : FolderGit2;

            return (
              <div
                key={plugin.id}
                className={`rounded-t-[30px] rounded-b-[20px] border transition-all overflow-hidden ${
                  enabled
                    ? 'bg-[#1a100b]/95 border-orange-400/35 shadow-lg shadow-orange-950/25'
                    : 'bg-[#130c09]/80 border-orange-200/10 opacity-85'
                }`}
              >
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                          enabled
                            ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                            : 'bg-white/[0.06] text-orange-200/60'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-[15px] font-bold text-white">{plugin.name}</h3>
                        <p className="text-xs text-orange-100/75 leading-relaxed">
                          {plugin.description}
                        </p>
                      </div>
                    </div>

                    {/* Accessible Switch Toggle */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Bật hoặc tắt plugin ${plugin.name}`}
                      onClick={() => onTogglePlugin(plugin.id, !enabled)}
                      className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
                        enabled
                          ? 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400'
                          : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-md transition-transform ${
                          enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-2xl bg-black/30 border border-white/[0.07] p-3 space-y-1">
                      <p className="font-semibold text-orange-200/80">Quyền đọc</p>
                      <ul className="space-y-0.5 text-orange-100/70">
                        {plugin.readActionsVi.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl bg-black/30 border border-white/[0.07] p-3 space-y-1">
                      <p className="font-semibold text-amber-200/90">
                        Quyền ghi (luôn hỏi Xác nhận)
                      </p>
                      <ul className="space-y-0.5 text-orange-100/70">
                        {plugin.writeActionsVi.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                    <p className="text-[11px] text-orange-200/55">{plugin.scopeSummaryVi}</p>
                    {enabled && (
                      <button
                        type="button"
                        onClick={() => onTryPromptInChat(SAMPLE_PROMPTS_BY_PLUGIN[plugin.id])}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Dùng thử trong Chat</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
