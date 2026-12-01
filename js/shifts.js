// Vuorologiikka puhtaina funktioina: ei DOMia eikä tallennusta, joten nämä on helppo testata.

export function isEmployeeAvailable(employee) {
  return employee.status === "active";
}

export function timeToMinutes(timeStr) {
  const [h, m] = String(timeStr).split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function getShiftInterval(start, end) {
  const s = timeToMinutes(start);
  let e = timeToMinutes(end);
  if (e <= s) e += 24 * 60; // yön yli jatkuva vuoro
  return [s, e];
}

/** Onko ehdokasvuoron työntekijällä jo päällekkäinen vuoro samana päivänä? */
export function hasTimeConflict(shifts, candidate) {
  if (candidate.status === "open" || !candidate.employeeId) return false;
  const [candStart, candEnd] = getShiftInterval(candidate.start, candidate.end);

  return shifts.some(shift => {
    if (
      shift.id === candidate.id ||
      shift.employeeId !== candidate.employeeId ||
      shift.date !== candidate.date ||
      shift.status === "open"
    ) {
      return false;
    }
    const [shiftStart, shiftEnd] = getShiftInterval(shift.start, shift.end);
    return candStart < shiftEnd && shiftStart < candEnd;
  });
}

/** Aktiiviset työntekijät, joilla ei ole päällekkäistä vuoroa annettuna aikana. */
export function getAvailableEmployees(employees, shifts, date, start, end, excludeShiftId = null) {
  return employees.filter(
    employee =>
      isEmployeeAvailable(employee) &&
      !hasTimeConflict(shifts, {
        id: excludeShiftId,
        employeeId: employee.id,
        date,
        start,
        end,
        status: "scheduled"
      })
  );
}

/**
 * Korvaajaehdotukset avoimelle vuorolle: vapaat työntekijät järjestettynä niin,
 * että vähiten kyseisenä päivänä kuormitettu on ensimmäisenä.
 */
export function rankReplacementCandidates(employees, shifts, shift) {
  return getAvailableEmployees(employees, shifts, shift.date, shift.start, shift.end, shift.id)
    .map(employee => {
      const sameDay = shifts.filter(
        s => s.employeeId === employee.id && s.status !== "open" && s.date === shift.date
      );
      const minutes = sameDay.reduce((sum, s) => {
        const [a, b] = getShiftInterval(s.start, s.end);
        return sum + (b - a);
      }, 0);
      return { employee, shiftsThatDay: sameDay.length, minutesThatDay: minutes };
    })
    .sort((a, b) =>
      a.minutesThatDay - b.minutesThatDay ||
      a.employee.name.localeCompare(b.employee.name, "fi")
    );
}

/** Työntekijän vahvistetut vuorot annetusta päivästä eteenpäin (poissaolon vaikutus). */
export function findUpcomingShifts(shifts, employeeId, fromISODate) {
  return shifts
    .filter(s => s.employeeId === employeeId && s.status !== "open" && s.date >= fromISODate)
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
}

export function createShiftId() {
  return `s${Date.now()}${Math.floor(Math.random() * 10000)}`;
}

/** Viikon vuorot CSV-muodossa (puolipiste-erotin, päivämäärät pp.kk.vvvv – avautuu suoraan Exceliin). */
export function buildShiftsCSV(shifts, employees, weekDates, typeLabels) {
  const quote = value => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const header = ["Päivämäärä", "Alkaa", "Päättyy", "Kohde", "Työntekijä", "Työn tyyppi", "Tila"];
  const rows = shifts
    .filter(s => weekDates.includes(s.date))
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
    .map(s => {
      const [y, m, d] = s.date.split("-");
      const employee = employees.find(e => e.id === s.employeeId)?.name || "Avoin vuoro";
      const status = s.status === "open" ? "Avoin" : "Vahvistettu";
      return [`${d}.${m}.${y}`, s.start, s.end, quote(s.site), quote(employee), typeLabels[s.type] || s.type, status].join(";");
    });
  return "﻿" + [header.join(";"), ...rows].join("\n");
}
