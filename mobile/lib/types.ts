import type { Tint } from './theme';

export type Person = {
  id: string; name: string; place: string; language: string; color: Tint; role: string; picture: string; joined: boolean;
  me: boolean; call_time: string; call_days: string; has_phone: boolean;
};
export type Family = { name: string; people: Person[] };
export type Topic = 'calls' | 'goals' | 'health' | 'memories' | 'urgent' | 'number';
export type About = 'medicines' | 'goals' | 'needs';
export type PersonDetail = Person & {
  can_manage: boolean; code: string | null; phone: string; calls_shared: boolean; shares_with_me: Topic[]; last_phone_call: string | null; consent: '' | 'yes' | 'no'; said_yes: string; ask_about: About[]; med_rings: boolean; pal_calls: string; phone2: string; speaks: '' | 'slower' | 'louder';
  calls: { id: string; channel: string; summary: string; needed: string[]; started_at: string }[];
};
export type Update = { id: string; from_id: string; text: string; created_at: string; delivered_at: string | null; from_name: string; from_color: Tint };
/** What Pal noted from a call someone chose to share with me. */
export type Note = { id: string; person_id: string; channel: 'app' | 'phone'; summary: string; needed: string[]; started_at: string };
export type Message = {
  id: string; sender_id: string | null; text: string; language: string; spoken: boolean; photo: boolean; created_at: string;
  translation: string | null; roman: string | null;
};
export type Need = { id: string; item: string; quantity: string; for_id: string; added_by: string; claimed_by: string | null; status: 'open' | 'claimed' | 'done'; price: number | null };
export type Goal = {
  id: string; person_id: string; from_id: string; title: string; ask_time: string; status: 'waiting' | 'active'; often: string; note: string; total: number; created_at: string;
  nudge: string; tell: boolean; paused_until: string; group_id: string | null;
  week: (boolean | null)[]; streak: number; progress_shared: boolean;
};
export type CalendarEvent = { id: string; person_id: string | null; title: string; starts_at: string; place: string; note: string; kind: 'event' | 'visit';
  remind: '' | 'day' | 'morning' | 'both'; take: string[]; questions: string[]; ride_by: string | null; with_id: string | null; health_shared: boolean; outcome: VisitSaid | null;
};
export type Memory = { id: string; owner_id: string; owner_name: string; text: string; source: string; private: boolean; mine: boolean; created_at: string; about_id: string | null };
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
export type NewsItem = { kind: 'alarm' | 'request' | 'goal' | 'clash' | 'ride' | 'message' | 'call' | 'photo' | 'milestone' | 'event' | 'planned' | 'split' | 'repeat' | 'problem' | 'limit' | 'nudge' | 'medicine' | 'day' | 'week' | 'chat' | 'familycall'; ref: string; title: string; detail: string; person_id: string | null; at: string };
export type News = { asks: NewsItem[]; know: NewsItem[]; quiet: boolean };
type Card = { id: string; name: string; place: string; language: string; color: Tint; picture: string };
export type Alarm = { id: string; text: string; created_at: string; person: Card & { phone: string }; nearby: (Card & { told: boolean })[]; handled_by: { id: string; name: string } | null; handled_at: string | null; ok_at: string | null; coming: { person_id: string; at: string }[]; rung: string[]; ringing: boolean };
export type Request = { id: string; question: string; created_at: string; from: Card; told: { text: string; created_at: string } | null };
export type Languages = { id: string; sender_id: string | null; text: string; language: string; created_at: string; photo: boolean; readers: { language: string; people: string[]; text: string | null }[] };
export type NeedDetail = Need & { created_at: string; last_bought: string | null; last_by: string | null; order_id: string | null };
export type Usual = { item: string; quantity: string; last: string; every_days: number | null };
export type PastNeeds = { items: { id: string; item: string; quantity: string; for_id: string; claimed_by: string; done_at: string }[]; repeats: Usual[] };
export type Order = {
  id: string; placed_by: string; for_id: string; items: { need_id: string; item: string; quantity: string }[]; pay: 'me' | 'split' | 'door'; split_with: string | null; bill: number | null;
  status: 'sent' | 'out' | 'arrived' | 'cancelled'; told: boolean; created_at: string; out_at: string | null; arrived_at: string | null; address: Address | null; slot_day: string; slot_time: string; door_note: string;
};
export type GoalDetail = Goal & { weeks: { to: string; days: boolean[] }[]; best: number; cheering: string[]; seen_by: string[] };
export type MedicineDay = { day: string; due: number; taken: number; missed: { name: string; slot: Slot }[] };
export type Settings = { keep_days: number; news: 'all' | 'needs'; family: string; quiet_nights: boolean; pal_helps: boolean; call_limit: number; calls_this_month: number; auto_calls: boolean; spend_limit: number; spent_this_month: number; rings_if_hurt: boolean; captions: boolean;
  tell: { yes: boolean; calls: boolean; medicine: boolean; chat: boolean }; quiet: string; at_work: string; voice: '' | 'woman' | 'man'; pace: '' | 'slow' | 'normal' | 'fast'; break_until: string };
export type Invited = { name: string; family: string; from: Card | null; people: Card[] };
export type Mine = Person & { phone: string; upi: string; captions: boolean; break_until: string };
export type UsualBuy = { item: string; quantity: string; for_id: string; price: number | null; every_days: number | null; due_in: number | null; times: number; on_list: boolean };
export type Repeat = { id: string; by_id: string; for_id: string; items: { item: string; quantity: string; price: number | null }[]; day: '1' | '2' | 'low'; due: boolean };
export type Address = { id: string; label: string; text: string; note: string; person_id: string | null };
export type BillKind = 'groceries' | 'medicines' | 'recharge' | 'other';
export type Spending = {
  month: string; total: number; limit: number; bills: { id: string; paid_by: string; title: string; kind: BillKind; amount: number; day: string }[]; kinds: Partial<Record<BillKind, number>>;
  paid: { person_id: string; amount: number }[]; even: { from: string; to: string; amount: number }[];
};
export type Split = { id: string; from_id: string; to_id: string; title: string; note: string; total: number; amount: number; status: 'waiting' | 'agreed' | 'declined' | 'paid'; upi: string; created_at: string };
export type ShopProblem = { id: string; need_ids: string[]; what: 'missing' | 'damaged' | 'wrong'; want: 'again' | 'refund'; status: 'told' | 'settled'; created_at: string };
export type Pressure = { id: string; upper: number; lower: number; at: string };
export type EmergencyCard = { person_id: string; name: string; blood: string; born: string; allergies: string; conditions: string; doctor: string; doctor_phone: string; first: { id: string; name: string; phone: string }[]; updated_at: string };
export type Refill = { id: string; name: string; left: number | null; tablets: number; price: number | null };
export type Clip = { id: string; person_id: string; kind: 'story' | 'voice'; title: string; text: string; english: string; language: string; seconds: number; created_at: string; recorded: boolean; mine: boolean; viewers: string[] };
export type Trust = { people: string[]; wait: number; ring: boolean; can_change: boolean; can_ring: boolean };
export type Known = { person_id: string; relation: string; nickname: string };
export type BigDay = { id: string; title: string; month: number; day: number; year: number | null; person_id: string | null; on: string; in_days: number; years: number | null };
export type Trip = { id: string; person_id: string; place: string; goes: string; comes: string; take: string[]; told: boolean; events: { id: string; title: string; starts_at: string; place: string; note: string; person_id: string | null }[] };
export type Free = { hours: number[]; people: { person_id: string; free: boolean[] }[]; good: { hour: number; why: string }[] };
export type TogetherGoal = { title: string; often: string; group: boolean; done: number; of: number; people: { id: string; person_id: string; status: 'waiting' | 'active'; week: (boolean | null)[]; progress_shared: boolean }[] };
export type WeekAtHome = {
  from: string; to: string; headline: string; topic: string; say: string; needs: string[]; calls: { person_id: string; calls: number; missed: number }[];
  medicines: { person_id: string; due: number; missed: { day: string; name: string; slot: Slot }[] }[];
};
export type VisitSaid = { said: string; by: string; notes: { title: string; detail: string }[]; next: { title: string; date: string; added: boolean } | null; buy: { item: string; added: boolean }[] };
