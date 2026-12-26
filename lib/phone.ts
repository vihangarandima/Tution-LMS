// Sri Lankan mobiles in any common spelling (0771234567, 77 123 4567, +94 77-123-4567),
// plus foreign numbers written with a leading +. The V/X check avoids old NIC numbers.
const SL = /(?<!\d)(?:(?:\+|00)?94[\s-]*0?|0)?[\s-]*(7[0-8](?:[\s-]?\d){7})(?![\dVvXx])/g;
const INTL = /\+(?!94)[1-9](?:[\s-]?\d){7,14}(?!\d)/g;

function find(text: string): { phone: string; raw: string }[] {
  const t = text.replace(/[()]/g, "");
  const out: { phone: string; raw: string }[] = [];
  const rest = t.replace(INTL, (raw) => { out.push({ phone: raw.replace(/\D/g, ""), raw }); return " "; });
  for (const m of rest.matchAll(SL)) out.push({ phone: "94" + m[1].replace(/\D/g, ""), raw: m[0] });
  return out;
}

/** One phone number, as digits with country code (94771234567), or null. */
export function normalizePhone(input: string): string | null {
  const t = input.trim().replace(/[()]/g, "");
  const hits = find(t);
  return hits.length === 1 && hits[0].raw.trim() === t ? hits[0].phone : null;
}

export type ParsedNumbers = {
  contacts: { phone: string; name: string }[];
  duplicates: number;
  skipped: string[];
};

/** Reads a pasted list or CSV: one per line, comma separated, or copied from Excel, names optional. */
export function parseNumbers(text: string): ParsedNumbers {
  const seen = new Map<string, { phone: string; name: string }>();
  const skipped: string[] = [];
  let duplicates = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = line.split(/[,;\t]/).map((f) => f.trim().replace(/^"|"$/g, "").replace(/[()]/g, "").trim());
    const hits = fields.flatMap(find);
    if (!hits.length) { skipped.push(line.trim().slice(0, 80)); continue; }
    let name = "";
    if (hits.length === 1) {
      for (const f of fields) {
        const left = f.replace(hits[0].raw, " ").replace(/^\s*\d+[.)]?\s+/, "").replace(/^[\s:\-–|]+|[\s:\-–|]+$/g, "").replace(/\s+/g, " ");
        if (/\p{L}/u.test(left)) { name = left.slice(0, 80); break; }
      }
    }
    for (const h of hits) {
      const old = seen.get(h.phone);
      if (old) { duplicates++; if (!old.name) old.name = name; }
      else seen.set(h.phone, { phone: h.phone, name });
    }
  }
  return { contacts: [...seen.values()], duplicates, skipped };
}

export const showPhone = (p: string) =>
  p.startsWith("94") && p.length === 11 ? `0${p.slice(2, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : `+${p}`;
