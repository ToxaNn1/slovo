import { ownValue } from '@slovo/contracts';
import type { AnalyticsRow } from '@slovo/server-core';

/**
 * The country of a time zone, by the fixed IANA names a phone reports. A
 * time zone is no place: the countries of «Аудиторія» are an estimate.
 */
const COUNTRY_OF_TIME_ZONE: Readonly<Record<string, string>> = {
  'Europe/Kyiv': 'Україна',
  'Europe/Simferopol': 'Україна',
  'Europe/Warsaw': 'Польща',
  'Europe/Berlin': 'Німеччина',
  'Europe/Busingen': 'Німеччина',
  'Europe/Prague': 'Чехія',
  'Europe/Bratislava': 'Словаччина',
  'Europe/Budapest': 'Угорщина',
  'Europe/Bucharest': 'Румунія',
  'Europe/Chisinau': 'Молдова',
  'Europe/Vienna': 'Австрія',
  'Europe/Zurich': 'Швейцарія',
  'Europe/Rome': 'Італія',
  'Europe/Madrid': 'Іспанія',
  'Atlantic/Canary': 'Іспанія',
  'Europe/Lisbon': 'Португалія',
  'Europe/Paris': 'Франція',
  'Europe/Brussels': 'Бельгія',
  'Europe/Amsterdam': 'Нідерланди',
  'Europe/Luxembourg': 'Люксембург',
  'Europe/London': 'Велика Британія',
  'Europe/Dublin': 'Ірландія',
  'Europe/Copenhagen': 'Данія',
  'Europe/Oslo': 'Норвегія',
  'Europe/Stockholm': 'Швеція',
  'Europe/Helsinki': 'Фінляндія',
  'Europe/Tallinn': 'Естонія',
  'Europe/Riga': 'Латвія',
  'Europe/Vilnius': 'Литва',
  'Europe/Sofia': 'Болгарія',
  'Europe/Athens': 'Греція',
  'Europe/Istanbul': 'Туреччина',
  'Europe/Belgrade': 'Сербія',
  'Europe/Zagreb': 'Хорватія',
  'Europe/Ljubljana': 'Словенія',
  'Europe/Sarajevo': 'Боснія і Герцеговина',
  'Europe/Skopje': 'Північна Македонія',
  'Europe/Tirane': 'Албанія',
  'Europe/Podgorica': 'Чорногорія',
  'Europe/Malta': 'Мальта',
  'Asia/Nicosia': 'Кіпр',
  'Atlantic/Reykjavik': 'Ісландія',
  'Europe/Minsk': 'Білорусь',
  'Europe/Moscow': 'Росія',
  'Asia/Tbilisi': 'Грузія',
  'Asia/Yerevan': 'Вірменія',
  'Asia/Baku': 'Азербайджан',
  'Asia/Almaty': 'Казахстан',
  'Asia/Tashkent': 'Узбекистан',
  'Asia/Jerusalem': 'Ізраїль',
  'Asia/Dubai': 'ОАЕ',
  'Asia/Tokyo': 'Японія',
  'Asia/Seoul': 'Південна Корея',
  'Asia/Shanghai': 'Китай',
  'Asia/Hong_Kong': 'Гонконг',
  'Asia/Singapore': 'Сінгапур',
  'Asia/Bangkok': 'Таїланд',
  'Asia/Kolkata': 'Індія',
  'America/New_York': 'США',
  'America/Chicago': 'США',
  'America/Denver': 'США',
  'America/Phoenix': 'США',
  'America/Los_Angeles': 'США',
  'America/Anchorage': 'США',
  'America/Detroit': 'США',
  'Pacific/Honolulu': 'США',
  'America/Toronto': 'Канада',
  'America/Vancouver': 'Канада',
  'America/Edmonton': 'Канада',
  'America/Winnipeg': 'Канада',
  'America/Halifax': 'Канада',
  'America/Regina': 'Канада',
  'America/St_Johns': 'Канада',
  'America/Mexico_City': 'Мексика',
  'America/Sao_Paulo': 'Бразилія',
  'America/Argentina/Buenos_Aires': 'Аргентина',
  'Australia/Sydney': 'Австралія',
  'Australia/Melbourne': 'Австралія',
  'Australia/Brisbane': 'Австралія',
  'Australia/Perth': 'Австралія',
  'Australia/Adelaide': 'Австралія',
  'Pacific/Auckland': 'Нова Зеландія',
  'Africa/Cairo': 'Єгипет',
  'Africa/Johannesburg': 'ПАР',
};

/**
 * The current IANA name of a legacy or renamed time zone an older phone may
 * still report, so a place counts once: «Europe/Kiev» is «Europe/Kyiv».
 */
const CURRENT_TIME_ZONE: Readonly<Record<string, string>> = {
  'Europe/Kiev': 'Europe/Kyiv',
  'Europe/Uzhgorod': 'Europe/Kyiv',
  'Europe/Zaporozhye': 'Europe/Kyiv',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Tel_Aviv': 'Asia/Jerusalem',
  'Europe/Nicosia': 'Asia/Nicosia',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'US/Eastern': 'America/New_York',
  'US/Central': 'America/Chicago',
  'US/Mountain': 'America/Denver',
  'US/Arizona': 'America/Phoenix',
  'US/Pacific': 'America/Los_Angeles',
  'US/Alaska': 'America/Anchorage',
  'US/Hawaii': 'Pacific/Honolulu',
  'US/Michigan': 'America/Detroit',
  'Canada/Eastern': 'America/Toronto',
  'Canada/Central': 'America/Winnipeg',
  'Canada/Mountain': 'America/Edmonton',
  'Canada/Pacific': 'America/Vancouver',
  'Canada/Atlantic': 'America/Halifax',
  'Canada/Newfoundland': 'America/St_Johns',
  'Canada/Saskatchewan': 'America/Regina',
  'Mexico/General': 'America/Mexico_City',
  'Brazil/East': 'America/Sao_Paulo',
  'Australia/NSW': 'Australia/Sydney',
  'Australia/ACT': 'Australia/Sydney',
  'Australia/Victoria': 'Australia/Melbourne',
  'Australia/Queensland': 'Australia/Brisbane',
  'Australia/West': 'Australia/Perth',
  'Australia/South': 'Australia/Adelaide',
  NZ: 'Pacific/Auckland',
  GB: 'Europe/London',
  Eire: 'Europe/Dublin',
  Poland: 'Europe/Warsaw',
  Turkey: 'Europe/Istanbul',
  Israel: 'Asia/Jerusalem',
  Japan: 'Asia/Tokyo',
  PRC: 'Asia/Shanghai',
  ROK: 'Asia/Seoul',
  Singapore: 'Asia/Singapore',
  Hongkong: 'Asia/Hong_Kong',
  Egypt: 'Africa/Cairo',
  'W-SU': 'Europe/Moscow',
};

/** The row a time zone of no known country is counted in. */
const OTHERS = 'Інші';

const currentName = (timeZone: string) => ownValue(CURRENT_TIME_ZONE, timeZone) ?? timeZone;

/** The readers of each key, summed, the most first. */
function summed(rows: Iterable<AnalyticsRow>): AnalyticsRow[] {
  const counts = new Map<string, number>();
  for (const { key, count } of rows) counts.set(key, (counts.get(key) ?? 0) + count);
  return byCount([...counts].map(([key, count]) => ({ key, count })));
}

/** Readers most first, then by key. */
const byCount = (rows: readonly AnalyticsRow[]): AnalyticsRow[] =>
  [...rows].sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

/** The readers of each time zone, the most first, a legacy name counted under its current one. */
export function timeZonesOf(timeZones: readonly AnalyticsRow[]): AnalyticsRow[] {
  return summed(timeZones.map(({ key, count }) => ({ key: currentName(key), count })));
}

/**
 * The readers of each country, the most first, from the readers of each time
 * zone; a time zone of no country the table knows (UTC, Etc/*, an unknown
 * name) is counted under «Інші».
 */
export function countriesOf(timeZones: readonly AnalyticsRow[]): AnalyticsRow[] {
  return summed(
    timeZones.map(({ key, count }) => ({
      key: ownValue(COUNTRY_OF_TIME_ZONE, currentName(key)) ?? OTHERS,
      count,
    })),
  );
}
