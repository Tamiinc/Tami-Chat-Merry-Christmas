import React, { useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  FileUp,
  FolderGit2,
  HardDrive,
  Loader2,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  CalendarCreateEventParams,
  CalendarUpdateEventParams,
  DriveUploadActionParams,
  GithubUpsertFileParams,
  PendingPluginAction,
} from '@/src/lib/plugins/registry';

interface TamiPluginConfirmCardProps {
  action: PendingPluginAction;
  googleConnected: boolean;
  githubConnected: boolean;
  onConnectGoogle: () => Promise<boolean>;
  onConnectGithub: () => Promise<boolean>;
  onConfirm: (actionId: string, overrideFile?: File | null) => Promise<void>;
  onCancel: (actionId: string) => void;
  attachedFileName?: string;
}

function formatIsoVi(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function GoogleOfficialSignInButton({
  onClick,
  busy = false,
  label = 'Đăng nhập với Google',
  compact = false,
}: {
  onClick: () => void;
  busy?: boolean;
  label?: string;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={`${
        compact ? 'h-9 px-3.5 text-xs' : 'h-10 px-4 text-[13px]'
      } rounded-full bg-white hover:bg-neutral-100 text-[#1f1f1f] font-semibold inline-flex items-center justify-center gap-2.5 border border-black/10 shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 whitespace-nowrap cursor-pointer`}
    >
      {busy ? (
        <Loader2 className="w-4 h-4 animate-spin text-orange-600 shrink-0" />
      ) : (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}

export function TamiPluginConfirmCard({
  action,
  googleConnected,
  githubConnected,
  onConnectGoogle,
  onConnectGithub,
  onConfirm,
  onCancel,
  attachedFileName,
}: TamiPluginConfirmCardProps) {
  const [selectedLocalFile, setSelectedLocalFile] = useState<File | null>(null);
  const [connecting, setConnecting] = useState(false);
  const filePickerRef = useRef<HTMLInputElement | null>(null);

  const needsGoogle = action.pluginId === 'drive' || action.pluginId === 'calendar';
  const needsGithub = action.pluginId === 'github';
  const isConnected = needsGoogle ? googleConnected : needsGithub ? githubConnected : true;

  const isBusy = action.status === 'executing';
  const isDone = action.status === 'confirmed';
  const isCancelled = action.status === 'cancelled';

  const PluginIcon =
    action.pluginId === 'drive'
      ? HardDrive
      : action.pluginId === 'calendar'
        ? Calendar
        : FolderGit2;

  const handleAuthConnect = async () => {
    setConnecting(true);
    try {
      if (needsGoogle) await onConnectGoogle();
      else if (needsGithub) await onConnectGithub();
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="w-full max-w-xl rounded-t-[28px] rounded-b-[18px] bg-[#1a100b]/95 border border-orange-400/35 shadow-[0_14px_36px_rgba(0,0,0,0.45)] overflow-hidden">
      <div className="h-1 w-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-300" />
      <div className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] flex items-center justify-center shrink-0 shadow-md">
            <PluginIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <h4 className="text-[13.5px] font-bold text-white leading-snug">{action.title}</h4>
            <p className="text-xs text-orange-100/80 leading-relaxed">{action.summary}</p>
          </div>
        </div>

        {/* Structured Details by Tool */}
        <div className="rounded-2xl bg-black/35 border border-orange-200/12 p-3 text-xs space-y-1.5 text-orange-50/90">
          {action.toolName === 'drive_upload_file' && (() => {
            const p = action.params as DriveUploadActionParams;
            const effectiveFileName = selectedLocalFile?.name || attachedFileName || p.fileName;
            return (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Tên tệp:</span>
                  <span className="font-semibold text-white truncate">{effectiveFileName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Định dạng:</span>
                  <span className="font-mono text-[11px] text-amber-200 truncate">
                    {selectedLocalFile?.type || p.mimeType}
                  </span>
                </div>
                {p.description && (
                  <div className="flex justify-between gap-2">
                    <span className="text-orange-200/60 shrink-0">Mô tả:</span>
                    <span className="text-right text-orange-100/85 line-clamp-2">{p.description}</span>
                  </div>
                )}
                {p.content && !selectedLocalFile && !attachedFileName && (
                  <pre className="mt-1.5 p-2 rounded-xl bg-black/45 border border-white/10 text-[11px] text-orange-100/85 max-h-28 overflow-auto whitespace-pre-wrap break-words">
                    {p.content.slice(0, 600)}
                    {p.content.length > 600 ? '\n…' : ''}
                  </pre>
                )}
                {!isDone && !isCancelled && (
                  <div className="pt-1 flex items-center justify-between gap-2">
                    <input
                      ref={filePickerRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setSelectedLocalFile(f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => filePickerRef.current?.click()}
                      className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>
                        {selectedLocalFile
                          ? `Đổi tệp khác (${selectedLocalFile.name})`
                          : attachedFileName
                            ? `Dùng tệp đính kèm (${attachedFileName}) · Chọn tệp khác`
                            : 'Chọn tệp từ thiết bị nếu muốn thay thế'}
                      </span>
                    </button>
                  </div>
                )}
              </>
            );
          })()}

          {action.toolName === 'calendar_create_event' && (() => {
            const p = action.params as CalendarCreateEventParams;
            return (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Tiêu đề:</span>
                  <span className="font-semibold text-white text-right">{p.summary}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Bắt đầu:</span>
                  <span className="text-amber-200 text-right">{formatIsoVi(p.startIso)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Kết thúc:</span>
                  <span className="text-amber-200 text-right">{formatIsoVi(p.endIso)}</span>
                </div>
                {p.location && (
                  <div className="flex justify-between gap-2">
                    <span className="text-orange-200/60 shrink-0">Địa điểm:</span>
                    <span className="text-right">{p.location}</span>
                  </div>
                )}
                {p.description && (
                  <div className="pt-1 text-orange-100/80 border-t border-white/10">
                    {p.description}
                  </div>
                )}
              </>
            );
          })()}

          {action.toolName === 'calendar_update_event' && (() => {
            const p = action.params as CalendarUpdateEventParams;
            return (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Mã sự kiện:</span>
                  <span className="font-mono text-[11px] text-orange-200 truncate">{p.eventId}</span>
                </div>
                {p.summary && (
                  <div className="flex justify-between gap-2">
                    <span className="text-orange-200/60 shrink-0">Tiêu đề mới:</span>
                    <span className="font-semibold text-white text-right">{p.summary}</span>
                  </div>
                )}
                {p.startIso && (
                  <div className="flex justify-between gap-2">
                    <span className="text-orange-200/60 shrink-0">Bắt đầu mới:</span>
                    <span className="text-amber-200 text-right">{formatIsoVi(p.startIso)}</span>
                  </div>
                )}
                {p.endIso && (
                  <div className="flex justify-between gap-2">
                    <span className="text-orange-200/60 shrink-0">Kết thúc mới:</span>
                    <span className="text-amber-200 text-right">{formatIsoVi(p.endIso)}</span>
                  </div>
                )}
                {p.location && (
                  <div className="flex justify-between gap-2">
                    <span className="text-orange-200/60 shrink-0">Địa điểm mới:</span>
                    <span className="text-right">{p.location}</span>
                  </div>
                )}
                {p.description && (
                  <div className="pt-1 text-orange-100/80 border-t border-white/10">
                    {p.description}
                  </div>
                )}
              </>
            );
          })()}

          {action.toolName === 'github_upsert_file' && (() => {
            const p = action.params as GithubUpsertFileParams;
            return (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Repository:</span>
                  <span className="font-semibold text-white truncate">
                    {p.owner}/{p.repo}
                    {p.branch ? ` (${p.branch})` : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Đường dẫn:</span>
                  <span className="font-mono text-[11px] text-amber-200 truncate">{p.path}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-orange-200/60 shrink-0">Thông điệp commit:</span>
                  <span className="text-right text-orange-100 line-clamp-2">{p.message}</span>
                </div>
                <pre className="mt-1.5 p-2 rounded-xl bg-black/50 border border-white/10 text-[11px] text-orange-100/85 max-h-32 overflow-auto whitespace-pre-wrap break-words">
                  {p.content.slice(0, 800)}
                  {p.content.length > 800 ? '\n…' : ''}
                </pre>
              </>
            );
          })()}
        </div>

        {/* Status Feedback */}
        {action.status === 'error' && action.errorMessage && (
          <div className="p-2.5 rounded-xl bg-red-600/18 border border-red-400/35 text-xs text-red-100 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            <span>{action.errorMessage}</span>
          </div>
        )}

        {isDone && (
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-100 flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>{action.resultMessage || 'Đã thực hiện thành công.'}</span>
            </span>
            {action.resultUrl && (
              <a
                href={action.resultUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-amber-200 hover:underline whitespace-nowrap"
              >
                <span>Mở kết quả</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {isCancelled && (
          <p className="text-xs text-orange-200/60 italic">
            Đã hủy thao tác này — không có dữ liệu nào bị thay đổi.
          </p>
        )}

        {/* Action Buttons */}
        {!isDone && !isCancelled && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
            {!isConnected && (
              <div className="mr-auto flex items-center gap-2">
                {needsGoogle ? (
                  <GoogleOfficialSignInButton
                    compact
                    busy={connecting}
                    label="Kết nối Google để xác nhận"
                    onClick={() => void handleAuthConnect()}
                  />
                ) : (
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleAuthConnect()}
                    className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/18 border border-orange-300/25 text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    {connecting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderGit2 className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>Kết nối GitHub để xác nhận</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onCancel(action.id)}
              className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-orange-100 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Hủy</span>
            </button>

            <button
              type="button"
              disabled={isBusy || !isConnected}
              onClick={() => void onConfirm(action.id, selectedLocalFile)}
              className="h-9 px-5 rounded-full bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 hover:brightness-105 text-[#1a0905] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg shadow-orange-950/40 transition-all active:scale-[0.98] disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang xử lý...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                  <span>Xác nhận</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
