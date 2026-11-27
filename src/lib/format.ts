export function formatNumber(n: number, decimals = 0, group = true): string {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.max(decimals, Number.isInteger(n) ? 0 : 6),
    useGrouping: group,
  });
}

const NO_GROUP_UNITS = new Set(['year', 'number']);

/** "8,849 m", "1997", "44 BC", "2.54 cm" */
export function formatAnswer(value: number, unit: string, decimals = 0): string {
  if (unit === 'year') return value < 0 ? `${formatNumber(-value, 0, false)} BC` : formatNumber(value, 0, false);
  const num = formatNumber(value, decimals, !NO_GROUP_UNITS.has(unit));
  if (!unit || unit === 'number') return num;
  if (unit === '°' || unit === '°C' || unit === '°F') return `${num}${unit === '°' ? '°' : ` ${unit}`}`;
  return `${num} ${unit}`;
}

export function formatDifference(diff: number, unit: string, decimals = 0): string {
  if (diff === 0) return 'Exact!';
  const sign = diff > 0 ? '+' : '−';
  const abs = Math.abs(diff);
  const rounded = Math.round(abs * 10 ** Math.max(decimals, 2)) / 10 ** Math.max(decimals, 2);
  const u = unit === 'year' ? (rounded === 1 ? 'year' : 'years') : unit === 'number' ? '' : unit;
  const num = formatNumber(rounded, Math.max(decimals, 2), unit !== 'number' && unit !== 'year');
  return `${sign}${num}${u ? (u === '°' ? '°' : ` ${u}`) : ''}`;
}

export function formatDateLong(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateShort(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

export const CATEGORY_LABELS: Record<string, string> = {
  geography: 'Geography',
  general: 'General Knowledge',
  history: 'History',
  science: 'Science',
  nature: 'Nature & Animals',
  sports: 'Sports',
  business: 'Business & Economics',
  entertainment: 'Entertainment',
};

export function unitPlaceholder(unit: string): string {
  if (unit === 'year') return 'e.g. 1969';
  return 'Your estimate';
}
