// World clock and crew rest timer maths. Pure functions on Intl, so they work in the app, on the web and in tests.
// Times are epoch milliseconds; a zone is an IANA name such as "Europe/London". Daylight saving comes from the zone.

export interface City {
  /** IATA-style code crew recognise (shown small), e.g. LHR. */
  code: string;
  city: string;
  country: string;
  tz: string;
}

export const HOME_ZONE = 'Asia/Singapore';

// Cities crew commonly fly to or want to follow. Names are plain places, not airline branding.
export const CITIES: City[] = [
  { code: 'SIN', city: 'Singapore', country: 'Singapore', tz: 'Asia/Singapore' },
  { code: 'KUL', city: 'Kuala Lumpur', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'BKK', city: 'Bangkok', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'CGK', city: 'Jakarta', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { code: 'DPS', city: 'Denpasar (Bali)', country: 'Indonesia', tz: 'Asia/Makassar' },
  { code: 'MNL', city: 'Manila', country: 'Philippines', tz: 'Asia/Manila' },
  { code: 'SGN', city: 'Ho Chi Minh City', country: 'Vietnam', tz: 'Asia/Ho_Chi_Minh' },
  { code: 'HKG', city: 'Hong Kong', country: 'Hong Kong', tz: 'Asia/Hong_Kong' },
  { code: 'TPE', city: 'Taipei', country: 'Taiwan', tz: 'Asia/Taipei' },
  { code: 'PVG', city: 'Shanghai', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'PEK', city: 'Beijing', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'ICN', city: 'Seoul', country: 'South Korea', tz: 'Asia/Seoul' },
  { code: 'NRT', city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'KIX', city: 'Osaka', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'DEL', city: 'Delhi', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'BOM', city: 'Mumbai', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'CMB', city: 'Colombo', country: 'Sri Lanka', tz: 'Asia/Colombo' },
  { code: 'DAC', city: 'Dhaka', country: 'Bangladesh', tz: 'Asia/Dhaka' },
  { code: 'MLE', city: 'Malé', country: 'Maldives', tz: 'Indian/Maldives' },
  { code: 'DXB', city: 'Dubai', country: 'United Arab Emirates', tz: 'Asia/Dubai' },
  { code: 'DOH', city: 'Doha', country: 'Qatar', tz: 'Asia/Qatar' },
  { code: 'IST', city: 'Istanbul', country: 'Türkiye', tz: 'Europe/Istanbul' },
  { code: 'LHR', city: 'London', country: 'United Kingdom', tz: 'Europe/London' },
  { code: 'MAN', city: 'Manchester', country: 'United Kingdom', tz: 'Europe/London' },
  { code: 'DUB', city: 'Dublin', country: 'Ireland', tz: 'Europe/Dublin' },
  { code: 'CDG', city: 'Paris', country: 'France', tz: 'Europe/Paris' },
  { code: 'AMS', city: 'Amsterdam', country: 'Netherlands', tz: 'Europe/Amsterdam' },
  { code: 'FRA', city: 'Frankfurt', country: 'Germany', tz: 'Europe/Berlin' },
  { code: 'MUC', city: 'Munich', country: 'Germany', tz: 'Europe/Berlin' },
  { code: 'ZRH', city: 'Zurich', country: 'Switzerland', tz: 'Europe/Zurich' },
  { code: 'MXP', city: 'Milan', country: 'Italy', tz: 'Europe/Rome' },
  { code: 'FCO', city: 'Rome', country: 'Italy', tz: 'Europe/Rome' },
  { code: 'MAD', city: 'Madrid', country: 'Spain', tz: 'Europe/Madrid' },
  { code: 'BCN', city: 'Barcelona', country: 'Spain', tz: 'Europe/Madrid' },
  { code: 'CPH', city: 'Copenhagen', country: 'Denmark', tz: 'Europe/Copenhagen' },
  { code: 'ATH', city: 'Athens', country: 'Greece', tz: 'Europe/Athens' },
  { code: 'JNB', city: 'Johannesburg', country: 'South Africa', tz: 'Africa/Johannesburg' },
  { code: 'CPT', city: 'Cape Town', country: 'South Africa', tz: 'Africa/Johannesburg' },
  { code: 'CAI', city: 'Cairo', country: 'Egypt', tz: 'Africa/Cairo' },
  { code: 'NBO', city: 'Nairobi', country: 'Kenya', tz: 'Africa/Nairobi' },
  { code: 'MRU', city: 'Mauritius', country: 'Mauritius', tz: 'Indian/Mauritius' },
  { code: 'SYD', city: 'Sydney', country: 'Australia', tz: 'Australia/Sydney' },
  { code: 'MEL', city: 'Melbourne', country: 'Australia', tz: 'Australia/Melbourne' },
  { code: 'BNE', city: 'Brisbane', country: 'Australia', tz: 'Australia/Brisbane' },
  { code: 'PER', city: 'Perth', country: 'Australia', tz: 'Australia/Perth' },
  { code: 'ADL', city: 'Adelaide', country: 'Australia', tz: 'Australia/Adelaide' },
  { code: 'DRW', city: 'Darwin', country: 'Australia', tz: 'Australia/Darwin' },
  { code: 'CNS', city: 'Cairns', country: 'Australia', tz: 'Australia/Brisbane' },
  { code: 'AKL', city: 'Auckland', country: 'New Zealand', tz: 'Pacific/Auckland' },
  { code: 'CHC', city: 'Christchurch', country: 'New Zealand', tz: 'Pacific/Auckland' },
  { code: 'NAN', city: 'Nadi', country: 'Fiji', tz: 'Pacific/Fiji' },
  { code: 'HNL', city: 'Honolulu', country: 'United States', tz: 'Pacific/Honolulu' },
  { code: 'LAX', city: 'Los Angeles', country: 'United States', tz: 'America/Los_Angeles' },
  { code: 'SFO', city: 'San Francisco', country: 'United States', tz: 'America/Los_Angeles' },
  { code: 'SEA', city: 'Seattle', country: 'United States', tz: 'America/Los_Angeles' },
  { code: 'IAH', city: 'Houston', country: 'United States', tz: 'America/Chicago' },
  { code: 'ORD', city: 'Chicago', country: 'United States', tz: 'America/Chicago' },
  { code: 'JFK', city: 'New York', country: 'United States', tz: 'America/New_York' },
  { code: 'EWR', city: 'Newark', country: 'United States', tz: 'America/New_York' },
  { code: 'YVR', city: 'Vancouver', country: 'Canada', tz: 'America/Vancouver' },
  { code: 'YYZ', city: 'Toronto', country: 'Canada', tz: 'America/Toronto' },
  { code: 'MEX', city: 'Mexico City', country: 'Mexico', tz: 'America/Mexico_City' },
  { code: 'GRU', city: 'São Paulo', country: 'Brazil', tz: 'America/Sao_Paulo' },
  { code: 'EZE', city: 'Buenos Aires', country: 'Argentina', tz: 'America/Argentina/Buenos_Aires' },
  // Other stations on the networks crew fly, so the rest timer and world clock know them too.
  { code: 'PEN', city: 'Penang', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'LGK', city: 'Langkawi', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'BKI', city: 'Kota Kinabalu', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'KCH', city: 'Kuching', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'MYY', city: 'Miri', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'KBR', city: 'Kota Bharu', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'JHB', city: 'Johor Bahru', country: 'Malaysia', tz: 'Asia/Kuala_Lumpur' },
  { code: 'DMK', city: 'Bangkok (Don Mueang)', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'HKT', city: 'Phuket', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'CNX', city: 'Chiang Mai', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'USM', city: 'Koh Samui', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'KBV', city: 'Krabi', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'HDY', city: 'Hat Yai', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'SUB', city: 'Surabaya', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { code: 'JOG', city: 'Yogyakarta', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { code: 'BDO', city: 'Bandung', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { code: 'MDC', city: 'Manado', country: 'Indonesia', tz: 'Asia/Makassar' },
  { code: 'LOP', city: 'Lombok', country: 'Indonesia', tz: 'Asia/Makassar' },
  { code: 'BWN', city: 'Bandar Seri Begawan', country: 'Brunei', tz: 'Asia/Brunei' },
  { code: 'HAN', city: 'Hanoi', country: 'Vietnam', tz: 'Asia/Ho_Chi_Minh' },
  { code: 'DAD', city: 'Da Nang', country: 'Vietnam', tz: 'Asia/Ho_Chi_Minh' },
  { code: 'CXR', city: 'Nha Trang', country: 'Vietnam', tz: 'Asia/Ho_Chi_Minh' },
  { code: 'PQC', city: 'Phu Quoc', country: 'Vietnam', tz: 'Asia/Ho_Chi_Minh' },
  { code: 'CEB', city: 'Cebu', country: 'Philippines', tz: 'Asia/Manila' },
  { code: 'CRK', city: 'Clark', country: 'Philippines', tz: 'Asia/Manila' },
  { code: 'REP', city: 'Siem Reap', country: 'Cambodia', tz: 'Asia/Phnom_Penh' },
  { code: 'PNH', city: 'Phnom Penh', country: 'Cambodia', tz: 'Asia/Phnom_Penh' },
  { code: 'VTE', city: 'Vientiane', country: 'Laos', tz: 'Asia/Vientiane' },
  { code: 'RGN', city: 'Yangon', country: 'Myanmar', tz: 'Asia/Yangon' },
  { code: 'BLR', city: 'Bengaluru', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'MAA', city: 'Chennai', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'HYD', city: 'Hyderabad', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'CCU', city: 'Kolkata', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'COK', city: 'Kochi', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'AMD', city: 'Ahmedabad', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'TRV', city: 'Thiruvananthapuram', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'CJB', city: 'Coimbatore', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'TRZ', city: 'Tiruchirappalli', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'VTZ', city: 'Visakhapatnam', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'LKO', city: 'Lucknow', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'PNQ', city: 'Pune', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'JAI', city: 'Jaipur', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'ATQ', city: 'Amritsar', country: 'India', tz: 'Asia/Kolkata' },
  { code: 'KTM', city: 'Kathmandu', country: 'Nepal', tz: 'Asia/Kathmandu' },
  { code: 'MFM', city: 'Macau', country: 'Macau', tz: 'Asia/Macau' },
  { code: 'KHH', city: 'Kaohsiung', country: 'Taiwan', tz: 'Asia/Taipei' },
  { code: 'PKX', city: 'Beijing (Daxing)', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'CAN', city: 'Guangzhou', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'SZX', city: 'Shenzhen', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'CTU', city: 'Chengdu', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'CKG', city: 'Chongqing', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'HGH', city: 'Hangzhou', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'NKG', city: 'Nanjing', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'XMN', city: 'Xiamen', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'WUH', city: 'Wuhan', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'TAO', city: 'Qingdao', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'SHE', city: 'Shenyang', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'TSN', city: 'Tianjin', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'HRB', city: 'Harbin', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'KMG', city: 'Kunming', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'CSX', city: 'Changsha', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'CGO', city: 'Zhengzhou', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'DLC', city: 'Dalian', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'HAK', city: 'Haikou', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'SYX', city: 'Sanya', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'GMP', city: 'Seoul (Gimpo)', country: 'South Korea', tz: 'Asia/Seoul' },
  { code: 'PUS', city: 'Busan', country: 'South Korea', tz: 'Asia/Seoul' },
  { code: 'CJU', city: 'Jeju', country: 'South Korea', tz: 'Asia/Seoul' },
  { code: 'HND', city: 'Tokyo (Haneda)', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'NGO', city: 'Nagoya', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'FUK', city: 'Fukuoka', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'CTS', city: 'Sapporo', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'OKA', city: 'Okinawa', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'HIJ', city: 'Hiroshima', country: 'Japan', tz: 'Asia/Tokyo' },
  { code: 'ULN', city: 'Ulaanbaatar', country: 'Mongolia', tz: 'Asia/Ulaanbaatar' },
  { code: 'AUH', city: 'Abu Dhabi', country: 'United Arab Emirates', tz: 'Asia/Dubai' },
  { code: 'BRU', city: 'Brussels', country: 'Belgium', tz: 'Europe/Brussels' },
  { code: 'BER', city: 'Berlin', country: 'Germany', tz: 'Europe/Berlin' },
  { code: 'VIE', city: 'Vienna', country: 'Austria', tz: 'Europe/Vienna' },
  { code: 'VCE', city: 'Venice', country: 'Italy', tz: 'Europe/Rome' },
  { code: 'DUR', city: 'Durban', country: 'South Africa', tz: 'Africa/Johannesburg' },
  { code: 'CBR', city: 'Canberra', country: 'Australia', tz: 'Australia/Sydney' },
  { code: 'OOL', city: 'Gold Coast', country: 'Australia', tz: 'Australia/Brisbane' },
  { code: 'WLG', city: 'Wellington', country: 'New Zealand', tz: 'Pacific/Auckland' },
  { code: 'TFU', city: 'Chengdu (Tianfu)', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'TNA', city: 'Jinan', country: 'China', tz: 'Asia/Shanghai' },
  { code: 'KNO', city: 'Medan', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { code: 'BTH', city: 'Batam', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { code: 'UTP', city: 'Pattaya (U-Tapao)', country: 'Thailand', tz: 'Asia/Bangkok' },
  { code: 'XIY', city: "Xi'an", country: 'China', tz: 'Asia/Shanghai' },
];

export const DEFAULT_CLOCKS = ['Asia/Singapore|SIN', 'Europe/London|LHR', 'Australia/Sydney|SYD'];

/** A stable key for a city row (two cities can share a zone). */
export const cityKey = (c: City) => `${c.tz}|${c.code}`;
export const cityByKey = (key: string) => CITIES.find((c) => cityKey(c) === key);

/** Search by city, country or code, ignoring accents and case. Empty text lists everything. */
export function searchCities(text: string, list: City[] = CITIES): City[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(text.trim());
  if (!q) return list;
  const hit = (c: City) => [c.city, c.country, c.code].some((v) => norm(v).includes(q));
  return list.filter(hit).sort((a, b) => Number(norm(b.code) === q) - Number(norm(a.code) === q) || Number(norm(b.city).startsWith(q)) - Number(norm(a.city).startsWith(q)));
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(ms: number, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
    fmtCache.set(tz, f);
  }
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { year: Number(o.year), month: Number(o.month), day: Number(o.day), hour: Number(o.hour) % 24, minute: Number(o.minute), weekday: o.weekday ?? '' };
}

const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "14:05" in 24-hour time. */
export function clockTime(ms: number, tz: string): string {
  const p = parts(ms, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** "Fri 11 Dec" */
export function clockDate(ms: number, tz: string): string {
  const p = parts(ms, tz);
  return `${p.weekday} ${p.day} ${MONTHS[p.month - 1]}`;
}

/** Offset from UTC in minutes at that moment (daylight saving included). */
export function offsetMinutes(ms: number, tz: string): number {
  const p = parts(ms, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
}

/** "UTC+8", "UTC+5:30", "UTC-5" */
export function offsetLabel(ms: number, tz: string): string {
  const m = offsetMinutes(ms, tz);
  const sign = m < 0 ? '-' : '+';
  const abs = Math.abs(m);
  const h = Math.floor(abs / 60);
  const min = abs % 60;
  return `UTC${sign}${h}${min ? `:${pad(min)}` : ''}`;
}

/** Hours ahead of (+) or behind (-) the base zone, as "+5h", "-8h", "+5:30h" or "same time". */
export function differenceLabel(ms: number, tz: string, baseTz: string = HOME_ZONE): string {
  const d = offsetMinutes(ms, tz) - offsetMinutes(ms, baseTz);
  if (d === 0) return 'same time';
  const abs = Math.abs(d);
  return `${d < 0 ? '-' : '+'}${Math.floor(abs / 60)}${abs % 60 ? `:${pad(abs % 60)}` : ''}h`;
}

/** Calendar days this zone's date is ahead of (+1) or behind (-1) the base zone's date. */
export function dayShift(ms: number, tz: string, baseTz: string = HOME_ZONE): number {
  const a = parts(ms, tz);
  const b = parts(ms, baseTz);
  return Math.round((Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / 86400000);
}

export const dayShiftWord = (shift: number) => (shift === 0 ? 'same day' : shift === 1 ? 'next day' : shift === -1 ? 'previous day' : `${shift > 0 ? '+' : ''}${shift} days`);

/** The instant at which the wall clock in `tz` reads y-m-d hh:mm. */
export function zonedToMs(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let ms = guess - offsetMinutes(guess, tz) * 60000;
  // One more pass settles the cases where the offset differs at the first guess (daylight saving changes).
  ms = guess - offsetMinutes(ms, tz) * 60000;
  return ms;
}

/** "0930" or "09:30" to minutes after midnight, or null. */
export function parseHHMM(text: string): number | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** The moment nearest to `nowMs` at which the clock in `tz` shows `hhmm`: rest that started a little ago, or starts soon. */
export function nearestOccurrence(nowMs: number, hhmm: string, tz: string): number | null {
  const mins = parseHHMM(hhmm);
  if (mins == null) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const today = parts(nowMs, tz);
  const base = Date.UTC(today.year, today.month - 1, today.day);
  const candidates = [-1, 0, 1].map((shift) => {
    const d = new Date(base + shift * 86400000);
    return zonedToMs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, m, tz);
  });
  return candidates.reduce((best, c) => (Math.abs(c - nowMs) < Math.abs(best - nowMs) ? c : best));
}

export interface RestResult {
  startMs: number;
  endMs: number;
  totalMinutes: number;
}

/** Rest from `startMs` for hours and minutes. Null when the length is empty, negative or longer than 24 hours. */
export function restPeriod(startMs: number, hours: number, minutes: number): RestResult | null {
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || minutes < 0 || minutes > 59) return null;
  const total = hours * 60 + minutes;
  if (total <= 0 || total > 24 * 60) return null;
  return { startMs, endMs: startMs + total * 60000, totalMinutes: total };
}
