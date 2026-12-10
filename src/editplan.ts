// עריכת אירוע כטקסט: מציג את המצב הקיים כטקסט, ומחשב מה ישתנה כשמשנים אותו
import { parseBulk, type BulkSection } from './bulk';
import { uid } from './data';
import type { Claim, EventDoc, Section, Slot } from './types';

const clean = (s: string) => s.replace(/\s+[-–—]\s+/g, ' ‒ ').replace(/[,،]/g, '，').replace(/:/g, '：');
const slotText = (sl: Slot) => clean(sl.dish ? (sl.label ? `${sl.label} · ${sl.dish}` : sl.dish) : sl.label);
const norm = (s: string) => s.trim().toLowerCase();

type Tree = { s: Section; kids: Section[] }[];
function tree(ev: EventDoc): Tree {
  const byOrder = (a: Section, b: Section) => a.order - b.order;
  const ids = new Set(ev.sections.map((x) => x.id));
  return ev.sections
    .filter((x) => !x.parent || !ids.has(x.parent))
    .sort(byOrder)
    .map((s) => ({ s, kids: ev.sections.filter((x) => x.parent === s.id).sort(byOrder) }));
}

export function renderEvent(ev: EventDoc, who: (c: Claim) => string): string {
  const slots = (s: Section, pad: string) =>
    [...s.slots].sort((a, b) => a.order - b.order).map((sl) => `${pad}${slotText(sl)}${sl.by ? ' - ' + clean(who(sl.by)) : ''}`);
  const out: string[] = [];
  for (const { s, kids } of tree(ev)) {
    out.push(`${clean(s.title)}:`, ...slots(s, '  '));
    for (const k of kids) out.push(`  ${clean(k.title)}:`, ...slots(k, '    '));
    out.push('');
  }
  return out.join('\n').trim();
}

export type Plan = {
  final: Section[];
  removedSections: { path: string; slots: Slot[] }[];
  removedSlots: { path: string; slot: Slot }[];
  addedSections: string[];
  addedSlots: { path: string; text: string; who?: string }[];
  whoChanges: { text: string; from: string; to: string }[];
  reordered: boolean;
  sectionOps: { sec: Section; kind: 'new' | 'order' }[];
  slotOps: { secId: string; slot: Slot; kind: 'new' | 'remove' | 'by' | 'order' }[];
  empty: boolean;
};

function assignOrders(list: { order?: number }[]): { orders: number[]; changed: boolean } {
  const kept = list.filter((x) => x.order !== undefined).map((x) => x.order!);
  if (kept.length === 0) return { orders: list.map((_, i) => (i + 1) * 1000), changed: false };
  if (!kept.every((o, i) => i === 0 || o > kept[i - 1])) return { orders: list.map((_, i) => (i + 1) * 1000), changed: true };
  const orders: number[] = [];
  let i = 0;
  while (i < list.length) {
    if (list[i].order !== undefined) {
      orders.push(list[i].order!);
      i++;
      continue;
    }
    let j = i;
    while (j < list.length && list[j].order === undefined) j++;
    const m = j - i;
    const prev = i > 0 ? orders[i - 1] : undefined;
    const next = j < list.length ? list[j].order! : undefined;
    for (let k = 0; k < m; k++) {
      if (prev !== undefined && next !== undefined) orders.push(prev + ((next - prev) * (k + 1)) / (m + 1));
      else if (prev !== undefined) orders.push(prev + k + 1);
      else orders.push(next! - (m - k));
    }
    i = j;
  }
  return { orders, changed: false };
}

export function planEdit(ev: EventDoc, text: string, whoName: (c: Claim) => string, claimFor: (name: string) => Claim): Plan {
  const parsed = parseBulk(text);
  if (parsed.loose.length) parsed.sections.unshift({ title: 'כללי', items: parsed.loose, children: [] });
  const cur = tree(ev);
  const used = new Set<string>();
  const curByKey = new Map<string, Section[]>();
  const add = (k: string, s: Section) => curByKey.set(k, [...(curByKey.get(k) ?? []), s]);
  for (const { s, kids } of cur) {
    add(clean(s.title), s);
    for (const k of kids) add(clean(s.title) + '/' + clean(k.title), k);
  }
  const take = (key: string) => {
    const s = (curByKey.get(key) ?? []).find((x) => !used.has(x.id));
    if (s) used.add(s.id);
    return s;
  };

  const plan: Plan = { final: [], removedSections: [], removedSlots: [], addedSections: [], addedSlots: [], whoChanges: [], reordered: false, sectionOps: [], slotOps: [], empty: false };
  const keptOrder = new Map<string, number>(); // מזהה חלק קיים -> order קודם

  const build = (b: BulkSection, parentTitle: string | null, parentId: string | undefined): Section => {
    const path = parentTitle ? `${parentTitle} – ${b.title}` : b.title;
    const key = parentTitle ? clean(parentTitle) + '/' + clean(b.title) : clean(b.title);
    const match = take(key);
    const sec: Section = match
      ? { ...match, slots: [], ...(parentId ? { parent: parentId } : {}) }
      : { id: uid(), title: b.title, order: 0, slots: [], ...(parentId ? { parent: parentId } : {}) };
    if (!parentId) delete sec.parent;
    if (match) keptOrder.set(sec.id, match.order);
    else plan.addedSections.push(path);

    // שורות: התאמה קודם לפי טקסט + אדם, אחר כך לפי טקסט בלבד
    const pool = match ? [...match.slots].sort((a, b2) => a.order - b2.order) : [];
    const taken = new Set<string>();
    const picks: (Slot | null)[] = b.items.map(() => null);
    const want = b.items.map((it) => ({ text: clean(it.text), who: it.who ? norm(clean(it.who)) : '' }));
    for (const pass of [1, 2]) {
      want.forEach((w, i) => {
        if (picks[i]) return;
        const hit = pool.find((sl) => !taken.has(sl.id) && slotText(sl) === w.text && (pass === 2 || (sl.by ? norm(clean(whoName(sl.by))) : '') === w.who));
        if (hit) (taken.add(hit.id), (picks[i] = hit));
      });
    }
    const slots: (Slot & { _new?: boolean })[] = b.items.map((it, i) => {
      const old = picks[i];
      if (old) {
        const was = old.by ? whoName(old.by) : '';
        if (norm(clean(was)) !== (it.who ? norm(clean(it.who)) : '')) {
          const by = it.who ? claimFor(it.who) : null;
          plan.whoChanges.push({ text: slotText(old), from: was, to: it.who ?? '' });
          const upd = { ...old, by, at: Date.now() };
          plan.slotOps.push({ secId: sec.id, slot: upd, kind: 'by' });
          return upd;
        }
        return { ...old };
      }
      const m = it.text.match(/^(.*?)\s·\s(.*)$/);
      const sl: Slot = { id: uid(), label: m ? m[1] : it.text, dish: m ? m[2] : '', by: it.who ? claimFor(it.who) : null, order: 0, ...(it.who ? { at: Date.now() } : {}) };
      plan.addedSlots.push({ path, text: it.text, who: it.who });
      return { ...sl, _new: true };
    });
    // סדר
    const ord = assignOrders(slots.map((s) => ({ order: s._new ? undefined : s.order })));
    if (ord.changed) plan.reordered = true;
    slots.forEach((s, i) => {
      const was = s.order;
      s.order = ord.orders[i];
      if (s._new) plan.slotOps.push({ secId: sec.id, slot: s, kind: 'new' });
      else if (was !== s.order) plan.slotOps.push({ secId: sec.id, slot: s, kind: 'order' });
      delete s._new;
    });
    sec.slots = slots;
    // שורות שהוסרו
    for (const sl of pool) if (!taken.has(sl.id)) (plan.removedSlots.push({ path, slot: sl }), plan.slotOps.push({ secId: sec.id, slot: sl, kind: 'remove' }));
    return sec;
  };

  const tops: Section[] = [];
  const kidsOf = new Map<string, Section[]>();
  for (const b of parsed.sections) {
    const top = build(b, null, undefined);
    tops.push(top);
    const ks = b.children.map((c) => build(c, b.title, top.id));
    kidsOf.set(top.id, ks);
  }
  const setOrders = (list: Section[]) => {
    const ord = assignOrders(list.map((s) => ({ order: keptOrder.get(s.id) })));
    if (ord.changed) plan.reordered = true;
    list.forEach((s, i) => {
      const was = keptOrder.get(s.id);
      s.order = ord.orders[i];
      if (was === undefined) plan.sectionOps.push({ sec: s, kind: 'new' });
      else if (was !== s.order) plan.sectionOps.push({ sec: s, kind: 'order' });
    });
  };
  setOrders(tops);
  for (const t of tops) setOrders(kidsOf.get(t.id) ?? []);
  plan.final = tops.flatMap((t) => [t, ...(kidsOf.get(t.id) ?? [])]);

  for (const s of ev.sections) if (!used.has(s.id)) plan.removedSections.push({ path: s.parent ? (ev.sections.find((x) => x.id === s.parent)?.title ?? '') + ' – ' + s.title : s.title, slots: s.slots });
  plan.empty =
    !plan.removedSections.length && !plan.removedSlots.length && !plan.addedSections.length && !plan.addedSlots.length && !plan.whoChanges.length && !plan.reordered;
  return plan;
}
