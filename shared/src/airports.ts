// Airport codes crew recognise, with the place they are in, so a day can say "Bangkok, Thailand"
// next to BKK. Plain place names only. A code that is not here is shown as the code alone, never
// guessed. Codes in `CITIES` (world-time.ts) are also known.
import { CITIES } from './world-time';

export interface Place {
  city: string;
  country: string;
}

const P = (city: string, country: string): Place => ({ city, country });

export const AIRPORTS: Record<string, Place> = {
  // Singapore and South East Asia
  SIN: P('Singapore', 'Singapore'),
  KUL: P('Kuala Lumpur', 'Malaysia'),
  PEN: P('Penang', 'Malaysia'),
  LGK: P('Langkawi', 'Malaysia'),
  BKI: P('Kota Kinabalu', 'Malaysia'),
  KCH: P('Kuching', 'Malaysia'),
  MYY: P('Miri', 'Malaysia'),
  KBR: P('Kota Bharu', 'Malaysia'),
  JHB: P('Johor Bahru', 'Malaysia'),
  BKK: P('Bangkok', 'Thailand'),
  DMK: P('Bangkok (Don Mueang)', 'Thailand'),
  HKT: P('Phuket', 'Thailand'),
  CNX: P('Chiang Mai', 'Thailand'),
  USM: P('Koh Samui', 'Thailand'),
  UTP: P('Pattaya (U-Tapao)', 'Thailand'),
  KBV: P('Krabi', 'Thailand'),
  HDY: P('Hat Yai', 'Thailand'),
  CGK: P('Jakarta', 'Indonesia'),
  SUB: P('Surabaya', 'Indonesia'),
  DPS: P('Denpasar (Bali)', 'Indonesia'),
  JOG: P('Yogyakarta', 'Indonesia'),
  BDO: P('Bandung', 'Indonesia'),
  MDC: P('Manado', 'Indonesia'),
  KNO: P('Medan', 'Indonesia'),
  BTH: P('Batam', 'Indonesia'),
  LOP: P('Lombok', 'Indonesia'),
  BWN: P('Bandar Seri Begawan', 'Brunei'),
  HAN: P('Hanoi', 'Vietnam'),
  SGN: P('Ho Chi Minh City', 'Vietnam'),
  DAD: P('Da Nang', 'Vietnam'),
  CXR: P('Nha Trang', 'Vietnam'),
  PQC: P('Phu Quoc', 'Vietnam'),
  MNL: P('Manila', 'Philippines'),
  CEB: P('Cebu', 'Philippines'),
  CRK: P('Clark', 'Philippines'),
  REP: P('Siem Reap', 'Cambodia'),
  PNH: P('Phnom Penh', 'Cambodia'),
  VTE: P('Vientiane', 'Laos'),
  RGN: P('Yangon', 'Myanmar'),
  // South Asia
  DEL: P('Delhi', 'India'),
  BOM: P('Mumbai', 'India'),
  BLR: P('Bengaluru', 'India'),
  MAA: P('Chennai', 'India'),
  HYD: P('Hyderabad', 'India'),
  CCU: P('Kolkata', 'India'),
  COK: P('Kochi', 'India'),
  AMD: P('Ahmedabad', 'India'),
  TRV: P('Thiruvananthapuram', 'India'),
  CJB: P('Coimbatore', 'India'),
  TRZ: P('Tiruchirappalli', 'India'),
  VTZ: P('Visakhapatnam', 'India'),
  LKO: P('Lucknow', 'India'),
  PNQ: P('Pune', 'India'),
  JAI: P('Jaipur', 'India'),
  ATQ: P('Amritsar', 'India'),
  CMB: P('Colombo', 'Sri Lanka'),
  DAC: P('Dhaka', 'Bangladesh'),
  MLE: P('Malé', 'Maldives'),
  KTM: P('Kathmandu', 'Nepal'),
  // North Asia
  HKG: P('Hong Kong', 'Hong Kong'),
  MFM: P('Macau', 'Macau'),
  TPE: P('Taipei', 'Taiwan'),
  KHH: P('Kaohsiung', 'Taiwan'),
  PVG: P('Shanghai (Pudong)', 'China'),
  PEK: P('Beijing', 'China'),
  PKX: P('Beijing (Daxing)', 'China'),
  CAN: P('Guangzhou', 'China'),
  SZX: P('Shenzhen', 'China'),
  CTU: P('Chengdu', 'China'),
  CKG: P('Chongqing', 'China'),
  XIY: P("Xi'an", 'China'),
  HGH: P('Hangzhou', 'China'),
  NKG: P('Nanjing', 'China'),
  XMN: P('Xiamen', 'China'),
  WUH: P('Wuhan', 'China'),
  TAO: P('Qingdao', 'China'),
  TFU: P('Chengdu (Tianfu)', 'China'),
  TNA: P('Jinan', 'China'),
  SHE: P('Shenyang', 'China'),
  TSN: P('Tianjin', 'China'),
  HRB: P('Harbin', 'China'),
  KMG: P('Kunming', 'China'),
  CSX: P('Changsha', 'China'),
  CGO: P('Zhengzhou', 'China'),
  DLC: P('Dalian', 'China'),
  HAK: P('Haikou', 'China'),
  SYX: P('Sanya', 'China'),
  ICN: P('Seoul', 'South Korea'),
  GMP: P('Seoul (Gimpo)', 'South Korea'),
  PUS: P('Busan', 'South Korea'),
  CJU: P('Jeju', 'South Korea'),
  NRT: P('Tokyo (Narita)', 'Japan'),
  HND: P('Tokyo (Haneda)', 'Japan'),
  KIX: P('Osaka', 'Japan'),
  NGO: P('Nagoya', 'Japan'),
  FUK: P('Fukuoka', 'Japan'),
  CTS: P('Sapporo', 'Japan'),
  OKA: P('Okinawa', 'Japan'),
  HIJ: P('Hiroshima', 'Japan'),
  ULN: P('Ulaanbaatar', 'Mongolia'),
  // Middle East, Europe, Africa
  DXB: P('Dubai', 'United Arab Emirates'),
  AUH: P('Abu Dhabi', 'United Arab Emirates'),
  DOH: P('Doha', 'Qatar'),
  IST: P('Istanbul', 'Türkiye'),
  LHR: P('London', 'United Kingdom'),
  MAN: P('Manchester', 'United Kingdom'),
  DUB: P('Dublin', 'Ireland'),
  CDG: P('Paris', 'France'),
  AMS: P('Amsterdam', 'Netherlands'),
  BRU: P('Brussels', 'Belgium'),
  FRA: P('Frankfurt', 'Germany'),
  MUC: P('Munich', 'Germany'),
  BER: P('Berlin', 'Germany'),
  ZRH: P('Zurich', 'Switzerland'),
  VIE: P('Vienna', 'Austria'),
  MXP: P('Milan', 'Italy'),
  FCO: P('Rome', 'Italy'),
  VCE: P('Venice', 'Italy'),
  MAD: P('Madrid', 'Spain'),
  BCN: P('Barcelona', 'Spain'),
  CPH: P('Copenhagen', 'Denmark'),
  ATH: P('Athens', 'Greece'),
  JNB: P('Johannesburg', 'South Africa'),
  CPT: P('Cape Town', 'South Africa'),
  DUR: P('Durban', 'South Africa'),
  CAI: P('Cairo', 'Egypt'),
  NBO: P('Nairobi', 'Kenya'),
  MRU: P('Mauritius', 'Mauritius'),
  // Australia, New Zealand, Pacific
  SYD: P('Sydney', 'Australia'),
  MEL: P('Melbourne', 'Australia'),
  BNE: P('Brisbane', 'Australia'),
  PER: P('Perth', 'Australia'),
  ADL: P('Adelaide', 'Australia'),
  CBR: P('Canberra', 'Australia'),
  OOL: P('Gold Coast', 'Australia'),
  CNS: P('Cairns', 'Australia'),
  DRW: P('Darwin', 'Australia'),
  AKL: P('Auckland', 'New Zealand'),
  CHC: P('Christchurch', 'New Zealand'),
  WLG: P('Wellington', 'New Zealand'),
  NAN: P('Nadi', 'Fiji'),
  // Americas
  HNL: P('Honolulu', 'United States'),
  LAX: P('Los Angeles', 'United States'),
  SFO: P('San Francisco', 'United States'),
  SEA: P('Seattle', 'United States'),
  IAH: P('Houston', 'United States'),
  ORD: P('Chicago', 'United States'),
  JFK: P('New York', 'United States'),
  EWR: P('Newark', 'United States'),
  YVR: P('Vancouver', 'Canada'),
  YYZ: P('Toronto', 'Canada'),
  MEX: P('Mexico City', 'Mexico'),
  GRU: P('São Paulo', 'Brazil'),
  EZE: P('Buenos Aires', 'Argentina'),
};

/** The place for a station code, or null when we do not know it. */
export function placeOf(code: string | null | undefined): Place | null {
  const c = (code ?? '').trim().toUpperCase();
  if (!c) return null;
  const known = AIRPORTS[c];
  if (known) return known;
  const city = CITIES.find((x) => x.code === c);
  return city ? { city: city.city, country: city.country } : null;
}

/** "Bangkok, Thailand", "Singapore", or the code itself when the place is not known. */
export function placeName(code: string | null | undefined): string {
  const place = placeOf(code);
  if (!place) return (code ?? '').trim().toUpperCase();
  return place.city === place.country ? place.city : `${place.city}, ${place.country}`;
}

/** "Singapore to Tokyo (Narita), Japan" for a sector like SIN-NRT; a single airport gives one name. */
export function sectorPlaces(sector: string | null | undefined): string | null {
  const ends = (sector ?? '').split('-').filter(Boolean);
  if (ends.length === 0) return null;
  return ends.map(placeName).join(' to ');
}

/** A ranked day's summary with the layover city in words: "Both on layover in MAN" -> "Both on layover in Manchester, United Kingdom". */
export function placeSummary(summary: string, layover: string | null | undefined): string {
  if (!layover || !placeOf(layover)) return summary;
  return summary.replace(` in ${layover}`, ` in ${placeName(layover)}`);
}

/** "TR 869 · BKK → SIN" -> "Bangkok, Thailand to Singapore". Null when the text has no route. */
export function routePlaces(title: string): string | null {
  const m = /([A-Z]{3}) → ([A-Z]{3})$/.exec(title);
  return m ? sectorPlaces(`${m[1]}-${m[2]}`) : null;
}
