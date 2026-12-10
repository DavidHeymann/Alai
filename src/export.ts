import { counts, displayName } from './store';
import type { EventDoc, Family } from './types';

const who = (fam: Family, c: { id?: string; name: string } | null) => (c ? displayName(fam, c) : '');

export function eventToText(fam: Family, ev: EventDoc): string {
  const { total, done } = counts(ev);
  const lines: string[] = [`*${ev.title}*`];
  if (ev.when) lines.push(`📅 ${ev.when}`);
  if (ev.where) lines.push(`📍 ${ev.where}`);
  lines.push('');
  for (const s of ev.sections) {
    lines.push(`*${s.title}*`);
    for (const sl of s.slots) {
      const what = sl.dish ? `${sl.label}: ${sl.dish}` : sl.label;
      lines.push(sl.by ? `✅ ${what} – ${who(fam, sl.by)}` : `⭕ ${what} – עדיין פנוי`);
    }
    lines.push('');
  }
  lines.push(total - done === 0 ? 'הכול מסודר! 🎉' : `חסרים עוד ${total - done} מתוך ${total}`);
  return lines.join('\n');
}

export function eventToCsv(fam: Family, ev: EventDoc): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [['חלק', 'קטגוריה', 'מה', 'מי מביא', 'הערה']];
  for (const s of ev.sections) for (const sl of s.slots) rows.push([s.title, sl.label, sl.dish, who(fam, sl.by), sl.note ?? '']);
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

export function downloadFile(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareText(text: string) {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch {}
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
