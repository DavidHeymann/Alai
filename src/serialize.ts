import type { EventDoc, Section, Slot } from './types';

// המרת אירוע למבנה שנשמר ב-Firestore (מפות במקום מערכים, כדי שעדכונים של שני אנשים לא ידרסו אחד את השני)
export const slotOut = (s: Slot) => ({ label: s.label, dish: s.dish, order: s.order, by: s.by ?? null, ...(s.at ? { at: s.at } : {}), ...(s.note ? { note: s.note } : {}) });
export const sectionOut = (s: Section) => ({ title: s.title, order: s.order, ...(s.parent ? { parent: s.parent } : {}), slots: Object.fromEntries(s.slots.map((x) => [x.id, slotOut(x)])) });
export const eventOut = (e: EventDoc) => ({
  title: e.title, when: e.when ?? '', where: e.where ?? '', note: e.note ?? '', archived: e.archived, createdAt: e.createdAt,
  sections: Object.fromEntries(e.sections.map((s) => [s.id, sectionOut(s)])),
});

