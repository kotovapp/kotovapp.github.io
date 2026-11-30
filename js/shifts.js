export function isEmployeeAvailable(employee) {
  return employee.status === "active";
}

function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

export function getShiftInterval(start, end) {
  const s = timeToMinutes(start);
  let e = timeToMinutes(end);
  if (e <= s) e += 24 * 60; // Tukee yön yli jatkuvia vuoroja
  return [s, e];
}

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

export function createShiftId() {
  return `s${Date.now()}${Math.floor(Math.random() * 10000)}`;
}

export function expandRecurringShifts(baseShift, recurrence) {
  if (recurrence === "none") return [baseShift];

  const stepDays = recurrence === "biweekly_4" ? 14 : 7;
  const count = 4;
  const generated = [];
  const [y, m, d] = baseShift.date.split("-").map(Number);

  for (let i = 0; i < count; i++) {
    const dt = new Date(y, m - 1, d + i * stepDays);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    generated.push({
      ...baseShift,
      id: i === 0 ? baseShift.id : createShiftId(),
      date: iso
    });
  }
  return generated;
}

export function exportShiftsToCSV(shifts, employees, weekDates, typeLabels) {
  const header = ["Päivämäärä", "Alkaa", "Päättyy", "Kohde", "Työntekijä", "Työn tyyppi", "Tila"];
  const rows = shifts
    .filter(s => weekDates.includes(s.date))
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
    .map(s => {
      const emp = employees.find(e => e.id === s.employeeId)?.name || "Avoin vuoro";
      const status = s.status === "open" ? "Avoin" : "Vahvistettu";
      const [y, m, d] = s.date.split("-");
      return [`${d}.${m}.${y}`, s.start, s.end, `"${s.site.replace(/"/g, '""')}"`, `"${emp}"`, typeLabels[s.type] || s.type, status].join(";");
    });

  const csvContent = "\uFEFF" + [header.join(";"), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `kotova-vuorot-${weekDates[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}