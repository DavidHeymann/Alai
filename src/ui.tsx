import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

export function Sheet({ onClose, children }: { onClose: () => void; children: ComponentChildren }) {
  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog">
        <div class="grab" />
        {children}
      </div>
    </div>
  );
}

// ---- הודעת "בוצע + ביטול" ----
let setToastFn: ((t: { msg: string; undo?: () => void } | null) => void) | null = null;
export function toast(msg: string, undo?: () => void) {
  setToastFn?.({ msg, undo });
}
export function ToastHost() {
  const [t, setT] = useState<{ msg: string; undo?: () => void } | null>(null);
  const timer = useRef<number>();
  useEffect(() => {
    setToastFn = (v) => {
      setT(v);
      clearTimeout(timer.current);
      if (v) timer.current = window.setTimeout(() => setT(null), 5000);
    };
    return () => void (setToastFn = null);
  }, []);
  if (!t) return null;
  return (
    <div class="toast">
      <span>{t.msg}</span>
      {t.undo && (
        <button
          onClick={() => {
            t.undo!();
            setT(null);
          }}
        >
          ביטול
        </button>
      )}
    </div>
  );
}

export const Switch = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ComponentChildren }) => (
  <button class={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)}>
    <i />
    <span>{children}</span>
  </button>
);

// צבע קבוע לכל שם (כמו בוואטסאפ). "אני" תמיד בצבע הראשי המלא, אז אין בלבול.
const PALETTE = ['#2b7fa0', '#7a5bb5', '#3d8f5a', '#c2438a', '#a8741a', '#3f5fb5', '#5b8a2e', '#0f8b8d', '#9b4d96', '#8a6d3b'];
export function colorFor(name: string) {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

// ---- חלון אישור פנימי (במקום confirm של הדפדפן) ----
type Q = { msg: string; yes: string; run: () => void; danger?: boolean };
let askFn: ((q: Q | null) => void) | null = null;
export const ask = (msg: string, yes: string, run: () => void, danger = true) => askFn?.({ msg, yes, run, danger });
export function ConfirmHost() {
  const [q, setQ] = useState<Q | null>(null);
  useEffect(() => {
    askFn = setQ;
    return () => void (askFn = null);
  }, []);
  if (!q) return null;
  return (
    <Sheet onClose={() => setQ(null)}>
      <h2 style="font-size:18px">{q.msg}</h2>
      <button class="btn block" style={q.danger === false ? '' : 'background:#c0392b'} onClick={() => (setQ(null), q.run())}>
        {q.yes}
      </button>
      <button class="btn ghost block" onClick={() => setQ(null)}>
        ביטול
      </button>
    </Sheet>
  );
}

// ---- בועת "עליי!" שקופצת כשמישהו לוקח משהו על עצמו ----
let celebrateFn: (() => void) | null = null;
export const celebrate = () => celebrateFn?.();
export function CelebrateHost() {
  const [k, setK] = useState(0);
  const timer = useRef<number>();
  useEffect(() => {
    celebrateFn = () => {
      setK(Date.now());
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setK(0), 1400);
    };
    return () => void (celebrateFn = null);
  }, []);
  if (!k) return null;
  return (
    <div class="pop" key={k} aria-hidden="true">
      <div class="pop-bubble">
        עליי<i>!</i>
      </div>
    </div>
  );
}

// ---- מראה: אוטומטי / בהיר / כהה (נשמר במכשיר) ----
export type Theme = 'auto' | 'light' | 'dark';
export const getTheme = (): Theme => {
  try {
    const t = localStorage.getItem('alai:theme');
    return t === 'light' || t === 'dark' ? t : 'auto';
  } catch {
    return 'auto';
  }
};
export function setTheme(t: Theme) {
  try {
    localStorage.setItem('alai:theme', t);
  } catch {
    /* ignore */
  }
  applyTheme();
}
export function applyTheme() {
  const t = getTheme();
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
