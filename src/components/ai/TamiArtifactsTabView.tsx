import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  TamiAiConversation,
  TamiAiConversationMessage,
} from '@/src/lib/ai/tamiAiClient';
import type { HeliumServerTask } from './HeliumTasksView';

export type ArtifactCategoryFilter = 'all' | 'home' | 'logo' | 'landing';

interface ExtractedArtifact {
  id: string;
  title: string;
  kind: 'image' | 'html' | 'svg' | 'code';
  category: Exclude<ArtifactCategoryFilter, 'all'> | 'code';
  language?: string;
  content: string; // URL for image, source text for code/html/svg
  createdAtMs: number;
}

function classifyArtifact(title: string, lang: string, isImage: boolean): ExtractedArtifact['category'] {
  const hay = `${title} ${lang}`.toLowerCase();
  if (hay.includes('logo') || hay.includes('biểu tượng') || lang === 'svg') return 'logo';
  if (hay.includes('giới thiệu') || hay.includes('landing') || hay.includes('portfolio')) {
    return 'landing';
  }
  if (
    hay.includes('màn hình chính') ||
    hay.includes('home') ||
    hay.includes('dashboard') ||
    lang === 'html' ||
    lang === 'tsx' ||
    lang === 'jsx'
  ) {
    return 'home';
  }
  return isImage ? 'logo' : 'home';
}

function extractArtifactsFromSources(
  messages: TamiAiConversationMessage[],
  conversations: TamiAiConversation[],
  tasks: HeliumServerTask[]
): ExtractedArtifact[] {
  const list: ExtractedArtifact[] = [];
  const seen = new Set<string>();

  const scanText = (idPrefix: string, titleHint: string, text: string, createdAtMs: number) => {
    const codeRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = codeRegex.exec(text)) !== null) {
      const lang = (match[1] || 'txt').toLowerCase();
      const code = (match[2] || '').trim();
      if (code.length < 24) continue;
      const key = `${lang}:${code.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const isSvg = lang === 'svg' || (code.startsWith('<svg') && code.includes('</svg>'));
      const isHtml = lang === 'html' || code.includes('<!doctype html') || code.includes('<html');
      list.push({
        id: `${idPrefix}_c_${idx++}`,
        title: titleHint || `Artifact ${lang.toUpperCase()}`,
        kind: isSvg ? 'svg' : isHtml ? 'html' : 'code',
        category: classifyArtifact(titleHint, lang, false),
        language: lang,
        content: code,
        createdAtMs,
      });
    }
  };

  // Current active messages + saved conversations
  const allMessages: Array<{ msg: TamiAiConversationMessage; convTitle: string }> = [
    ...messages.map((msg) => ({ msg, convTitle: 'Phiên hiện tại' })),
    ...conversations.flatMap((c) =>
      (c.messages || []).map((msg) => ({ msg, convTitle: c.title }))
    ),
  ];

  for (const { msg, convTitle } of allMessages) {
    if (msg.role !== 'assistant') continue;
    if (msg.imageUrl && !seen.has(msg.imageUrl)) {
      seen.add(msg.imageUrl);
      list.push({
        id: `img_${msg.id}`,
        title: convTitle || 'Hình ảnh Tami AI',
        kind: 'image',
        category: classifyArtifact(convTitle, 'image', true),
        content: msg.imageUrl,
        createdAtMs: msg.createdAtMs || Date.now(),
      });
    }
    if (msg.text) {
      scanText(msg.id, convTitle, msg.text, msg.createdAtMs || Date.now());
    }
  }

  for (const task of tasks) {
    if (task.status === 'completed' && task.result) {
      scanText(task.id, task.title, task.result, task.createdAtMs);
    }
  }

  return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

interface TamiArtifactsTabViewProps {
  messages: TamiAiConversationMessage[];
  conversations: TamiAiConversation[];
  tasks: HeliumServerTask[];
  filterSignal: { category: ArtifactCategoryFilter; seq: number } | null;
  onCreateArtifactPrompt: (kind: 'home' | 'logo' | 'landing') => void;
}

export function TamiArtifactsTabView({
  messages,
  conversations,
  tasks,
  filterSignal,
  onCreateArtifactPrompt,
}: TamiArtifactsTabViewProps) {
  const [filter, setFilter] = useState<ArtifactCategoryFilter>('all');
  const [previewItem, setPreviewItem] = useState<ExtractedArtifact | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (filterSignal) {
      setFilter(filterSignal.category);
    }
  }, [filterSignal]);

  const artifacts = useMemo(
    () => extractArtifactsFromSources(messages, conversations, tasks),
    [messages, conversations, tasks]
  );

  const visibleArtifacts = useMemo(() => {
    if (filter === 'all') return artifacts;
    return artifacts.filter((a) => a.category === filter);
  }, [artifacts, filter]);

  const handleCopy = async (item: ExtractedArtifact) => {
    try {
      await navigator.clipboard.writeText(item.content);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1200);
    } catch {
      // ignore
    }
  };

  const handleDownload = (item: ExtractedArtifact) => {
    const a = document.createElement('a');
    if (item.kind === 'image') {
      a.href = item.content;
      a.download = `tami-artifact-${item.id}.png`;
    } else {
      const ext = item.kind === 'html' ? 'html' : item.kind === 'svg' ? 'svg' : item.language || 'txt';
      const blob = new Blob([item.content], { type: 'text/plain;charset=utf-8' });
      a.href = URL.createObjectURL(blob);
      a.download = `tami-artifact-${item.id}.${ext}`;
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const filterLabels: Array<{ id: ArtifactCategoryFilter; label: string }> = [
    { id: 'all', label: 'Tất cả' },
    { id: 'home', label: 'Màn hình chính' },
    { id: 'logo', label: 'Logo' },
    { id: 'landing', label: 'Trang giới thiệu' },
  ];

  return (
    <div className="max-w-3xl mx-auto py-4 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight">Artifacts</h1>
          <p className="text-xs text-orange-200/60">
            Xem trước trực tiếp giao diện HTML, logo ảnh AI và mã nguồn đã tạo.
          </p>
        </div>
      </div>

      {/* Category Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {filterLabels.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905]'
                  : 'bg-white/[0.06] hover:bg-white/[0.11] text-orange-100/80'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Quick Create Starters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onCreateArtifactPrompt('home')}
          className="p-3.5 rounded-2xl bg-[#160e0a] hover:bg-[#1f130e] border border-orange-200/12 hover:border-orange-400/35 text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-amber-300 flex items-center justify-center shrink-0">
            <LayoutTemplate className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">Màn hình chính</p>
            <p className="text-[11px] text-orange-200/55 truncate">Tạo UI tương tác</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onCreateArtifactPrompt('logo')}
          className="p-3.5 rounded-2xl bg-[#160e0a] hover:bg-[#1f130e] border border-orange-200/12 hover:border-orange-400/35 text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-amber-300 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">Logo</p>
            <p className="text-[11px] text-orange-200/55 truncate">Thiết kế biểu tượng</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onCreateArtifactPrompt('landing')}
          className="p-3.5 rounded-2xl bg-[#160e0a] hover:bg-[#1f130e] border border-orange-200/12 hover:border-orange-400/35 text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-amber-300 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">Trang giới thiệu</p>
            <p className="text-[11px] text-orange-200/55 truncate">Landing page HTML</p>
          </div>
        </button>
      </div>

      {/* Artifacts Grid */}
      {visibleArtifacts.length === 0 ? (
        <div className="p-7 rounded-[28px] bg-[#160e0a]/90 border border-orange-200/12 text-center space-y-2">
          <Layers className="w-8 h-8 text-amber-300/65 mx-auto" />
          <p className="text-sm font-bold text-white">Chưa có Artifact nào ở mục này</p>
          <p className="text-xs text-orange-200/55 max-w-sm mx-auto leading-relaxed">
            Chọn một mẫu tạo nhanh ở trên hoặc yêu cầu Tami tạo ảnh, giao diện HTML hay đoạn mã trong Chat / Code để lưu tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleArtifacts.map((item) => (
            <div
              key={item.id}
              className="rounded-[22px] bg-[#160e0a] border border-orange-200/12 overflow-hidden flex flex-col"
            >
              {item.kind === 'image' ? (
                <div className="relative aspect-[16/10] bg-black/40 overflow-hidden">
                  <img
                    src={item.content}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="p-3 bg-[#100b08] border-b border-white/[0.06] h-28 overflow-hidden">
                  <pre className="text-[11px] font-mono text-orange-100/75 whitespace-pre-wrap break-all leading-snug">
                    {item.content.slice(0, 320)}
                  </pre>
                </div>
              )}

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2">
                  {item.kind === 'image' ? (
                    <ImageIcon className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <Code2 className="w-4 h-4 text-amber-300 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{item.title}</p>
                    <p className="text-[10.5px] text-orange-200/50 uppercase">
                      {item.kind === 'image' ? 'Hình ảnh AI' : item.language || item.kind}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    aria-label="Xem trước"
                    className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-orange-100 flex items-center justify-center cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {item.kind !== 'image' && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(item)}
                      aria-label="Sao chép"
                      className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-orange-100 flex items-center justify-center cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-amber-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    aria-label="Tải xuống"
                    className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-orange-100 flex items-center justify-center cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sandboxed Live Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[88vh] rounded-[28px] bg-[#160e0a] border border-orange-300/25 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{previewItem.title}</p>
                <p className="text-[11px] text-orange-200/55 uppercase">
                  {previewItem.kind === 'image' ? 'Hình ảnh AI' : previewItem.language || previewItem.kind}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Đóng xem trước"
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto p-4 bg-[#0d0806]">
              {previewItem.kind === 'image' ? (
                <img
                  src={previewItem.content}
                  alt={previewItem.title}
                  className="max-h-[65vh] mx-auto rounded-2xl object-contain"
                />
              ) : previewItem.kind === 'html' || previewItem.kind === 'svg' ? (
                <iframe
                  title={previewItem.title}
                  sandbox=""
                  srcDoc={
                    previewItem.kind === 'svg'
                      ? `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#111">${previewItem.content}</body></html>`
                      : previewItem.content
                  }
                  className="w-full h-[60vh] rounded-2xl bg-white border border-white/10"
                />
              ) : (
                <pre className="text-xs font-mono text-orange-50 whitespace-pre-wrap break-words leading-relaxed">
                  {previewItem.content}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
