export type DynamicIslandMode = 'check' | 'face';

export type LiquidNotificationKind =
  | 'msg'
  | 'messenger'
  | 'chat'
  | 'call'
  | 'mail'
  | 'post'
  | 'cal'
  | 'bell';

export interface DynamicIslandEventDetail {
  mode?: DynamicIslandMode;
  kind?: LiquidNotificationKind;
  title?: string;
  label: string;
  autoHideMs?: number;
  actionLabel?: string;
  secondaryLabel?: string;
  postId?: string;
  conversationId?: string;
  iconUrl?: string;
  iconFallbackUrl?: string;
  openOnTap?: boolean;
  onAction?: () => void;
}

export interface LiquidNotificationPayload {
  kind?: LiquidNotificationKind;
  title?: string;
  message: string;
  autoHideMs?: number;
  actionLabel?: string;
  secondaryLabel?: string;
  postId?: string;
  conversationId?: string;
  iconUrl?: string;
  iconFallbackUrl?: string;
  openOnTap?: boolean;
  onAction?: () => void;
}

export const DYNAMIC_ISLAND_EVENT = 'tami:dynamic-island';
export const DYNAMIC_ISLAND_ASSIST_EVENT = 'tami:dynamic-island-assist';

export function showDynamicIsland(
  mode: DynamicIslandMode,
  label: string,
  autoHideMs = 4000
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<DynamicIslandEventDetail>(DYNAMIC_ISLAND_EVENT, {
      detail: { mode, kind: 'bell', label, autoHideMs },
    })
  );
}

export function showLiquidNotification(payload: LiquidNotificationPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<DynamicIslandEventDetail>(DYNAMIC_ISLAND_EVENT, {
      detail: {
        kind: payload.kind ?? 'bell',
        title: payload.title,
        label: payload.message,
        autoHideMs: payload.autoHideMs ?? 4000,
        actionLabel: payload.actionLabel,
        secondaryLabel: payload.secondaryLabel,
        postId: payload.postId,
        conversationId: payload.conversationId,
        iconUrl: payload.iconUrl,
        iconFallbackUrl: payload.iconFallbackUrl,
        openOnTap: payload.openOnTap,
        onAction: payload.onAction,
      },
    })
  );
}

export function triggerDynamicIslandAssist(message?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ message?: string }>(DYNAMIC_ISLAND_ASSIST_EVENT, {
      detail: { message },
    })
  );
}
