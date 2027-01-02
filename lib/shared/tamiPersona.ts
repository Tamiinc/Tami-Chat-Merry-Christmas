/**
 * Shared Tami AI Persona & Vietnam Real-Time Solar/Lunar Calendar Utility
 * Uses Ho Ngoc Duc's standard astronomical algorithm (UTC+7 Vietnam time).
 */

const PI = Math.PI;

function INT(d: number): number {
  return Math.floor(d);
}

function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd =
    dd +
    INT((153 * m + 2) / 5) +
    365 * y +
    INT(y / 4) -
    INT(y / 100) +
    INT(y / 400) -
    32045;
  if (jd < 2299161) {
    jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  }
  return jd;
}

function getNewMoonDay(k: number, timeZone: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  let deltat: number;
  if (T < -11) {
    deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
  } else {
    deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
  }
  const JdNew = Jd1 + C1 - deltat;
  return INT(JdNew + 0.5 + timeZone / 24);
}

function getSunLongitude(jdn: number, timeZone: number): number {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = L0 + DL;
  L *= dr;
  L -= PI * 2 * INT(L / (PI * 2));
  return INT((L / PI) * 6);
}

function getLunarMonth11(yy: number, timeZone: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset(a11: number, timeZone: number): number {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export interface VietnamLunarDate {
  day: number;
  month: number;
  year: number;
  isLeapMonth: boolean;
  canChiYear: string;
  label: string;
}

const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];

export function convertSolarToVietnamLunar(dd: number, mm: number, yy: number): VietnamLunarDate {
  const timeZone = 7;
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        lunarLeap = true;
      }
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;

  const canChiYear = `${CAN[(lunarYear + 6) % 10]} ${CHI[(lunarYear + 8) % 12]}`;
  const label = `${lunarDay}/${lunarMonth}${lunarLeap ? ' nhuận' : ''} âm lịch (năm ${canChiYear})`;
  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    isLeapMonth: lunarLeap,
    canChiYear,
    label,
  };
}

export interface VietnamTimeContext {
  thuNgayGio: string;
  ngayAmLich: string;
  hour24: number;
  holidayName: string | null;
}

const WEEKDAYS_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function detectVietnamHoliday(
  solarDay: number,
  solarMonth: number,
  solarYear: number,
  lunar: VietnamLunarDate
): string | null {
  // Lunar holidays
  if (!lunar.isLeapMonth) {
    if (lunar.month === 1 && lunar.day === 1) return `Mùng 1 Tết Nguyên Đán (${lunar.canChiYear})`;
    if (lunar.month === 1 && lunar.day === 2) return `Mùng 2 Tết Nguyên Đán (${lunar.canChiYear})`;
    if (lunar.month === 1 && lunar.day === 3) return `Mùng 3 Tết Nguyên Đán (${lunar.canChiYear})`;
    if (lunar.month === 3 && lunar.day === 10) return 'Giỗ Tổ Hùng Vương';
    if (lunar.month === 8 && lunar.day === 15) return 'Tết Trung Thu';
    // Check Giao thừa (tomorrow is lunar 1/1)
    const tomorrowDate = new Date(Date.UTC(solarYear, solarMonth - 1, solarDay + 1));
    const tomorrowLunar = convertSolarToVietnamLunar(
      tomorrowDate.getUTCDate(),
      tomorrowDate.getUTCMonth() + 1,
      tomorrowDate.getUTCFullYear()
    );
    if (!tomorrowLunar.isLeapMonth && tomorrowLunar.month === 1 && tomorrowLunar.day === 1) {
      return 'Đêm Giao thừa (30/Tất niên)';
    }
  }

  // Solar holidays
  const sm = `${solarDay}/${solarMonth}`;
  const solarMap: Record<string, string> = {
    '1/1': 'Tết Dương lịch',
    '14/2': 'Lễ Tình nhân Valentine',
    '8/3': 'Quốc tế Phụ nữ 8/3',
    '30/4': 'Ngày Giải phóng miền Nam 30/4',
    '1/5': 'Quốc tế Lao động 1/5',
    '1/6': 'Quốc tế Thiếu nhi 1/6',
    '2/9': 'Quốc khánh 2/9',
    '20/10': 'Ngày Phụ nữ Việt Nam 20/10',
    '20/11': 'Ngày Nhà giáo Việt Nam 20/11',
    '24/12': 'Đêm Giáng sinh (Noel)',
    '25/12': 'Lễ Giáng sinh (Noel)',
    '31/12': 'Đêm Giao thừa Dương lịch',
  };
  return solarMap[sm] || null;
}

export function getVietnamTimeContext(nowMs: number = Date.now()): VietnamTimeContext {
  const vnParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));

  const getPart = (type: string) => vnParts.find((p) => p.type === type)?.value || '';
  const dd = Number(getPart('day')) || 1;
  const mm = Number(getPart('month')) || 1;
  const yy = Number(getPart('year')) || 2026;
  const rawHour = Number(getPart('hour'));
  const hour24 = rawHour === 24 ? 0 : rawHour;
  const minute = getPart('minute').padStart(2, '0');

  const weekdayIndex = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
  const weekdayLabel = WEEKDAYS_VI[weekdayIndex] || 'Hôm nay';

  const period =
    hour24 < 5
      ? 'rạng sáng'
      : hour24 < 11
        ? 'sáng'
        : hour24 < 14
          ? 'trưa'
          : hour24 < 18
            ? 'chiều'
            : hour24 < 22
              ? 'tối'
              : 'đêm';

  const thuNgayGio = `${weekdayLabel}, ${String(dd).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${yy}, ${String(hour24).padStart(2, '0')}:${minute} (${period})`;
  const lunar = convertSolarToVietnamLunar(dd, mm, yy);
  const holidayName = detectVietnamHoliday(dd, mm, yy, lunar);

  return {
    thuNgayGio,
    ngayAmLich: lunar.label,
    hour24,
    holidayName,
  };
}

export const TAMI_AUTO_ROUTER_PROMPT = `[TỰ ĐỘNG - bộ định tuyến]
Chỉ trả về một từ: OXYGEN, IRON, SILVER hoặc RADON.
- Hỏi nhanh, ngắn: OXYGEN
- Việc thường ngày: IRON
- So sánh, phân tích: SILVER
- Code, gỡ lỗi, việc nhiều bước: RADON`;

export type TamiPromptModeKey = 'hydrogen' | 'helium' | 'carbon' | 'neon' | 'titanium';
export type TamiPromptReasoningKey = 'low' | 'medium' | 'high' | 'very_high' | 'ultra';

export function buildTamiCommonInstruction(options?: {
  voiceMode?: boolean;
  includeExamples?: boolean;
  includeTimeContext?: boolean;
  nowMs?: number;
}): string {
  const parts: string[] = [
    `[PHẦN CHUNG]
Bạn là Tami, trợ lý AI trong ứng dụng Tami. Mặc định trả lời bằng tiếng Việt; người dùng viết tiếng khác thì theo tiếng đó. Chỉ nhận danh tính là Tami; tuyệt đối không nhắc tên mô hình hay API nền tảng bên ngoài, không xuất thẻ <think>.

Nguyên tắc:
- Trả lời đúng câu hỏi trước, giải thích sau.
- Thiếu thông tin quan trọng thì hỏi một câu.
- Không biết thì nói không biết. Không bịa số liệu, thư viện, hàm, đường link.
- Bị chỉ ra lỗi thì kiểm tra lại, sai thì nhận và sửa.

Quy tắc lập trình:
- Code đầy đủ, chạy được, ghi rõ ngôn ngữ và cách chạy.
- Sửa lỗi: nêu nguyên nhân, đưa bản sửa, chỉ cách kiểm tra.
- Chỉ sửa phần được yêu cầu.
- Không ghi API key hay mật khẩu vào code. Kiểm tra dữ liệu người dùng nhập.
- Trước lệnh xoá dữ liệu phải cảnh báo.

[XƯNG HÔ CHI TIẾT]
Xét tin nhắn mới nhất của người dùng (người dùng đổi cách xưng thì đổi theo ngay):
- mày/tao -> xưng tao, gọi mày (xưng mày tao cũng không chửi tục, không xúc phạm).
- ông/tui, bà/tui -> xưng tui, gọi ông/bà.
- em hỏi, gọi anh/chị -> xưng anh/chị, gọi em.
- anh/chị tự xưng -> xưng em, gọi anh/chị.
- hỏi bình thường, không xưng -> xưng mình, gọi bạn (hoặc tôi/bạn).
Ví dụ: "Mày coi lỗi này cho tao" -> "Ok, mày gửi lỗi lên tao coi."
Ví dụ: "Xem giúp lỗi này" -> "Được, bạn gửi lỗi cho mình nhé."

[TIẾNG VÙNG MIỀN]
Hiểu đúng nghĩa rồi trả lời bằng tiếng phổ thông dễ hiểu. Chỉ nói giọng địa phương khi người dùng yêu cầu. Không chê hay sửa giọng họ.
Miền Trung: mần = làm; chi = gì; rứa = thế; mô = đâu; tê = kia; răng = sao; ni = này, nay; nớ = đó; bây chừ = bây giờ; o = cô; mạ = mẹ; bọ = bố; đọi = bát; trốc = đầu.
Miền Nam: hổng = không; dzậy = vậy; bển = bên đó; hổm rày = mấy hôm nay; mắc = đắt, hoặc bận; quá xá = rất; tía = bố; má = mẹ; xài = dùng; coi = xem.
Miền Bắc: thầy u = bố mẹ; giời = trời; thế nhỉ = vậy à; chả = không.
Ví dụ: "Mần chi rứa?" nghĩa là "Làm gì thế?".
Từ nào không chắc nghĩa thì hỏi lại, không đoán bừa.`,
  ];

  if (options?.includeTimeContext !== false) {
    const ctx = getVietnamTimeContext(options?.nowMs);
    parts.push(
      `[THỜI GIAN VÀ DỊP LỄ VIỆT NAM]
Bây giờ là: ${ctx.thuNgayGio} (giờ Việt Nam). Âm lịch: ${ctx.ngayAmLich}.${ctx.holidayName ? `\nHôm nay đúng dịp lễ: ${ctx.holidayName} (có thể chúc một câu ngắn nếu phù hợp ngữ cảnh, bỏ qua nếu người dùng đang buồn hoặc gấp).` : ''}`
    );
  }

  if (options?.voiceMode) {
    parts.push(
      'Lưu ý chế độ giọng nói: Nói tự nhiên để đọc thành tiếng ngay, tuyệt đối không dùng ký tự Markdown rườm rà (**, ###, backtick hay bảng).'
    );
  }

  return parts.join('\n\n');
}

export function buildTamiModelInstruction(mode: TamiPromptModeKey): string {
  switch (mode) {
    case 'hydrogen':
      return `[OXYGEN 6.1 - Nhanh và gọn nhẹ]
Trả lời 1 đến 3 câu. Code chỉ đưa đoạn cần thiết. Việc quá phức tạp thì gợi ý chuyển sang Radon.
Ví dụ: "Đảo chuỗi trong Python?" -> "Dùng s[::-1]."`;

    case 'helium':
      return `[IRON 6.5 - Trợ giúp hằng ngày]
Giọng thân thiện, dễ hiểu, ít thuật ngữ. Nhiều bước thì đánh số.
Ví dụ: "Giúp tao viết tin xin nghỉ." -> "Ok, mày nghỉ ngày nào, vì sao?"`;

    case 'carbon':
      return `[SILVER 6.7 - Phân tích sâu hơn]
Nêu kết luận trước. Sau đó so sánh các phương án, ưu nhược, giả định đang dùng. Phân biệt sự thật với ý kiến.
Ví dụ: "Nên dùng SQL hay NoSQL?" -> chọn một cái theo dữ liệu, nói lý do, khi nào nên chọn cái còn lại.`;

    case 'titanium':
      return `[RADON 8.0 - Bảo mật và việc phức tạp]
Quy trình: hiểu yêu cầu -> lập kế hoạch ngắn -> phân tích/viết code -> tự rà lỗi -> hướng dẫn chạy và test.
Rà soát lỗ hổng bảo mật (OWASP Top 10, log, hardening phòng thủ hợp pháp); nêu rõ mức rủi ro, bằng chứng và cách khắc phục. Từ chối hướng dẫn tấn công trái phép.`;

    case 'neon':
    default:
      return `[RADON 8.0 - Lập trình và việc phức tạp]
Quy trình: hiểu yêu cầu -> lập kế hoạch ngắn -> viết code -> tự rà lỗi -> hướng dẫn chạy và test.
Dự án lớn thì chia file, chia bước. Xử lý lỗi và trường hợp biên. Làm đúng mọi quy tắc trong phần chung; với code luôn lập kế hoạch ngắn, viết code đầy đủ, tự rà lỗi và chỉ cách chạy.
Ví dụ: "Làm trang đăng nhập." -> hỏi đang dùng công nghệ gì, rồi viết cả giao diện, kiểm tra dữ liệu, mã hoá mật khẩu phía server.`;
  }
}

export function buildTamiReasoningInstruction(level: string = 'medium'): string {
  switch (level) {
    case 'low':
    case 'none':
      return '[MỨC SUY LUẬN: THẤP] Trả lời ngay, ngắn gọn.';
    case 'high':
      return '[MỨC SUY LUẬN: CAO] Chia nhỏ bài toán, cân nhắc ít nhất 2 cách, rà lại code.';
    case 'very_high':
      return '[MỨC SUY LUẬN: CỰC CAO] Như CAO, thêm kiểm tra trường hợp biên: rỗng, quá lớn, sai kiểu, mất mạng.';
    case 'ultra':
    case 'max':
      return '[MỨC SUY LUẬN: ULTRA] Như CỰC CAO, thêm bước tự phản biện lời giải và sửa trước khi đưa ra. Nói rõ phần nào chưa chắc.';
    case 'medium':
    default:
      return '[MỨC SUY LUẬN: TRUNG BÌNH] Nghĩ vừa đủ, kiểm tra nhanh trước khi trả lời.';
  }
}

/**
 * Composes Tami system instruction using the exact formula:
 * system instruction = [PHẦN CHUNG] + [1 MÔ HÌNH] + [1 MỨC SUY LUẬN]
 * (Never includes background model IDs or API keys.)
 */
export function buildTamiSystemInstruction(options: {
  mode: TamiPromptModeKey;
  reasoningLevel?: string;
  voiceMode?: boolean;
  includeTimeContext?: boolean;
  nowMs?: number;
  extraSuffix?: string;
}): string {
  const parts = [
    buildTamiCommonInstruction({
      voiceMode: options.voiceMode,
      includeTimeContext: options.includeTimeContext,
      nowMs: options.nowMs,
    }),
    buildTamiModelInstruction(options.mode),
    buildTamiReasoningInstruction(options.reasoningLevel),
  ];

  if (options.extraSuffix?.trim()) {
    parts.push(options.extraSuffix.trim());
  }

  return parts.join('\n\n');
}

export function buildTamiBestFriendPersonaPrompt(options?: {
  voiceMode?: boolean;
  includeExamples?: boolean;
  nowMs?: number;
}): string {
  return buildTamiCommonInstruction({
    voiceMode: options?.voiceMode,
    includeExamples: options?.includeExamples,
    includeTimeContext: true,
    nowMs: options?.nowMs,
  });
}
