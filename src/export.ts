import { counts, displayName, orderedSections, sectionPath } from './store';
import type { EventDoc, Family } from './types';

const who = (fam: Family, c: { id?: string; name: string } | null) => (c ? displayName(fam, c) : '');

export function eventToText(fam: Family, ev: EventDoc): string {
  const { total, done } = counts(ev);
  const lines: string[] = [`*${ev.title}*`];
  const meta = [ev.when, ev.where].filter(Boolean).join(' · ');
  if (meta) lines.push(meta);
  lines.push('');
  for (const { s } of orderedSections(ev)) {
    if (s.slots.length === 0) continue;
    lines.push(`*${sectionPath(ev, s)}*`);
    for (const sl of s.slots) lines.push(`• ${sl.dish || sl.label} – ${sl.by ? who(fam, sl.by) : 'פנוי'}`);
    lines.push('');
  }
  lines.push(total - done === 0 ? 'הכול מסודר 🎉' : `חסרים עוד ${total - done} מתוך ${total}`);
  return lines.join('\n');
}

export function eventToCsv(fam: Family, ev: EventDoc): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [['חלק', 'קטגוריה', 'מה', 'מי מביא', 'הערה']];
  for (const { s } of orderedSections(ev)) for (const sl of s.slots) rows.push([sectionPath(ev, s), sl.label, sl.dish, who(fam, sl.by), sl.note ?? '']);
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
