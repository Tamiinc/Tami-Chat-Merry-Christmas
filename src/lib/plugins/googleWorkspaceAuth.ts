import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import workspaceFirebaseConfig from '@/firebase-applet-config.json';

/**
 * Least-privilege Google Workspace OAuth scopes provisioned for Tami AI plugins.
 * Kept strictly minimal: drive.file (only app-created/uploaded files) + calendar.events.
 */
export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

const WORKSPACE_APP_NAME = 'tami-workspace-oauth';

function getWorkspaceApp(): FirebaseApp {
  const existing = getApps().find((app) => app.name === WORKSPACE_APP_NAME);
  if (existing) return existing;
  return initializeApp(workspaceFirebaseConfig, WORKSPACE_APP_NAME);
}

const workspaceApp = getWorkspaceApp();
export const workspaceAuth: Auth = getAuth(workspaceApp);

// In-memory ONLY OAuth access token cache. NEVER stored in localStorage or sessionStorage.
let cachedWorkspaceToken: string | null = null;
let cachedWorkspaceEmail: string | null = null;
let cachedWorkspaceName: string | null = null;

type WorkspaceAuthListener = () => void;
const listeners = new Set<WorkspaceAuthListener>();

function notifyWorkspaceListeners() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

onAuthStateChanged(workspaceAuth, (user) => {
  if (!user) {
    cachedWorkspaceToken = null;
    cachedWorkspaceEmail = null;
    cachedWorkspaceName = null;
  } else {
    cachedWorkspaceEmail = user.email || cachedWorkspaceEmail;
    cachedWorkspaceName = user.displayName || cachedWorkspaceName;
  }
  notifyWorkspaceListeners();
});

export interface GoogleWorkspaceAuthState {
  connected: boolean;
  email: string | null;
  displayName: string | null;
  hasAccessToken: boolean;
}

export function getGoogleWorkspaceAuthState(): GoogleWorkspaceAuthState {
  const user = workspaceAuth.currentUser;
  const email = user?.email || cachedWorkspaceEmail;
  const displayName = user?.displayName || cachedWorkspaceName;
  return {
    connected: Boolean(cachedWorkspaceToken),
    email,
    displayName,
    hasAccessToken: Boolean(cachedWorkspaceToken),
  };
}

export function getCachedGoogleWorkspaceToken(): string | null {
  return cachedWorkspaceToken;
}

export function clearCachedGoogleWorkspaceToken(): void {
  cachedWorkspaceToken = null;
  notifyWorkspaceListeners();
}

export function subscribeGoogleWorkspaceAuth(listener: WorkspaceAuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function mapGoogleApiError(status: number, rawMessage?: string): string {
  const msg = (rawMessage || '').toLowerCase();
  if (status === 401 || msg.includes('invalid authentication credentials')) {
    clearCachedGoogleWorkspaceToken();
    return 'Phiên đăng nhập Google đã hết hạn. Vui lòng kết nối lại tài khoản Google để tiếp tục.';
  }
  if (status === 403) {
    if (msg.includes('quota') || msg.includes('rate limit') || msg.includes('exceeded')) {
      return 'Google API đã chạm giới hạn lượt truy cập tạm thời. Vui lòng thử lại sau ít phút.';
    }
    return 'Tài khoản Google chưa cấp đủ quyền cần thiết (Drive/Calendar). Vui lòng kết nối lại và tích chọn đầy đủ quyền.';
  }
  if (status === 404) {
    return 'Không tìm thấy tệp hoặc sự kiện trên Google. Có thể mục này đã bị xóa hoặc bạn không có quyền xem.';
  }
  if (status === 429) {
    return 'Bạn đang gửi quá nhiều yêu cầu tới Google cùng lúc. Vui lòng đợi một chút rồi thử lại.';
  }
  if (status >= 500) {
    return 'Dịch vụ Google đang tạm gián đoạn. Vui lòng thử lại sau giây lát.';
  }
  return rawMessage
    ? `Không thể hoàn tất thao tác Google: ${rawMessage}`
    : 'Không thể kết nối dịch vụ Google lúc này.';
}

export async function connectGoogleWorkspace(): Promise<
  | { ok: true; accessToken: string; email: string | null }
  | { ok: false; error: string }
> {
  try {
    const provider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({
      prompt: 'consent select_account',
      include_granted_scopes: 'true',
    });

    const result = await signInWithPopup(workspaceAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;

    if (!accessToken) {
      return {
        ok: false,
        error: 'Không nhận được mã truy cập Google Workspace. Vui lòng thử đăng nhập lại.',
      };
    }

    cachedWorkspaceToken = accessToken;
    cachedWorkspaceEmail = result.user?.email || null;
    cachedWorkspaceName = result.user?.displayName || null;
    notifyWorkspaceListeners();

    return {
      ok: true,
      accessToken,
      email: cachedWorkspaceEmail,
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Bạn đã đóng cửa sổ đăng nhập Google.' };
    }
    if (code === 'auth/popup-blocked') {
      return {
        ok: false,
        error: 'Trình duyệt đang chặn cửa sổ bật lên. Hãy cho phép popup rồi thử lại.',
      };
    }
    if (code === 'auth/unauthorized-domain') {
      return {
        ok: false,
        error: 'Tên miền hiện tại chưa được cấp phép OAuth trên Google Project.',
      };
    }
    return {
      ok: false,
      error: 'Không thể đăng nhập Google lúc này. Vui lòng thử lại sau.',
    };
  }
}

export async function disconnectGoogleWorkspace(): Promise<void> {
  cachedWorkspaceToken = null;
  cachedWorkspaceEmail = null;
  cachedWorkspaceName = null;
  try {
    await signOut(workspaceAuth);
  } catch {
    // Ignore Firebase sign-out error
  }
  notifyWorkspaceListeners();
}
