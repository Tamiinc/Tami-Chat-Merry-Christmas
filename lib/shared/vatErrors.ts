/**
 * TAMI CHAT — STANDARDIZED VAT ERROR CODE SYSTEM
 * Standard prefix: "VAT-" (e.g. VAT-200, VAT-400, VAT-401, VAT-404, VAT-500)
 */

export type VatErrorCode =
  | 'VAT-200' // Thành công / OK
  | 'VAT-400' // Yêu cầu không hợp lệ / Thiếu tham số (Bad Request)
  | 'VAT-401' // Chưa xác thực / Phiên đăng nhập hết hạn (Unauthorized)
  | 'VAT-403' // Từ chối quyền truy cập / Không có thẩm quyền (Forbidden)
  | 'VAT-404' // Không tìm thấy tài nguyên / Thiết bị (Not Found)
  | 'VAT-405' // Phương thức HTTP không được hỗ trợ (Method Not Allowed)
  | 'VAT-409' // Xung đột trạng thái hệ thống (Conflict)
  | 'VAT-429' // Quá giới hạn tần suất yêu cầu / Hạn mức AI (Too Many Requests)
  | 'VAT-500' // Lỗi máy chủ nội bộ (Internal Server Error)
  | 'VAT-502' // Lỗi cổng kết nối dịch vụ ngoại vi (Bad Gateway)
  | 'VAT-503' // Dịch vụ tạm thời bận hoặc bảo trì (Service Unavailable)
  // Subsystem specific codes
  | 'VAT-DEV-400' // Lỗi tham số thiết bị
  | 'VAT-DEV-403' // Không có quyền điều khiển thiết bị này
  | 'VAT-DEV-404' // Không tìm thấy thiết bị mục tiêu
  | 'VAT-AUTH-401' // Phiên đăng nhập bị thu hồi hoặc đăng xuất từ xa
  | 'VAT-TASK-400' // Tham số nhiệm vụ không hợp lệ
  | 'VAT-TASK-404' // Không tìm thấy nhiệm vụ yêu cầu
  | 'VAT-TASK-500' // Lỗi thực thi nhiệm vụ trên máy chủ
  | 'VAT-AI-429'  // Hạn ngạch mô hình AI đã chạm ngưỡng
  | 'VAT-AI-500';  // Lỗi gọi mô hình AI

export interface VatErrorPayload {
  ok: false;
  vatCode: VatErrorCode | string;
  error: string;
  message: string;
  statusCode: number;
  timestampMs?: number;
  details?: any;
}

export interface VatSuccessPayload<T = any> {
  ok: true;
  vatCode: 'VAT-200';
  statusCode: 200;
  message?: string;
  data?: T;
  [key: string]: any;
}

/**
 * Maps standard HTTP status codes to VAT codes
 */
export function httpStatusToVatCode(status: number, subsystemHint?: string): VatErrorCode {
  if (subsystemHint === 'device' || subsystemHint === 'dev') {
    if (status === 404) return 'VAT-DEV-404';
    if (status === 403) return 'VAT-DEV-403';
    if (status === 400) return 'VAT-DEV-400';
  }
  if (subsystemHint === 'task') {
    if (status === 404) return 'VAT-TASK-404';
    if (status === 400) return 'VAT-TASK-400';
    if (status >= 500) return 'VAT-TASK-500';
  }
  if (subsystemHint === 'ai') {
    if (status === 429) return 'VAT-AI-429';
    if (status >= 500) return 'VAT-AI-500';
  }

  switch (status) {
    case 200:
    case 201:
    case 204:
      return 'VAT-200';
    case 400:
      return 'VAT-400';
    case 401:
      return 'VAT-401';
    case 403:
      return 'VAT-403';
    case 404:
      return 'VAT-404';
    case 405:
      return 'VAT-405';
    case 409:
      return 'VAT-409';
    case 429:
      return 'VAT-429';
    case 502:
      return 'VAT-502';
    case 503:
      return 'VAT-503';
    default:
      return status >= 500 ? 'VAT-500' : 'VAT-400';
  }
}

/**
 * Returns formatted user-friendly message with [VAT-xxx] prefix
 */
export function formatVatMessage(vatCode: string, message: string): string {
  const cleanMsg = (message || 'Đã xảy ra lỗi không xác định.').trim();
  if (cleanMsg.startsWith(`[${vatCode}]`) || cleanMsg.startsWith('[VAT-')) {
    return cleanMsg;
  }
  return `[${vatCode}] ${cleanMsg}`;
}

/**
 * Creates standardized VAT error JSON payload
 */
export function createVatErrorPayload(
  status: number,
  errorName: string,
  message: string,
  subsystemHint?: string,
  details?: any
): VatErrorPayload {
  const vatCode = httpStatusToVatCode(status, subsystemHint);
  return {
    ok: false,
    statusCode: status,
    vatCode,
    error: errorName || vatCode,
    message: formatVatMessage(vatCode, message),
    timestampMs: Date.now(),
    ...(details ? { details } : {}),
  };
}

/**
 * Parses any incoming API response or error into a structured VAT error
 */
export function extractVatInfo(err: any, fallbackStatus = 500): {
  vatCode: string;
  message: string;
  statusCode: number;
} {
  if (!err) {
    const code = httpStatusToVatCode(fallbackStatus);
    return {
      vatCode: code,
      message: formatVatMessage(code, 'Đã xảy ra lỗi không xác định.'),
      statusCode: fallbackStatus,
    };
  }

  if (typeof err === 'string') {
    const match = err.match(/\[(VAT-[A-Z0-9-]+)\]/);
    const code = match ? match[1] : httpStatusToVatCode(fallbackStatus);
    return {
      vatCode: code,
      message: formatVatMessage(code, err),
      statusCode: fallbackStatus,
    };
  }

  const statusCode = Number(err.statusCode || err.status || fallbackStatus) || fallbackStatus;
  const rawVatCode = err.vatCode || err.errorCode;
  const vatCode =
    typeof rawVatCode === 'string' && rawVatCode.startsWith('VAT-')
      ? rawVatCode
      : httpStatusToVatCode(statusCode);

  const rawMsg = err.message || err.error || 'Thao tác không thể hoàn tất.';
  return {
    vatCode,
    message: formatVatMessage(vatCode, rawMsg),
    statusCode,
  };
}
