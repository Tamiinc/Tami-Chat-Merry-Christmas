import {
  getCachedGoogleWorkspaceToken,
  mapGoogleApiError,
} from './googleWorkspaceAuth';

export interface CalendarEventSummary {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start?: string;
  end?: string;
  htmlLink?: string;
}

function normalizeEventDate(obj?: { dateTime?: string; date?: string }): string | undefined {
  if (!obj) return undefined;
  return obj.dateTime || obj.date || undefined;
}

function mapRawEvent(item: any): CalendarEventSummary {
  return {
    id: String(item?.id || ''),
    summary: String(item?.summary || '(Không có tiêu đề)'),
    description: typeof item?.description === 'string' ? item.description : undefined,
    location: typeof item?.location === 'string' ? item.location : undefined,
    start: normalizeEventDate(item?.start),
    end: normalizeEventDate(item?.end),
    htmlLink: typeof item?.htmlLink === 'string' ? item.htmlLink : undefined,
  };
}

export async function listCalendarEvents(options?: {
  timeMinIso?: string;
  timeMaxIso?: string;
  maxResults?: number;
  queryText?: string;
}): Promise<
  | { ok: true; events: CalendarEventSummary[] }
  | { ok: false; error: string }
> {
  const token = getCachedGoogleWorkspaceToken();
  if (!token) {
    return {
      ok: false,
      error:
        'Bạn chưa kết nối Google Calendar. Hãy nhấn "Đăng nhập với Google" trong Quản lý Plugin.',
    };
  }

  try {
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: String(Math.max(1, Math.min(25, options?.maxResults ?? 10))),
      timeMin: options?.timeMinIso || new Date().toISOString(),
    });
    if (options?.timeMaxIso) {
      params.set('timeMax', options.timeMaxIso);
    }
    if (options?.queryText?.trim()) {
      params.set('q', options.queryText.trim());
    }

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: mapGoogleApiError(res.status, data?.error?.message),
      };
    }

    const items = Array.isArray(data?.items) ? data.items.map(mapRawEvent) : [];
    return { ok: true, events: items };
  } catch {
    return {
      ok: false,
      error: 'Không thể kết nối Google Calendar. Vui lòng kiểm tra kết nối mạng.',
    };
  }
}

export async function createCalendarEvent(input: {
  summary: string;
  startIso: string;
  endIso: string;
  description?: string;
  location?: string;
}): Promise<
  | { ok: true; event: CalendarEventSummary }
  | { ok: false; error: string }
> {
  const token = getCachedGoogleWorkspaceToken();
  if (!token) {
    return {
      ok: false,
      error: 'Bạn chưa kết nối Google Calendar. Hãy kết nối Google để tạo sự kiện.',
    };
  }

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
  const payload: Record<string, unknown> = {
    summary: input.summary.trim() || 'Sự kiện mới từ Tami AI',
    start: { dateTime: input.startIso, timeZone },
    end: { dateTime: input.endIso, timeZone },
  };
  if (input.description?.trim()) payload.description = input.description.trim();
  if (input.location?.trim()) payload.location = input.location.trim();

  try {
    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: mapGoogleApiError(res.status, data?.error?.message),
      };
    }
    return { ok: true, event: mapRawEvent(data) };
  } catch {
    return {
      ok: false,
      error: 'Không thể tạo sự kiện trên Google Calendar lúc này.',
    };
  }
}

export async function updateCalendarEvent(input: {
  eventId: string;
  summary?: string;
  startIso?: string;
  endIso?: string;
  description?: string;
  location?: string;
}): Promise<
  | { ok: true; event: CalendarEventSummary }
  | { ok: false; error: string }
> {
  const token = getCachedGoogleWorkspaceToken();
  if (!token) {
    return {
      ok: false,
      error: 'Bạn chưa kết nối Google Calendar. Hãy kết nối Google để cập nhật sự kiện.',
    };
  }

  const cleanEventId = encodeURIComponent(input.eventId.trim());
  if (!cleanEventId) {
    return { ok: false, error: 'Thiếu mã sự kiện cần chỉnh sửa.' };
  }

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
  const patch: Record<string, unknown> = {};
  if (input.summary !== undefined) patch.summary = input.summary.trim();
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.location !== undefined) patch.location = input.location.trim();
  if (input.startIso) patch.start = { dateTime: input.startIso, timeZone };
  if (input.endIso) patch.end = { dateTime: input.endIso, timeZone };

  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${cleanEventId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patch),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: mapGoogleApiError(res.status, data?.error?.message),
      };
    }
    return { ok: true, event: mapRawEvent(data) };
  } catch {
    return {
      ok: false,
      error: 'Không thể cập nhật sự kiện trên Google Calendar lúc này.',
    };
  }
}
