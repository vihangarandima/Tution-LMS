import test from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, parseNumbers } from "../lib/phone.ts";
import { addMonths, isDay, joinState, monthEndDay, monthOf, resolvePeriod } from "../lib/time.ts";

test("normalizes common spellings", () => {
  for (const s of ["0771234567", "771234567", "+94771234567", "94 77 123 4567", "0094771234567", "(077) 123-4567", "+94 0771234567"])
    assert.equal(normalizePhone(s), "94771234567", s);
  assert.equal(normalizePhone("+44 7911 123456"), "447911123456");
  for (const s of ["", "0112345678", "07712345", "07712345678", "771234567V", "0771234567 0712345678", "call 0771234567"]) assert.equal(normalizePhone(s), null, s);
});
test("reads names, Excel rows and several numbers per line", () => {
  const r = parseNumbers("Name,Phone\nKamal Perera, 0771234567\n1\tNimali\t712345678\tGrade 12\n2. සුනිල් 076-1234567\n0701111111 0702222222, 0703333333\n077 123 4567\n077123\n");
  assert.deepEqual(r.contacts, [
    { phone: "94771234567", name: "Kamal Perera" }, { phone: "94712345678", name: "Nimali" }, { phone: "94761234567", name: "සුනිල්" },
    { phone: "94701111111", name: "" }, { phone: "94702222222", name: "" }, { phone: "94703333333", name: "" }]);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.skipped, ["Name,Phone", "077123"]);
});
test("months use Sri Lanka time", () => {
  assert.equal(monthOf(new Date("2026-12-31T18:29:00Z")), "2026-12");
  assert.equal(monthOf(new Date("2026-12-31T18:30:00Z")), "2027-01");
  assert.equal(addMonths("2026-12", 1), "2027-01");
  const s = new Date("2027-01-01T10:00:00Z");
  assert.equal(joinState(s, 60, new Date("2027-01-01T09:29:00Z")), "early");
  assert.equal(joinState(s, 60, new Date("2027-01-01T09:31:00Z")), "open");
  assert.equal(joinState(s, 60, new Date("2027-01-01T11:31:00Z")), "over");
  assert.equal(isDay("2026-02-28"), true);
  assert.equal(isDay("2026-02-30"), false);
  assert.equal(monthEndDay("2024-02"), "2024-02-29");
  assert.equal(monthEndDay("2026-12"), "2026-12-31");
  const dec = new Date("2026-12-15T10:00:00Z");
  assert.deepEqual(resolvePeriod(undefined, undefined, dec), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(resolvePeriod("2026-11-15", "2026-11-01", dec), { from: "2026-11-01", to: "2026-11-15" });
  assert.deepEqual(resolvePeriod("bad", "2026-12-10", dec), { from: "2026-12-01", to: "2026-12-10" });
});
