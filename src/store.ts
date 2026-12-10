import { BUILTIN_TEMPLATES, makeCode, normalizeCode, uid } from './data';
import { seedFamily, SEED_CODE } from './seed';
import type { Claim, EventDoc, Family, Membership, Section, Slot, Template } from './types';

/**
 * שכבת נתונים. בשלב זה הכול נשמר מקומית (localStorage) כדי שנוכל לראות ולעצב.
 * בשלב 2 מחליפים את הפנימיות ב-Firestore בלי לגעת במסכים.
 */
interface State {
  memberships: Membership[]; // מקומי למכשיר
  activeFamilyId: string | null;
  families: Record<string, Family>; // "המסד המשותף" (בשלב 1: מקומי)
  publicTemplates: Template[]; // תבניות שמשותפות לכל המשתמשים
}

const KEY = 'shulchan:v1';
let state: State = load();
const subs = new Set<() => void>();

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {}
  const f = seedFamily();
  return { memberships: [], activeFamilyId: null, families: { [f.id]: f }, publicTemplates: [] };
}

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  subs.forEach((f) => f());
}
export const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

// ---------- קריאה ----------
export const memberships = () => state.memberships;
export const activeMembership = () => state.memberships.find((m) => m.familyId === state.activeFamilyId) ?? null;
export const family = (id?: string | null) => (id ? state.families[id] ?? null : null);
export const activeFamily = () => family(state.activeFamilyId);
export const demoCode = SEED_CODE;

export function allTemplates(fam: Family | null): Template[] {
  return [...BUILTIN_TEMPLATES, ...(fam?.templates ?? []), ...state.publicTemplates];
}

export function counts(ev: EventDoc) {
  let total = 0,
    done = 0;
  for (const s of ev.sections) for (const sl of s.slots) (total++, sl.by && done++);
  return { total, done, open: total - done };
}

export const displayName = (fam: Family, c: Claim) => (c.id && fam.members[c.id]) || c.name;

// ---------- משפחות ----------
export function createFamily(name: string, myName: string): string {
  let id = makeCode();
  while (state.families[id]) id = makeCode();
  const myId = uid();
  state.families[id] = { id, name: name.trim(), members: { [myId]: myName.trim() }, events: [], templates: [] };
  state.memberships.push({ familyId: id, myId, myName: myName.trim() });
  state.activeFamilyId = id;
  commit();
  return id;
}

export const lookupFamily = (code: string) => state.families[normalizeCode(code)] ?? null;

export type Identity = { key: string; name: string; kind: 'member' | 'placeholder'; id?: string };

/** כל מי שכבר "קיים" במשפחה: חברים שהצטרפו + שמות שהוזנו ידנית בשורות (עוד בלי מכשיר). */
export function identities(fam: Family): Identity[] {
  const list: Identity[] = Object.entries(fam.members).map(([id, name]) => ({ key: 'm:' + id, name, kind: 'member', id }));
  const have = new Set(list.map((i) => i.name.trim().toLowerCase()));
  for (const ev of fam.events)
    for (const sec of ev.sections)
      for (const sl of sec.slots)
        if (sl.by && !sl.by.id && !have.has(sl.by.name.trim().toLowerCase())) {
          have.add(sl.by.name.trim().toLowerCase());
          list.push({ key: 'p:' + sl.by.name, name: sl.by.name, kind: 'placeholder' });
        }
  return list;
}

export const nameTaken = (fam: Family, name: string, exceptId?: string) =>
  identities(fam).some((i) => i.name.trim().toLowerCase() === name.trim().toLowerCase() && (exceptId === undefined || i.id !== exceptId));

export type JoinPick = { kind: 'member'; id: string } | { kind: 'placeholder'; name: string } | { kind: 'new'; name: string };

export function joinFamily(code: string, pick: JoinPick): { ok: true } | { ok: false; error: string } {
  const id = normalizeCode(code);
  const fam = state.families[id];
  if (!fam) return { ok: false, error: 'לא נמצאה משפחה עם הקוד הזה' };
  if (state.memberships.some((m) => m.familyId === id)) {
    state.activeFamilyId = id;
    commit();
    return { ok: true };
  }
  let myId: string;
  if (pick.kind === 'member') {
    myId = pick.id;
  } else {
    const name = pick.name.trim();
    if (!name) return { ok: false, error: 'צריך שם' };
    if (pick.kind === 'new' && nameTaken(fam, name)) return { ok: false, error: 'השם הזה כבר קיים בקבוצה' };
    myId = uid();
    fam.members[myId] = name;
    if (pick.kind === 'placeholder')
      for (const ev of fam.events)
        for (const sec of ev.sections)
          for (const sl of sec.slots) if (sl.by && !sl.by.id && sl.by.name === name) sl.by = { id: myId, name };
  }
  state.memberships.push({ familyId: id, myId, myName: fam.members[myId] });
  state.activeFamilyId = id;
  commit();
  return { ok: true };
}

export function switchFamily(id: string) {
  state.activeFamilyId = id;
  commit();
}

export function leaveFamily(id: string) {
  state.memberships = state.memberships.filter((m) => m.familyId !== id);
  if (state.activeFamilyId === id) state.activeFamilyId = state.memberships[0]?.familyId ?? null;
  commit();
}

export function renameMe(familyId: string, name: string): { ok: true } | { ok: false; error: string } {
  const m = state.memberships.find((x) => x.familyId === familyId);
  const fam = state.families[familyId];
  if (!m || !fam || !name.trim()) return { ok: false, error: 'צריך שם' };
  if (nameTaken(fam, name, m.myId)) return { ok: false, error: 'השם הזה כבר קיים בקבוצה' };
  m.myName = name.trim();
  fam.members[m.myId] = name.trim();
  commit();
  return { ok: true };
}

export function renameFamily(familyId: string, name: string) {
  const fam = state.families[familyId];
  if (fam && name.trim()) (fam.name = name.trim(), commit());
}

// ---------- אירועים ----------
const slotsFrom = (t: { label: string; dish?: string }[]): Slot[] =>
  t.map((x) => ({ id: uid(), label: x.label, dish: x.dish ?? '', by: null }));

export function createEvent(
  famId: string,
  opts: { title: string; when?: string; where?: string; from?: { template?: Template; copyOf?: EventDoc; keepClaims?: boolean } },
): string {
  const fam = state.families[famId];
  const ev: EventDoc = { id: uid(), title: opts.title.trim(), when: opts.when, where: opts.where, sections: [], archived: false, createdAt: Date.now() };
  const f = opts.from;
  if (f?.template) {
    ev.sections = f.template.sections.map((s) => ({ id: uid(), title: s.title, slots: slotsFrom(s.slots) }));
  } else if (f?.copyOf) {
    ev.sections = f.copyOf.sections.map((s) => ({
      id: uid(),
      title: s.title,
      slots: s.slots.map((sl) => ({
        id: uid(),
        label: sl.label,
        dish: f.keepClaims ? sl.dish : sl.dish,
        by: f.keepClaims ? sl.by : null,
        ...(f.keepClaims && sl.note ? { note: sl.note } : {}),
      })),
    }));
  }
  fam.events.unshift(ev);
  commit();
  return ev.id;
}

const findEvent = (famId: string, evId: string) => state.families[famId]?.events.find((e) => e.id === evId);

export function updateEvent(famId: string, evId: string, patch: Partial<Pick<EventDoc, 'title' | 'when' | 'where' | 'note' | 'archived'>>) {
  const ev = findEvent(famId, evId);
  if (ev) (Object.assign(ev, patch), commit());
}

export function deleteEvent(famId: string, evId: string): () => void {
  const fam = state.families[famId];
  const idx = fam.events.findIndex((e) => e.id === evId);
  const [removed] = fam.events.splice(idx, 1);
  commit();
  return () => (fam.events.splice(idx, 0, removed), commit());
}

// ---------- חלקים ושורות ----------
export function addSection(famId: string, evId: string, title: string) {
  findEvent(famId, evId)?.sections.push({ id: uid(), title: title.trim(), slots: [] });
  commit();
}
export function renameSection(famId: string, evId: string, secId: string, title: string) {
  const s = findEvent(famId, evId)?.sections.find((x) => x.id === secId);
  if (s && title.trim()) (s.title = title.trim(), commit());
}
export function deleteSection(famId: string, evId: string, secId: string): () => void {
  const ev = findEvent(famId, evId)!;
  const idx = ev.sections.findIndex((s) => s.id === secId);
  const [removed] = ev.sections.splice(idx, 1);
  commit();
  return () => (ev.sections.splice(idx, 0, removed), commit());
}

export function addSlots(famId: string, evId: string, secId: string, draft: { label: string; dish: string; by: Claim | null; note?: string }, count = 1) {
  const s = findEvent(famId, evId)?.sections.find((x) => x.id === secId);
  if (!s) return;
  for (let i = 0; i < count; i++)
    s.slots.push({ id: uid(), label: draft.label, dish: draft.dish.trim(), by: i === 0 ? draft.by : null, ...(draft.note ? { note: draft.note } : {}) });
  commit();
}

export function updateSlot(famId: string, evId: string, secId: string, slotId: string, patch: Partial<Omit<Slot, 'id'>>) {
  const sl = findEvent(famId, evId)?.sections.find((x) => x.id === secId)?.slots.find((x) => x.id === slotId);
  if (sl) (Object.assign(sl, patch), commit());
}

export function deleteSlot(famId: string, evId: string, secId: string, slotId: string): () => void {
  const s = findEvent(famId, evId)!.sections.find((x) => x.id === secId)!;
  const idx = s.slots.findIndex((x) => x.id === slotId);
  const [removed] = s.slots.splice(idx, 1);
  commit();
  return () => (s.slots.splice(idx, 0, removed), commit());
}

// ---------- תבניות ----------
export function saveAsTemplate(famId: string, ev: EventDoc, name: string, emoji: string, scope: 'family' | 'all') {
  const t: Template = {
    id: uid(),
    name: name.trim(),
    emoji,
    scope,
    description: ev.sections.map((s) => s.title).slice(0, 3).join(' · '),
    sections: ev.sections.map((s) => ({ title: s.title, slots: s.slots.map((sl) => ({ label: sl.label, dish: sl.dish || undefined })) })),
  };
  if (scope === 'all') state.publicTemplates.push(t);
  else state.families[famId].templates.push(t);
  commit();
}

export function deleteTemplate(famId: string, id: string) {
  state.families[famId].templates = state.families[famId].templates.filter((t) => t.id !== id);
  state.publicTemplates = state.publicTemplates.filter((t) => t.id !== id);
  commit();
}

export function resetDemo() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  state = load();
  commit();
}
