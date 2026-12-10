import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, initializeFirestore, onSnapshot,
  persistentLocalCache, persistentMultipleTabManager, setDoc, updateDoc, writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { FIREBASE_CONFIG } from './firebase-config';
import { eventOut, sectionOut, slotOut } from './serialize';
import type { EventDoc, Section, Slot, Template } from './types';

export const enabled = !!FIREBASE_CONFIG;

let db!: Firestore;
let uidValue = '';
/** מתממש אחרי כניסה אנונימית (בלי מייל, בלי סיסמה) */
export const ready: Promise<void> = enabled
  ? (() => {
      const app = initializeApp(FIREBASE_CONFIG!);
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        ignoreUndefinedProperties: true,
      });
      if (FIREBASE_CONFIG!.measurementId)
        import('firebase/analytics').then(async (a) => (await a.isSupported()) && a.getAnalytics(app)).catch(() => {});
      return signInAnonymously(getAuth(app)).then((c) => void (uidValue = c.user.uid));
    })()
  : Promise.resolve();

export const reportError = (e: unknown) => {
  console.error(e);
  window.dispatchEvent(new CustomEvent('remote-error'));
};

// ---------- המרות ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function eventIn(id: string, d: any): EventDoc {
  const sections: Section[] = Object.entries<any>(d.sections ?? {})
    .map(([sid, s]) => ({
      id: sid, title: s.title ?? '', order: s.order ?? 0, ...(s.parent ? { parent: s.parent as string } : {}),
      slots: Object.entries<any>(s.slots ?? {})
        .map(([lid, l]): Slot => ({ id: lid, label: l.label ?? '', dish: l.dish ?? '', by: l.by ?? null, order: l.order ?? 0, ...(l.at ? { at: l.at } : {}), ...(l.note ? { note: l.note } : {}) }))
        .sort((a, b) => a.order - b.order),
    }))
    .sort((a, b) => a.order - b.order);
  return { id, title: d.title ?? '', when: d.when || undefined, where: d.where || undefined, note: d.note || undefined, archived: !!d.archived, createdAt: d.createdAt ?? 0, sections };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const templateIn = (id: string, d: any, scope: Template['scope']): Template => ({ id, name: d.name, emoji: d.emoji, description: d.description, sections: d.sections ?? [], scope, owner: d.owner });

const famRef = (id: string) => doc(db, 'families', id);
const evRef = (f: string, e: string) => doc(db, 'families', f, 'events', e);

// ---------- קריאה ----------
export async function getFamily(id: string): Promise<{ name: string; members: Record<string, string>; people: string[] } | null> {
  const s = await getDoc(famRef(id));
  return s.exists() ? { name: s.data().name ?? '', members: s.data().members ?? {}, people: s.data().people ?? [] } : null;
}
export async function getEvents(id: string): Promise<EventDoc[]> {
  const s = await getDocs(collection(db, 'families', id, 'events'));
  return s.docs.map((d) => eventIn(d.id, d.data()));
}

export function watchFamily(
  id: string,
  h: { family: (d: { name: string; members: Record<string, string>; people: string[] } | null) => void; events: (l: EventDoc[]) => void; templates: (l: Template[]) => void },
) {
  const un = [
    onSnapshot(famRef(id), (s) => h.family(s.exists() ? { name: s.data().name ?? '', members: s.data().members ?? {}, people: s.data().people ?? [] } : null), reportError),
    onSnapshot(collection(db, 'families', id, 'events'), (s) => h.events(s.docs.map((d) => eventIn(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt)), reportError),
    onSnapshot(collection(db, 'families', id, 'templates'), (s) => h.templates(s.docs.map((d) => templateIn(d.id, d.data(), 'family'))), reportError),
  ];
  return () => un.forEach((f) => f());
}

export const watchPublicTemplates = (cb: (l: Template[]) => void) =>
  onSnapshot(collection(db, 'publicTemplates'), (s) => cb(s.docs.map((d) => templateIn(d.id, d.data(), 'all'))), reportError);

// ---------- כתיבה: משפחה ----------
export const createFamilyDoc = (id: string, name: string, members: Record<string, string>, people: string[] = []) => setDoc(famRef(id), { name, members, people, createdAt: Date.now() });
export const setMember = (famId: string, memberId: string, name: string) => updateDoc(famRef(famId), { [`members.${memberId}`]: name });
export const setFamilyName = (famId: string, name: string) => updateDoc(famRef(famId), { name });

// ---------- כתיבה: אירועים ----------
export const putEvent = (famId: string, e: EventDoc) => setDoc(evRef(famId, e.id), eventOut(e));
export const patchEvent = (famId: string, evId: string, patch: Record<string, unknown>) => updateDoc(evRef(famId, evId), patch);
export const removeEvent = (famId: string, evId: string) => deleteDoc(evRef(famId, evId));

export const putSection = (f: string, e: string, s: Section) => updateDoc(evRef(f, e), { [`sections.${s.id}`]: sectionOut(s) });
export const patchSection = (f: string, e: string, secId: string, title: string) => updateDoc(evRef(f, e), { [`sections.${secId}.title`]: title });
export const setSectionParent = (f: string, e: string, secId: string, parent: string | null) => updateDoc(evRef(f, e), { [`sections.${secId}.parent`]: parent ?? deleteField() });
export const patchSectionOrder = (f: string, e: string, secId: string, order: number) => updateDoc(evRef(f, e), { [`sections.${secId}.order`]: order });
export const removeSection = (f: string, e: string, secId: string) => updateDoc(evRef(f, e), { [`sections.${secId}`]: deleteField() });

export function putSlots(f: string, e: string, secId: string, slots: Slot[]) {
  const patch: Record<string, unknown> = {};
  for (const s of slots) patch[`sections.${secId}.slots.${s.id}`] = slotOut(s);
  return updateDoc(evRef(f, e), patch);
}
export function patchSlot(f: string, e: string, secId: string, slotId: string, p: Partial<Omit<Slot, 'id'>>) {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) patch[`sections.${secId}.slots.${slotId}.${k}`] = v === undefined ? deleteField() : v;
  return updateDoc(evRef(f, e), patch);
}
export const removeSlot = (f: string, e: string, secId: string, slotId: string) => updateDoc(evRef(f, e), { [`sections.${secId}.slots.${slotId}`]: deleteField() });

/** חיבור שמות "חופשיים" לחבר שהצטרף */
export async function relinkClaims(famId: string, events: EventDoc[], name: string, memberId: string) {
  const b = writeBatch(db);
  let n = 0;
  for (const ev of events)
    for (const sec of ev.sections)
      for (const sl of sec.slots)
        if (sl.by && !sl.by.id && sl.by.name === name) {
          b.update(evRef(famId, ev.id), { [`sections.${sec.id}.slots.${sl.id}.by`]: { id: memberId, name } });
          n++;
        }
  if (n) await b.commit();
}

// ---------- כתיבה: תבניות ----------
const tplOut = (t: Template) => ({ name: t.name, emoji: t.emoji, description: t.description ?? '', sections: t.sections, owner: uidValue });
export const putTemplate = (famId: string | null, t: Template) =>
  setDoc(famId ? doc(db, 'families', famId, 'templates', t.id) : doc(db, 'publicTemplates', t.id), tplOut(t));
export const removeTemplate = (famId: string | null, id: string) => deleteDoc(famId ? doc(db, 'families', famId, 'templates', id) : doc(db, 'publicTemplates', id));
