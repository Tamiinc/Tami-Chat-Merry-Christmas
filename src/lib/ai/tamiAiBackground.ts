import { TAMI_AI_LOGO_FALLBACK, TAMI_AI_LOGO_URL } from '@/src/lib/ai/aiPreferences';
import type { TamiAiConversationMessage } from '@/src/lib/ai/tamiAiClient';
import type { TamiAiSelectableModeId } from '@/lib/shared/tamiAiConfig';
import { showLiquidNotification } from '@/src/lib/ui/dynamicIsland';

export const TAMI_AI_DONE_MESSAGE =
  'Tami AI đã trả lời xong, bấm vào đây để về cuộc trò chuyện';

export const TAMI_AI_OPEN_CONV_EVENT = 'tami:ai-open-conversation';

export interface TamiAiBgTask {
  convId: string;
  mode: TamiAiSelectableModeId;
  messages: TamiAiConversationMessage[];
  status: 'streaming' | 'done' | 'error';
  streamingStatusLabel: string | null;
  updatedAtMs: number;
  controller: AbortController;
}

const tasks = new Map<string, TamiAiBgTask>();
const listeners = new Set<(convId: string, task: TamiAiBgTask) => void>();

let pendingOpenConvId: string | null = null;
let mountedAiViewConvId: string | null = null;
let isAiViewMounted = false;

export function setAiViewPresence(mounted: boolean, convId: string | null): void {
  isAiViewMounted = mounted;
  mountedAiViewConvId = mounted ? convId : null;
}

export function isUserViewingAiConversation(convId: string): boolean {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return false;
  }
  return isAiViewMounted && mountedAiViewConvId === convId;
}

export function setBgAiTask(task: TamiAiBgTask): void {
  tasks.set(task.convId, task);
  listeners.forEach((cb) => cb(task.convId, task));
}

export function updateBgAiTask(
  convId: string,
  updater: (prev: TamiAiBgTask) => TamiAiBgTask
): void {
  const prev = tasks.get(convId);
  if (!prev) return;
  const next = updater(prev);
  tasks.set(convId, next);
  listeners.forEach((cb) => cb(convId, next));
}

export function getBgAiTask(convId: string): TamiAiBgTask | null {
  return tasks.get(convId) || null;
}

export function getLatestActiveBgAiTask(): TamiAiBgTask | null {
  let latest: TamiAiBgTask | null = null;
  tasks.forEach((t) => {
    if (t.status === 'streaming' && (!latest || t.updatedAtMs > latest.updatedAtMs)) {
      latest = t;
    }
  });
  return latest;
}

export function removeBgAiTask(convId: string): void {
  tasks.delete(convId);
}

export function subscribeBgAiTask(
  cb: (convId: string, task: TamiAiBgTask) => void
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function requestOpenAiConversation(convId: string): void {
  pendingOpenConvId = convId;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ convId: string }>(TAMI_AI_OPEN_CONV_EVENT, {
        detail: { convId },
      })
    );
  }
}

export function consumePendingOpenAiConversation(): string | null {
  const val = pendingOpenConvId;
  pendingOpenConvId = null;
  return val;
}

export function notifyTamiAiFinished(params: {
  source: 'chat' | 'hey-tami';
  convId?: string;
  onReturn: () => void;
}): void {
  const { source, convId, onReturn } = params;

  // Always show Liquid Glass notification banner inside the app
  showLiquidNotification({
    kind: 'bell',
    title: 'Tami AI',
    message: TAMI_AI_DONE_MESSAGE,
    iconUrl: TAMI_AI_LOGO_URL,
    iconFallbackUrl: TAMI_AI_LOGO_FALLBACK,
    openOnTap: true,
    actionLabel: 'Xem ngay',
    autoHideMs: 7000,
    onAction: onReturn,
  });

  // Also trigger system browser notification when browser tab is hidden and permission granted
  if (
    typeof document !== 'undefined' &&
    document.visibilityState === 'hidden' &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      const n = new Notification('Tami AI', {
        body: TAMI_AI_DONE_MESSAGE,
        icon: TAMI_AI_LOGO_URL,
        tag: `tami-ai-done-${source}-${convId || 'latest'}`,
      });
      n.onclick = () => {
        try {
          window.focus();
        } catch {
          // Ignore focus restrictions
        }
        onReturn();
        n.close();
      };
    } catch {
      // Ignore platform notification restriction
    }
  }
}
