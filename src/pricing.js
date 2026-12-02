import { SIZES, SHORT_HOURS, DURATIONS } from './config.js';

const HOUR = 3600_000;

/** Cijena (centi) za zadanu veličinu i broj sati korištenja. */
export function priceFor(size, hours) {
  const p = SIZES[size]?.prices;
  if (!p) throw new Error(`Nepoznata veličina: ${size}`);
  if (hours <= SHORT_HOURS) return p.short;
  return Math.ceil(hours / 24) * p.day;
}

export function durationById(id) {
  return DURATIONS.find((d) => d.id === id);
}

/**
 * Doplata za prekoračenje: razlika između cijene stvarno korištenog vremena
 * (umanjenog za toleranciju) i već plaćenog iznosa.
 */
export function overtimeFee(booking, now, graceMinutes) {
  const usedHours = (now - booking.startAt) / HOUR;
  const billableHours = usedHours - graceMinutes / 60;
  if (billableHours <= booking.hours) return 0;
  return Math.max(0, priceFor(booking.size, billableHours) - booking.paidCents);
}

export function formatEur(cents) {
  return (cents / 100).toLocaleString('hr-HR', { style: 'currency', currency: 'EUR' });
}
