export type TamiPluginId = 'drive' | 'calendar' | 'github';

export type TamiPluginAuthProvider = 'google' | 'github';

export interface TamiPluginDefinition {
  id: TamiPluginId;
  name: string;
  shortName: string;
  description: string;
  authProvider: TamiPluginAuthProvider;
  requiredScopes: readonly string[];
  scopeSummaryVi: string;
  readActionsVi: string[];
  writeActionsVi: string[];
  toolNames: readonly string[];
  writeToolNames: readonly string[];
  defaultEnabled: boolean;
}

export const TAMI_PLUGIN_DEFINITIONS: readonly TamiPluginDefinition[] = [
  {
    id: 'drive',
    name: 'Google Drive',
    shortName: 'Drive',
    description: 'Tải tệp tin lên Google Drive cá nhân với xác nhận trước khi lưu.',
    authProvider: 'google',
    requiredScopes: ['https://www.googleapis.com/auth/drive.file'],
    scopeSummaryVi: 'Chỉ truy cập các tệp do Tami AI tạo hoặc tải lên (drive.file)',
    readActionsVi: ['Xem danh sách tệp đã tải lên qua Tami AI'],
    writeActionsVi: ['Tải tệp mới lên Google Drive'],
    toolNames: ['drive_list_files', 'drive_upload_file'],
    writeToolNames: ['drive_upload_file'],
    defaultEnabled: true,
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    shortName: 'Calendar',
    description: 'Xem lịch trình, tạo sự kiện mới và chỉnh sửa sự kiện trên Google Calendar.',
    authProvider: 'google',
    requiredScopes: ['https://www.googleapis.com/auth/calendar.events'],
    scopeSummaryVi: 'Chỉ đọc và quản lý sự kiện lịch (calendar.events)',
    readActionsVi: ['Xem danh sách sự kiện sắp tới'],
    writeActionsVi: ['Thêm sự kiện mới', 'Cập nhật thời gian, tiêu đề hoặc mô tả sự kiện'],
    toolNames: ['calendar_list_events', 'calendar_create_event', 'calendar_update_event'],
    writeToolNames: ['calendar_create_event', 'calendar_update_event'],
    defaultEnabled: true,
  },
  {
    id: 'github',
    name: 'GitHub',
    shortName: 'GitHub',
    description: 'Kết nối repository GitHub để xem tệp, tạo mới hoặc cập nhật mã nguồn an toàn.',
    authProvider: 'github',
    requiredScopes: ['repo'],
    scopeSummaryVi: 'Truy cập tạo và cập nhật tệp trong repository GitHub đã cấp quyền (repo)',
    readActionsVi: ['Liệt kê repository của bạn', 'Đọc nội dung tệp trong repo'],
    writeActionsVi: ['Tạo tệp mới trong repository', 'Cập nhật nội dung tệp hiện có'],
    toolNames: ['github_list_repos', 'github_read_file', 'github_upsert_file'],
    writeToolNames: ['github_upsert_file'],
    defaultEnabled: true,
  },
] as const;

export const TAMI_PLUGIN_MAP: Record<TamiPluginId, TamiPluginDefinition> = {
  drive: TAMI_PLUGIN_DEFINITIONS[0],
  calendar: TAMI_PLUGIN_DEFINITIONS[1],
  github: TAMI_PLUGIN_DEFINITIONS[2],
};

export type EnabledPluginsMap = Record<TamiPluginId, boolean>;

const PLUGINS_STORAGE_KEY = 'tami.ai.plugins.enabled.v1';
export const TAMI_PLUGINS_CHANGE_EVENT = 'tami-ai-plugins-change';

const DEFAULT_ENABLED_MAP: EnabledPluginsMap = {
  drive: TAMI_PLUGIN_MAP.drive.defaultEnabled,
  calendar: TAMI_PLUGIN_MAP.calendar.defaultEnabled,
  github: TAMI_PLUGIN_MAP.github.defaultEnabled,
};

export function loadEnabledPlugins(): EnabledPluginsMap {
  if (typeof window === 'undefined') return { ...DEFAULT_ENABLED_MAP };
  try {
    const raw = window.localStorage.getItem(PLUGINS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ENABLED_MAP };
    const parsed = JSON.parse(raw) as Partial<Record<TamiPluginId, unknown>>;
    return {
      drive: typeof parsed.drive === 'boolean' ? parsed.drive : DEFAULT_ENABLED_MAP.drive,
      calendar:
        typeof parsed.calendar === 'boolean' ? parsed.calendar : DEFAULT_ENABLED_MAP.calendar,
      github: typeof parsed.github === 'boolean' ? parsed.github : DEFAULT_ENABLED_MAP.github,
    };
  } catch {
    return { ...DEFAULT_ENABLED_MAP };
  }
}

export function saveEnabledPlugins(next: EnabledPluginsMap): EnabledPluginsMap {
  const sanitized: EnabledPluginsMap = {
    drive: Boolean(next.drive),
    calendar: Boolean(next.calendar),
    github: Boolean(next.github),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PLUGINS_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent(TAMI_PLUGINS_CHANGE_EVENT, { detail: sanitized }));
    } catch {
      // Ignore storage access errors
    }
  }
  return sanitized;
}

export function setPluginEnabled(id: TamiPluginId, enabled: boolean): EnabledPluginsMap {
  const current = loadEnabledPlugins();
  return saveEnabledPlugins({ ...current, [id]: enabled });
}

export type PendingWriteToolName =
  | 'drive_upload_file'
  | 'calendar_create_event'
  | 'calendar_update_event'
  | 'github_upsert_file';

export interface DriveUploadActionParams {
  fileName: string;
  mimeType: string;
  content?: string;
  useAttachedFileId?: string;
  description?: string;
}

export interface CalendarCreateEventParams {
  summary: string;
  startIso: string;
  endIso: string;
  description?: string;
  location?: string;
}

export interface CalendarUpdateEventParams {
  eventId: string;
  summary?: string;
  startIso?: string;
  endIso?: string;
  description?: string;
  location?: string;
}

export interface GithubUpsertFileParams {
  owner: string;
  repo: string;
  path: string;
  content: string;
  message: string;
  branch?: string;
}

export type PendingPluginActionStatus =
  | 'pending'
  | 'executing'
  | 'confirmed'
  | 'cancelled'
  | 'error';

export interface PendingPluginAction {
  id: string;
  pluginId: TamiPluginId;
  toolName: PendingWriteToolName;
  title: string;
  summary: string;
  params:
    | DriveUploadActionParams
    | CalendarCreateEventParams
    | CalendarUpdateEventParams
    | GithubUpsertFileParams;
  status: PendingPluginActionStatus;
  resultMessage?: string;
  resultUrl?: string;
  errorMessage?: string;
}
