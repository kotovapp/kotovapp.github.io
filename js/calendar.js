import { formatDateFI } from "./datepicker.js";

const DAY_NAMES = ["SU", "MA", "TI", "KE", "TO", "PE", "LA"];
const DAY_NAMES_LONG = ["Sunnuntai", "Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai"];
export const TYPE_LABELS = { home: "Kotisiivous", office: "Toimistosiivous", move: "Muuttosiivous" };
const TYPE_CLASSES = { home: "home", office: "office", move: "move" };
const GRID_START_HOUR = 6;
const GRID_END_HOUR = 22;
const SLOT_HEIGHT = 16; // 15 minuuttia
const MINUTES_PER_DAY = (GRID_END_HOUR - GRID_START_HOUR) * 60;
const pad = n => String(n).padStart(2, "0");

export const toISODate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function getISOWeekInfo(date) {
  const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  return { week: weekNo, year: tmp.getUTCFullYear() };
}

function parseISODate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function mondayOf(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDay();
  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
  return result;
}

function timeToMinutes(value) {
  const [hours, minutes] = String(value || "00:00").slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(value) {
  const safe = Math.max(0, Math.min(23 * 60 + 45, value));
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
}

function durationOf(shift) {
  const start = timeToMinutes(shift.start);
  let end = timeToMinutes(shift.end);
  if (end <= start) end += 24 * 60;
  return Math.max(15, end - start);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function visibleShifts(shifts, employees, filters) {
  const employeeById = new Map(employees.map(employee => [String(employee.id), employee]));
  return shifts.filter(shift => {
    if (filters.employeeId && filters.employeeId !== "all" && String(shift.employeeId) !== String(filters.employeeId)) return false;
    if (filters.type && filters.type !== "all" && shift.type !== filters.type) return false;
    if (filters.search) {
      const employee = employeeById.get(String(shift.employeeId));
      const haystack = `${shift.site} ${employee?.name || ""} ${TYPE_LABELS[shift.type] || ""}`.toLocaleLowerCase("fi");
      if (!haystack.includes(filters.search.toLocaleLowerCase("fi"))) return false;
    }
    return true;
  });
}

function shiftCard(shift, employee, mode = "week", geometry = "") {
  const person = shift.status === "open" ? "Avoin vuoro" : (employee?.name || "Ei osoitettu");
  const typeClass = TYPE_CLASSES[shift.type] || "home";
  const statusClass = shift.status === "open" ? "is-open" : "";
  return `<button type="button" class="modern-shift ${typeClass} ${statusClass} ${mode === "month" ? "compact" : ""}" data-shift-id="${escapeHTML(shift.id)}" style="${geometry}" aria-label="${escapeHTML(shift.site)}, ${escapeHTML(shift.start)}–${escapeHTML(shift.end)}, ${escapeHTML(person)}">
    ${mode === "month" ? "" : '<div class="shift-resize-handle top" data-handle="top" title="Venytä alkua"></div>'}
    <span class="modern-shift-time">${escapeHTML(String(shift.start).slice(0, 5))}–${escapeHTML(String(shift.end).slice(0, 5))}</span>
    <strong class="modern-shift-site">${escapeHTML(shift.site)}</strong>
    <span class="modern-shift-person">${shift.status === "open" ? "⚑ " : ""}${escapeHTML(person)}</span>
    ${mode === "month" ? "" : `<span class="modern-shift-type">${escapeHTML(TYPE_LABELS[shift.type] || "Työvuoro")}</span>`}
    ${mode === "month" ? "" : '<div class="shift-resize-handle bottom" data-handle="bottom" title="Venytä loppua"></div>'}
  </button>`;
}

function attachShiftEvents(container, onSelect) {
  container.querySelectorAll("[data-shift-id]").forEach(card => {
    card.addEventListener("click", () => {
      if (Date.now() < (container._suppressShiftClickUntil || 0)) return;
      onSelect(card.dataset.shiftId);
    });
    card.addEventListener("pointerdown", event => {
      const handle = event.target.closest("[data-handle]");
      if (handle) {
        startPointerResize(event, card, container, handle.dataset.handle);
      } else {
        startPointerDrag(event, card, container);
      }
    });
  });
}

function startPointerResize(event, card, container, direction) {
  event.stopPropagation();
  if (event.button !== undefined && event.button !== 0) return;

  const shiftId = card.dataset.shiftId;
  const startY = event.clientY;
  
  // Otetaan alkutilanne talteen
  const startTop = parseFloat(card.style.top || 0);
  const startHeight = card.offsetHeight;
  const slotHeight = 16; // 16px = 15 minuuttia (määritelty calendar.js:ssä)
  const minutesPerSlot = 15;

  let currentDeltaMinutes = 0;

  // Pointer capture estää dragin katkeamisen, jos hiiri liikkuu nopeasti elementin ulkopuolelle
  card.setPointerCapture(event.pointerId);
  card.classList.add("is-resizing");

  const onMove = moveEvent => {
    moveEvent.preventDefault();
    const dy = moveEvent.clientY - startY;

    // Lasketaan, kuinka monta 15 minuutin "slotia" hiirtä on siirretty
    let deltaSlots = Math.round(dy / slotHeight);

    if (direction === "top") {
      // Estetään korttia kutistumasta alle yhden slotin (15 min)
      const maxDownwardSlots = Math.floor(startHeight / slotHeight) - 1;
      if (deltaSlots > maxDownwardSlots) {
        deltaSlots = maxDownwardSlots;
      }

      const newTop = startTop + (deltaSlots * slotHeight);
      const newHeight = startHeight - (deltaSlots * slotHeight);

      // Päivitetään visuaalisesti välittömästi (ei uudelleenrenderöintiä!)
      card.style.top = `${newTop}px`;
      card.style.height = `${newHeight}px`;

      // Jos siirretään ylöspäin (negatiivinen dy), aloitusaika aikaistuu (negatiivinen delta)
      currentDeltaMinutes = deltaSlots * minutesPerSlot;

    } else if (direction === "bottom") {
      // Estetään korttia kutistumasta alle yhden slotin (15 min)
      const maxUpwardSlots = -(Math.floor(startHeight / slotHeight) - 1);
      if (deltaSlots < maxUpwardSlots) {
        deltaSlots = maxUpwardSlots;
      }

      const newHeight = startHeight + (deltaSlots * slotHeight);
      
      // Päivitetään visuaalisesti välittömästi
      card.style.height = `${newHeight}px`;

      // Jos siirretään alaspäin (positiivinen dy), lopetusaika myöhästyy (positiivinen delta)
      currentDeltaMinutes = deltaSlots * minutesPerSlot;
    }
  };

  const onUp = () => {
    // Vapautetaan pointer ja poistetaan listenerit
    card.releasePointerCapture(event.pointerId);
    card.removeEventListener("pointermove", onMove);
    card.removeEventListener("pointerup", onUp);
    card.removeEventListener("pointercancel", onUp);

    // Poistetaan luokat ja inline-tyylit, jotta renderCalendar voi piirtää kortin uudelleen puhtaasti
    card.classList.remove("is-resizing");
    card.style.top = "";
    card.style.height = "";

    container._suppressShiftClickUntil = Date.now() + 350;

    // Lähetetään tapahtuma VAIN kerran, kun raahaaminen päättyy ja jos aikaa oikeasti muutettiin
    if (currentDeltaMinutes !== 0) {
      container.dispatchEvent(new CustomEvent("kotova:calendar-resize", {
        bubbles: true,
        detail: { shiftId, direction, deltaMinutes: currentDeltaMinutes }
      }));
    }
  };

  // Sidotaan tapahtumat suoraan korttiin luotettavuuden varmistamiseksi
  card.addEventListener("pointermove", onMove, { passive: false });
  card.addEventListener("pointerup", onUp);
  card.addEventListener("pointercancel", onUp);
}

function startPointerDrag(event, card, container) {
  if (event.button !== undefined && event.button !== 0) return;
  if (event.target.closest("a, input, select, textarea, .shift-resize-handle")) return;

  const shiftId = card.dataset.shiftId;
  const startX = event.clientX;
  const startY = event.clientY;
  let started = false;
  let ghost = null;
  let activeTarget = null;
  let offsetX = 0;
  let offsetY = 0;

  const clearTarget = () => {
    if (activeTarget) activeTarget.classList.remove("drop-target");
    activeTarget = null;
  };

  const onMove = moveEvent => {
    const dx = moveEvent.clientX - startX;
    const dy = moveEvent.clientY - startY;
    
    if (!started) {
      if (Math.hypot(dx, dy) < 6) return;
      
      started = true;
      const rect = card.getBoundingClientRect();
      offsetX = event.clientX - rect.left;
      offsetY = event.clientY - rect.top;
      
      card.style.opacity = "0.3";
      card.classList.add("is-dragging");
      
      ghost = card.cloneNode(true);
      ghost.className = ghost.className.replace("is-dragging", "") + " calendar-drag-ghost";
      
      ghost.style.position = "fixed";
      ghost.style.left = "0";
      ghost.style.top = "0";
      ghost.style.width = `${rect.width}px`;
      ghost.style.zIndex = "9999";
      ghost.style.pointerEvents = "none";
      ghost.style.opacity = "0.95";
      ghost.style.transform = `translate(${moveEvent.clientX - offsetX}px, ${moveEvent.clientY - offsetY}px)`;
      ghost.style.transition = "none";
      ghost.style.boxShadow = "0 10px 25px rgba(0,0,0,0.25)";
      ghost.style.borderRadius = "8px";
      
      document.body.appendChild(ghost);
      container.classList.add("calendar-is-dragging");
    }

    moveEvent.preventDefault();
    
    if (ghost) {
      ghost.style.transform = `translate(${moveEvent.clientX - offsetX}px, ${moveEvent.clientY - offsetY}px)`;
    }
    
    clearTarget();
    
    const underPointer = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
    const target = underPointer?.closest("[data-drop-date]");
    
    if (target && container.contains(target)) {
      activeTarget = target;
      activeTarget.classList.add("drop-target");
    }
  };

  const onUp = upEvent => {
    card.releasePointerCapture(event.pointerId);
    card.removeEventListener("pointermove", onMove);
    card.removeEventListener("pointerup", onUp);
    card.removeEventListener("pointercancel", onUp);
    
    clearTarget();
    card.style.opacity = "1";
    card.classList.remove("is-dragging");
    container.classList.remove("calendar-is-dragging");

    if (!started) {
      if (ghost) ghost.remove();
      return;
    }
    
    container._suppressShiftClickUntil = Date.now() + 350;
    
    // 1. Otetaan ghost-elementin sijainti talteen ENNEN sen poistamista
    let ghostTop = 0;
    if (ghost) {
      const ghostRect = ghost.getBoundingClientRect();
      ghostTop = ghostRect.top;
      ghost.remove();
      ghost = null;
    }
    
    const underPointer = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
    const target = underPointer?.closest("[data-drop-date]");
    
    if (!target || !container.contains(target)) return;

    const date = target.dataset.dropDate;
    let start = null;
    
    if (target.classList.contains("time-drop-zone")) {
      const targetRect = target.getBoundingClientRect();
      
      // 2. Lasketaan, kuinka kaukana ghostin YLÄREUNA on drop-alueen yläreunasta
      const ghostOffsetRelativeToTarget = ghostTop - targetRect.top;
      
      // 3. Rajoitetaan arvot alueen sisälle (0 - targetRect.height)
      const dropOffsetY = Math.max(0, Math.min(targetRect.height, ghostOffsetRelativeToTarget));
      
      // 4. Muunnetaan pikselit minuuteiksi (sama logiikka kuin renderoinnissa)
      const GRID_START_HOUR = 6;
      const GRID_END_HOUR = 22;
      const MINUTES_PER_DAY = (GRID_END_HOUR - GRID_START_HOUR) * 60;
      const rawMinutes = GRID_START_HOUR * 60 + (dropOffsetY / targetRect.height) * MINUTES_PER_DAY;
      
      // 5. Pyöristetään lähimpään 15 minuutin jaksoon
      const startMinutes = Math.round(rawMinutes / 15) * 15;
      const safe = Math.max(0, Math.min(23 * 60 + 45, startMinutes));
      start = `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
    }
    
    container.dispatchEvent(new CustomEvent("kotova:calendar-drop", { 
      bubbles: true, 
      detail: { shiftId, date, start } 
    }));
  };

  card.setPointerCapture(event.pointerId);
  card.addEventListener("pointermove", onMove);
  card.addEventListener("pointerup", onUp);
  card.addEventListener("pointercancel", onUp);
}

function layoutOverlappingShifts(dayShifts) {
  const sorted = [...dayShifts].sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
  const result = new Map();
  let cluster = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (!cluster.length) return;
    const columnEnds = [];
    const assigned = [];
    cluster.forEach(shift => {
      const start = timeToMinutes(shift.start);
      let column = columnEnds.findIndex(end => end <= start);
      if (column < 0) column = columnEnds.length;
      columnEnds[column] = start + durationOf(shift);
      assigned.push({ shift, column });
    });
    const columns = Math.max(1, columnEnds.length);
    assigned.forEach(({ shift, column }) => result.set(String(shift.id), { column, columns }));
    cluster = [];
    clusterEnd = -1;
  };

  sorted.forEach(shift => {
    const start = timeToMinutes(shift.start);
    if (cluster.length && start >= clusterEnd) flushCluster();
    cluster.push(shift);
    clusterEnd = Math.max(clusterEnd, start + durationOf(shift));
  });
  flushCluster();
  return result;
}

function renderTimeGrid(container, shifts, employees, days, onSelect, onCreateAt) {
  const employeeById = new Map(employees.map(employee => [String(employee.id), employee]));
  const hours = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, index) => GRID_START_HOUR + index);
  
  container.innerHTML = `<div class="time-grid-shell" style="--slot-height:${SLOT_HEIGHT}px">
    <div class="time-grid-head"><div class="time-gutter-head">KLO</div>${days.map(day => {
      const iso = toISODate(day);
      const isToday = iso === toISODate(new Date());
      return `<div class="time-day-head ${isToday ? "is-today" : ""}"><span>${DAY_NAMES[day.getDay()]}</span><strong>${day.getDate()}</strong><small>${pad(day.getDate())}.${pad(day.getMonth() + 1)}.</small></div>`;
    }).join("")}</div>
    <div class="time-grid-body">
      <div class="time-labels">${hours.map(hour => `<div class="time-label" style="height:${SLOT_HEIGHT * 4}px">${pad(hour)}:00</div>`).join("")}</div>
      ${days.map(day => {
        const iso = toISODate(day);
        const dayShifts = shifts.filter(shift => shift.date === iso).sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
        const overlapLayout = layoutOverlappingShifts(dayShifts);
        const cards = dayShifts.map(shift => {
          const startMinutes = timeToMinutes(shift.start);
          const top = Math.max(0, ((startMinutes - GRID_START_HOUR * 60) / 15) * SLOT_HEIGHT);
          const height = Math.max(SLOT_HEIGHT, (durationOf(shift) / 15) * SLOT_HEIGHT - 2);
          const layout = overlapLayout.get(String(shift.id)) || { column: 0, columns: 1 };
          const left = `calc(4px + ((100% - 8px) / ${layout.columns}) * ${layout.column})`;
          const width = `calc((100% - 8px) / ${layout.columns} - 3px)`;
          return shiftCard(shift, employeeById.get(String(shift.employeeId)), "week", `top:${top}px;height:${height}px;left:${left};width:${width}`);
        }).join("");

        // Generoidaan 15 minuutin väyläviivat / syklit
        const slotLines = hours.map(hour => {
          return `<div class="time-hour-block" style="height:${SLOT_HEIGHT * 4}px">
            <div class="time-quarter-line" style="top:${SLOT_HEIGHT}px"></div>
            <div class="time-quarter-line half" style="top:${SLOT_HEIGHT * 2}px"></div>
            <div class="time-quarter-line" style="top:${SLOT_HEIGHT * 3}px"></div>
          </div>`;
        }).join("");

        return `<div class="time-day-column ${iso === toISODate(new Date()) ? "is-today" : ""}">
          <div class="time-drop-zone" data-drop-date="${iso}" style="height:${(MINUTES_PER_DAY / 15) * SLOT_HEIGHT}px">
            ${slotLines}
            ${cards || ""}
            <div class="time-empty-hint">+ Pudota vuoro tähän</div>
          </div>
        </div>`;
      }).join("")}
    </div>
  </div>`;

  attachShiftEvents(container, onSelect);
  
  container.querySelectorAll(".time-drop-zone").forEach(zone => {
    zone.addEventListener("click", event => {
      if (event.target.closest("[data-shift-id]")) return;
      if (!onCreateAt) return;
      const rect = zone.getBoundingClientRect();
      const offsetY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
      const rawMinutes = GRID_START_HOUR * 60 + (offsetY / rect.height) * MINUTES_PER_DAY;
      const start = minutesToTime(Math.round(rawMinutes / 15) * 15);
      onCreateAt(zone.dataset.dropDate, start);
    });
  });
}

function renderMonth(container, shifts, employees, anchorDate, onSelect, onCreateAt) {
  const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
  const gridStart = mondayOf(first);
  const month = anchorDate.getMonth();
  const employeeById = new Map(employees.map(employee => [String(employee.id), employee]));
  const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  container.innerHTML = `<div class="month-calendar">
    <div class="month-weekdays">${["Ma", "Ti", "Ke", "To", "Pe", "La", "Su"].map(name => `<div>${name}</div>`).join("")}</div>
    <div class="month-grid">${days.map(day => {
      const iso = toISODate(day);
      const dayShifts = shifts.filter(shift => shift.date === iso).sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
      const today = iso === toISODate(new Date());
      return `<div class="month-cell ${day.getMonth() !== month ? "outside-month" : ""} ${today ? "is-today" : ""}" data-drop-date="${iso}">
        <div class="month-cell-head"><strong>${day.getDate()}</strong>${dayShifts.length ? `<span>${dayShifts.length} vuoroa</span>` : ""}</div>
        <div class="month-cell-events">${dayShifts.slice(0, 3).map(shift => shiftCard(shift, employeeById.get(String(shift.employeeId)), "month")).join("")}${dayShifts.length > 3 ? `<span class="month-more">+${dayShifts.length - 3} muuta</span>` : ""}</div>
      </div>`;
    }).join("")}</div>
  </div>`;
  attachShiftEvents(container, onSelect);
  if (onCreateAt) {
    container.querySelectorAll(".month-cell").forEach(cell => {
      cell.addEventListener("click", event => {
        if (event.target.closest("[data-shift-id]")) return;
        onCreateAt(cell.dataset.dropDate, "09:00");
      });
    });
  }
}

function renderList(container, shifts, employees, days, onSelect) {
  const employeeById = new Map(employees.map(employee => [String(employee.id), employee]));
  const start = toISODate(days[0]);
  const end = toISODate(days[days.length - 1]);
  const sorted = shifts.filter(shift => shift.date >= start && shift.date <= end)
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  container.innerHTML = `<div class="calendar-list-view">${sorted.length ? sorted.map(shift => {
    const employee = employeeById.get(String(shift.employeeId));
    return `<article class="calendar-list-row">
      <div class="list-date"><strong>${parseISODate(shift.date).getDate()}</strong><span>${DAY_NAMES[parseISODate(shift.date).getDay()]} ${formatDateFI(shift.date)}</span></div>
      <div class="list-time">${escapeHTML(shift.start)}–${escapeHTML(shift.end)}</div>
      <div class="list-main"><strong>${escapeHTML(shift.site)}</strong><span>${escapeHTML(employee?.name || "Avoin vuoro")} · ${escapeHTML(TYPE_LABELS[shift.type] || "Työvuoro")}</span></div>
      <button class="list-open-button" type="button" data-shift-id="${escapeHTML(shift.id)}">Avaa <span aria-hidden="true">→</span></button>
    </article>`;
  }).join("") : `<div class="calendar-empty-state"><strong>Ei vuoroja tällä ajanjaksolla</strong><span>Muuta suodattimia tai lisää uusi työvuoro.</span></div>`}</div>`;
  attachShiftEvents(container, onSelect);
}

export function renderCalendar(container, shifts, employees, weekStart, onSelect, options = {}) {
  const {
    view = "week",
    onDrop = () => {},
    onResize = () => {},
    employeeId = "all",
    type = "all",
    search = "",
    onCreateAt = null
  } = options;
  const filters = { employeeId, type, search };
  const filtered = visibleShifts(shifts, employees, filters);
  const days = Array.from({ length: view === "day" ? 1 : 7 }, (_, index) => addDays(weekStart, index));

  if (view === "month") renderMonth(container, filtered, employees, weekStart, onSelect, onCreateAt);
  else if (view === "list") renderList(container, filtered, employees, days, onSelect);
  else renderTimeGrid(container, filtered, employees, days, onSelect, onCreateAt);

  container.removeEventListener("kotova:calendar-drop", container._calendarDropHandler);
  container._calendarDropHandler = event => onDrop(event.detail.shiftId, event.detail.date, event.detail.start);
  container.addEventListener("kotova:calendar-drop", container._calendarDropHandler);

  container.removeEventListener("kotova:calendar-resize", container._calendarResizeHandler);
  container._calendarResizeHandler = event => onResize(event.detail.shiftId, event.detail.direction, event.detail.deltaMinutes);
  container.addEventListener("kotova:calendar-resize", container._calendarResizeHandler);
}