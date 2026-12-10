import type { EventDoc, Family, Section, Slot } from './types';
import { uid } from './data';

// שבת חנוכה בשדה דוד – נבנה מהצ'אט (עד 10.12.2026) ומהגיליון.
// שמות: כל "משפחה" כפי שהופיעה בגיליון / בצ'אט.
const AMA = 'אמא ואבא';
const DAVID = 'היימן (דוד)';
const TCHIYA = 'קלרמן';
const WOLF = 'וולף';
const KITOV = 'כיטוב';

const s = (label: string, dish: string, by?: string, note?: string): Slot => ({
  id: uid(),
  label,
  dish,
  by: by ? { name: by } : null,
  order: 0,
  ...(note ? { note } : {}),
});
const sec = (title: string, slots: Slot[]): Section => ({ id: uid(), title, order: 0, slots: slots.map((x, i) => ({ ...x, order: (i + 1) * 1000 })) });

export const SEED_CODE = 'HYM4N7K2';

export function seedFamily(): Family {
  const event: EventDoc = {
    id: uid(),
    title: 'שבת חנוכה בשדה דוד',
    when: '11 עד 12 בדצמבר 2026',
    where: 'וילה "המלך דוד", מושב שדה דוד',
    note: 'כל משפחה מביאה מנה עיקרית + תוספת. בשבת גם ימי הולדת לדרור ורותם 🎂. אפשר להגיע לווילה מיום שישי ב־13:00.',
    archived: false,
    createdAt: Date.now(),
    sections: ([
      sec('ערב שבת (בשרי)', [
        s('מנה ראשונה', 'מרק עוף', AMA),
        s('עיקרית', 'עוף', DAVID),
        s('עיקרית', 'כדורי בשר', TCHIYA),
        s('תוספת', 'אורז', TCHIYA),
        s('תוספת', 'תפוחי אדמה', DAVID),
        s('סלט', 'סלט ביצים', DAVID, 'הביצים אצל היימן (דוד)'),
        s('סלט', 'טחינה'),
        s('קינוח', 'עוגת יום הולדת', KITOV),
        s('קינוח', 'אינגליש קייק פרווה ×2', TCHIYA),
        s('לחם', 'חלות', DAVID),
      ]),
      sec('שבת בבוקר (בשרי)', [
        s('מנה ראשונה', 'בורקס בשר', WOLF),
        s('עיקרית', 'טשולנט', AMA),
        s('עיקרית', 'שניצלים', KITOV),
        s('עיקרית', 'נודלס', KITOV),
        s('תוספת', 'שעועית', WOLF),
        s('תוספת', 'אפונה', KITOV),
        s('סלט', 'חצילים', KITOV),
        s('סלט', ''),
        s('קינוח', ''),
      ]),
      sec('סעודה שלישית', [
        s('אחר', 'ביבות תפוח אדמה', TCHIYA, 'אם יספיקו'),
        s('אחר', 'קורנפלקס ויוגורטים', AMA),
        s('אחר', 'מעדנים', AMA),
        s('אחר', 'חלב', AMA, 'שיספיק גם לקורנפלקס'),
      ]),
      sec('שתייה וכללי', [
        s('שתייה', 'מיץ ענבים', AMA),
        s('שתייה', 'שתייה (בקבוקים)', AMA, 'אמא קנתה ושלחה עם אבנר'),
        s('אחר', 'כלים חד־פעמיים (לחלבי)', AMA),
      ]),
      sec('לינה', [
        s('אחר', 'וילה – 5 חדרים', AMA, 'סבתא ואמא ואבא בווילה, שאר החלוקה על המשפחות'),
        s('אחר', 'צימר – 2 חדרים + סלון'),
        s('אחר', 'חדר בודד (לרווקים)'),
      ]),
    ] as Section[]).map((x, i) => ({ ...x, order: (i + 1) * 1000 })),
  };

  return {
    id: SEED_CODE,
    name: 'משפחת היימן',
    members: {},
    people: ['אבנר', 'נויה', 'נעה', 'סבתא'],
    events: [event],
    templates: [],
  };
}
