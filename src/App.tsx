import { useEffect, useReducer, useState } from 'preact/hooks';
import { APP_NAME } from './config';
import { LABELS, prettyCode } from './data';
import { formatWhen, type DateMode } from './dates';
import { copyText, downloadFile, eventToCsv, eventToText, shareText } from './export';
import * as store from './store';
import { checkForUpdate } from './update';
import type { Claim, EventDoc, Family, Membership, Slot, Template } from './types';
import { applyTheme, getTheme, setTheme, ask, celebrate, CelebrateHost, colorFor, ConfirmHost, initial, Sheet, Switch, toast, ToastHost } from './ui';

// ---------- ניווט פשוט לפי hash (כפתור "אחורה" באנדרואיד עובד) ----------
const useHash = () => {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const f = () => setH(location.hash);
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
};
const go = (h: string) => (location.hash = h);  // '' = בית, '#e-<id>' = אירוע

export function App() {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => store.subscribe(() => bump(0)), []);
  const hash = useHash();
  const me = store.activeMembership();
  const fam = store.activeFamily();

  useEffect(() => void setTimeout(checkForUpdate, 3000), []);

  useEffect(() => {
    const f = () => toast('לא הצלחתי לסנכרן. בדוק חיבור, השינויים יישמרו כשיחזור');
    addEventListener('remote-error', f);
    return () => removeEventListener('remote-error', f);
  }, []);

  let body;
  if (!me) body = <Welcome />;
  else if (!fam || (store.isRemote && !fam.loaded)) body = <Loading missing={!!fam?.missing} familyId={me.familyId} />;
  else {
    const m = hash.match(/^#e-(.+)$/);
    const ev = m && fam.events.find((e) => e.id === m[1]);
    body = ev ? <EventScreen fam={fam} me={me} ev={ev} /> : <Home fam={fam} me={me} />;
  }
  return (
    <>
      {body}
      <ToastHost />
      <ConfirmHost />
      <CelebrateHost />
    </>
  );
}

function Loading({ missing, familyId }: { missing: boolean; familyId: string }) {
  return (
    <div class="welcome">
      <img class="logo" src="./icon.svg" alt="" />
      {missing ? (
        <>
          <h1 style="font-size:20px">המשפחה לא נמצאה</h1>
          <p>ייתכן שהקוד שונה או שהמשפחה נמחקה.</p>
          <button class="btn block" onClick={() => store.leaveFamily(familyId)}>הסרה מהרשימה</button>
        </>
      ) : (
        <p>טוען…</p>
      )}
    </div>
  );
}

// ---------- כניסה ----------
function Welcome({ asSheet, onDone }: { asSheet?: boolean; onDone?: () => void }) {
  const [mode, setMode] = useState<'start' | 'create' | 'code' | 'who'>('start');
  const [fname, setFname] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState(store.activeMembership()?.myName ?? store.memberships()[0]?.myName ?? '');
  const [err, setErr] = useState('');
  const joinFam = mode === 'who' ? store.lookupFamily(code) : null;

  const finish = () => (go(''), onDone?.());

  const [busy, setBusy] = useState(false);
  const nextFromCode = async () => {
    setBusy(true);
    try {
      const f = await store.previewFamily(code);
      if (!f) return setErr('לא נמצאה משפחה עם הקוד הזה');
      setErr('');
      setMode('who');
    } catch {
      setErr('אין חיבור. נסה שוב');
    } finally {
      setBusy(false);
    }
  };
  const join = (pick: store.JoinPick) => {
    const r = store.joinFamily(code, pick);
    if (!r.ok) return setErr(r.error);
    finish();
  };

  const mine = new Set(store.memberships().map((m) => m.myId));
  const ids = joinFam ? store.identities(joinFam).filter((i) => !(i.id && mine.has(i.id))) : [];
  const match = joinFam && name.trim() ? ids.find((i) => i.name.trim().toLowerCase() === name.trim().toLowerCase()) : undefined;
  const pickOf = (i: store.Identity): store.JoinPick => (i.kind === 'member' ? { kind: 'member', id: i.id! } : { kind: 'placeholder', name: i.name });
  // שם שכבר מחובר ממכשיר אחר: אפשר להצטרף אליו גם מכאן (משפחה שנכנסת מכמה מכשירים), אחרי אישור
  const joinExisting = (i: store.Identity) =>
    i.kind === 'member'
      ? ask(`"${i.name}" כבר מחובר ממכשיר אחר. להצטרף גם מהמכשיר הזה? (מתאים לשם של משפחה שנכנסת מכמה מכשירים)`, 'כן, להצטרף', () => join(pickOf(i)), false)
      : join(pickOf(i));

  const form = (
    <>
      {mode === 'start' && (
        <>
          <button class="btn block" onClick={() => setMode('create')}>➕ פתיחת משפחה חדשה</button>
          <button class="btn soft block" onClick={() => setMode('code')}>🔑 הצטרפות עם קוד</button>
          {!asSheet && !store.isRemote && (
            <button class="btn ghost block" onClick={() => (setCode(store.demoCode), setMode('who'))}>
              לראות דוגמה (משפחת היימן)
            </button>
          )}
        </>
      )}
      {mode === 'create' && (
        <>
          <div class="field">
            <label>שם המשפחה / הקבוצה</label>
            <input class="input" value={fname} onInput={(e) => setFname(e.currentTarget.value)} placeholder="למשל: משפחת כהן" />
          </div>
          <div class="field">
            <label>השם שלך</label>
            <input class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="איך יקראו לך כאן" />
          </div>
          <button
            class="btn block"
            disabled={!fname.trim() || !name.trim() || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await store.createFamily(fname, name);
                finish();
              } catch {
                setErr('לא הצלחתי ליצור. בדוק חיבור ונסה שוב');
                setBusy(false);
              }
            }}
          >
            {busy ? 'יוצר…' : 'יצירה'}
          </button>
          {err && <div style="color:#c0392b;font-weight:600">{err}</div>}
        </>
      )}
      {mode === 'code' && (
        <>
          <div class="field">
            <label>קוד המשפחה</label>
            <input class="input code-input" value={code} maxLength={9} onInput={(e) => (setCode(e.currentTarget.value), setErr(''))} placeholder="XXXX-XXXX" autocapitalize="characters" />
          </div>
          {err && <div style="color:#c0392b;font-weight:600">{err}</div>}
          <button class="btn block" disabled={code.trim().length < 8 || busy} onClick={nextFromCode}>
            {busy ? 'בודק…' : 'המשך'}
          </button>
        </>
      )}
      {mode === 'who' && joinFam && (
        <>
          <div class="card" style="text-align:center">
            <div class="muted" style="font-size:13px">מצטרפים אל</div>
            <b style="font-size:20px">{joinFam.name}</b>
          </div>
          {ids.length > 0 && (
            <div class="field">
              <label>מי אתה? אם אתה כבר ברשימה, בחר את עצמך</label>
              <div class="pick">
                {ids.map((i) => (
                  <button class="chip" onClick={() => joinExisting(i)}>
                    <span class="dot" style={`background:${colorFor(i.name)}`} />
                    {i.name}
                    {i.kind === 'member' && <span class="muted" style="font-size:11px;margin-inline-start:6px">מחובר</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div class="field">
            <label>{ids.length ? 'או שאתה חדש? כתוב שם' : 'השם שלך'}</label>
            <input class="input" value={name} onInput={(e) => (setName(e.currentTarget.value), setErr(''))} placeholder="איך יקראו לך כאן" />
            {match && (
              <div style="color:var(--primary);font-weight:600;font-size:14px">
                {match.kind === 'member' ? 'השם הזה כבר מחובר ממכשיר אחר. אפשר להצטרף אליו גם מכאן.' : 'השם הזה כבר ברשימה (עוד בלי מכשיר). ההצטרפות תחבר אותו אליך.'}
              </div>
            )}
          </div>
          {err && <div style="color:#c0392b;font-weight:600">{err}</div>}
          <button class="btn block" disabled={!name.trim()} onClick={() => (match ? joinExisting(match) : join({ kind: 'new', name }))}>
            {match ? 'הצטרפות לשם הקיים' : 'הצטרפות'}
          </button>
        </>
      )}
      {mode !== 'start' && (
        <button class="btn ghost block" onClick={() => (setErr(''), setMode(mode === 'who' ? 'code' : 'start'))}>
          חזרה
        </button>
      )}
    </>
  );

  if (asSheet)
    return (
      <Sheet onClose={() => onDone?.()}>
        <h2>הוספת משפחה</h2>
        {form}
      </Sheet>
    );

  return (
    <div class="welcome">
      <img class="logo" src="./icon.svg" alt="" />
      <h1>{APP_NAME}</h1>
      <p>מארגנים ביחד: מי מביא מה, בלי בלגן בוואטסאפ</p>
      {form}
    </div>
  );
}

// ---------- בית ----------
function Home({ fam, me }: { fam: Family; me: Membership }) {
  const [sheet, setSheet] = useState<null | 'fam' | 'new' | 'add'>(null);
  const active = fam.events.filter((e) => !e.archived);
  const past = fam.events.filter((e) => e.archived);

  return (
    <>
      <div class="top">
        <button class="famswitch" onClick={() => setSheet('fam')}>
          <span>{fam.name}</span>
          <span>▾</span>
        </button>
        <div class="sp" />
        <button class="iconbtn" aria-label="אירוע חדש" onClick={() => setSheet('new')}>
          ＋
        </button>
      </div>
      <div class="page">
        {active.length === 0 && (
          <div class="card" style="text-align:center">
            <div style="font-size:40px">🍽️</div>
            <h3 style="margin:6px 0">אין אירוע פעיל</h3>
            <p class="muted" style="margin:0 0 12px">פותחים אירוע חדש מתבנית, או מעתיקים אחד קודם</p>
            <button class="btn" onClick={() => setSheet('new')}>
              אירוע חדש
            </button>
          </div>
        )}
        {active.map((ev, i) => (
          <EventCard key={ev.id} ev={ev} hero={i === 0} />
        ))}
        {past.length > 0 && <div class="h2">היסטוריה</div>}
        {past.map((ev) => (
          <EventCard key={ev.id} ev={ev} />
        ))}
      </div>
      {sheet === 'fam' && <FamilySheet fam={fam} onClose={() => setSheet(null)} onAdd={() => setSheet('add')} />}
      {sheet === 'add' && <Welcome asSheet onDone={() => setSheet(null)} />}
      {sheet === 'new' && <NewEventSheet fam={fam} onClose={() => setSheet(null)} />}
    </>
  );
}

function EventCard({ ev, hero }: { ev: EventDoc; hero?: boolean }) {
  const c = store.counts(ev);
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
  return (
    <button class={'card tap' + (hero ? ' hero' : '')} onClick={() => go('#e-' + ev.id)}>
      <h2 style={hero ? '' : 'margin:0 0 2px;font-size:18px'}>{ev.title}</h2>
      <div class="muted">{[ev.when, ev.where].filter(Boolean).join(' · ') || ' '}</div>
      <div class="bar">
        <i style={`width:${pct}%`} />
      </div>
      <div class="muted" style="margin-top:8px;font-size:14px;font-weight:600">
        {c.total === 0 ? 'עדיין אין פריטים' : c.open === 0 ? 'הכול מסודר 🎉' : `חסרים ${c.open} מתוך ${c.total}`}
      </div>
    </button>
  );
}

// ---------- החלפת משפחה ----------
function FamilySheet({ fam, onClose, onAdd }: { fam: Family; onClose: () => void; onAdd: () => void }) {
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [nm, setNm] = useState('');
  const [nmErr, setNmErr] = useState('');
  return (
    <Sheet onClose={onClose}>
      <h2>המשפחות שלי</h2>
      <ThemePick />
      <div style="display:grid;gap:10px">
        {store.memberships().map((m) => {
          const f = store.family(m.familyId);
          if (!f) return null;
          const cur = f.id === fam.id;
          return (
            <div class="card" style={cur ? 'border:2px solid var(--primary)' : ''}>
              <button style="width:100%;text-align:right" onClick={() => (store.switchFamily(f.id), go(''), onClose())}>
                <b style="font-size:17px">{f.name}</b> {cur && <span class="muted">· פעילה</span>}
                <div class="muted" style="font-size:14px">אני: {m.myName}</div>
              </button>
              {editing === f.id ? (
                <div class="row" style="margin-top:10px">
                  <input class="input" value={nm} onInput={(e) => setNm(e.currentTarget.value)} />
                  <button class="btn" onClick={() => { const r = store.renameMe(f.id, nm); if (r.ok) (setEditing(null), setNmErr('')); else setNmErr(r.error); }}>
                    שמירה
                  </button>
                </div>
              ) : (
                <div class="row" style="margin-top:8px;flex-wrap:wrap">
                  <button class="btn soft" onClick={() => (setEditing(f.id), setNm(m.myName), setNmErr(''))}>
                    שינוי השם שלי
                  </button>
                  <button class="btn soft" onClick={() => setCodeFor(codeFor === f.id ? null : f.id)}>
                    קוד והזמנה
                  </button>
                  <button
                    class="btn danger"
                    onClick={() =>
                      ask(`לצאת מ"${f.name}"? אפשר להצטרף שוב עם הקוד.`, 'יציאה', () => {
                        store.leaveFamily(f.id);
                        go('');
                        onClose();
                      })
                    }
                  >
                    יציאה
                  </button>
                </div>
              )}
              {editing === f.id && nmErr && <div style="color:#c0392b;font-weight:600;margin-top:6px">{nmErr}</div>}
              {codeFor === f.id && <InviteBox fam={f} />}
            </div>
          );
        })}
      </div>
      <button class="btn block" onClick={onAdd}>
        ➕ יצירה או הצטרפות למשפחה נוספת
      </button>
    </Sheet>
  );
}

function WhenField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [mode, setMode] = useState<DateMode>('gregFirst');
  const [pick, setPick] = useState(false);
  const apply = (f: string, t: string, m: DateMode) => f && onChange(formatWhen(f, t, m));
  const modes: [DateMode, string][] = [['gregFirst', 'לועזי (עברי)'], ['both', 'עברי (לועזי)'], ['heb', 'עברי'], ['greg', 'לועזי']];
  return (
    <div>
      <input class="input" value={value} onInput={(e) => onChange(e.currentTarget.value)} placeholder="אפשר לכתוב חופשי" />
      <button class="btn soft" style="margin-top:6px" onClick={() => setPick(!pick)}>
        📅 {pick ? 'סגירה' : 'בחירה מלוח שנה (עברי / לועזי)'}
      </button>
      {pick && (
        <div style="margin-top:8px;display:grid;gap:8px">
          <div class="row">
            <label class="muted" style="min-width:34px">מ-</label>
            <input class="input" type="date" value={from} onInput={(e) => { const v = e.currentTarget.value; setFrom(v); apply(v, to, mode); }} />
          </div>
          <div class="row">
            <label class="muted" style="min-width:34px">עד</label>
            <input class="input" type="date" value={to} min={from} onInput={(e) => { const v = e.currentTarget.value; setTo(v); apply(from, v, mode); }} />
          </div>
          <div class="seg">
            {modes.map(([k, l]) => (
              <button class={mode === k ? 'on' : ''} onClick={() => { setMode(k); apply(from, to, k); }}>
                {l}
              </button>
            ))}
          </div>
          <div class="muted" style="font-size:13px">התאריך נכתב בשדה למעלה, ואפשר לערוך אותו. "עד" לא חובה.</div>
        </div>
      )}
    </div>
  );
}

function ThemePick() {
  const [t, setT] = useState(getTheme());
  const opts: [string, string][] = [['auto', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']];
  return (
    <div style="margin-bottom:12px">
      <div class="muted" style="font-size:14px;margin-bottom:4px">מראה</div>
      <div class="seg">
        {opts.map(([k, l]) => (
          <button class={t === k ? 'on' : ''} onClick={() => (setTheme(k as 'auto'), setT(k as 'auto'))}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function ago(t: number) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 2) return 'הרגע';
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : `לפני ${h} שעות`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

function InviteBox({ fam }: { fam: Family }) {
  const msg = `מצטרפים ל"${fam.name}" באפליקציה ${APP_NAME}\nהקוד: ${prettyCode(fam.id)}`;
  return (
    <div class="code-box" style="margin-top:12px">
      <div class="muted" style="font-size:13px">קוד ההצטרפות</div>
      <div class="c">{prettyCode(fam.id)}</div>
      <div class="row" style="justify-content:center;margin-top:10px">
        <button class="btn" onClick={() => shareText(msg)}>
          שליחה בוואטסאפ
        </button>
        <button class="btn soft" onClick={async () => toast((await copyText(fam.id)) ? 'הקוד הועתק' : 'לא הצלחתי להעתיק')}>
          העתקה
        </button>
      </div>
    </div>
  );
}

// ---------- אירוע חדש ----------
function NewEventSheet({ fam, onClose }: { fam: Family; onClose: () => void }) {
  const templates = store.allTemplates(fam);
  const [src, setSrc] = useState<{ t?: Template; copy?: EventDoc }>({ t: templates[0] });
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [where, setWhere] = useState('');
  const [keep, setKeep] = useState(false);
  const [tab, setTab] = useState<'tpl' | 'copy'>('tpl');

  const create = () => {
    const id = store.createEvent(fam.id, {
      title: title || src.t?.name || src.copy?.title || 'אירוע חדש',
      when,
      where,
      from: { template: src.t, copyOf: src.copy, keepClaims: keep },
    });
    onClose();
    go('#e-' + id);
  };

  return (
    <Sheet onClose={onClose}>
      <h2>אירוע חדש</h2>
      <div class="seg">
        <button class={tab === 'tpl' ? 'on' : ''} onClick={() => (setTab('tpl'), setSrc({ t: templates[0] }))}>
          מתבנית
        </button>
        <button class={tab === 'copy' ? 'on' : ''} disabled={!fam.events.length} onClick={() => (setTab('copy'), setSrc({ copy: fam.events[0] }))}>
          מאירוע קודם
        </button>
      </div>

      {tab === 'tpl' ? (
        <div class="tiles">
          {templates.map((t) => (
            <button class={'tile' + (src.t?.id === t.id ? ' on' : '')} onClick={() => setSrc({ t })}>
              <span class="e">{t.emoji}</span>
              <b>{t.name}</b>
              <span>{t.description}</span>
              {t.scope !== 'builtin' && <span>{t.scope === 'all' ? '🌍 משותפת לכולם' : '👪 של המשפחה'}</span>}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div style="display:grid;gap:8px">
            {fam.events.map((e) => (
              <button class={'tile' + (src.copy?.id === e.id ? ' on' : '')} onClick={() => setSrc({ copy: e })}>
                <b>{e.title}</b>
                <span>{[e.when, `${store.counts(e).total} פריטים`].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
          </div>
          <Switch on={keep} onChange={setKeep}>
            להשאיר גם את מי שמביא מה
            <div class="muted" style="font-size:12.5px">כבוי = כל השורות חוזרות להיות פנויות</div>
          </Switch>
        </>
      )}

      <div class="field">
        <label>שם האירוע</label>
        <input class="input" value={title} onInput={(e) => setTitle(e.currentTarget.value)} placeholder={src.t?.name ?? src.copy?.title ?? ''} />
      </div>
      <div class="row">
        <div class="field sp">
          <label>מתי (לא חובה)</label>
          <WhenField value={when} onChange={setWhen} />
        </div>
        <div class="field sp">
          <label>איפה (לא חובה)</label>
          <input class="input" value={where} onInput={(e) => setWhere(e.currentTarget.value)} />
        </div>
      </div>
      <button class="btn block" onClick={create}>
        יצירת האירוע
      </button>
    </Sheet>
  );
}

// ---------- מסך אירוע ----------
function EventScreen({ fam, me, ev }: { fam: Family; me: Membership; ev: EventDoc }) {
  const [sel, setSel] = useState<string[]>([]); // מפתחות פעילים: open / me / p:<שם>
  const [closed, setClosed] = useState<string[]>([]); // חלקים מכווצים
  const [view, setView] = useState<'list' | 'review'>('list');
  const [menu, setMenu] = useState<null | 'menu' | 'edit' | 'tpl' | 'newsec' | 'share'>(null);
  const [slotSheet, setSlotSheet] = useState<null | { secId: string; slot?: Slot; claim?: boolean }>(null);
  const [secMenu, setSecMenu] = useState<string | null>(null);
  const c = store.counts(ev);
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
  const isMine = (cl: Claim | null) => !!cl && cl.id === me.myId;

  // מי מופיע בסינון: כל מי ששובץ באירוע (חוץ ממני)
  const people = new Map<string, number>();
  let mineCount = 0;
  for (const sec of ev.sections)
    for (const sl of sec.slots) {
      if (!sl.by) continue;
      if (isMine(sl.by)) mineCount++;
      else {
        const n = store.displayName(fam, sl.by);
        people.set(n, (people.get(n) ?? 0) + 1);
      }
    }
  const keyOf = (sl: Slot) => (!sl.by ? 'open' : isMine(sl.by) ? 'me' : 'p:' + store.displayName(fam, sl.by));
  const show = (sl: Slot) => sel.length === 0 || sel.includes(keyOf(sl));
  const toggle = (k: string) => setSel(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k]);
  const allClosed = ev.sections.length > 0 && closed.length >= ev.sections.length;
  const toggleSec = (id: string) => setClosed(closed.includes(id) ? closed.filter((x) => x !== id) : [...closed, id]);

  return (
    <>
      <div class="top">
        <button class="iconbtn" aria-label="חזרה" onClick={() => go('')}>
          →
        </button>
        <h1 style="font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{ev.title}</h1>
        <button class="iconbtn" aria-label="שיתוף וייצוא" onClick={() => setMenu('share')}>
          📤
        </button>
        <button class="iconbtn" aria-label="תפריט" onClick={() => setMenu('menu')}>
          ⋯
        </button>
      </div>

      <div class="page">
        <div class="card hero">
          <div>{[ev.when, ev.where].filter(Boolean).join(' · ')}</div>
          {ev.note && <div style="margin-top:6px;font-size:14px;opacity:.95">{ev.note}</div>}
          <div class="bar">
            <i style={`width:${pct}%`} />
          </div>
          <div style="margin-top:8px;font-weight:700">
            {c.total === 0 ? 'מוסיפים את הפריט הראשון' : c.open === 0 ? 'הכול מסודר 🎉' : `חסרים עוד ${c.open} מתוך ${c.total}`}
          </div>
          {ev.archived && <div style="margin-top:6px">📁 אירוע שהסתיים</div>}
        </div>
      </div>

      <div class="page" style="padding-top:0">
        <div class="seg">
          <button class={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>שיבוץ</button>
          <button class={view === 'review' ? 'on' : ''} onClick={() => setView('review')}>סקירה</button>
        </div>
      </div>

      {view === 'review' ? (
        <Review fam={fam} me={me} ev={ev} onShare={() => setMenu('share')} />
      ) : (
        <>
      <div class="chips">
        <button class={'chip' + (sel.length === 0 ? ' on' : '')} onClick={() => setSel([])}>
          הכול
        </button>
        <button class={'chip' + (sel.includes('open') ? ' on' : '')} onClick={() => toggle('open')}>
          פנוי · {c.open}
        </button>
        <button class={'chip' + (sel.includes('me') ? ' on' : '')} onClick={() => toggle('me')}>
          אני · {mineCount}
        </button>
        {[...people.entries()].map(([n, k]) => (
          <button class={'chip' + (sel.includes('p:' + n) ? ' on' : '')} onClick={() => toggle('p:' + n)}>
            <span class="dot" style={`background:${colorFor(n)}`} />
            {n} · {k}
          </button>
        ))}
      </div>
      {ev.sections.length > 1 && (
        <div class="row" style="padding:6px 20px 0">
          <span class="muted" style="font-size:13px">{sel.length > 1 ? 'מציג כמה מסננים יחד' : ' '}</span>
          <div class="sp" />
          <button class="linkbtn" onClick={() => setClosed(allClosed ? [] : ev.sections.map((x) => x.id))}>
            {allClosed ? '⤢ הרחב הכול' : '⤡ כווץ הכול'}
          </button>
        </div>
      )}

      <div class="page" style="margin-top:8px">
        {ev.sections.map((s) => {
          const slots = s.slots.filter(show);
          if (sel.length > 0 && slots.length === 0) return null;
          const left = s.slots.filter((x) => !x.by).length;
          return (
            <div class="sec" key={s.id}>
              <div class="sec-head">
                <button class="sec-toggle" onClick={() => toggleSec(s.id)} aria-expanded={!closed.includes(s.id)}>
                  <span class={'chev' + (closed.includes(s.id) ? ' shut' : '')}>▾</span>
                  <h3>{s.title}</h3>
                  <span class="sec-count">{left ? `${left} פנויים` : '✓'}</span>
                </button>
                <button class="iconbtn" style="width:34px;height:34px;font-size:16px" aria-label="אפשרויות חלק" onClick={() => setSecMenu(s.id)}>
                  ⋯
                </button>
              </div>
              {!closed.includes(s.id) && slots.map((sl) => (
                <SlotRow key={sl.id} fam={fam} sl={sl} mine={isMine(sl.by)} onOpen={() => setSlotSheet({ secId: s.id, slot: sl })} onTake={() => setSlotSheet({ secId: s.id, slot: sl, claim: true })} onRelease={() => release(fam, ev, s.id, sl)} />
              ))}
              {!closed.includes(s.id) && <button class="addrow" onClick={() => setSlotSheet({ secId: s.id })}>
                ＋ הוספת שורה ל"{s.title}"
              </button>}
            </div>
          );
        })}
        <button class="btn soft block" onClick={() => setMenu('newsec')}>
          ＋ חלק חדש (ארוחה, יום, ציוד…)
        </button>
      </div>

        </>
      )}

      {menu === 'menu' && <EventMenu fam={fam} ev={ev} onClose={() => setMenu(null)} go={setMenu} />}
      {menu === 'edit' && <EditEventSheet fam={fam} ev={ev} onClose={() => setMenu(null)} />}
      {menu === 'tpl' && <SaveTemplateSheet fam={fam} ev={ev} onClose={() => setMenu(null)} />}
      {menu === 'share' && <ShareSheet fam={fam} ev={ev} onClose={() => setMenu(null)} />}
      {menu === 'newsec' && <SectionSheet title="חלק חדש" onClose={() => setMenu(null)} onSave={(t) => store.addSection(fam.id, ev.id, t)} />}
      {secMenu && (
        <SectionMenu
          fam={fam}
          ev={ev}
          secId={secMenu}
          onClose={() => setSecMenu(null)}
        />
      )}
      {slotSheet && <SlotSheet fam={fam} me={me} ev={ev} {...slotSheet} onClose={() => setSlotSheet(null)} />}
    </>
  );
}

function linkName(fam: Family, name: string): Claim {
  const hit = Object.entries(fam.members).find(([, n]) => n.trim().toLowerCase() === name.toLowerCase());
  return hit ? { id: hit[0], name: hit[1] } : { name };
}

function release(fam: Family, ev: EventDoc, secId: string, sl: Slot) {
  const prev = sl.by;
  store.updateSlot(fam.id, ev.id, secId, sl.id, { by: null });
  toast('השורה שוחררה', () => store.updateSlot(fam.id, ev.id, secId, sl.id, { by: prev }));
}

function SlotRow(p: { fam: Family; sl: Slot; mine: boolean; onOpen: () => void; onTake: () => void; onRelease: () => void }) {
  const { sl } = p;
  const name = sl.by ? store.displayName(p.fam, sl.by) : '';
  return (
    <div class={'slot' + (sl.by ? '' : ' open') + (p.mine ? ' mine' : '')}>
      <button class="slot-main" style="text-align:right" onClick={p.onOpen}>
        <div class="slot-label">{sl.label}</div>
        <div class={'slot-dish' + (sl.dish ? '' : ' empty')}>{sl.dish || (sl.by ? 'עדיין לא נקבע מה' : 'פנוי')}</div>
        {sl.note && <div class="slot-note">{sl.note}</div>}
        {sl.at && sl.by && <div class="slot-note">עודכן {ago(sl.at)}</div>}
      </button>
      {sl.by ? (
        <button class={'who' + (p.mine ? ' me' : '')} style={p.mine ? '' : `--c:${colorFor(name)}`} onClick={p.mine ? p.onRelease : p.onOpen} title={p.mine ? 'לחיצה לשחרור' : ''}>
          <b>
            <i>{initial(name)}</i>
          </b>
          <span>{p.mine ? 'אני ✓' : name}</span>
        </button>
      ) : (
        <button class="take" onClick={p.onTake}>
          שבץ
        </button>
      )}
    </div>
  );
}

// ---------- שורה: הוספה / עריכה / לקיחה ----------
function SlotSheet({ fam, me, ev, secId, slot, claim, onClose }: { fam: Family; me: Membership; ev: EventDoc; secId: string; slot?: Slot; claim?: boolean; onClose: () => void }) {
  const editing = !!slot;
  const [label, setLabel] = useState(slot?.label ?? 'עיקרית');
  const [dish, setDish] = useState(slot?.dish ?? '');
  const [note, setNote] = useState(slot?.note ?? '');
  const [count, setCount] = useState(1);
  type Who = 'none' | 'me' | 'other';
  const initWho: Who = claim ? 'me' : slot?.by ? (slot.by.id === me.myId ? 'me' : 'other') : editing ? 'none' : 'me';
  const [who, setWho] = useState<Who>(initWho);
  const [other, setOther] = useState(slot?.by && slot.by.id !== me.myId ? store.displayName(fam, slot.by) : '');

  const others = store.identities(fam).filter((i) => i.id !== me.myId);
  const by = (): Claim | null => (who === 'me' ? { id: me.myId, name: me.myName } : who === 'other' && other.trim() ? linkName(fam, other.trim()) : null);

  const save = () => {
    if (editing) store.updateSlot(fam.id, ev.id, secId, slot!.id, { label, dish: dish.trim(), note: note.trim() || undefined, by: by() });
    else store.addSlots(fam.id, ev.id, secId, { label, dish, by: by(), note: note.trim() || undefined }, count);
    if (who === 'me' && slot?.by?.id !== me.myId) celebrate();
    onClose();
  };


  // מצב "אני לוקח" מהיר: מה מביאים, ואפשר גם לשבץ מישהו אחר
  if (claim && slot) {
    const forOther = who === 'other';
    return (
      <Sheet onClose={onClose}>
        <h2>{slot.label}: שיבוץ</h2>
        <div class="seg">
          <button class={!forOther ? 'on' : ''} onClick={() => setWho('me')}>אני</button>
          <button class={forOther ? 'on' : ''} onClick={() => setWho('other')}>מישהו אחר</button>
        </div>
        {forOther && (
          <div class="field">
            <label>מי?</label>
            {others.length > 0 && (
              <div class="pick">
                {others.map((i) => (
                  <button class={'chip' + (other === i.name ? ' on' : '')} onClick={() => setOther(i.name)}>
                    <span class="dot" style={`background:${colorFor(i.name)}`} />
                    {i.name}
                  </button>
                ))}
              </div>
            )}
            <input class="input" value={other} onInput={(e) => setOther(e.currentTarget.value)} placeholder="או כתוב שם חדש (יתווסף לרשימה)" />
          </div>
        )}
        <input class="input" autofocus={!forOther} value={dish} onInput={(e) => setDish(e.currentTarget.value)} placeholder={slot.dish || 'מה מביאים? (לא חובה) למשל: קוגל תפוחי אדמה'} />
        <button
          class="btn block"
          disabled={forOther && !other.trim()}
          onClick={() => (store.updateSlot(fam.id, ev.id, secId, slot.id, { dish: dish.trim() || slot.dish, by: by() }), who === 'me' && celebrate(), onClose())}
        >
          {forOther ? 'שיבוץ ✓' : 'סגור, אני מביא ✓'}
        </button>
        <button class="btn ghost block" onClick={onClose}>
          ביטול
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose}>
      <h2>{editing ? 'עריכת שורה' : 'שורה חדשה'}</h2>
      <div class="field">
        <label>קטגוריה</label>
        <div class="pick">
          {LABELS.map((l) => (
            <button class={'chip' + (label === l ? ' on' : '')} onClick={() => setLabel(l)}>
              {l}
            </button>
          ))}
        </div>
        {!LABELS.includes(label) && <input class="input" value={label} onInput={(e) => setLabel(e.currentTarget.value)} />}
      </div>
      <div class="field">
        <label>מה (אפשר להשאיר ריק)</label>
        <input class="input" value={dish} onInput={(e) => setDish(e.currentTarget.value)} placeholder="למשל: שניצלים" />
      </div>
      <div class="field">
        <label>מי מביא</label>
        <div class="seg">
          <button class={who === 'none' ? 'on' : ''} onClick={() => setWho('none')}>
            פנוי
          </button>
          <button class={who === 'me' ? 'on' : ''} onClick={() => setWho('me')}>
            אני
          </button>
          <button class={who === 'other' ? 'on' : ''} onClick={() => setWho('other')}>
            מישהו אחר
          </button>
        </div>
        {who === 'other' && (
          <>
            {others.length > 0 && (
              <div class="pick">
                {others.map((i) => (
                  <button class={'chip' + (other === i.name ? ' on' : '')} onClick={() => setOther(i.name)}>
                    <span class="dot" style={`background:${colorFor(i.name)}`} />
                    {i.name}
                  </button>
                ))}
              </div>
            )}
            <input class="input" value={other} onInput={(e) => setOther(e.currentTarget.value)} placeholder="או כתוב שם חדש (יתווסף לרשימה)" />
          </>
        )}
      </div>
      <div class="field">
        <label>הערה (לא חובה)</label>
        <input class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} placeholder="למשל: פרווה, בלי גלוטן" />
      </div>
      {!editing && (
        <div class="row">
          <span class="sp">כמה שורות כאלה</span>
          <button class="iconbtn" onClick={() => setCount(Math.max(1, count - 1))}>−</button>
          <b style="min-width:24px;text-align:center">{count}</b>
          <button class="iconbtn" onClick={() => setCount(Math.min(10, count + 1))}>＋</button>
        </div>
      )}
      <button class="btn block" disabled={!label.trim()} onClick={save}>
        {editing ? 'שמירה' : 'הוספה'}
      </button>
      {editing && (
        <button
          class="btn danger block"
          onClick={() => {
            const undo = store.deleteSlot(fam.id, ev.id, secId, slot!.id);
            onClose();
            toast('השורה נמחקה', undo);
          }}
        >
          מחיקת השורה
        </button>
      )}
    </Sheet>
  );
}

function SectionSheet({ title, initialValue = '', onSave, onClose }: { title: string; initialValue?: string; onSave: (t: string) => void; onClose: () => void }) {
  const [v, setV] = useState(initialValue);
  const quick = ['ערב שבת', 'שבת בבוקר', 'סעודה שלישית', 'ארוחת בוקר', 'ארוחת צהריים', 'ארוחת ערב', 'מנגל', 'ציוד', 'שתייה', 'לינה'];
  return (
    <Sheet onClose={onClose}>
      <h2>{title}</h2>
      <input class="input" autofocus value={v} onInput={(e) => setV(e.currentTarget.value)} placeholder="שם החלק" />
      <div class="pick">
        {quick.map((q) => (
          <button class="chip" onClick={() => setV(q)}>
            {q}
          </button>
        ))}
      </div>
      <button class="btn block" disabled={!v.trim()} onClick={() => (onSave(v), onClose())}>
        שמירה
      </button>
    </Sheet>
  );
}

function SectionMenu({ fam, ev, secId, onClose }: { fam: Family; ev: EventDoc; secId: string; onClose: () => void }) {
  const [rename, setRename] = useState(false);
  const s = ev.sections.find((x) => x.id === secId);
  if (!s) return null;
  if (rename) return <SectionSheet title="שינוי שם" initialValue={s.title} onClose={onClose} onSave={(t) => store.renameSection(fam.id, ev.id, secId, t)} />;
  return (
    <Sheet onClose={onClose}>
      <h2>{s.title}</h2>
      <div class="menu">
        <button onClick={() => setRename(true)}>✏️ שינוי שם</button>
        <button
          class="red"
          onClick={() => {
            const undo = store.deleteSection(fam.id, ev.id, secId);
            onClose();
            toast('החלק נמחק', undo);
          }}
        >
          🗑️ מחיקת החלק
        </button>
      </div>
    </Sheet>
  );
}

// ---------- תפריט אירוע ----------
function EventMenu({ fam, ev, onClose, go: to }: { fam: Family; ev: EventDoc; onClose: () => void; go: (m: 'edit' | 'tpl' | 'share') => void }) {
  return (
    <Sheet onClose={onClose}>
      <h2>{ev.title}</h2>
      <div class="menu">
        <button onClick={() => to('share')}>📤 שיתוף וייצוא</button>
        <button onClick={() => to('edit')}>✏️ עריכת פרטי האירוע</button>
        <button
          onClick={() => {
            onClose();
            const id = store.createEvent(fam.id, { title: ev.title + ' (עותק)', when: '', where: ev.where, from: { copyOf: ev, keepClaims: false } });
            toast('נוצר עותק – כל השורות פנויות');
            go('#e-' + id);
          }}
        >
          📋 שכפול אירוע (בלי מי מביא מה)
        </button>
        <button onClick={() => to('tpl')}>⭐ שמירה כתבנית</button>
        <button
          onClick={() => {
            store.updateEvent(fam.id, ev.id, { archived: !ev.archived });
            onClose();
            if (!ev.archived) (go(''), toast('האירוע עבר להיסטוריה'));
          }}
        >
          {ev.archived ? '↩️ החזרה לאירועים פעילים' : '📁 סיום והעברה להיסטוריה'}
        </button>
        <button
          class="red"
          onClick={() =>
            ask('למחוק את האירוע כולו?', 'מחיקה', () => {
              const undo = store.deleteEvent(fam.id, ev.id);
              onClose();
              go('');
              toast('האירוע נמחק', undo);
            })
          }
        >
          🗑️ מחיקת האירוע
        </button>
      </div>
    </Sheet>
  );
}

function EditEventSheet({ fam, ev, onClose }: { fam: Family; ev: EventDoc; onClose: () => void }) {
  const [t, setT] = useState(ev.title);
  const [w, setW] = useState(ev.when ?? '');
  const [p, setP] = useState(ev.where ?? '');
  const [n, setN] = useState(ev.note ?? '');
  return (
    <Sheet onClose={onClose}>
      <h2>פרטי האירוע</h2>
      <div class="field"><label>שם</label><input class="input" value={t} onInput={(e) => setT(e.currentTarget.value)} /></div>
      <div class="field"><label>מתי</label><WhenField value={w} onChange={setW} /></div>
      <div class="field"><label>איפה</label><input class="input" value={p} onInput={(e) => setP(e.currentTarget.value)} /></div>
      <div class="field"><label>הודעה לכולם</label><textarea class="input" rows={3} value={n} onInput={(e) => setN(e.currentTarget.value)} /></div>
      <button class="btn block" disabled={!t.trim()} onClick={() => (store.updateEvent(fam.id, ev.id, { title: t.trim(), when: w, where: p, note: n }), onClose())}>
        שמירה
      </button>
    </Sheet>
  );
}

function SaveTemplateSheet({ fam, ev, onClose }: { fam: Family; ev: EventDoc; onClose: () => void }) {
  const [name, setName] = useState(ev.title);
  const [emoji, setEmoji] = useState('⭐');
  const [scope, setScope] = useState<'family' | 'all'>('family');
  return (
    <Sheet onClose={onClose}>
      <h2>שמירה כתבנית</h2>
      <p class="muted" style="margin:0">נשמרים החלקים והשורות, בלי מי מביא מה.</p>
      <div class="field"><label>שם התבנית</label><input class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} /></div>
      <div class="pick">
        {['⭐', '🕯️', '🍖', '⛺', '🎂', '🥗', '🏖️', '🎉'].map((e) => (
          <button class={'chip' + (emoji === e ? ' on' : '')} onClick={() => setEmoji(e)}>{e}</button>
        ))}
      </div>
      <div class="seg">
        <button class={scope === 'family' ? 'on' : ''} onClick={() => setScope('family')}>👪 רק למשפחה</button>
        <button class={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>🌍 לכל המשתמשים</button>
      </div>
      <button class="btn block" disabled={!name.trim()} onClick={() => (store.saveAsTemplate(fam.id, ev, name, emoji, scope), onClose(), toast('התבנית נשמרה'))}>
        שמירה
      </button>
    </Sheet>
  );
}

function ShareSheet({ fam, ev, onClose }: { fam: Family; ev: EventDoc; onClose: () => void }) {
  const text = eventToText(fam, ev);
  return (
    <Sheet onClose={onClose}>
      <h2>שיתוף וייצוא</h2>
      <div class="menu">
        <button onClick={() => shareText(text)}>💬 שליחה בוואטסאפ (סיכום)</button>
        <button onClick={async () => toast((await copyText(text)) ? 'הסיכום הועתק' : 'לא הצלחתי להעתיק')}>📋 העתקת הסיכום</button>
        <button onClick={() => downloadFile(`${ev.title}.csv`, eventToCsv(fam, ev), 'text/csv;charset=utf-8')}>📊 קובץ אקסל (CSV)</button>
        <button onClick={() => (onClose(), setTimeout(() => print(), 200))}>🖨️ הדפסה / PDF</button>
      </div>
      <pre class="card" style="white-space:pre-wrap;font:inherit;font-size:14px;margin:0;max-height:30vh;overflow:auto">{text}</pre>
    </Sheet>
  );
}

// ---------- סקירה: הרשימה הפשוטה ביותר ----------
function Review({ fam, me, ev, onShare }: { fam: Family; me: Membership; ev: EventDoc; onShare: () => void }) {
  return (
    <div class="page">
      <div class="card review">
        <h2 class="rv-title">{ev.title}</h2>
        {ev.sections.length === 0 && <div class="muted">עדיין אין פריטים</div>}
        {ev.sections.map((s) => (
          <div class="rv-sec" key={s.id}>
            <div class="rv-sec-title">{s.title}</div>
            {s.slots.map((sl) => {
              const mine = !!sl.by && sl.by.id === me.myId;
              const name = sl.by ? store.displayName(fam, sl.by) : '';
              return (
                <div class="rv-row" key={sl.id}>
                  <span class="rv-what">{sl.dish || sl.label}</span>
                  <i class="rv-fill" />
                  {sl.by ? (
                    <span class={'rv-who' + (mine ? ' me' : '')} style={mine ? '' : `color:${colorFor(name)}`}>
                      {mine ? 'אני' : name}
                    </span>
                  ) : (
                    <span class="rv-open">פנוי</span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <button class="btn block" onClick={onShare}>📤 שיתוף וייצוא</button>
    </div>
  );
}
