export type Claim = { id?: string; name: string };

export type Slot = {
  id: string;
  label: string; // קטגוריה: עיקרית / תוספת / סלט / ציוד ...
  dish: string; // מה מביאים (יכול להיות ריק = עדיין לא נקבע)
  by: Claim | null; // null = פנוי
  at?: number; // מתי עודכן לאחרונה
  note?: string;
  order: number;
};

export type Section = { id: string; title: string; order: number; slots: Slot[]; parent?: string }; // parent = חלק בתוך חלק

export type EventDoc = {
  id: string;
  title: string;
  when?: string;
  where?: string;
  note?: string;
  sections: Section[];
  archived: boolean;
  createdAt: number;
};

export type TemplateSection = { title: string; slots: { label: string; dish?: string }[]; parent?: number };

export type Template = {
  id: string;
  name: string;
  emoji: string;
  description?: string;
  sections: TemplateSection[];
  scope: 'builtin' | 'family' | 'all';
  owner?: string;
};

export type Family = {
  id: string; // הקוד
  name: string;
  members: Record<string, string>; // memberId -> שם
  people?: string[]; // שמות שקיימים ברשימה גם בלי מכשיר (למשל סבתא)
  events: EventDoc[];
  templates: Template[];
  loaded?: boolean; // הגיעו נתונים מהמסד
  missing?: boolean; // הקוד לא קיים במסד
};

export type Membership = { familyId: string; myId: string; myName: string };
