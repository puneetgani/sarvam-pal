import type { Art } from './art';


export const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const both = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
/** Spaces and dashes out, and an Indian mobile number gets its country code. */
export function phoneNumber(typed: string) {
  const n = typed.replace(/[\s()-]/g, '');
  return /^0?[6-9]\d{9}$/.test(n) ? `+91${n.slice(-10)}` : n;
}
export const days = (n: number) => (n === 1 ? '1 day' : `${n} days`);
/** Papers shout their titles. We don't. */
export const quiet = (t: string) => (t === t.toUpperCase() ? capital(t.toLowerCase()) : t);

const travels = (title: string) => /\b(train|travels?|travell?ing)\b/i.test(title);
/** The drawing that suits an event. */
export const eventArt = (title: string): Art => (travels(title) ? 'train' : /birthday/i.test(title) ? 'cake' : /diwali|deepavali|puja|pooja/i.test(title) ? 'diya' : 'calendar');
export { travels };
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
