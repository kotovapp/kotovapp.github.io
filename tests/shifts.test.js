import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasTimeConflict,
  getAvailableEmployees,
  rankReplacementCandidates,
  findUpcomingShifts,
  buildShiftsCSV,
  getShiftInterval
} from "../js/shifts.js";

const employees = [
  { id: "a", name: "Aino", status: "active" },
  { id: "b", name: "Bertta", status: "active" },
  { id: "c", name: "Cecilia", status: "sick" }
];

const shift = (id, employeeId, date, start, end, status = "scheduled") =>
  ({ id, employeeId, date, start, end, status, site: `Kohde ${id}`, type: "home" });

test("päällekkäinen vuoro havaitaan samalla työntekijällä ja päivällä", () => {
  const shifts = [shift("1", "a", "2026-12-01", "09:00", "12:00")];
  assert.equal(hasTimeConflict(shifts, shift("2", "a", "2026-12-01", "11:00", "13:00")), true);
});

test("peräkkäiset vuorot eivät ole päällekkäisiä", () => {
  const shifts = [shift("1", "a", "2026-12-01", "09:00", "12:00")];
  assert.equal(hasTimeConflict(shifts, shift("2", "a", "2026-12-01", "12:00", "14:00")), false);
});

test("eri päivä, eri työntekijä tai avoin vuoro ei aiheuta ristiriitaa", () => {
  const shifts = [shift("1", "a", "2026-12-01", "09:00", "12:00")];
  assert.equal(hasTimeConflict(shifts, shift("2", "a", "2026-12-02", "09:00", "12:00")), false);
  assert.equal(hasTimeConflict(shifts, shift("2", "b", "2026-12-01", "09:00", "12:00")), false);
  assert.equal(hasTimeConflict(shifts, shift("2", "", "2026-12-01", "09:00", "12:00", "open")), false);
});

test("vuoro ei ole ristiriidassa itsensä kanssa muokattaessa", () => {
  const shifts = [shift("1", "a", "2026-12-01", "09:00", "12:00")];
  assert.equal(hasTimeConflict(shifts, shift("1", "a", "2026-12-01", "10:00", "13:00")), false);
});

test("yön yli jatkuva vuoro lasketaan oikein", () => {
  assert.deepEqual(getShiftInterval("22:00", "02:00"), [22 * 60, 26 * 60]);
});

test("vapaisiin työntekijöihin ei tule sairaita eikä päällekkäisiä", () => {
  const shifts = [shift("1", "a", "2026-12-01", "09:00", "12:00")];
  const available = getAvailableEmployees(employees, shifts, "2026-12-01", "10:00", "11:00");
  assert.deepEqual(available.map(e => e.id), ["b"]);
});

test("korvaajaehdotuksissa vähiten kuormitettu on ensin", () => {
  const open = shift("x", "", "2026-12-01", "15:00", "17:00", "open");
  const shifts = [
    shift("1", "a", "2026-12-01", "08:00", "09:00"),
    shift("2", "b", "2026-12-01", "08:00", "12:00"),
    open
  ];
  const ranked = rankReplacementCandidates(employees, shifts, open);
  assert.deepEqual(ranked.map(r => r.employee.id), ["a", "b"]);
  assert.equal(ranked[1].minutesThatDay, 240);
});

test("poissaolon vaikutus: vain tulevat vahvistetut vuorot aikajärjestyksessä", () => {
  const shifts = [
    shift("past", "a", "2026-11-28", "09:00", "10:00"),
    shift("later", "a", "2026-12-03", "09:00", "10:00"),
    shift("soon", "a", "2026-12-01", "13:00", "14:00"),
    shift("other", "b", "2026-12-01", "09:00", "10:00")
  ];
  assert.deepEqual(findUpcomingShifts(shifts, "a", "2026-11-30").map(s => s.id), ["soon", "later"]);
});

test("CSV käyttää suomalaista päivämäärää ja suojaa lainausmerkit", () => {
  const shifts = [{ ...shift("1", "a", "2026-12-01", "09:00", "12:00"), site: 'As Oy "Koivu"' }];
  const csv = buildShiftsCSV(shifts, employees, ["2026-12-01"], { home: "Kotisiivous" });
  const row = csv.split("\n")[1];
  assert.equal(row, '01.12.2026;09:00;12:00;"As Oy ""Koivu""";"Aino";Kotisiivous;Vahvistettu');
});
