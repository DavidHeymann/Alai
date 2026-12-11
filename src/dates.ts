// תאריכים עבריים ולועזיים לתצוגה באירוע
const ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
const HUND = ['', 'ק', 'ר', 'ש', 'ת'];

function gematria(n: number): string {
  let s = '';
  while (n >= 400) ((s += 'ת'), (n -= 400));
  if (n >= 100) ((s += HUND[Math.floor(n / 100)]), (n %= 100));
  if (n === 15) s += 'טו';
  else if (n === 16) s += 'טז';
  else s += TENS[Math.floor(n / 10)] + ONES[n % 10];
  return s.length === 1 ? s + '׳' : s.slice(0, -1) + '״' + s.slice(-1);
}

const parse = (iso: string) => new Date(iso + 'T12:00:00');

function hebParts(iso: string) {
  const p = new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(parse(iso));
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return { d: Number(get('day')), m: get('month'), y: Number(get('year')) % 1000 + 5000 };
}

export type DateMode = 'heb' | 'greg' | 'both' | 'gregFirst';

function hebRange(a: string, b: string) {
  const x = hebParts(a);
  const yr = (v: number) => gematria(v % 1000);
  if (!b || b === a) return `${gematria(x.d)} ב${x.m} ${yr(x.y)}`;
  const y = hebParts(b);
  if (x.m === y.m && x.y === y.y) return `${gematria(x.d)} עד ${gematria(y.d)} ב${x.m} ${yr(x.y)}`;
  if (x.y === y.y) return `${gematria(x.d)} ב${x.m} עד ${gematria(y.d)} ב${y.m} ${yr(x.y)}`;
  return `${gematria(x.d)} ב${x.m} ${yr(x.y)} עד ${gematria(y.d)} ב${y.m} ${yr(y.y)}`;
}

function gregRange(a: string, b: string) {
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('he-IL', o).format(parse(iso));
  const full = (iso: string) => f(iso, { day: 'numeric', month: 'long', year: 'numeric' });
  if (!b || b === a) return full(a);
  const x = parse(a);
  const y = parse(b);
  if (x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth()) return `${x.getDate()} עד ${full(b)}`;
  if (x.getFullYear() === y.getFullYear()) return `${f(a, { day: 'numeric', month: 'long' })} עד ${full(b)}`;
  return `${full(a)} עד ${full(b)}`;
}

/** מנסח טקסט תאריך; from/to בפורמט YYYY-MM-DD */
export function formatWhen(from: string, to: string, mode: DateMode): string {
  if (!from) return '';
  if (to && to < from) to = from;
  const h = hebRange(from, to);
  const g = gregRange(from, to);
  return mode === 'heb' ? h : mode === 'greg' ? g : mode === 'gregFirst' ? `${g} (${h})` : `${h} (${g})`;
}

// ---- לוח שנה עברי (לתצוגת חודש) ----
const pad = (n: number) => String(n).padStart(2, '0');
export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (iso: string, n: number) => {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};
export const hebDay = (iso: string) => gematria(hebParts(iso).d);
export const gregDay = (iso: string) => parse(iso).getDate();

export function hebMonth(anchor: string) {
  let start = anchor;
  while (hebParts(start).d !== 1) start = addDays(start, -1);
  const days: string[] = [];
  let cur = start;
  do {
    days.push(cur);
    cur = addDays(cur, 1);
  } while (hebParts(cur).d !== 1);
  const hp = hebParts(start);
  const g1 = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(parse(start));
  const g2 = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(parse(days[days.length - 1]));
  return {
    title: `${hp.m} ${gematria(hp.y % 1000)}`,
    sub: g1 === g2 ? g1 : `${g1} – ${g2}`,
    offset: parse(start).getDay(), // 0 = ראשון
    days,
    prev: addDays(start, -1),
    next: cur,
  };
}

export function gregMonth(anchor: string) {
  const a = parse(anchor);
  const first = new Date(a.getFullYear(), a.getMonth(), 1, 12);
  const last = new Date(a.getFullYear(), a.getMonth() + 1, 0, 12);
  const days: string[] = [];
  for (let d = 1; d <= last.getDate(); d++) days.push(toIso(new Date(a.getFullYear(), a.getMonth(), d, 12)));
  const h1 = hebParts(days[0]);
  const h2 = hebParts(days[days.length - 1]);
  return {
    title: new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(first),
    sub: h1.m === h2.m ? `${h1.m} ${gematria(h1.y % 1000)}` : `${h1.m} – ${h2.m} ${gematria(h2.y % 1000)}`,
    offset: first.getDay(),
    days,
    prev: toIso(new Date(a.getFullYear(), a.getMonth(), 0, 12)),
    next: toIso(new Date(a.getFullYear(), a.getMonth() + 1, 1, 12)),
  };
}
