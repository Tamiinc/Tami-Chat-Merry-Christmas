import type {
  EnabledPluginsMap,
  PendingPluginAction,
} from './registry';
import { getCachedGoogleWorkspaceToken } from './googleWorkspaceAuth';

export interface PluginChatAttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
  textPreview?: string;
}

export async function sendPluginChatTurn(params: {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  enabledPlugins: EnabledPluginsMap;
  attachments?: PluginChatAttachmentMeta[];
  signal?: AbortSignal;
}): Promise<
  | {
      ok: true;
      text: string;
      pendingActions: PendingPluginAction[];
    }
  | { ok: false; error: string }
> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const googleToken = getCachedGoogleWorkspaceToken();
  if (googleToken) {
    headers['x-google-workspace-token'] = googleToken;
  }

  try {
    const res = await fetch('/api/ai/plugin-chat', {
      method: 'POST',
      credentials: 'include',
      headers,
      signal: params.signal,
      body: JSON.stringify({
        prompt: params.prompt,
        history: params.history,
        enabledPlugins: params.enabledPlugins,
        attachments: params.attachments || [],
        clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          data?.error ||
          data?.message ||
          'Không thể kết nối Tami AI lúc này. Vui lòng thử lại sau.',
      };
    }

    return {
      ok: true,
      text: String(data.text || ''),
      pendingActions: Array.isArray(data.pendingActions) ? data.pendingActions : [],
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, error: 'Đã dừng phản hồi.' };
    }
    return {
      ok: false,
      error: 'Không thể kết nối máy chủ Tami AI. Vui lòng kiểm tra mạng và thử lại.',
    };
  }
}
