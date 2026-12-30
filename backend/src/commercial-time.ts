import { isISO8601 } from 'class-validator';

// Lima has used UTC−05:00 year-round throughout the CRM's operating period.
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' });

export function limaDay(now: Date) {
  const start = new Date(`${localDate.format(now)}T00:00:00-05:00`);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 1);
  return { start, end };
}

// Older forms sent datetime-local. Explicit offsets always take precedence.
export const instantPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/i;

export function withLimaOffset({ value }: { value: unknown }) {
  if (typeof value !== 'string') return value;
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return `${value}T00:00-05:00`;
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(value)
    ? `${value}-05:00` : value;
}

export function commercialInstant(input: { value: unknown }) {
  const value = withLimaOffset(input);
  if (typeof value !== 'string') return value;
  return isISO8601(value, { strict: true }) && instantPattern.test(value)
    ? new Date(value) : new Date(NaN);
}
