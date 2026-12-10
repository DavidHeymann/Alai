import { BUILTIN_TEMPLATES, makeCode, normalizeCode, uid } from './data';
import * as remote from './remote';
import { seedFamily, SEED_CODE } from './seed';
import type { Claim, EventDoc, Family, Membership, Section, Slot, Template } from './types';

/**
 * שכבת נתונים.
 * - מצב מקומי (בלי הגדרות Firebase): הכול נשמר ב-localStorage, עם משפחת דוגמה. לתצוגה ולבדיקות.
 * - מצב משותף (עם הגדרות Firebase): האפליקציה עובדת מול Firestore. כל שינוי נעשה מיד אצלנו
 *   ונשלח למסד, וההאזנה (onSnapshot) מעדכנת את כל המכשירים. עובד גם בלי קליטה ומסתנכרן אחר כך.
 */
export const isRemote = remote.enabled;

interface State {
  memberships: Membership[]; // מקומי למכשיר
  activeFamilyId: string | null;
  families: Record<string, Family>;
  publicTemplates: Template[];
}

const KEY = 'shulchan:v1'; // מצב מקומי (הדגמה)
const DEVICE_KEY = 'shulchan:device:v2'; // מצב משותף: רק מה שקשור למכשיר הזה
let state: State = load();
const subs = new Set<() => void>();

function load(): State {
  try {
    if (isRemote) {
      const d = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null');
      return { memberships: d?.memberships ?? [], activeFamilyId: d?.activeFamilyId ?? null, families: {}, publicTemplates: [] };
    }
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {}
  const f = seedFamily();
  return { memberships: [], activeFamilyId: null, families: { [f.id]: f }, publicTemplates: [] };
}

function commit() {
  try {
    if (isRemote) localStorage.setItem(DEVICE_KEY, JSON.stringify({ memberships: state.memberships, activeFamilyId: state.activeFamilyId }));
    else localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  subs.forEach((f) => f());
}
export const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** שליחה למסד (רק במצב משותף). כשל מוצג למשתמש. */
const R = (f: () => Promise<unknown>) => {
  if (isRemote) f().catch(remote.reportError);
};

// ---------- סנכרון ----------
const unwatch: Record<string, () => void> = {};
const skeleton = (id: string): Family => ({ id, name: '', members: {}, events: [], templates: [], loaded: false });
const ensure = (id: string) => (state.families[id] ??= skeleton(id));

function watch(id: string) {
  if (!isRemote || unwatch[id]) return;
  ensure(id);
  unwatch[id] = remote.watchFamily(id, {
    family: (d) => {
      const f = ensure(id);
      if (!d) f.missing = true;
      else Object.assign(f, { name: d.name, members: d.members, people: d.people, seen: d.seen, loaded: true, missing: false });
      commit();
    },
    events: (l) => ((ensure(id).events = l), commit()),
    templates: (l) => ((ensure(id).templates = l), commit()),
  });
}

let lastTouch = 0;
/** מעדכן "נראה לאחרונה" (לכל היותר פעם ב-10 דקות) */
function touchAll() {
  if (Date.now() - lastTouch < 10 * 60 * 1000) return;
  lastTouch = Date.now();
  state.memberships.forEach((m) => remote.touchSeen(m.familyId, m.myId).catch(() => {}));
}

export function start() {
  if (!isRemote) return;
  remote.ready
    .then(() => {
      state.memberships.forEach((m) => watch(m.familyId));
      touchAll();
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && touchAll());
      remote.watchPublicTemplates((l) => ((state.publicTemplates = l), commit()));
    })
    .catch(remote.reportError);
}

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
export async function createFamily(name: string, myName: string): Promise<string> {
  const myId = uid();
  let id = makeCode();
  if (isRemote) {
    await remote.ready;
    while (await remote.getFamily(id)) id = makeCode();
    await remote.createFamilyDoc(id, name.trim(), { [myId]: myName.trim() });
  } else {
    while (state.families[id]) id = makeCode();
  }
  state.families[id] = { id, name: name.trim(), members: { [myId]: myName.trim() }, events: [], templates: [], loaded: true };
  state.memberships.push({ familyId: id, myId, myName: myName.trim() });
  state.activeFamilyId = id;
  commit();
  watch(id);
  return id;
}

export const lookupFamily = (code: string) => state.families[normalizeCode(code)] ?? null;

/** בודק שהקוד קיים ומביא את מה שצריך כדי להציג "מי אתה?" */
export async function previewFamily(code: string): Promise<Family | null> {
  const id = normalizeCode(code);
  if (!isRemote) return state.families[id] ?? null;
  await remote.ready;
  const d = await remote.getFamily(id);
  if (!d) return null;
  const f = ensure(id);
  Object.assign(f, { name: d.name, members: d.members, people: d.people, loaded: true, missing: false });
  f.events = await remote.getEvents(id);
  commit();
  return f;
}

export type Identity = { key: string; name: string; kind: 'member' | 'placeholder'; id?: string };

/** כל מי שכבר "קיים" במשפחה: חברים שהצטרפו + שמות שהוזנו ידנית בשורות (עוד בלי מכשיר). */
export function identities(fam: Family): Identity[] {
  const list: Identity[] = Object.entries(fam.members).map(([id, name]) => ({ key: 'm:' + id, name, kind: 'member', id }));
  const have = new Set(list.map((i) => i.name.trim().toLowerCase()));
  for (const n of fam.people ?? [])
    if (!have.has(n.trim().toLowerCase())) {
      have.add(n.trim().toLowerCase());
      list.push({ key: 'p:' + n, name: n, kind: 'placeholder' });
    }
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
    R(() => remote.setMember(id, myId, name));
    if (pick.kind === 'placeholder') {
      R(() => remote.relinkClaims(id, fam.events, name, myId)); // לפני שמשנים מקומית
      for (const ev of fam.events)
        for (const sec of ev.sections)
          for (const sl of sec.slots) if (sl.by && !sl.by.id && sl.by.name === name) sl.by = { id: myId, name };
    }
  }
  state.memberships.push({ familyId: id, myId, myName: fam.members[myId] });
  state.activeFamilyId = id;
  commit();
  watch(id);
  lastTouch = 0;
  if (isRemote) remote.ready.then(touchAll);
  return { ok: true };
}

export function switchFamily(id: string) {
  state.activeFamilyId = id;
  commit();
}

export function leaveFamily(id: string) {
  state.memberships = state.memberships.filter((m) => m.familyId !== id);
  if (state.activeFamilyId === id) state.activeFamilyId = state.memberships[0]?.familyId ?? null;
  unwatch[id]?.();
  delete unwatch[id];
  if (isRemote) delete state.families[id];
  commit();
}

export function renameMe(familyId: string, name: string): { ok: true } | { ok: false; error: string } {
  const m = state.memberships.find((x) => x.familyId === familyId);
  const fam = state.families[familyId];
  if (!m || !fam || !name.trim()) return { ok: false, error: 'צריך שם' };
  if (nameTaken(fam, name, m.myId)) return { ok: false, error: 'השם הזה כבר קיים בקבוצה' };
  m.myName = name.trim();
  fam.members[m.myId] = name.trim();
  R(() => remote.setMember(familyId, m.myId, name.trim()));
  commit();
  return { ok: true };
}

export function renameFamily(familyId: string, name: string) {
  const fam = state.families[familyId];
  if (fam && name.trim()) {
    fam.name = name.trim();
    R(() => remote.setFamilyName(familyId, name.trim()));
    commit();
  }
}

// ---------- אירועים ----------
const slotsFrom = (t: { label: string; dish?: string }[]): Slot[] =>
  t.map((x, i) => ({ id: uid(), label: x.label, dish: x.dish ?? '', by: null, order: (i + 1) * 1000 }));

export function createEvent(
  famId: string,
  opts: { title: string; when?: string; where?: string; from?: { template?: Template; copyOf?: EventDoc; keepClaims?: boolean } },
): string {
  const fam = state.families[famId];
  const ev: EventDoc = { id: uid(), title: opts.title.trim(), when: opts.when || undefined, where: opts.where || undefined, sections: [], archived: false, createdAt: Date.now() };
  const f = opts.from;
  if (f?.template) {
    ev.sections = f.template.sections.map((s, i) => ({ id: uid(), title: s.title, order: (i + 1) * 1000, slots: slotsFrom(s.slots) }));
  } else if (f?.copyOf) {
    ev.sections = f.copyOf.sections.map((s) => ({
      id: uid(),
      title: s.title,
      order: s.order,
      slots: s.slots.map((sl) => ({
        id: uid(),
        label: sl.label,
        dish: sl.dish,
        order: sl.order,
        by: f.keepClaims ? sl.by : null,
        ...(f.keepClaims && sl.note ? { note: sl.note } : {}),
      })),
    }));
  }
  fam.events.unshift(ev);
  R(() => remote.putEvent(famId, ev));
  commit();
  return ev.id;
}

const findEvent = (famId: string, evId: string) => state.families[famId]?.events.find((e) => e.id === evId);

export function updateEvent(famId: string, evId: string, patch: Partial<Pick<EventDoc, 'title' | 'when' | 'where' | 'note' | 'archived'>>) {
  const ev = findEvent(famId, evId);
  if (!ev) return;
  Object.assign(ev, patch);
  R(() => remote.patchEvent(famId, evId, patch));
  commit();
}

export function deleteEvent(famId: string, evId: string): () => void {
  const fam = state.families[famId];
  const idx = fam.events.findIndex((e) => e.id === evId);
  const [removed] = fam.events.splice(idx, 1);
  R(() => remote.removeEvent(famId, evId));
  commit();
  return () => {
    fam.events.splice(idx, 0, removed);
    R(() => remote.putEvent(famId, removed));
    commit();
  };
}

// ---------- חלקים ושורות ----------
export function addSection(famId: string, evId: string, title: string) {
  const ev = findEvent(famId, evId);
  if (!ev) return;
  const sec: Section = { id: uid(), title: title.trim(), order: Date.now(), slots: [] };
  ev.sections.push(sec);
  R(() => remote.putSection(famId, evId, sec));
  commit();
}
export function renameSection(famId: string, evId: string, secId: string, title: string) {
  const s = findEvent(famId, evId)?.sections.find((x) => x.id === secId);
  if (s && title.trim()) {
    s.title = title.trim();
    R(() => remote.patchSection(famId, evId, secId, title.trim()));
    commit();
  }
}
export function deleteSection(famId: string, evId: string, secId: string): () => void {
  const ev = findEvent(famId, evId)!;
  const idx = ev.sections.findIndex((s) => s.id === secId);
  const [removed] = ev.sections.splice(idx, 1);
  R(() => remote.removeSection(famId, evId, secId));
  commit();
  return () => {
    ev.sections.splice(idx, 0, removed);
    R(() => remote.putSection(famId, evId, removed));
    commit();
  };
}

export function addSlots(famId: string, evId: string, secId: string, draft: { label: string; dish: string; by: Claim | null; note?: string }, count = 1) {
  const s = findEvent(famId, evId)?.sections.find((x) => x.id === secId);
  if (!s) return;
  const added: Slot[] = [];
  const base = Date.now();
  for (let i = 0; i < count; i++)
    added.push({ id: uid(), label: draft.label, dish: draft.dish.trim(), by: i === 0 ? draft.by : null, order: base + i, ...(draft.note ? { note: draft.note } : {}) });
  s.slots.push(...added);
  R(() => remote.putSlots(famId, evId, secId, added));
  commit();
}

export function updateSlot(famId: string, evId: string, secId: string, slotId: string, patch: Partial<Omit<Slot, 'id'>>) {
  const sl = findEvent(famId, evId)?.sections.find((x) => x.id === secId)?.slots.find((x) => x.id === slotId);
  if (!sl) return;
  Object.assign(sl, patch);
  R(() => remote.patchSlot(famId, evId, secId, slotId, patch));
  commit();
}

export function deleteSlot(famId: string, evId: string, secId: string, slotId: string): () => void {
  const s = findEvent(famId, evId)!.sections.find((x) => x.id === secId)!;
  const idx = s.slots.findIndex((x) => x.id === slotId);
  const [removed] = s.slots.splice(idx, 1);
  R(() => remote.removeSlot(famId, evId, secId, slotId));
  commit();
  return () => {
    s.slots.splice(idx, 0, removed);
    R(() => remote.putSlots(famId, evId, secId, [removed]));
    commit();
  };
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
  R(() => remote.putTemplate(scope === 'all' ? null : famId, t));
  commit();
}

export function deleteTemplate(famId: string, id: string) {
  const isPublic = state.publicTemplates.some((t) => t.id === id);
  state.families[famId].templates = state.families[famId].templates.filter((t) => t.id !== id);
  state.publicTemplates = state.publicTemplates.filter((t) => t.id !== id);
  R(() => remote.removeTemplate(isPublic ? null : famId, id));
  commit();
}

export function resetDemo() {
  if (isRemote) return;
  try {
    localStorage.removeItem(KEY);
  } catch {}
  state = load();
  commit();
}
