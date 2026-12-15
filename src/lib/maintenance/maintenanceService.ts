import { auth } from '@/src/lib/firebase/config';
import type { MaintenanceMode, MaintenanceStatusSnapshot } from '@/lib/shared/maintenanceSchedule';

export type MaintenanceUpdatePayload = {
  action?: 'enable' | 'enable_scheduled' | 'disable' | 'extend' | 'update';
  extendMinutes?: number;
  maintenance_enabled?: boolean;
  maintenance_mode?: MaintenanceMode;
  maintenance_start_at?: string;
  maintenance_end_at?: string;
  maintenance_timezone?: string;
  maintenance_image?: string;
  maintenance_message?: string;
};

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export async function fetchMaintenanceStatus(
  signal?: AbortSignal
): Promise<{ snapshot: MaintenanceStatusSnapshot | null; dateHeaderMs: number | null }> {
  const authHeaders = await getOptionalAuthHeaders();
  const res = await fetch('/api/maintenance', {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...authHeaders,
    },
    signal,
  });

  const dateHeader = res.headers.get('Date');
  const parsedDate = dateHeader ? Date.parse(dateHeader) : NaN;
  const dateHeaderMs = Number.isFinite(parsedDate) ? parsedDate : null;

  if (!res.ok) {
    return { snapshot: null, dateHeaderMs };
  }

  const data = (await res.json().catch(() => null)) as MaintenanceStatusSnapshot | null;
  return {
    snapshot: data && data.ok ? data : null,
    dateHeaderMs,
  };
}

export async function updateMaintenanceConfig(
  payload: MaintenanceUpdatePayload
): Promise<MaintenanceStatusSnapshot> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Bạn cần đăng nhập bằng tài khoản quản trị viên để thực hiện thao tác này.');
  }
  const idToken = await user.getIdToken(true);

  const res = await fetch('/api/maintenance', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => null)) as
    | (MaintenanceStatusSnapshot & { message?: string; error?: string })
    | null;

  if (!res.ok || !data?.ok) {
    throw new Error(
      data?.message || data?.error || `Không thể cập nhật trạng thái bảo trì (HTTP ${res.status}).`
    );
  }

  return data;
}
