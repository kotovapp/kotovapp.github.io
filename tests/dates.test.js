import { test } from "node:test";
import assert from "node:assert/strict";

// datepicker.js rekisteröi selaintapahtumia latautuessaan, joten annetaan sille kevyet korvikkeet.
globalThis.document ??= { addEventListener() {} };
globalThis.window ??= { addEventListener() {} };
const { formatDateFI, formatDateLongFI, parseDateFI, parseTimeFI } = await import("../js/datepicker.js");

test("ISO-päivämäärä muotoillaan pp.kk.vvvv", () => {
  assert.equal(formatDateFI("2026-12-01"), "01.12.2026");
  assert.equal(formatDateLongFI("2026-11-30"), "Maanantai 30.11.2026");
});

test("käyttäjän syöttämä päivämäärä tulkitaan joustavasti", () => {
  assert.equal(parseDateFI("1.12.2026"), "2026-12-01");
  assert.equal(parseDateFI("01.12.26"), "2026-12-01");
  assert.equal(parseDateFI("1/12/2026"), "2026-12-01");
});

test("virheellinen päivämäärä hylätään", () => {
  assert.equal(parseDateFI("31.2.2026"), null);
  assert.equal(parseDateFI("huomenna"), null);
  assert.equal(parseDateFI(""), null);
});

test("kellonaika tulkitaan 24 tunnin muotoon", () => {
  assert.equal(parseTimeFI("9"), "09:00");
  assert.equal(parseTimeFI("930"), "09:30");
  assert.equal(parseTimeFI("9.30"), "09:30");
  assert.equal(parseTimeFI("17:45"), "17:45");
  assert.equal(parseTimeFI("25:00"), null);
});
