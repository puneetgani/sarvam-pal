import type { Doc, Medicine, Slot } from './types';

export const slots: readonly (readonly [Slot, string])[] = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['night', 'Night']];
/** Roughly when each is due. The server uses the same hours. */
const due: Record<Slot, string> = { morning: '08:00', afternoon: '13:30', evening: '18:00', night: '21:00' };
export const isPast = (slot: Slot) => { const [h, m] = due[slot].split(':').map(Number); const d = new Date(); return d.getHours() * 60 + d.getMinutes() > h * 60 + m + 60; };
export const paperName: Record<Doc['kind'], string> = { report: 'Report', prescription: 'Prescription', discharge: 'Discharge summary' };
export const foodWords = { '': '', before: 'before food', after: 'after food', with: 'with food' } as const;
/** Every dose of the day in order. */
export const dosesOf = (medicines: Medicine[]) => slots.flatMap(([slot, when]) => medicines.flatMap((m) => m.slots.filter((x) => x.slot === slot).map((x) => ({ m, slot, when, taken: x.taken }))));
