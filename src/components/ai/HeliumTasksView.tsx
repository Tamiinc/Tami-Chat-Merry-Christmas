import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Download,
  Flame,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Server,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { auth } from '@/src/lib/firebase/config';
import { formatVatMessage } from '@/src/lib/errors/vatErrors';

export interface TaskReasoningStep {
  id: string;
  stepNumber: number;
  title: string;
  reasoning: string;
  status: 'pending' | 'thinking' | 'completed' | 'failed';
  startedAtMs?: number;
  completedAtMs?: number;
  durationMs?: number;
}

export interface HeliumServerTask {
  id: string;
  uid: string;
  userEmail?: string;
  title: string;
  prompt: string;
  model: 'gemini-helium';
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  currentStepIndex: number;
  steps: TaskReasoningStep[];
  result?: string;
  error?: string;
  vatCode?: string;
  createdAtMs: number;
  startedAtMs?: number;
  completedAtMs?: number;
  durationMs?: number;
}

interface HeliumTasksViewProps {
  currentUserId?: string;
  onNavigateToChat?: () => void;
}

const QUICK_PROMPT_SUGGESTIONS = [
  {
    title: 'Phân tích hệ thống & bóc tách logic',
    prompt: 'Phân tích toàn diện kiến trúc Tami Chat, bóc tách chuỗi lập luận cho các luồng dữ liệu thời gian thực và đề xuất phương án tối ưu hóa.',
  },
  {
    title: 'Kiểm toán bảo mật & chuẩn mã lỗi VAT',
    prompt: 'Rà soát hệ thống chuẩn mã lỗi VAT- của ứng dụng, đề xuất cơ chế tự phục hồi khi mất kết nối mạng và đảm bảo các thiết bị từ xa hoạt động ổn định.',
  },
  {
    title: 'Xây dựng kế hoạch triển khai tự động',
    prompt: 'Thiết kế kế hoạch tự động hóa các tác vụ máy chủ cho Tami AI với mô hình Helium, tính toán tài nguyên và đối sánh các rủi ro kỹ thuật.',
  },
  {
    title: 'Tối ưu hóa cuộc gọi & truyền thông đa phương tiện',
    prompt: 'Đề xuất giải pháp duy trì tốc độ truyền dẫn cuộc gọi cao nhất và độ sắc nét tối ưu trong điều kiện băng thông hạn chế.',
  },
];

export function HeliumTasksView({ currentUserId, onNavigateToChat }: HeliumTasksViewProps) {
  const [tasks, setTasks] = useState<HeliumServerTask[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedResult, setCopiedResult] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return tasks[0] || null;
    return tasks.find((t) => t.id === selectedTaskId) || tasks[0] || null;
  }, [tasks, selectedTaskId]);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (auth.currentUser) {
      try {
        const token = await auth.currentUser.getIdToken();
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
      } catch {
        // Fallback to uid header
      }
    }
    if (currentUserId) {
      headers['x-user-id'] = currentUserId;
    }
    return headers;
  }, [currentUserId]);

  const loadTasks = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/tasks', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok && Array.isArray(data.tasks)) {
        setTasks(data.tasks);
        if (!selectedTaskId && data.tasks.length > 0) {
          setSelectedTaskId(data.tasks[0].id);
        }
      }
    } catch {
      // Background network fallback
    }
  }, [getAuthHeaders, selectedTaskId]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  // Real-time polling when any task is active or running
  useEffect(() => {
    const hasActiveTask = tasks.some((t) => t.status === 'queued' || t.status === 'running');
    if (hasActiveTask) {
      pollingRef.current = setInterval(() => {
        void loadTasks();
      }, 1500);
    } else {
      if (pollingRef.current) clearInterval(pollingRef.current);
    }
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [tasks, loadTasks]);

  const handleCreateTask = async (customPrompt?: string) => {
    const textToSubmit = (customPrompt || promptInput).trim();
    if (!textToSubmit || submitting) return;

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/tasks', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: textToSubmit,
        }),
      });

      const data = await res.json();
      if (data.ok && data.task) {
        setTasks((prev) => [data.task, ...prev.filter((t) => t.id !== data.task.id)]);
        setSelectedTaskId(data.task.id);
        setPromptInput('');
        // Expand all steps by default for clarity
        setExpandedSteps((prev) => ({
          ...prev,
          [`${data.task.id}-step-1`]: true,
          [`${data.task.id}-step-2`]: true,
          [`${data.task.id}-step-3`]: true,
          [`${data.task.id}-step-4`]: true,
        }));
      }
    } catch (err) {
      console.error('Failed to submit Helium task:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTask = async (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const headers = await getAuthHeaders();
      await fetch(`/api/ai/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
        headers,
      });
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      if (selectedTaskId === taskId) {
        setSelectedTaskId(null);
      }
    } catch {
      // Ignore
    }
  };

  const handleCopyResult = async () => {
    if (!selectedTask?.result) return;
    try {
      await navigator.clipboard.writeText(selectedTask.result);
      setCopiedResult(true);
      setTimeout(() => setCopiedResult(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleDownloadResult = () => {
    if (!selectedTask?.result) return;
    const blob = new Blob([selectedTask.result], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tami-helium-task-${selectedTask.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleStepExpansion = (stepKey: string) => {
    setExpandedSteps((prev) => ({
      ...prev,
      [stepKey]: prev[stepKey] === undefined ? false : !prev[stepKey],
    }));
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0c0705] text-orange-50 overflow-y-auto overscroll-contain">
      <div className="max-w-4xl w-full mx-auto px-3 sm:px-6 py-4 space-y-6">
        {/* Banner Section */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-red-950/60 via-[#1e0f0a] to-amber-950/50 border border-orange-500/25 p-4 sm:p-5 shadow-2xl">
          <div className="absolute top-0 right-0 w-80 h-40 bg-gradient-to-bl from-orange-500/15 via-red-500/10 to-transparent blur-2xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/15 border border-orange-400/30 text-[11px] font-bold text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>MÔ HÌNH HELIUM (gemini-helium) · MẶC ĐỊNH MỌI TÀI KHOẢN</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
                <span>Nhiệm Vụ &amp; Tác Vụ Tự Động</span>
                <span className="text-xs px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold font-mono">
                  VAT-200 Active
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-orange-200/70 max-w-2xl leading-relaxed">
                Tác vụ chạy ngầm 100% trên máy chủ Tami. Bạn có thể rời trang, chuyển tác vụ hoặc đóng trình duyệt bất kỳ lúc nào — hệ thống vẫn tiếp tục suy luận và cập nhật trực tiếp chuỗi lập luận dọc.
              </p>
            </div>

            <div className="flex items-center gap-2 self-stretch sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRefreshing(true);
                  void loadTasks().finally(() => setRefreshing(false));
                }}
                disabled={refreshing}
                className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-orange-300/20 text-xs font-semibold text-orange-100 flex items-center gap-1.5 transition-colors"
                title="Làm mới trạng thái"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>
          </div>
        </div>

        {/* Task Input Composer */}
        <div className="rounded-3xl bg-[#140b08]/90 border border-orange-500/25 p-4 sm:p-5 space-y-3.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between">
            <label htmlFor="task-prompt-input" className="text-xs sm:text-sm font-bold text-orange-100 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Giao việc mới cho máy chủ Helium</span>
            </label>
            <span className="text-[11px] text-orange-300/60 font-mono">
              Server-Side Worker · gemini-helium
            </span>
          </div>

          <div className="relative">
            <textarea
              id="task-prompt-input"
              rows={3}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Nhập yêu cầu tác vụ cần máy chủ Helium phân tích, lập luận và xuất kết quả (ví dụ: Lập kế hoạch bảo mật, bóc tách giải pháp, tổng hợp báo cáo...)"
              className="w-full rounded-2xl bg-black/40 border border-orange-300/20 px-4 py-3 text-sm text-white placeholder:text-orange-200/40 focus:outline-none focus:border-orange-400/60 focus:ring-1 focus:ring-orange-400/50 resize-none transition-all leading-relaxed"
            />
          </div>

          {/* Quick Suggestion Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[11px] font-semibold text-orange-200/50 shrink-0">Gợi ý:</span>
            {QUICK_PROMPT_SUGGESTIONS.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setPromptInput(item.prompt);
                  void handleCreateTask(item.prompt);
                }}
                className="shrink-0 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-orange-500/15 border border-orange-300/15 hover:border-orange-400/35 text-[11px] font-medium text-orange-200/80 hover:text-white transition-all text-left"
              >
                {item.title}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2 text-[11px] text-orange-300/70">
              <Server className="w-3.5 h-3.5 text-amber-400" />
              <span>Tiến trình tự động duy trì kể cả khi ngoại tuyến</span>
            </div>

            <button
              type="button"
              disabled={submitting || !promptInput.trim()}
              onClick={() => void handleCreateTask()}
              className="h-10 px-5 rounded-xl bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 hover:brightness-110 active:scale-95 text-xs sm:text-sm font-bold text-white shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all disabled:opacity-40 disabled:pointer-events-none"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang khởi tạo...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-white" />
                  <span>Gửi việc lên máy chủ</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Active & Past Tasks Selector Bar */}
        {tasks.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold text-orange-200/70 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-orange-400" />
                <span>Danh sách tác vụ của bạn ({tasks.length})</span>
              </h2>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
              {tasks.map((task) => {
                const isSelected = selectedTask?.id === task.id;
                const isRunning = task.status === 'running' || task.status === 'queued';
                const isCompleted = task.status === 'completed';
                const isFailed = task.status === 'failed';

                return (
                  <div
                    key={task.id}
                    onClick={() => setSelectedTaskId(task.id)}
                    className={`shrink-0 min-w-[210px] max-w-[260px] p-2.5 rounded-2xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-gradient-to-r from-red-600/20 via-orange-500/20 to-amber-400/15 border-orange-400/50 shadow-lg shadow-orange-950/40'
                        : 'bg-[#140b08]/70 hover:bg-[#1a0f0a] border-orange-200/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isRunning && (
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
                        )}
                        {isCompleted && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                        {isFailed && (
                          <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        )}
                        <span className="text-[10px] font-mono uppercase text-orange-300/80 truncate">
                          {task.vatCode || 'VAT-200'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => void handleDeleteTask(task.id, e)}
                        className="text-orange-200/40 hover:text-red-400 p-0.5 rounded transition-colors"
                        title="Xóa tác vụ này"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    <p className="text-xs font-semibold text-white truncate mb-1">
                      {task.title || 'Tác vụ Helium'}
                    </p>

                    <div className="flex items-center justify-between text-[10px] text-orange-200/60">
                      <span>
                        {isRunning ? `Đang chạy (${task.progress}%)` : isCompleted ? 'Hoàn tất' : 'Thất bại'}
                      </span>
                      {task.durationMs && (
                        <span>{(task.durationMs / 1000).toFixed(1)}s</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Task Details: STRICT VERTICAL TIMELINE (HÌNH TRÒN XONG ĐƯỜNG THẲNG DẠNG DỌC) */}
        {selectedTask ? (
          <div className="rounded-3xl bg-[#140b08]/95 border border-orange-500/25 p-4 sm:p-6 space-y-6 shadow-2xl">
            {/* Header of selected task */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-orange-200/10">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-orange-500/15 border border-orange-400/30 text-[10px] font-bold text-amber-300 uppercase">
                    Mô hình: {selectedTask.model}
                  </span>
                  <span className="text-xs font-mono text-orange-300/70">
                    ID: {selectedTask.id}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {selectedTask.title}
                </h3>
                <p className="text-xs text-orange-200/70 line-clamp-2">
                  {selectedTask.prompt}
                </p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                    selectedTask.status === 'completed'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : selectedTask.status === 'failed'
                        ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                  }`}
                >
                  {selectedTask.status === 'completed' && <Check className="w-3.5 h-3.5" />}
                  {selectedTask.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {selectedTask.status === 'failed' && <AlertCircle className="w-3.5 h-3.5" />}
                  <span>
                    {selectedTask.status === 'completed'
                      ? 'Hoàn thành'
                      : selectedTask.status === 'running'
                        ? `Đang xử lý ${selectedTask.progress}%`
                        : selectedTask.status === 'queued'
                          ? 'Đang xếp hàng'
                          : 'Gặp sự cố'}
                  </span>
                </span>
              </div>
            </div>

            {/* STRICT VERTICAL TIMELINE LAYOUT
                "theo một cấu trúc là hình tròn xong đường thẳng, hình tròn xong đường thẳng, hình tròn xong đường thẳng theo dạng dọc á nha, không phải dạng ngang nha."
            */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-orange-300/80 flex items-center gap-2">
                  <Brain className="w-4 h-4 text-amber-400" />
                  <span>Chuỗi lập luận và tiến trình xử lý dọc</span>
                </h4>
                <span className="text-[11px] text-orange-200/50">
                  Cấu trúc: Hình tròn → Đường thẳng dọc
                </span>
              </div>

              <div className="relative pl-2 sm:pl-4 py-2">
                {selectedTask.steps.map((step, idx) => {
                  const isLast = idx === selectedTask.steps.length - 1;
                  const isThinking = step.status === 'thinking';
                  const isCompleted = step.status === 'completed';
                  const isFailed = step.status === 'failed';
                  const isPending = step.status === 'pending';
                  const stepKey = `${selectedTask.id}-${step.id}`;
                  const isExpanded = expandedSteps[stepKey] ?? true;

                  return (
                    <div key={step.id} className="relative flex items-start gap-4 sm:gap-5">
                      {/* Left: Circle (Hình tròn) & Straight Vertical Line (Đường thẳng) */}
                      <div className="flex flex-col items-center shrink-0">
                        {/* HÌNH TRÒN */}
                        <div
                          className={`relative z-10 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all ${
                            isCompleted
                              ? 'bg-gradient-to-br from-emerald-600 to-emerald-500 text-white shadow-lg shadow-emerald-950/60 ring-4 ring-emerald-500/20'
                              : isThinking
                                ? 'bg-gradient-to-br from-red-600 via-orange-500 to-amber-500 text-white shadow-lg shadow-orange-950/60 ring-4 ring-orange-500/30 animate-pulse'
                                : isFailed
                                  ? 'bg-red-600 text-white shadow-lg shadow-red-950/60 ring-4 ring-red-500/20'
                                  : 'bg-white/[0.08] text-orange-200/50 border border-orange-200/20'
                          }`}
                        >
                          {isCompleted && <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />}
                          {isThinking && <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />}
                          {isFailed && <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />}
                          {isPending && (
                            <span className="text-xs sm:text-sm font-bold">{step.stepNumber}</span>
                          )}
                        </div>

                        {/* ĐƯỜNG THẲNG DỌC (Connecting vertical line to next node) */}
                        {!isLast && (
                          <div
                            className={`w-1 min-h-[52px] my-1 rounded-full transition-colors ${
                              isCompleted
                                ? 'bg-gradient-to-b from-emerald-500 via-orange-500 to-amber-400'
                                : isThinking
                                  ? 'bg-gradient-to-b from-orange-500 via-orange-400/40 to-white/10'
                                  : 'bg-white/10'
                            }`}
                          />
                        )}
                      </div>

                      {/* Right: Step Content & Reasoning details */}
                      <div className="flex-1 pb-6 min-w-0">
                        <div
                          onClick={() => toggleStepExpansion(stepKey)}
                          className="cursor-pointer group flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-orange-200/10 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90 font-mono">
                                Bước {step.stepNumber}
                              </span>
                              {step.durationMs !== undefined && (
                                <span className="text-[10px] font-mono text-orange-200/50">
                                  ({(step.durationMs / 1000).toFixed(2)}s)
                                </span>
                              )}
                            </div>
                            <h5 className="text-xs sm:text-sm font-bold text-white group-hover:text-amber-200 transition-colors truncate">
                              {step.title}
                            </h5>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                isCompleted
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : isThinking
                                    ? 'bg-orange-500/20 text-amber-300 animate-pulse'
                                    : isFailed
                                      ? 'bg-red-500/20 text-red-300'
                                      : 'bg-white/[0.06] text-orange-200/50'
                              }`}
                            >
                              {isCompleted
                                ? 'Hoàn tất'
                                : isThinking
                                  ? 'Đang lập luận...'
                                  : isFailed
                                    ? 'Lỗi'
                                    : 'Chờ duyệt'}
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-orange-200/50 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </div>

                        {/* Reasoning callout box */}
                        {isExpanded && (
                          <div className="mt-2.5 p-3 sm:p-3.5 rounded-2xl bg-black/40 border border-orange-300/15 text-xs text-orange-100/90 leading-relaxed space-y-1.5 backdrop-blur-sm">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300/90">
                              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                              <span>Lập luận như thế nào:</span>
                            </div>
                            <p className="whitespace-pre-line text-xs sm:text-sm font-normal text-orange-100/85">
                              {step.reasoning}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Deliverable / Output Section */}
            {selectedTask.result && (
              <div className="space-y-3 pt-2 border-t border-orange-200/10">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Kết quả tác vụ hoàn chỉnh (Mô hình Helium)</span>
                  </h4>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyResult}
                      className="h-8 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-orange-300/20 text-xs font-semibold text-orange-100 flex items-center gap-1.5 transition-colors"
                    >
                      {copiedResult ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadResult}
                      className="h-8 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-orange-300/20 text-xs font-semibold text-orange-100 flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Tải .md</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-3xl bg-black/50 border border-orange-300/20 text-sm text-orange-100/90 leading-relaxed overflow-x-auto whitespace-pre-wrap font-sans">
                  {selectedTask.result}
                </div>

                {/* Server Execution Metrics Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-1 text-[11px] text-orange-300/60 font-mono">
                  <span>Engine: Server-Side Worker</span>
                  <span>Mô hình: gemini-helium</span>
                  <span>Mã phản hồi: {selectedTask.vatCode || 'VAT-200'}</span>
                  {selectedTask.durationMs && (
                    <span>Thời gian hoàn tất: {(selectedTask.durationMs / 1000).toFixed(2)}s</span>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-12 rounded-3xl bg-[#140b08]/50 border border-orange-200/10 p-6 space-y-3">
            <div className="w-12 h-12 rounded-2xl mx-auto bg-gradient-to-br from-red-600/30 to-amber-500/20 text-amber-300 flex items-center justify-center">
              <Zap className="w-6 h-6" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              Chưa có tác vụ nào đang chạy
            </h3>
            <p className="text-xs text-orange-200/60 max-w-md mx-auto">
              Hãy nhập yêu cầu ở ô trên để giao việc cho máy chủ Helium. Tác vụ sẽ tự động lập luận và hiển thị tiến trình dọc.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
