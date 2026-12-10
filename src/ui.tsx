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

export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();
