// הוספה מהירה מטקסט: "חלק:" ואחריו פריטים מופרדים בפסיקים, הזחה = חלק בתוך חלק
export type BulkItem = { text: string; who?: string };
export type BulkSection = { title: string; children: BulkSection[]; items: BulkItem[] };
export type BulkResult = { loose: BulkItem[]; sections: BulkSection[] };

function items(s: string): BulkItem[] {
  return s
    .split(/[,،\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = x.match(/^(.*\S)\s+[-–—]\s+(\S.*)$/); // "עוף - דוד"
      return m ? { text: m[1].trim(), who: m[2].trim() } : { text: x };
    });
}

const indentOf = (line: string) => line.match(/^[ \t ]*/)![0].replace(/\t/g, '  ').length;

export function parseBulk(text: string): BulkResult {
  const res: BulkResult = { loose: [], sections: [] };
  let top: BulkSection | null = null;
  let topIndent = 0;
  let cur: BulkSection | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const ind = indentOf(line);
    const t = line.trim();
    const m = t.match(/^([^,،:]+?)\s*:(?:\s+(.*))?$/); // "כותרת:" או "כותרת: א, ב"
    if (m) {
      const sec: BulkSection = { title: m[1].trim(), children: [], items: m[2] ? items(m[2]) : [] };
      if (top && ind > topIndent) top.children.push(sec);
      else {
        res.sections.push(sec);
        top = sec;
        topIndent = ind;
      }
      cur = sec;
    } else {
      const its = items(t);
      if (cur) cur.items.push(...its);
      else res.loose.push(...its);
    }
  }
  return res;
}

export const bulkCount = (r: BulkResult) => {
  const n = (s: BulkSection): number => s.items.length + s.children.reduce((a, c) => a + n(c), 0);
  return { sections: r.sections.reduce((a, s) => a + 1 + s.children.length, 0), items: r.loose.length + r.sections.reduce((a, s) => a + n(s), 0) };
};
