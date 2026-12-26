import type { Tint } from './theme';

export type Person = {
  id: string; name: string; place: string; language: string; color: Tint; role: string; picture: string; joined: boolean;
  me: boolean; call_time: string; call_days: string; has_phone: boolean;
};
export type Family = { name: string; people: Person[] };
export type Topic = 'calls' | 'goals' | 'health' | 'memories' | 'urgent' | 'number';
export type About = 'medicines' | 'goals' | 'needs';
export type PersonDetail = Person & {
  can_manage: boolean; code: string | null; phone: string; calls_shared: boolean; shares_with_me: Topic[]; last_phone_call: string | null; consent: '' | 'yes' | 'no'; ask_about: About[];
  calls: { id: string; channel: string; summary: string; needed: string[]; started_at: string }[];
};
export type Update = { id: string; from_id: string; text: string; created_at: string; delivered_at: string | null; from_name: string; from_color: Tint };
/** What Pal noted from a call someone chose to share with me. */
export type Note = { id: string; person_id: string; channel: 'app' | 'phone'; summary: string; needed: string[]; started_at: string };
export type Message = {
  id: string; sender_id: string | null; text: string; language: string; spoken: boolean; photo: boolean; created_at: string;
  translation: string | null; roman: string | null;
};
export type Need = { id: string; item: string; quantity: string; for_id: string; added_by: string; claimed_by: string | null; status: 'open' | 'claimed' | 'done' };
export type Goal = {
  id: string; person_id: string; from_id: string; title: string; ask_time: string; status: 'waiting' | 'active'; often: string; note: string; total: number; created_at: string;
  week: (boolean | null)[]; streak: number; progress_shared: boolean;
};
export type CalendarEvent = { id: string; person_id: string | null; title: string; starts_at: string; place: string; note: string; kind: 'event' | 'visit';
  remind: '' | 'day' | 'morning' | 'both'; take: string[]; questions: string[]; ride_by: string | null; with_id: string | null; health_shared: boolean;
};
export type Memory = { id: string; owner_id: string; owner_name: string; text: string; source: string; private: boolean; mine: boolean; created_at: string };
export type Slot = 'morning' | 'afternoon' | 'evening' | 'night';
export type Medicine = { id: string; name: string; dose: string; food: '' | 'before' | 'after' | 'with'; until: string; starts: string; ends: string; note: string; slots: { slot: Slot; taken: boolean | null }[] };
export type Reading = { name: string; value: string; usual: string; side: 'low' | 'high' | ''; about: string };
export type Doc = {
  id: string; person_id: string; kind: 'report' | 'prescription' | 'discharge'; title: string; status: 'reading' | 'ready' | 'failed'; error: string; created_at: string; is_photo: boolean; checked: boolean; only_for: string[]; uploaded_by: string; pages: number; planned: boolean;
  result: null | { title: string; date: string; explanation: string; questions: string[]; medicines: { name: string; dose: string; printed: string; slots: Slot[] }[]; readings: Reading[];
    follow_ups: { title: string; date: string; about: string }[]; care: string[]; warnings: string[]; concerns: { title: string; why: string; quote: string }[] };
};
/** What a paper asks for, before anyone has agreed to it. */
export type PaperPlan = {
  done: boolean; start: string; not_on_paper: string[]; visits: { title: string; date: string; about: string }[]; care: { text: string; ends: string }[];
  medicines: { name: string; dose: string; printed: string; corrected: boolean; food: Medicine['food']; if_needed: boolean; goes_on: boolean; on_list: boolean; over: boolean; courses: { slots: Slot[]; times: number | null; starts: string; ends: string }[] }[];
};
export type Zepto = { linked: boolean; working: boolean; tools: { name: string; title: string; asks: boolean }[] };
export type Answer = { id: string; question: string; answer: string; quotes: string[]; warning: string; language: string; created_at: string };
export type Health = { person: { id: string }; medicines: Medicine[]; later: Medicine[]; care: { id: string; document_id: string; text: string; ends: string }[]; next_visit: CalendarEvent | null; shared_with: string[]; documents: Doc[] };
export type HealthOverview = { person_id: string; due: number; taken: number }[];

/** What Pal will bring up on someone's next call, as far as I may know it. */
export type Plan = {
  first: boolean; consent: '' | 'yes' | 'no'; greeting: string; asks: { kind: string; text: string }[]; last_call: { status: string; started_at: string; by_me: boolean } | null;
  next_call: string | null; auto_calls: boolean; cannot_ring: string | null; planned: { id: string; at: string; reason: string; asked_by: string }[]; last_spoke: string | null;
};
export type PastCall = { id: string; person_id: string; channel: 'app' | 'phone'; status: string; started_at: string; shared: boolean; summary: string; needed: string[] };
export type NewsItem = { kind: 'alarm' | 'request' | 'goal' | 'clash' | 'ride' | 'message' | 'call' | 'photo' | 'milestone' | 'event' | 'planned'; ref: string; title: string; detail: string; person_id: string | null; at: string };
export type News = { asks: NewsItem[]; know: NewsItem[] };
type Card = { id: string; name: string; place: string; language: string; color: Tint; picture: string };
export type Alarm = { id: string; text: string; created_at: string; person: Card & { phone: string }; nearby: (Card & { told: boolean })[]; handled_by: { id: string; name: string } | null };
export type Request = { id: string; question: string; created_at: string; from: Card; told: { text: string; created_at: string } | null };
export type Languages = { id: string; sender_id: string | null; text: string; language: string; created_at: string; photo: boolean; readers: { language: string; people: string[]; text: string | null }[] };
export type NeedDetail = Need & { created_at: string; last_bought: string | null; last_by: string | null; order_id: string | null };
export type Usual = { item: string; quantity: string; last: string; every_days: number | null };
export type PastNeeds = { items: { id: string; item: string; quantity: string; for_id: string; claimed_by: string; done_at: string }[]; repeats: Usual[] };
export type Order = {
  id: string; placed_by: string; for_id: string; items: { need_id: string; item: string; quantity: string }[]; pay: 'me' | 'split' | 'door'; split_with: string | null; bill: number | null;
  status: 'sent' | 'out' | 'arrived' | 'cancelled'; told: boolean; created_at: string; out_at: string | null; arrived_at: string | null;
};
export type GoalDetail = Goal & { weeks: { to: string; days: boolean[] }[]; best: number; cheering: string[]; seen_by: string[] };
export type MedicineDay = { day: string; due: number; taken: number; missed: { name: string; slot: Slot }[] };
export type Settings = { keep_days: number; news: 'all' | 'needs'; family: string; quiet_nights: boolean; pal_helps: boolean; call_limit: number; calls_this_month: number; auto_calls: boolean };
export type Invited = { name: string; family: string; from: Card | null; people: Card[] };
