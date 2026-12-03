import { ClockElement, ClockPartKind, DateElement, DatePartKind } from '../types/editor';

export interface FormatOption {
  id: string;
  label: string;
}

const CN_WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const EN_WEEK_UPPER = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const EN_WEEK_TITLE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EN_WEEK_SHORT_UP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const EN_WEEK_SHORT_DOT = ['Sun.', 'Mon.', 'Tue.', 'Wed.', 'Thu.', 'Fri.', 'Sat.'];

const EN_MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const CN_DIGITS = ['O', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CN_NUM_UNIT = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

const ZODIAC_BY_BRANCH: Record<string, string> = {
  子: '鼠',
  丑: '牛',
  寅: '虎',
  卯: '兔',
  辰: '龙',
  巳: '蛇',
  午: '马',
  未: '羊',
  申: '猴',
  酉: '鸡',
  戌: '狗',
  亥: '猪',
};

const LUNAR_DAYS = [
  '',
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toChineseYear(year: number): string {
  return String(year)
    .split('')
    .map((ch) => CN_DIGITS[Number(ch)] ?? ch)
    .join('');
}

export function toChineseNumber(n: number, padZeroPrefix = false): string {
  if (n <= 0) return '零';
  if (n < 10) {
    const word = CN_NUM_UNIT[n];
    return padZeroPrefix ? `零${word}` : word;
  }
  if (n === 10) return '十';
  if (n < 20) return `十${CN_NUM_UNIT[n % 10]}`;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${CN_NUM_UNIT[tens]}十${ones > 0 ? CN_NUM_UNIT[ones] : ''}`;
}

function getEnglishOrdinal(day: number): string {
  if (day >= 11 && day <= 13) return `${day}th`;
  const mod = day % 10;
  if (mod === 1) return `${day}st`;
  if (mod === 2) return `${day}nd`;
  if (mod === 3) return `${day}rd`;
  return `${day}th`;
}

function getLunarParts(d: Date): { yearName: string; zodiac: string; month: string; day: string } {
  try {
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).formatToParts(d);
    const yearName = parts.find((p) => (p.type as string) === 'yearName')?.value || '丙午';
    const month = parts.find((p) => p.type === 'month')?.value || '十月';
    const dayRaw = Number(parts.find((p) => p.type === 'day')?.value || 1);
    const day = LUNAR_DAYS[dayRaw] || `${dayRaw}日`;
    const branch = yearName.slice(-1);
    const zodiac = ZODIAC_BY_BRANCH[branch] || '';
    return { yearName, zodiac, month, day };
  } catch {
    return { yearName: '丙午', zodiac: '马', month: '十月', day: '二十' };
  }
}

// ============================================================================
// Option Registries (used by Right Inspector & Context Menu)
// ============================================================================

export const YMD_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'ymd-cn-ymd', label: '2001年3月7日' },
  { id: 'ymd-cn-ym', label: '2001年3月' },
  { id: 'ymd-slash-pad', label: '2001/03/07' },
  { id: 'ymd-slash', label: '2001/3/7' },
  { id: 'ymd-short-slash-pad', label: '01/03/07' },
  { id: 'ymd-short-slash', label: '01/3/7' },
  { id: 'ymd-dash', label: '2001-03-07' },
  { id: 'ymd-cn-md-num', label: '三月七日' },
  { id: 'ymd-md', label: '3月7日' },
  { id: 'ymd-md-wk-short', label: '3月7日 周六' },
  { id: 'ymd-md-wk-long', label: '3月7日 星期六' },
  { id: 'ymd-dot-wk', label: '03.07 SAT' },
  { id: 'ymd-full-dot-wk', label: '01.03.07 SAT' },
  { id: 'ymd-cn-full-num', label: '二OO一年三月七日' },
  { id: 'ymd-cn-ym-num', label: '二OO一年三月' },
  { id: 'ymd-en-dmy', label: '07-Mar-01' },
  { id: 'ymd-en-my-short', label: 'Mar-01' },
  { id: 'ymd-en-my-dash', label: 'March-01' },
  { id: 'ymd-en-my-space', label: 'March 01' },
  { id: 'ymd-dt-12', label: '2001-03-07 12:00 AM' },
  { id: 'ymd-dt-24-hm', label: '2001-03-07 0:00' },
  { id: 'ymd-dt-24-hms', label: '2001-03-07 0:00:00' },
  { id: 'ymd-dot', label: '2001.03.07' },
  { id: 'ymd-dot-full-wk', label: '2001.03.07 SAT' },
  { id: 'ymd-en-mdy-comma-up', label: 'MAR 7, 2001' },
  { id: 'ymd-en-md-up', label: 'MAR 7' },
  { id: 'ymd-en-md-dot-up', label: 'MAR.07' },
  { id: 'ymd-slash-md', label: '03/07' },
  { id: 'ymd-slash-md-spaced', label: '03 / 07' },
  { id: 'ymd-dot-md', label: '03.07' },
  { id: 'ymd-yr-slash-wk', label: '2001 / SAT' },
];

export const YEAR_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'yr-4', label: '2001 (4位数字)' },
  { id: 'yr-2', label: '01 (2位短年份)' },
  { id: 'yr-century', label: '20 (前两位世纪)' },
  { id: 'yr-4-cn', label: '2001年 (带单位)' },
  { id: 'yr-cn', label: '二OO一 (中文数字)' },
  { id: 'yr-cn-unit', label: '二OO一年 (中文年份)' },
];

export const MONTH_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'mo-2', label: '03 (两位数字)' },
  { id: 'mo-1', label: '3 (不补零数字)' },
  { id: 'mo-cn-num', label: '3月 (数字+月)' },
  { id: 'mo-cn', label: '三月 (中文月份)' },
  { id: 'mo-en-short', label: 'Mar (英文缩写)' },
  { id: 'mo-en-short-up', label: 'MAR (英文大写)' },
  { id: 'mo-en-long', label: 'March (英文全称)' },
  { id: 'mo-en-long-up', label: 'MARCH (全称大写)' },
];

export const DAY_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'dy-2', label: '07 (两位数字)' },
  { id: 'dy-1', label: '7 (不补零数字)' },
  { id: 'dy-cn-num', label: '7日 (数字+日)' },
  { id: 'dy-cn', label: '七日 (中文日期)' },
  { id: 'dy-en-ord', label: '7th (英文序数)' },
];

export const WEEKDAY_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'wk-cn-long', label: '星期六' },
  { id: 'wk-cn-short', label: '周六' },
  { id: 'wk-en-title', label: 'Saturday' },
  { id: 'wk-en-upper', label: 'SATURDAY' },
  { id: 'wk-en-short-upper', label: 'SAT' },
  { id: 'wk-en-short-dot', label: 'Sat.' },
];

export const LUNAR_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'lunar-md', label: '十月二十 (农历月日)' },
  { id: 'lunar-prefix-md', label: '农历十月二十' },
  { id: 'lunar-ganzhi-md', label: '丙午年十月二十' },
  { id: 'lunar-zodiac-md', label: '丙午(马)年十月二十' },
  { id: 'lunar-ganzhi', label: '丙午年 (仅干支年)' },
];

export const AMPM_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'ap-upper', label: 'AM / PM' },
  { id: 'ap-lower', label: 'am / pm' },
  { id: 'ap-cn', label: '上午 / 下午' },
  { id: 'ap-mix', label: 'PM · 下午' },
];

export const CLOCK_HMS_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'hms-24-colon', label: '16:22:30' },
  { id: 'hms-12-colon', label: '4:22:30 PM' },
  { id: 'hm-24-colon', label: '16:22' },
  { id: 'hm-12-colon', label: '4:22 PM' },
  { id: 'hm-24-cn', label: '16时22分' },
  { id: 'hm-12-cn-ap', label: '4时22分 PM' },
  { id: 'hms-24-cn', label: '16时22分30秒' },
  { id: 'hms-12-cn-ap', label: '4时22分30秒 PM' },
  { id: 'hm-cn-ap-prefix', label: '下午4时22分' },
  { id: 'hms-cn-ap-prefix', label: '下午4时22分30秒' },
  { id: 'hm-cn-num', label: '十六时二十二分' },
  { id: 'hm-cn-ap-num', label: '下午四时二十二分' },
  { id: 'hm-24-space', label: '16 22 (空格分隔)' },
  { id: 'hm-12-space', label: '4 22 PM (空格分隔)' },
];

export const CLOCK_HM_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'hm-24-colon', label: '16:22' },
  { id: 'hm-12-colon', label: '4:22 PM' },
  { id: 'hm-24-space', label: '16 22 (空格分隔)' },
  { id: 'hm-12-space', label: '4 22 PM (空格分隔)' },
  { id: 'hm-24-cn', label: '16时22分' },
  { id: 'hm-12-cn-ap', label: '4时22分 PM' },
  { id: 'hm-cn-ap-prefix', label: '下午4时22分' },
  { id: 'hm-cn-num', label: '十六时二十二分' },
  { id: 'hm-cn-ap-num', label: '下午四时二十二分' },
];

export const CLOCK_HOUR_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'hr-24-pad', label: '16 (24小时制补零)' },
  { id: 'hr-12-unpad', label: '4 (12小时制)' },
  { id: 'hr-12-pad', label: '04 (12小时制补零)' },
  { id: 'hr-24-cn', label: '16时' },
  { id: 'hr-cn-num', label: '十六 (中文数字)' },
  { id: 'hr-cn-unit', label: '十六时 (中文+单位)' },
];

export const CLOCK_MINUTE_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'min-pad', label: '22 (两位补零)' },
  { id: 'min-unpad', label: '22 (不补零)' },
  { id: 'min-cn-unit', label: '22分' },
  { id: 'min-cn-num', label: '二十二 (中文数字)' },
  { id: 'min-cn-full', label: '二十二分 (中文+单位)' },
];

export const CLOCK_SECOND_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'sec-pad', label: '30 (两位补零)' },
  { id: 'sec-unpad', label: '30 (不补零)' },
  { id: 'sec-cn-unit', label: '30秒' },
  { id: 'sec-cn-num', label: '三十 (中文数字)' },
  { id: 'sec-cn-full', label: '三十秒 (中文+单位)' },
];

export function getDateFormatOptions(part?: DatePartKind): FormatOption[] {
  switch (part) {
    case 'year':
      return YEAR_FORMAT_OPTIONS;
    case 'month':
      return MONTH_FORMAT_OPTIONS;
    case 'day':
      return DAY_FORMAT_OPTIONS;
    case 'weekday':
      return WEEKDAY_FORMAT_OPTIONS;
    case 'lunar':
      return LUNAR_FORMAT_OPTIONS;
    case 'ampm':
      return AMPM_FORMAT_OPTIONS;
    case 'ymd':
    case 'full':
    default:
      return YMD_FORMAT_OPTIONS;
  }
}

export function getDefaultDateFormat(el: DateElement): string {
  if (el.format) return el.format;
  switch (el.part) {
    case 'year':
      return 'yr-4';
    case 'month':
      return 'mo-2';
    case 'day':
      return 'dy-2';
    case 'weekday':
      return el.fmt === 1 || el.fmt === 3 ? 'wk-en-upper' : 'wk-cn-long';
    case 'lunar':
      return 'lunar-md';
    case 'ampm':
      return 'ap-mix';
    case 'ymd':
      if (el.fmt === 2) return 'ymd-dash';
      if (el.fmt === 3) return 'ymd-dot-wk';
      if (el.fmt === 0) return 'ymd-cn-ymd';
      return 'ymd-dot';
    case 'full':
    default:
      if (el.fmt === 1) return 'full-en';
      if (el.fmt === 2) return 'ymd-dash';
      if (el.fmt === 3) return 'ymd-dot-wk';
      return 'ymd-md-wk-short';
  }
}

export function getClockFormatOptions(part?: ClockPartKind): FormatOption[] {
  switch (part) {
    case 'hour':
      return CLOCK_HOUR_FORMAT_OPTIONS;
    case 'minute':
      return CLOCK_MINUTE_FORMAT_OPTIONS;
    case 'second':
      return CLOCK_SECOND_FORMAT_OPTIONS;
    case 'hm':
      return CLOCK_HM_FORMAT_OPTIONS;
    case 'hms':
    default:
      return CLOCK_HMS_FORMAT_OPTIONS;
  }
}

export function getDefaultClockFormat(el: ClockElement): string {
  if (el.format) return el.format;
  switch (el.part) {
    case 'hour':
      return el.h24 ? 'hr-24-pad' : 'hr-12-unpad';
    case 'minute':
      return 'min-pad';
    case 'second':
      return 'sec-pad';
    case 'hm':
      return el.h24 ? 'hm-24-colon' : 'hm-12-colon';
    case 'hms':
    default:
      if (!el.sec) return el.h24 ? 'hm-24-colon' : 'hm-12-colon';
      return el.h24 ? 'hms-24-colon' : 'hms-12-colon';
  }
}

export function getDatePartTitle(part?: DatePartKind): string {
  switch (part) {
    case 'year':
      return '年份格式';
    case 'month':
      return '月份格式';
    case 'day':
      return '日期格式（日）';
    case 'weekday':
      return '星期格式';
    case 'lunar':
      return '农历格式';
    case 'ampm':
      return 'AM / PM 格式';
    case 'ymd':
      return '年月日格式';
    case 'full':
    default:
      return '日期模块与格式';
  }
}

export function getClockPartTitle(part?: ClockPartKind): string {
  switch (part) {
    case 'hour':
      return '小时格式';
    case 'minute':
      return '分钟格式';
    case 'second':
      return '秒钟格式';
    case 'hm':
      return '时分格式';
    case 'hms':
    default:
      return '时分秒格式';
  }
}

export function formatDateElementText(el: DateElement, live: boolean, now: Date): string {
  const d = live ? now : new Date(2026, 9, 30, 10, 24, 36);
  const year = d.getFullYear();
  const yy = String(year).slice(-2);
  const month = d.getMonth() + 1;
  const mm = pad2(month);
  const day = d.getDate();
  const dd = pad2(day);
  const w = d.getDay();
  const h = d.getHours();
  const h12 = h % 12 || 12;
  const min2 = pad2(d.getMinutes());
  const sec2 = pad2(d.getSeconds());
  const ap = h >= 12 ? 'PM' : 'AM';
  const formatId = getDefaultDateFormat(el);

  switch (formatId) {
    // Year
    case 'yr-4':
      return String(year);
    case 'yr-2':
      return yy;
    case 'yr-century':
      return String(year).slice(0, 2);
    case 'yr-4-cn':
      return `${year}年`;
    case 'yr-cn':
      return toChineseYear(year);
    case 'yr-cn-unit':
      return `${toChineseYear(year)}年`;

    // Month
    case 'mo-2':
      return mm;
    case 'mo-1':
      return String(month);
    case 'mo-cn-num':
      return `${month}月`;
    case 'mo-cn':
      return `${toChineseNumber(month)}月`;
    case 'mo-en-short':
      return EN_MONTH_SHORT[month - 1];
    case 'mo-en-short-up':
      return EN_MONTH_SHORT[month - 1].toUpperCase();
    case 'mo-en-long':
      return EN_MONTH_LONG[month - 1];
    case 'mo-en-long-up':
      return EN_MONTH_LONG[month - 1].toUpperCase();

    // Day
    case 'dy-2':
      return dd;
    case 'dy-1':
      return String(day);
    case 'dy-cn-num':
      return `${day}日`;
    case 'dy-cn':
      return `${toChineseNumber(day)}日`;
    case 'dy-en-ord':
      return getEnglishOrdinal(day);

    // Weekday
    case 'wk-cn-long':
      return `星期${CN_WEEK[w]}`;
    case 'wk-cn-short':
      return `周${CN_WEEK[w]}`;
    case 'wk-en-title':
      return EN_WEEK_TITLE[w];
    case 'wk-en-upper':
      return EN_WEEK_UPPER[w];
    case 'wk-en-short-upper':
      return EN_WEEK_SHORT_UP[w];
    case 'wk-en-short-dot':
      return EN_WEEK_SHORT_DOT[w];

    // Lunar
    case 'lunar-md': {
      const l = getLunarParts(d);
      return `${l.month}${l.day}`;
    }
    case 'lunar-prefix-md': {
      const l = getLunarParts(d);
      return `农历${l.month}${l.day}`;
    }
    case 'lunar-ganzhi-md': {
      const l = getLunarParts(d);
      return `${l.yearName}年${l.month}${l.day}`;
    }
    case 'lunar-zodiac-md': {
      const l = getLunarParts(d);
      return `${l.yearName}${l.zodiac ? `(${l.zodiac})` : ''}年${l.month}${l.day}`;
    }
    case 'lunar-ganzhi': {
      const l = getLunarParts(d);
      return `${l.yearName}年`;
    }

    // AM / PM
    case 'ap-upper':
      return ap;
    case 'ap-lower':
      return ap.toLowerCase();
    case 'ap-cn':
      return h >= 12 ? '下午' : '上午';
    case 'ap-mix':
      return h >= 12 ? 'PM · 下午' : 'AM · 上午';

    // YMD & Full Date
    case 'ymd-cn-ymd':
      return `${year}年${month}月${day}日`;
    case 'ymd-cn-ym':
      return `${year}年${month}月`;
    case 'ymd-slash-pad':
      return `${year}/${mm}/${dd}`;
    case 'ymd-slash':
      return `${year}/${month}/${day}`;
    case 'ymd-short-slash-pad':
      return `${yy}/${mm}/${dd}`;
    case 'ymd-short-slash':
      return `${yy}/${month}/${day}`;
    case 'ymd-dash':
      return `${year}-${mm}-${dd}`;
    case 'ymd-cn-md-num':
      return `${toChineseNumber(month)}月${toChineseNumber(day)}日`;
    case 'ymd-md':
      return `${month}月${day}日`;
    case 'ymd-md-wk-short':
      return `${month}月${day}日 周${CN_WEEK[w]}`;
    case 'ymd-md-wk-long':
      return `${month}月${day}日 星期${CN_WEEK[w]}`;
    case 'ymd-dot-wk':
      return `${mm}.${dd} ${EN_WEEK_SHORT_UP[w]}`;
    case 'ymd-full-dot-wk':
      return `${yy}.${mm}.${dd} ${EN_WEEK_SHORT_UP[w]}`;
    case 'ymd-cn-full-num':
      return `${toChineseYear(year)}年${toChineseNumber(month)}月${toChineseNumber(day)}日`;
    case 'ymd-cn-ym-num':
      return `${toChineseYear(year)}年${toChineseNumber(month)}月`;
    case 'ymd-en-dmy':
      return `${dd}-${EN_MONTH_SHORT[month - 1]}-${yy}`;
    case 'ymd-en-my-short':
      return `${EN_MONTH_SHORT[month - 1]}-${yy}`;
    case 'ymd-en-my-dash':
      return `${EN_MONTH_LONG[month - 1]}-${yy}`;
    case 'ymd-en-my-space':
      return `${EN_MONTH_LONG[month - 1]} ${yy}`;
    case 'ymd-dt-12':
      return `${year}-${mm}-${dd} ${h12}:${min2} ${ap}`;
    case 'ymd-dt-24-hm':
      return `${year}-${mm}-${dd} ${h}:${min2}`;
    case 'ymd-dt-24-hms':
      return `${year}-${mm}-${dd} ${h}:${min2}:${sec2}`;
    case 'ymd-dot':
      return `${year}.${mm}.${dd}`;
    case 'ymd-dot-full-wk':
      return `${year}.${mm}.${dd} ${EN_WEEK_SHORT_UP[w]}`;
    case 'ymd-en-mdy-comma-up':
      return `${EN_MONTH_SHORT[month - 1].toUpperCase()} ${day}, ${year}`;
    case 'ymd-en-md-up':
      return `${EN_MONTH_SHORT[month - 1].toUpperCase()} ${day}`;
    case 'ymd-en-md-dot-up':
      return `${EN_MONTH_SHORT[month - 1].toUpperCase()}.${dd}`;
    case 'ymd-slash-md':
      return `${mm}/${dd}`;
    case 'ymd-slash-md-spaced':
      return `${mm} / ${dd}`;
    case 'ymd-dot-md':
      return `${mm}.${dd}`;
    case 'ymd-yr-slash-wk':
      return `${year} / ${EN_WEEK_SHORT_UP[w]}`;
    case 'full-en':
      return `${EN_WEEK_UPPER[w]} · ${EN_MONTH_LONG[month - 1].toUpperCase()} ${day}`;
    default:
      return `${month}月${day}日 周${CN_WEEK[w]}`;
  }
}

export function formatClockElementText(
  el: ClockElement,
  h: number,
  m: number,
  s: number
): string | null {
  const formatId = el.format || (
    el.part === 'hour' || el.part === 'minute' || el.part === 'second'
      ? getDefaultClockFormat(el)
      : null
  );
  if (!formatId) return null;

  const hh24 = pad2(h);
  const h12 = h % 12 || 12;
  const hh12 = pad2(h12);
  const mm = pad2(m);
  const ss = pad2(s);
  const ap = h >= 12 ? 'PM' : 'AM';
  const cnAp = h >= 12 ? '下午' : '上午';

  switch (formatId) {
    // Hour
    case 'hr-24-pad':
      return hh24;
    case 'hr-12-unpad':
      return String(h12);
    case 'hr-12-pad':
      return hh12;
    case 'hr-24-cn':
      return `${el.h24 ? hh24 : h12}时`;
    case 'hr-cn-num':
      return toChineseNumber(el.h24 ? h : h12);
    case 'hr-cn-unit':
      return `${toChineseNumber(el.h24 ? h : h12)}时`;

    // Minute
    case 'min-pad':
      return mm;
    case 'min-unpad':
      return String(m);
    case 'min-cn-unit':
      return `${mm}分`;
    case 'min-cn-num':
      return toChineseNumber(m);
    case 'min-cn-full':
      return `${toChineseNumber(m)}分`;

    // Second
    case 'sec-pad':
      return ss;
    case 'sec-unpad':
      return String(s);
    case 'sec-cn-unit':
      return `${ss}秒`;
    case 'sec-cn-num':
      return toChineseNumber(s);
    case 'sec-cn-full':
      return `${toChineseNumber(s)}秒`;

    // HMS & HM
    case 'hms-24-colon':
      return `${hh24}:${mm}:${ss}`;
    case 'hms-12-colon':
      return `${h12}:${mm}:${ss} ${ap}`;
    case 'hm-24-colon':
      return `${hh24}:${mm}`;
    case 'hm-12-colon':
      return `${h12}:${mm} ${ap}`;
    case 'hm-24-cn':
      return `${hh24}时${mm}分`;
    case 'hm-12-cn-ap':
      return `${h12}时${mm}分 ${ap}`;
    case 'hms-24-cn':
      return `${hh24}时${mm}分${ss}秒`;
    case 'hms-12-cn-ap':
      return `${h12}时${mm}分${ss}秒 ${ap}`;
    case 'hm-cn-ap-prefix':
      return `${cnAp}${h12}时${mm}分`;
    case 'hms-cn-ap-prefix':
      return `${cnAp}${h12}时${mm}分${ss}秒`;
    case 'hm-cn-num':
      return `${toChineseNumber(h)}时${toChineseNumber(m, true)}分`;
    case 'hm-cn-ap-num':
      return `${cnAp}${toChineseNumber(h12)}时${toChineseNumber(m, true)}分`;
    case 'hm-24-space':
      return `${hh24} ${mm}`;
    case 'hm-12-space':
      return `${h12} ${mm} ${ap}`;
    default:
      return null;
  }
}

export function inferClockFlagsFromFormat(formatId: string): { h24?: boolean; sec?: boolean } {
  switch (formatId) {
    case 'hms-24-colon':
    case 'hms-24-cn':
      return { h24: true, sec: true };
    case 'hms-12-colon':
    case 'hms-12-cn-ap':
    case 'hms-cn-ap-prefix':
      return { h24: false, sec: true };
    case 'hm-24-colon':
    case 'hm-24-space':
    case 'hm-24-cn':
    case 'hm-cn-num':
      return { h24: true, sec: false };
    case 'hm-12-colon':
    case 'hm-12-space':
    case 'hm-12-cn-ap':
    case 'hm-cn-ap-prefix':
    case 'hm-cn-ap-num':
      return { h24: false, sec: false };
    case 'hr-24-pad':
      return { h24: true };
    case 'hr-12-unpad':
    case 'hr-12-pad':
      return { h24: false };
    default:
      return {};
  }
}
