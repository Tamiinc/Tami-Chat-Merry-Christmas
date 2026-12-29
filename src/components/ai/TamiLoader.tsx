import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export type TamiLoaderVariant = 'daily' | 'code';

export type TamiDailyIcon =
  | 'bongDen'
  | 'kinhLup'
  | 'thu'
  | 'lich'
  | 'chuong'
  | 'quaCau'
  | 'may'
  | 'viTri'
  | 'noi'
  | 'gio'
  | 'nhac'
  | 'anh'
  | 'tinNhan'
  | 'sach'
  | 'but'
  | 'xong';

export type TamiCodeIcon =
  | 'bongDen'
  | 'kinhLup'
  | 'sach'
  | 'but'
  | 'xong'
  | 'code'
  | 'lenh'
  | 'danhSach'
  | 'taiVe'
  | 'taiLen'
  | 'hop'
  | 'ongNghiem'
  | 'conBo'
  | 'commit'
  | 'tenLua';

export type TamiLoaderIcon = TamiDailyIcon | TamiCodeIcon;

export interface TamiLoaderHandle {
  /** Atomically updates task label and icon together. Unknown icons fall back to 'bongDen'. */
  setTask: (tenTacVu: string, bieuTuong?: TamiLoaderIcon | string) => void;
  /** Cancels animation frame, disconnects observers, and clears canvas immediately. */
  destroy: () => void;
}

export interface TamiLoaderProps {
  /** 'daily' for regular chat, 'code' for Tami AI Ultra Tasks. */
  variant: TamiLoaderVariant;
  /** Optional reactive task label (defaults to 'Thinking' when no event has arrived). */
  label?: string;
  /** Optional reactive icon key (defaults to 'bongDen', unrecognized keys fall back to 'bongDen'). */
  icon?: TamiLoaderIcon | string;
  /** Logo radius in px (default 14.4, 60% of original 24px). */
  radius?: number;
  /** Text font size in px (default 14 for comfortable readability). */
  fontSize?: number;
  className?: string;
}

// ===== Approved visual constants from logo-daily-loading.html & logo-code-loading.html =====
const MAU = ['#ff1f3d', '#ff7a00', '#ffd60a'] as const; // đỏ, cam, vàng
const MAU_KY_HIEU = '#ffffff';
const GIAY_MOI_TIA = 1.6;
const THOI_GIAN_HINH = 0.9;
const CHU_KY_XOAY = 4.666;
const CHU_KY_MAU = 6;
const DO_NAY = 30;

// 3 morphing shapes (180 radii around center): 4-lobe, 6-tooth rounded gear, pill
const HINH: readonly (readonly number[])[] = [
  [0.965,0.991,1.016,1.038,1.058,1.075,1.089,1.103,1.114,1.123,1.129,1.132,1.132,1.132,1.131,1.131,1.13,1.127,1.122,1.115,1.105,1.093,1.079,1.061,1.039,1.015,0.99,0.965,0.941,0.918,0.896,0.876,0.86,0.847,0.84,0.837,0.837,0.839,0.844,0.851,0.863,0.879,0.898,0.919,0.941,0.965,0.99,1.015,1.039,1.061,1.079,1.093,1.104,1.115,1.125,1.133,1.138,1.14,1.139,1.138,1.136,1.134,1.129,1.123,1.113,1.102,1.089,1.075,1.058,1.038,1.014,0.989,0.963,0.937,0.914,0.892,0.873,0.857,0.845,0.838,0.834,0.833,0.834,0.839,0.847,0.859,0.875,0.895,0.917,0.941,0.966,0.99,1.014,1.036,1.057,1.074,1.09,1.103,1.114,1.123,1.13,1.135,1.138,1.139,1.139,1.137,1.133,1.128,1.121,1.111,1.1,1.086,1.071,1.053,1.034,1.013,0.99,0.965,0.94,0.916,0.895,0.876,0.861,0.85,0.842,0.837,0.836,0.838,0.842,0.849,0.86,0.874,0.893,0.915,0.941,0.967,0.993,1.017,1.039,1.058,1.075,1.09,1.104,1.115,1.123,1.129,1.132,1.134,1.135,1.135,1.135,1.133,1.129,1.123,1.113,1.1,1.087,1.073,1.057,1.039,1.017,0.993,0.967,0.941,0.918,0.897,0.879,0.865,0.854,0.846,0.841,0.839,0.839,0.843,0.85,0.862,0.877,0.895,0.916,0.94],
  [1.087,1.085,1.08,1.071,1.059,1.044,1.028,1.011,0.993,0.975,0.959,0.945,0.933,0.924,0.918,0.917,0.918,0.924,0.933,0.945,0.959,0.975,0.993,1.011,1.028,1.044,1.059,1.071,1.08,1.085,1.087,1.085,1.08,1.071,1.059,1.044,1.028,1.011,0.993,0.975,0.959,0.945,0.933,0.924,0.918,0.917,0.918,0.924,0.933,0.945,0.959,0.975,0.993,1.011,1.028,1.044,1.059,1.071,1.08,1.085,1.087,1.085,1.08,1.071,1.059,1.044,1.028,1.011,0.993,0.975,0.959,0.945,0.933,0.924,0.918,0.917,0.918,0.924,0.933,0.945,0.959,0.975,0.993,1.011,1.028,1.044,1.059,1.071,1.08,1.085,1.087,1.085,1.08,1.071,1.059,1.044,1.028,1.011,0.993,0.975,0.959,0.945,0.933,0.924,0.918,0.917,0.918,0.924,0.933,0.945,0.959,0.975,0.993,1.011,1.028,1.044,1.059,1.071,1.08,1.085,1.087,1.085,1.08,1.071,1.059,1.044,1.028,1.011,0.993,0.975,0.959,0.945,0.933,0.924,0.918,0.917,0.918,0.924,0.933,0.945,0.959,0.975,0.993,1.011,1.028,1.044,1.059,1.071,1.08,1.085,1.087,1.085,1.08,1.071,1.059,1.044,1.028,1.011,0.993,0.975,0.959,0.945,0.933,0.924,0.918,0.917,0.918,0.924,0.933,0.945,0.959,0.975,0.993,1.011,1.028,1.044,1.059,1.071,1.08,1.085],
  [1.118,1.123,1.127,1.13,1.133,1.136,1.139,1.142,1.144,1.146,1.147,1.148,1.148,1.149,1.149,1.149,1.147,1.145,1.142,1.139,1.137,1.135,1.133,1.131,1.129,1.125,1.122,1.118,1.115,1.111,1.107,1.103,1.098,1.092,1.085,1.08,1.073,1.067,1.06,1.053,1.045,1.038,1.031,1.023,1.016,1.008,1.0,0.992,0.985,0.977,0.97,0.963,0.957,0.951,0.946,0.941,0.938,0.936,0.936,0.937,0.939,0.941,0.944,0.947,0.952,0.959,0.967,0.975,0.983,0.99,0.998,1.005,1.012,1.019,1.026,1.033,1.04,1.047,1.054,1.061,1.068,1.074,1.08,1.086,1.091,1.096,1.1,1.104,1.108,1.112,1.117,1.121,1.125,1.129,1.132,1.135,1.138,1.141,1.143,1.144,1.145,1.146,1.146,1.145,1.143,1.142,1.141,1.14,1.14,1.139,1.137,1.134,1.131,1.127,1.124,1.121,1.118,1.115,1.112,1.109,1.105,1.1,1.095,1.089,1.083,1.077,1.071,1.064,1.057,1.05,1.043,1.037,1.031,1.025,1.018,1.011,1.004,0.997,0.99,0.982,0.974,0.966,0.959,0.952,0.947,0.943,0.94,0.939,0.938,0.939,0.94,0.942,0.944,0.947,0.952,0.959,0.967,0.975,0.983,0.991,0.998,1.005,1.012,1.02,1.027,1.034,1.042,1.049,1.055,1.062,1.067,1.073,1.079,1.085,1.092,1.097,1.101,1.105,1.109,1.113],
];

const tronSVG = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const hop = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}` +
  `h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - h}q0 ${-r} ${r} ${-r}Z`;
const cham = (x: number, y: number) => `M${x - 0.6} ${y}h1.2`;

const DAILY_ICON_PATHS: Record<TamiDailyIcon, string[]> = {
  bongDen: [
    'M-13 18C-13 7 -28 3 -28 -12C-28 -28 -16 -39 0 -39C16 -39 28 -28 28 -12C28 3 13 7 13 18Q13 23 8 23L-8 23Q-13 23 -13 18Z',
    'M-7 37Q0 41 7 37',
  ],
  kinhLup: [tronSVG(-7, -7, 27), 'M14 14Q24 24 34 34'],
  thu: [hop(-40, -29, 80, 58, 19), 'M-30 -15Q-10 4 -3 7Q0 9 3 7Q10 4 30 -15'],
  lich: [
    hop(-37, -29, 74, 66, 21),
    'M-37 -8Q0 -8 37 -8',
    'M-17 -39L-17 -24',
    'M17 -39L17 -24',
    cham(-17, 12),
    cham(0, 12),
    cham(17, 12),
  ],
  chuong: [
    'M-31 19C-24 13 -25 4 -25 -7C-25 -24 -14 -35 0 -35C14 -35 25 -24 25 -7C25 4 24 13 31 19Q35 25 26 25L-26 25Q-35 25 -31 19Z',
    'M-8 38Q0 44 8 38',
  ],
  quaCau: [
    tronSVG(0, 0, 38),
    'M-36 0C-14 7 14 7 36 0',
    'M0 -38C-23 -20 -23 20 0 38C23 20 23 -20 0 -38',
  ],
  may: [
    'M-23 27C-35 27 -43 19 -43 8C-43 -2 -35 -10 -24 -9C-23 -23 -12 -32 2 -32C16 -32 26 -23 28 -9C37 -9 43 -1 43 9C43 20 35 27 24 27Z',
  ],
  viTri: [
    'M0 39C-6 39 -30 12 -30 -9C-30 -27 -17 -40 0 -40C17 -40 30 -27 30 -9C30 12 6 39 0 39Z',
    tronSVG(0, -10, 10),
  ],
  noi: [
    'M-31 -3L31 -3L31 16C31 29 22 35 10 35L-10 35C-22 35 -31 29 -31 16Z',
    'M-42 -3L42 -3',
    'M-12 -18C-20 -25 -4 -30 -12 -39',
    'M12 -18C4 -25 20 -30 12 -39',
  ],
  gio: [
    'M-41 -31Q-30 -34 -28 -24L-21 8Q-19 17 -10 17L20 17Q29 17 31 8L35 -7Q37 -17 27 -17L-25 -17',
    tronSVG(-14, 33, 4),
    tronSVG(22, 33, 4),
  ],
  nhac: [
    'M-12 24L-12 -22Q-12 -29 -5 -30L25 -36Q33 -38 33 -29L33 15',
    tronSVG(-23, 25, 11),
    tronSVG(22, 16, 11),
  ],
  anh: [
    hop(-39, -34, 78, 68, 22),
    tronSVG(-14, -11, 8),
    'M-30 28Q-6 0 4 8Q10 14 15 10Q24 2 37 15',
  ],
  tinNhan: [
    'M0 -35C24 -35 41 -21 41 -2C41 17 24 31 0 31Q-9 31 -16 28Q-25 37 -36 36Q-28 29 -29 19C-37 13 -41 6 -41 -2C-41 -21 -24 -35 0 -35Z',
    cham(-17, -2),
    cham(0, -2),
    cham(17, -2),
  ],
  sach: [
    'M0 -23C-9 -33 -26 -34 -36 -30Q-41 -28 -41 -22L-41 21Q-41 29 -33 27C-20 24 -8 26 0 34',
    'M0 -23C9 -33 26 -34 36 -30Q41 -28 41 -22L41 21Q41 29 33 27C20 24 8 26 0 34',
    'M0 -23L0 34',
  ],
  but: [
    'M-37 30Q-39 39 -30 37L-18 34Q-14 33 -11 30L31 -12Q39 -21 31 -30Q22 -39 13 -30L-29 12Q-32 15 -33 19Z',
    'M5 -21Q13 -13 21 -5',
  ],
  xong: ['M-30 2Q-18 13 -12 20Q-9 24 -5 20Q12 0 32 -20'],
};

const CODE_ICON_PATHS: Record<TamiCodeIcon, string[]> = {
  bongDen: DAILY_ICON_PATHS.bongDen,
  kinhLup: DAILY_ICON_PATHS.kinhLup,
  sach: DAILY_ICON_PATHS.sach,
  but: DAILY_ICON_PATHS.but,
  xong: DAILY_ICON_PATHS.xong,
  code: ['M-24 -22Q-44 -5 -45 0Q-44 5 -24 22', 'M9 -30Q0 0 -9 30', 'M24 -22Q44 -5 45 0Q44 5 24 22'],
  lenh: ['M-35 -23Q-13 -5 -11 0Q-13 5 -35 23', 'M6 25L36 25'],
  danhSach: [
    'M-37 -24Q-31 -17 -30 -19L-21 -29',
    'M-5 -24L37 -24',
    'M-37 2Q-31 9 -30 7L-21 -3',
    'M-5 2L37 2',
    cham(-29, 28),
    'M-5 28L37 28',
  ],
  taiVe: [
    'M0 -36L0 12',
    'M-18 -4Q-3 14 0 14Q3 14 18 -4',
    'M-35 19Q-35 37 -17 37L17 37Q35 37 35 19',
  ],
  taiLen: [
    'M0 14L0 -34',
    'M-18 -18Q-3 -36 0 -36Q3 -36 18 -18',
    'M-35 19Q-35 37 -17 37L17 37Q35 37 35 19',
  ],
  hop: [
    'M-7 -36Q0 -40 7 -36L28 -24Q35 -20 35 -12L35 12Q35 20 28 24L7 36Q0 40 -7 36L-28 24Q-35 20 -35 12L-35 -12Q-35 -20 -28 -24Z',
    'M-33 -19Q-20 -11 0 0Q20 -11 33 -19',
    'M0 0L0 37',
  ],
  ongNghiem: [
    'M-16 -38L16 -38',
    'M-9 -38L-9 -13Q-9 -8 -12 -4L-31 26Q-39 39 -24 39L24 39Q39 39 31 26L12 -4Q9 -8 9 -13L9 -38',
    'M-21 14Q-10 7 0 14Q10 21 21 14',
  ],
  conBo: [
    hop(-18, -14, 36, 52, 18),
    'M-11 -17C-13 -38 13 -38 11 -17',
    'M-19 -2Q-32 -2 -36 -13',
    'M-18 13L-39 13',
    'M-19 27Q-32 27 -35 38',
    'M19 -2Q32 -2 36 -13',
    'M18 13L39 13',
    'M19 27Q32 27 35 38',
  ],
  commit: [tronSVG(0, 0, 15), 'M-42 0L-15 0', 'M15 0L42 0'],
  tenLua: [
    'M0 -41C15 -30 20 -12 15 9Q13 19 5 19L-5 19Q-13 19 -15 9C-20 -12 -15 -30 0 -41Z',
    tronSVG(0, -11, 6),
    'M-17 0Q-30 7 -29 24Q-29 30 -23 26L-13 18',
    'M17 0Q30 7 29 24Q29 30 23 26L13 18',
    'M0 30L0 39',
  ],
};

interface CachedPathSegment {
  hinh: Path2D;
  dai: number;
}

const compiledPathsCache: Partial<Record<TamiLoaderVariant, Record<string, CachedPathSegment[]>>> = {};

function getCompiledIcons(variant: TamiLoaderVariant): Record<string, CachedPathSegment[]> {
  const existing = compiledPathsCache[variant];
  if (existing) return existing;

  const source = variant === 'code' ? CODE_ICON_PATHS : DAILY_ICON_PATHS;
  const compiled: Record<string, CachedPathSegment[]> = {};
  if (typeof document !== 'undefined' && typeof Path2D !== 'undefined') {
    const svgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [name, list] of Object.entries(source)) {
      compiled[name] = list.map((d) => {
        svgPath.setAttribute('d', d);
        return { hinh: new Path2D(d), dai: svgPath.getTotalLength() };
      });
    }
  }
  compiledPathsCache[variant] = compiled;
  return compiled;
}

function muot(u: number): number {
  return u * u * u * (10 - 15 * u + 6 * u * u) + DO_NAY * u ** 4 * (1 - u) ** 3;
}

function tron(v: number): number {
  const c = Math.min(Math.max(v, 0), 1);
  return c * c * c * (10 - 15 * c + 6 * c * c);
}

function normalizeIconForVariant(variant: TamiLoaderVariant, icon?: string): string {
  if (!icon) return 'bongDen';
  const source = variant === 'code' ? CODE_ICON_PATHS : DAILY_ICON_PATHS;
  return Object.prototype.hasOwnProperty.call(source, icon) ? icon : 'bongDen';
}

function fitTextWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellipsisW = ctx.measureText(ellipsis).width;
  if (ellipsisW >= maxWidth) return ellipsis;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid)).width + ellipsisW <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return text.slice(0, lo).trimEnd() + ellipsis;
}

/**
 * Strictly maps a real chat status message from backend/SSE to a daily loading icon.
 * Unrecognized events always fall back to 'bongDen'.
 */
export function resolveDailyLoaderIconFromStatus(
  statusText?: string | null,
  options?: { isGeneratingImage?: boolean; hasWebSearch?: boolean; completed?: boolean }
): TamiDailyIcon {
  if (options?.completed) return 'xong';
  if (options?.isGeneratingImage) return 'anh';
  const raw = (statusText || '').trim().toLowerCase();
  if (!raw) return 'bongDen';
  if (/(tìm kiếm|searching|web|tra cứu)/i.test(raw)) return 'kinhLup';
  if (/(email|thư|gửi mail)/i.test(raw)) return 'thu';
  if (/(lịch|calendar|sự kiện)/i.test(raw)) return 'lich';
  if (/(nhắc nhở|reminder|báo thức)/i.test(raw)) return 'chuong';
  if (/(dịch|translat)/i.test(raw)) return 'quaCau';
  if (/(thời tiết|weather)/i.test(raw)) return 'may';
  if (/(chỉ đường|bản đồ|direction|địa chỉ)/i.test(raw)) return 'viTri';
  if (/(công thức|nấu ăn|recipe|món ăn)/i.test(raw)) return 'noi';
  if (/(so giá|giá cả|giỏ hàng|price)/i.test(raw)) return 'gio';
  if (/(nhạc|music|bài hát)/i.test(raw)) return 'nhac';
  if (/(ảnh|hình|photo|image)/i.test(raw)) return 'anh';
  if (/(tin nhắn|reply|trả lời)/i.test(raw)) return 'tinNhan';
  if (/(tài liệu|đọc|document|pdf|xlsx|docx)/i.test(raw)) return 'sach';
  if (/(ghi chú|note|soạn)/i.test(raw)) return 'but';
  if (/(hoàn tất|hoàn thành|all done|xong)/i.test(raw)) return 'xong';
  return 'bongDen';
}

/**
 * Strictly maps a real Task step title/number to a code loading icon.
 * Unrecognized events always fall back to 'bongDen'.
 */
export function resolveCodeLoaderIconFromStep(
  stepTitle?: string | null,
  status?: 'pending' | 'thinking' | 'completed' | 'failed'
): TamiCodeIcon {
  if (status === 'completed') return 'xong';
  const raw = (stepTitle || '').trim().toLowerCase();
  if (!raw) return 'bongDen';
  if (/(kế hoạch|phương án|bóc tách|planning|plan|khởi tạo)/i.test(raw)) return 'danhSach';
  if (/(tìm file|search file|tra cứu|tìm kiếm)/i.test(raw)) return 'kinhLup';
  if (/(đọc code|read|codebase|mã nguồn)/i.test(raw)) return 'sach';
  if (/(sửa file|edit|chỉnh sửa|tổng hợp)/i.test(raw)) return 'but';
  if (/(viết code|write code|lập trình|code)/i.test(raw)) return 'code';
  if (/(chạy lệnh|command|terminal|shell)/i.test(raw)) return 'lenh';
  if (/(cài thư viện|install|dependencies|package)/i.test(raw)) return 'taiVe';
  if (/(build|đóng gói|kiểm chuẩn|xuất kết quả)/i.test(raw)) return 'hop';
  if (/(chạy test|test|kiểm thử)/i.test(raw)) return 'ongNghiem';
  if (/(sửa lỗi|debug|bug|gỡ lỗi)/i.test(raw)) return 'conBo';
  if (/(commit)/i.test(raw)) return 'commit';
  if (/(push|tải lên|upload)/i.test(raw)) return 'taiLen';
  if (/(deploy|triển khai|xuất bản)/i.test(raw)) return 'tenLua';
  if (/(hoàn tất|hoàn thành|all done|xong)/i.test(raw)) return 'xong';
  return 'bongDen';
}

/**
 * Isolated canvas-based Tami AI Ultra loader implementing the approved
 * Daily (chat) and Code (Task) specs verbatim:
 * - Zero auto-cycling sample tasks
 * - Isolated per-instance canvas & animation state
 * - Transparent background, left-aligned, responsive width with safe truncation
 * - Stops rAF on unmount, destroy(), off-screen, or prefers-reduced-motion
 * - Announces task changes politely to screen readers
 */
export const TamiLoader = forwardRef<TamiLoaderHandle, TamiLoaderProps>(function TamiLoader(
  {
    variant,
    label,
    icon,
    radius = 14.4,
    fontSize = 14,
    className = '',
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const gioRef = useRef<number>(0);
  const visibleRef = useRef<boolean>(true);
  const destroyedRef = useRef<boolean>(false);
  const reducedMotionRef = useRef<boolean>(false);
  const cssSizeRef = useRef<{ w: number; h: number }>({ w: 280, h: Math.ceil(radius * 2.6 + 10) });

  const initialLabel = (label || '').trim() || 'Thinking';
  const initialIcon = normalizeIconForVariant(variant, icon);

  const tacVuRef = useRef<{ chu: string; icon: string; luc: number }>({
    chu: initialLabel,
    icon: initialIcon,
    luc: -9,
  });
  const tacVuCuRef = useRef<{ chu: string; icon: string; luc: number }>(tacVuRef.current);
  const variantRef = useRef<TamiLoaderVariant>(variant);
  variantRef.current = variant;

  const [srText, setSrText] = useState<string>(initialLabel);

  const drawFrame = useCallback(
    (t: number, isStatic: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas || destroyedRef.current) return;
      const g = canvas.getContext('2d');
      if (!g) return;

      const d = Math.min(window.devicePixelRatio || 1, 3);
      const { w: cssW, h: cssH } = cssSizeRef.current;
      const targetW = Math.max(1, Math.round(cssW * d));
      const targetH = Math.max(1, Math.round(cssH * d));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const activeVariant = variantRef.current;
      const icons = getCompiledIcons(activeVariant);
      const tacVu = tacVuRef.current;
      const tacVuCu = tacVuCuRef.current;

      const R0 = radius * d;
      const nay = isStatic
        ? 0
        : (() => {
            const doi = (t - tacVu.luc) / THOI_GIAN_HINH;
            return doi >= 0 && doi < 1 ? Math.sin(Math.PI * doi) ** 2 : 0;
          })();
      const R = R0 * (1 + 0.14 * nay);

      const n = isStatic ? 0 : Math.floor(t / THOI_GIAN_HINH);
      const p = isStatic ? 0 : muot(t / THOI_GIAN_HINH - n);
      const A = HINH[n % HINH.length];
      const B = HINH[(n + 1) % HINH.length];
      const goc = isStatic ? 0 : (t / CHU_KY_XOAY) * 2 * Math.PI + ((n + p) * Math.PI) / 2;

      const x = R0 * 1.32;
      const y = canvas.height / 2;
      const N = A.length;

      g.clearRect(0, 0, canvas.width, canvas.height);

      // Build smooth quadratic midpoint closed blob
      const diem: Array<[number, number]> = new Array(N);
      for (let i = 0; i < N; i++) {
        const r = (A[i] + (B[i] - A[i]) * p) * R;
        const a = (i / N) * 2 * Math.PI + goc;
        diem[i] = [x + r * Math.cos(a), y + r * Math.sin(a)];
      }
      g.beginPath();
      g.moveTo((diem[N - 1][0] + diem[0][0]) / 2, (diem[N - 1][1] + diem[0][1]) / 2);
      for (let i = 0; i < N; i++) {
        const [px, py] = diem[i];
        const [qx, qy] = diem[(i + 1) % N];
        g.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
      }
      g.closePath();

      // Rotating red -> orange -> yellow gradient fill + soft warm glow
      const h = isStatic ? Math.PI / 4 : (t / CHU_KY_MAU) * 2 * Math.PI + Math.PI / 4;
      const dx = Math.cos(h) * R * 1.1;
      const dy = Math.sin(h) * R * 1.1;
      const dai = g.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
      MAU.forEach((m, i) => dai.addColorStop(i / (MAU.length - 1), m));
      g.fillStyle = dai;
      g.shadowColor = 'rgba(255, 90, 0, 0.55)';
      g.shadowBlur = R * 0.42;
      g.fill();
      g.shadowBlur = 0;

      // Vector stroke icon inside morphing shape
      const s = isStatic ? 9 : t - tacVu.luc;
      const dangXoa = !isStatic && s < 0.28;
      const tenIcon = dangXoa ? tacVuCu.icon : tacVu.icon;
      const phan = isStatic
        ? 1
        : dangXoa
          ? 1 - tron(s / 0.28)
          : tron((s - 0.28) / 0.6);

      const segs = icons[tenIcon] || icons.bongDen;
      if (segs && phan >= 0.01) {
        g.save();
        g.translate(x, y);
        const k = (R / 100) * 1.12 * (0.75 + 0.25 * phan);
        g.scale(k, k);
        g.strokeStyle = MAU_KY_HIEU;
        g.lineWidth = 10.5;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.shadowColor = 'rgba(120, 10, 0, 0.55)';
        g.shadowBlur = R * 0.09;
        g.shadowOffsetY = R * 0.035;
        for (const { hinh, dai: len } of segs) {
          g.setLineDash(phan < 0.999 ? [len * phan, len] : []);
          g.stroke(hinh);
        }
        g.restore();
      }

      // Left-aligned dimmed white text with moving light shimmer sweep (truncated cleanly if narrow)
      const textX = x + R0 * 1.3 + 10 * d;
      const maxTextW = Math.max(0, canvas.width - textX - 6 * d);
      g.font = `500 ${fontSize * d}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
      g.textBaseline = 'middle';

      const formatLabel = (chu: string, iconKey: string) =>
        iconKey === 'xong' || chu.endsWith('...') || chu.endsWith('…') ? chu : `${chu}...`;

      const fullCurrent = formatLabel(tacVu.chu, tacVu.icon);
      const displayCurrent = fitTextWithEllipsis(g, fullCurrent, maxTextW);
      if (!displayCurrent) return;

      if (isStatic) {
        g.save();
        g.fillStyle = 'rgba(255, 255, 255, 0.92)';
        g.fillText(displayCurrent, textX, y);
        g.restore();
        return;
      }

      const vao = tron((t - tacVu.luc) / 0.45);
      const textW = g.measureText(displayCurrent).width;
      const nua = 48 * d;
      const tam = textX - nua + (textW + 2 * nua) * ((t % GIAY_MOI_TIA) / GIAY_MOI_TIA);
      const tia = g.createLinearGradient(tam - nua, 0, tam + nua, 0);
      tia.addColorStop(0, 'rgba(255,255,255,0.42)');
      tia.addColorStop(0.5, 'rgba(255,255,255,1)');
      tia.addColorStop(1, 'rgba(255,255,255,0.42)');

      g.save();
      g.fillStyle = tia;
      g.globalAlpha = vao;
      g.fillText(displayCurrent, textX, y + (1 - vao) * 10 * d);

      const oldAlpha = 1 - tron((t - tacVu.luc) / 0.25);
      if (oldAlpha > 0.01 && tacVuCu.chu !== tacVu.chu) {
        const displayOld = fitTextWithEllipsis(
          g,
          formatLabel(tacVuCu.chu, tacVuCu.icon),
          maxTextW
        );
        if (displayOld) {
          g.globalAlpha = oldAlpha;
          g.fillText(displayOld, textX, y - vao * 14 * d);
        }
      }
      g.restore();
    },
    [fontSize, radius]
  );

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const startLoop = useCallback(() => {
    if (destroyedRef.current || !visibleRef.current || reducedMotionRef.current) return;
    if (rafIdRef.current !== null) return;
    const tick = (now: number) => {
      if (destroyedRef.current || !visibleRef.current || reducedMotionRef.current) {
        rafIdRef.current = null;
        return;
      }
      if (startTimeRef.current === null) startTimeRef.current = now;
      const elapsed = (now - startTimeRef.current) / 1000;
      gioRef.current = elapsed;
      drawFrame(elapsed, false);
      rafIdRef.current = requestAnimationFrame(tick);
    };
    rafIdRef.current = requestAnimationFrame(tick);
  }, [drawFrame]);

  const applyTask = useCallback(
    (tenTacVu: string, bieuTuong?: TamiLoaderIcon | string) => {
      if (destroyedRef.current) return;
      const cleanLabel = (tenTacVu || '').trim() || 'Thinking';
      const nextIcon = normalizeIconForVariant(variantRef.current, bieuTuong);
      const curr = tacVuRef.current;
      if (curr.chu === cleanLabel && curr.icon === nextIcon) return;

      tacVuCuRef.current = curr;
      tacVuRef.current = {
        chu: cleanLabel,
        icon: nextIcon,
        luc: gioRef.current,
      };
      setSrText(cleanLabel);

      if (reducedMotionRef.current) {
        drawFrame(0, true);
      }
    },
    [drawFrame]
  );

  const destroy = useCallback(() => {
    destroyedRef.current = true;
    stopLoop();
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [stopLoop]);

  useImperativeHandle(
    ref,
    () => ({
      setTask: applyTask,
      destroy,
    }),
    [applyTask, destroy]
  );

  // Sync declarative props cleanly (atomic text + icon update)
  useEffect(() => {
    const nextLabel = (label || '').trim() || 'Thinking';
    const nextIcon = normalizeIconForVariant(variant, icon);
    applyTask(nextLabel, nextIcon);
  }, [applyTask, icon, label, variant]);

  // Lifecycle: ResizeObserver, IntersectionObserver, reduced-motion, visibilitychange
  useEffect(() => {
    destroyedRef.current = false;
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const rect = container.getBoundingClientRect();
      const targetH = Math.ceil(radius * 2.6 + 10);
      cssSizeRef.current = {
        w: Math.max(120, Math.round(rect.width || 280)),
        h: targetH,
      };
      if (reducedMotionRef.current) {
        drawFrame(0, true);
      }
    };
    measure();

    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    reducedMotionRef.current = Boolean(mql?.matches);

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
      if (e.matches) {
        stopLoop();
        drawFrame(0, true);
      } else if (visibleRef.current && !document.hidden) {
        startLoop();
      }
    };
    mql?.addEventListener?.('change', handleMotionChange);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measure())
        : null;
    ro?.observe(container);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              const isVisible = entry ? entry.isIntersecting : true;
              visibleRef.current = isVisible;
              if (!isVisible) {
                stopLoop();
              } else if (reducedMotionRef.current) {
                drawFrame(0, true);
              } else if (!document.hidden) {
                startLoop();
              }
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(container);

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else if (visibleRef.current) {
        if (reducedMotionRef.current) drawFrame(0, true);
        else startLoop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    if (reducedMotionRef.current) {
      drawFrame(0, true);
    } else if (!document.hidden) {
      startLoop();
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      mql?.removeEventListener?.('change', handleMotionChange);
      ro?.disconnect();
      io?.disconnect();
      destroy();
    };
  }, [destroy, drawFrame, radius, startLoop, stopLoop]);

  const heightPx = Math.ceil(radius * 2.6 + 10);

  return (
    <div
      ref={containerRef}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`relative w-full min-w-0 max-w-full overflow-hidden bg-transparent ${className}`}
      style={{ height: heightPx }}
      title={srText}
    >
      <span className="sr-only">{srText}</span>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block w-full h-full bg-transparent"
      />
    </div>
  );
});
