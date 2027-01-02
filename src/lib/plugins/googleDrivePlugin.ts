import {
  getCachedGoogleWorkspaceToken,
  mapGoogleApiError,
} from './googleWorkspaceAuth';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(limit = 10): Promise<{
  ok: true;
  files: DriveFileSummary[];
} | { ok: false; error: string }> {
  const token = getCachedGoogleWorkspaceToken();
  if (!token) {
    return {
      ok: false,
      error: 'Bạn chưa kết nối Google Drive. Hãy nhấn "Đăng nhập với Google" trong Quản lý Plugin.',
    };
  }

  try {
    const params = new URLSearchParams({
      pageSize: String(Math.max(1, Math.min(25, limit))),
      orderBy: 'modifiedTime desc',
      q: 'trashed = false',
      fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink)',
    });
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: mapGoogleApiError(res.status, data?.error?.message),
      };
    }
    return {
      ok: true,
      files: Array.isArray(data?.files) ? data.files : [],
    };
  } catch {
    return {
      ok: false,
      error: 'Không thể kết nối tới Google Drive. Vui lòng kiểm tra mạng và thử lại.',
    };
  }
}

export async function uploadFileToDrive(input: {
  file?: File | Blob | null;
  fileName: string;
  mimeType?: string;
  content?: string;
  description?: string;
}): Promise<
  | { ok: true; file: DriveFileSummary }
  | { ok: false; error: string }
> {
  const token = getCachedGoogleWorkspaceToken();
  if (!token) {
    return {
      ok: false,
      error: 'Bạn chưa kết nối Google Drive. Hãy đăng nhập Google để cấp quyền tải tệp lên.',
    };
  }

  const cleanName = (input.fileName || '').trim() || 'tami-ai-file.txt';
  const resolvedMime =
    (input.mimeType || (input.file && 'type' in input.file ? input.file.type : '') || '').trim() ||
    'text/plain';

  const payloadBlob: Blob =
    input.file instanceof Blob
      ? input.file
      : new Blob([input.content ?? ''], { type: resolvedMime });

  const metadata: Record<string, unknown> = {
    name: cleanName,
    mimeType: resolvedMime,
  };
  if (input.description?.trim()) {
    metadata.description = input.description.trim();
  }

  try {
    const form = new FormData();
    form.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
    );
    form.append('file', payloadBlob, cleanName);

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: mapGoogleApiError(res.status, data?.error?.message),
      };
    }
    return {
      ok: true,
      file: {
        id: String(data.id || ''),
        name: String(data.name || cleanName),
        mimeType: String(data.mimeType || resolvedMime),
        size: data.size ? String(data.size) : undefined,
        modifiedTime: data.modifiedTime ? String(data.modifiedTime) : undefined,
        webViewLink: data.webViewLink ? String(data.webViewLink) : undefined,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Không thể tải tệp lên Google Drive lúc này. Vui lòng thử lại.',
    };
  }
}
