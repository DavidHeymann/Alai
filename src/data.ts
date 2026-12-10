import type { Template, TemplateSection } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// קוד: אותיות ומספרים, בלי תווים מבלבלים (0/O, 1/I/L). חייב לכלול גם אות וגם ספרה.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const DIGITS = '23456789';
export function makeCode(len = 8): string {
  const all = LETTERS + DIGITS;
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(len));
    const code = Array.from(bytes, (b) => all[b % all.length]).join('');
    if (/[A-Z]/.test(code) && /[2-9]/.test(code)) return code;
  }
}
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const prettyCode = (c: string) => (c.length === 8 ? c.slice(0, 4) + '-' + c.slice(4) : c);

export const LABELS = ['מנה ראשונה', 'עיקרית', 'תוספת', 'סלט', 'קינוח', 'שתייה', 'לחם', 'ציוד', 'אחר'];

const S = (title: string, ...labels: (string | [string, string])[]): TemplateSection => ({
  title,
  slots: labels.map((l) => (Array.isArray(l) ? { label: l[0], dish: l[1] } : { label: l })),
});

export const BUILTIN_TEMPLATES: Template[] = [
  {
    id: 'b-shabbat',
    name: 'שבת משפחתית',
    emoji: '🕯️',
    description: 'ערב שבת, שבת בבוקר, סעודה שלישית ושתייה',
    scope: 'builtin',
    sections: [
      S('ערב שבת', 'מנה ראשונה', 'עיקרית', 'עיקרית', 'תוספת', 'תוספת', 'סלט', 'סלט', 'קינוח', ['לחם', 'חלות']),
      S('שבת בבוקר', 'עיקרית', 'עיקרית', 'תוספת', 'תוספת', 'סלט', 'סלט', 'קינוח'),
      S('סעודה שלישית', 'אחר', 'אחר', 'קינוח'),
      S('שתייה וכללי', ['שתייה', 'מיץ ענבים'], 'שתייה', 'אחר'),
    ],
  },
  {
    id: 'b-chamshoosh',
    name: 'חמשוש (חמישי–שבת)',
    emoji: '🏡',
    description: 'סוף שבוע ארוך: ארוחות לפי ימים וציוד כללי',
    scope: 'builtin',
    sections: [
      S('חמישי בערב', 'עיקרית', 'תוספת', 'סלט'),
      S('שישי בבוקר וצהריים', 'אחר', 'סלט', 'עיקרית'),
      S('ערב שבת', 'מנה ראשונה', 'עיקרית', 'עיקרית', 'תוספת', 'סלט', 'קינוח', ['לחם', 'חלות']),
      S('שבת בבוקר', 'עיקרית', 'תוספת', 'סלט', 'קינוח'),
      S('סעודה שלישית', 'אחר', 'קינוח'),
      S('שתייה וציוד', 'שתייה', 'שתייה', 'ציוד'),
    ],
  },
  {
    id: 'b-trip3',
    name: 'טיול 3 ימים',
    emoji: '⛺',
    description: 'ארוחות לכל יום, מנגל וציוד',
    scope: 'builtin',
    sections: [
      S('יום 1', ['אחר', 'ארוחת בוקר'], ['אחר', 'ארוחת צהריים'], ['אחר', 'ארוחת ערב']),
      S('יום 2', ['אחר', 'ארוחת בוקר'], ['אחר', 'ארוחת צהריים'], ['אחר', 'ארוחת ערב']),
      S('יום 3', ['אחר', 'ארוחת בוקר'], ['אחר', 'ארוחת צהריים']),
      S('מנגל', ['עיקרית', 'בשרים'], ['ציוד', 'פחמים ומצית'], ['ציוד', 'רשת / גריל'], ['לחם', 'פיתות'], 'סלט'),
      S('ציוד ושתייה', 'שתייה', 'שתייה', ['ציוד', 'כלים חד־פעמיים'], ['ציוד', 'קרח / צידנית'], 'ציוד'),
    ],
  },
  {
    id: 'b-bbq',
    name: 'מנגל',
    emoji: '🔥',
    description: 'על האש: בשרים, תוספות וציוד',
    scope: 'builtin',
    sections: [
      S('על האש', 'עיקרית', 'עיקרית', 'עיקרית', ['לחם', 'פיתות']),
      S('סלטים ותוספות', 'סלט', 'סלט', 'תוספת', 'תוספת', ['תוספת', 'ירקות לגריל']),
      S('קינוח', 'קינוח', ['קינוח', 'מרשמלו']),
      S('שתייה וציוד', 'שתייה', 'שתייה', ['ציוד', 'פחמים ומצית'], ['ציוד', 'כלים חד־פעמיים'], ['ציוד', 'קרח']),
    ],
  },
  {
    id: 'b-holiday',
    name: 'חג / אירוע',
    emoji: '🎉',
    description: 'ארוחה אחת גדולה',
    scope: 'builtin',
    sections: [
      S('ארוחה', 'מנה ראשונה', 'עיקרית', 'עיקרית', 'תוספת', 'תוספת', 'סלט', 'סלט', 'קינוח', ['לחם', 'חלות']),
      S('שתייה וכללי', 'שתייה', 'שתייה', 'אחר'),
    ],
  },
  { id: 'b-empty', name: 'ריק', emoji: '📝', description: 'מתחילים מאפס', scope: 'builtin', sections: [] },
];
