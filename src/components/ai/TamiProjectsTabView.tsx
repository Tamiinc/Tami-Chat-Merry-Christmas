import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  FolderKanban,
  MessageSquarePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { TamiAiConversation } from '@/src/lib/ai/tamiAiClient';

export interface TamiAiProject {
  id: string;
  name: string;
  description: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const storageKeyForUser = (uid: string) => `tami_ai_projects_v1_${uid || 'guest'}`;

function loadProjects(uid: string): TamiAiProject[] {
  try {
    const raw = window.localStorage.getItem(storageKeyForUser(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveProjects(uid: string, list: TamiAiProject[]): void {
  try {
    window.localStorage.setItem(storageKeyForUser(uid), JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

interface TamiProjectsTabViewProps {
  uid: string;
  conversations: TamiAiConversation[];
  schedules: Array<{
    id: string;
    title: string;
    dueAtIso?: string;
    notes?: string;
    status: 'pending' | 'completed';
    createdAtMs: number;
  }>;
  createSignal: number;
  onOpenConversation: (conv: TamiAiConversation) => void;
  onStartProjectChat: (project: TamiAiProject) => void;
}

export function TamiProjectsTabView({
  uid,
  conversations,
  schedules,
  createSignal,
  onOpenConversation,
  onStartProjectChat,
}: TamiProjectsTabViewProps) {
  const [projects, setProjects] = useState<TamiAiProject[]>(() => loadProjects(uid));
  const [creating, setCreating] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');

  useEffect(() => {
    setProjects(loadProjects(uid));
  }, [uid]);

  useEffect(() => {
    if (createSignal > 0) {
      setCreating(true);
    }
  }, [createSignal]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = nameInput.trim();
    if (!name) return;
    const now = Date.now();
    const newProj: TamiAiProject = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      description: descInput.trim(),
      createdAtMs: now,
      updatedAtMs: now,
    };
    const next = [newProj, ...projects];
    setProjects(next);
    saveProjects(uid, next);
    setNameInput('');
    setDescInput('');
    setCreating(false);
  };

  const handleDelete = (id: string) => {
    const next = projects.filter((p) => p.id !== id);
    setProjects(next);
    saveProjects(uid, next);
  };

  return (
    <div className="max-w-3xl mx-auto py-4 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-white tracking-tight">Projects</h1>
          <p className="text-xs text-orange-200/60">
            Nhóm tài liệu, mục tiêu và các đoạn chat theo từng dự án riêng.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="min-h-[42px] px-4 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905] text-xs font-bold inline-flex items-center gap-1.5 shadow-lg shadow-orange-950/40 shrink-0 whitespace-nowrap cursor-pointer hover:brightness-105 transition-all"
        >
          {creating ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{creating ? 'Đóng' : 'Dự án mới'}</span>
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-[24px] bg-[#1a110c] border border-orange-400/30 space-y-3 shadow-xl"
        >
          <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
            Tạo dự án mới
          </p>
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Tên dự án (ví dụ: Website bán hàng, Chiến dịch Tết...)"
            autoFocus
            className="w-full h-11 px-3.5 rounded-2xl bg-white/[0.06] border border-orange-200/15 text-sm text-white placeholder:text-orange-200/35 focus:outline-none focus:border-orange-400/60"
          />
          <textarea
            rows={2}
            value={descInput}
            onChange={(e) => setDescInput(e.target.value)}
            placeholder="Mô tả bối cảnh hoặc chỉ dẫn riêng cho AI trong dự án này (không bắt buộc)..."
            className="w-full p-3.5 rounded-2xl bg-white/[0.06] border border-orange-200/15 text-sm text-white placeholder:text-orange-200/35 focus:outline-none focus:border-orange-400/60 resize-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="min-h-[40px] px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-orange-100 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!nameInput.trim()}
              className="min-h-[40px] px-5 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905] text-xs font-bold disabled:opacity-45 cursor-pointer"
            >
              Lưu dự án
            </button>
          </div>
        </form>
      )}

      {/* User Projects */}
      {projects.length === 0 ? (
        <div className="p-7 rounded-[28px] bg-[#160e0a]/90 border border-orange-200/12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-400/25 text-amber-300 flex items-center justify-center mx-auto">
            <FolderKanban className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-white">Chưa có dự án nào</p>
            <p className="text-xs text-orange-200/55 max-w-sm mx-auto leading-relaxed">
              Tạo dự án để lưu bối cảnh làm việc cố định, giúp Tami hiểu đúng mục tiêu mỗi khi bạn mở chat mới.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="min-h-[42px] px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-orange-300/25 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo dự án đầu tiên</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {projects.map((proj) => (
            <div
              key={proj.id}
              className="p-4 rounded-[22px] bg-[#160e0a] border border-orange-200/12 hover:border-orange-400/35 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderKanban className="w-4 h-4 text-amber-300 shrink-0" />
                    <h2 className="text-sm font-bold text-white truncate">{proj.name}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(proj.id)}
                    aria-label={`Xóa dự án ${proj.name}`}
                    className="w-8 h-8 rounded-full hover:bg-red-500/20 text-orange-200/45 hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-orange-200/60 line-clamp-2 leading-relaxed">
                  {proj.description || 'Chưa có mô tả chi tiết cho dự án này.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartProjectChat(proj)}
                className="min-h-[40px] w-full px-3.5 rounded-xl bg-white/[0.06] hover:bg-orange-500/20 border border-orange-200/12 hover:border-orange-400/40 text-xs font-semibold text-amber-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Mở chat cho dự án</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Scheduled Reminders */}
      {schedules.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2 px-1">
            <Calendar className="w-4 h-4 text-amber-300" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-orange-200/65">
              Theo lịch ({schedules.length})
            </h2>
          </div>
          <div className="space-y-2">
            {schedules.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-2xl bg-[#160e0a] border border-orange-200/10 flex items-start gap-3"
              >
                {item.status === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                  {item.dueAtIso && (
                    <p className="text-[11px] text-orange-200/50 mt-0.5">
                      {new Date(item.dueAtIso).toLocaleString('vi-VN')}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Conversations linked */}
      {conversations.length > 0 && (
        <div className="space-y-2 pt-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-orange-200/65 px-1">
            Cuộc trò chuyện gần đây
          </h2>
          <div className="space-y-1.5">
            {conversations.slice(0, 4).map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onOpenConversation(conv)}
                className="w-full p-3 rounded-2xl bg-[#160e0a] hover:bg-[#1f130e] border border-orange-200/10 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{conv.title}</p>
                  <p className="text-[11px] text-orange-200/50 truncate mt-0.5">
                    {conv.previewText}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
