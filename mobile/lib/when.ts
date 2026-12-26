const DAY = 86400000;

export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '').toLowerCase();
export const clockOf = (hhmm: string) => clock(`2026-01-01T${hhmm}:00`);
export const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** A paper's own date. Anything but a full date stays as printed: 05/06 could be read two ways. */
export const paperDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : d);

export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ago(iso: string) {
  const days = Math.round((new Date(isoDay(new Date())).getTime() - new Date(isoDay(new Date(iso))).getTime()) / DAY);
  if (days === 0) return `Today, ${clock(iso)}`;
  return days === 1 ? 'Yesterday' : shortDay(iso);
}

export const daysAway = (iso: string) => Math.round((new Date(isoDay(new Date(iso))).getTime() - new Date(isoDay(new Date())).getTime()) / DAY);

/** Today, Tomorrow, or the day of the week for anything soon. */
export function dayName(iso: string, long = false) {
  const n = daysAway(iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return n > 1 && n < 7 ? new Date(iso).toLocaleDateString('en-IN', { weekday: long ? 'long' : 'short' }) : shortDay(iso);
}

/** Monday to Sunday of the week holding this day. */
export function weekOf(day: Date) {
  const monday = new Date(day.getFullYear(), day.getMonth(), day.getDate() - ((day.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

export const monthName = (d: Date) => d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
/** The name of a delivery time, as the server keeps it. */
export const deliveryTimes = [['09-11', '9 to 11 am'], ['12-14', '12 to 2 pm'], ['17-18', '5 to 6 pm'], ['19-20', '7 to 8 pm']] as const;
/** "Tomorrow, 5 to 6 pm", or nothing if no day was picked. */
export const slotWords = (day: string, time: string) => (day ? [dayName(`${day}T12:00:00`, true), deliveryTimes.find(([k]) => k === time)?.[1]].filter(Boolean).join(', ') : '');
export const lengthOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`;
export const longDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
