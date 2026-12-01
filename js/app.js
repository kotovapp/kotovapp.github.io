import { DATA_MODE } from "./config.js";
import { loadAll, saveEmployees, saveShifts, saveOrders, resetDemoData } from "./storage.js";
import {
  hasTimeConflict,
  createShiftId,
  isEmployeeAvailable,
  rankReplacementCandidates,
  findUpcomingShifts,
  buildShiftsCSV,
  timeToMinutes,
  minutesToTime,
  getShiftInterval
} from "./shifts.js";
import { renderCalendar, toISODate, TYPE_LABELS, getISOWeekInfo } from "./calendar.js";
import {
  attachFiDatePicker,
  attachFiTimeInput,
  formatDateFI,
  formatDateLongFI,
  parseDateFI,
  parseTimeFI,
  MONTH_NAMES
} from "./datepicker.js";

const STATUS_LABELS = { active: "Aktiivinen", sick: "Sairas", absent: "Poissa" };

// --- Sovelluksen tila ---

let employees = [];
let shifts = [];
let orders = [];
let weekStart = getMonday();
let selectedShiftId = null;
let currentView = "calendar";
let calendarView = "week";
let calendarEmployeeFilter = "all";
let calendarTypeFilter = "all";
let calendarSearch = "";
let employeeFilter = "all";
let absenceContext = null;      // { employeeId, shifts: [...] } poissaolon vaikutusikkunaa varten
let replacementQueue = [];      // avoimet vuorot, joille etsitään korvaaja yksi kerrallaan
let replacementTotal = 0;

const $ = id => document.getElementById(id);
const calendar = $("calendar");

// --- Apufunktiot ---

function getMonday(date = new Date()) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = monday.getDay();
  monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));
  return monday;
}

function weekDatesFrom(monday) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return toISODate(d);
  });
}

const weekDates = () => weekDatesFrom(weekStart);
const todayISO = () => toISODate(new Date());

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function createId(prefix) {
  return `${prefix}${Date.now()}${Math.floor(Math.random() * 10000)}`;
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function openModal(id) { $(id).classList.remove("hidden"); }
function closeModal(id) { $(id).classList.add("hidden"); }

// Tallennus: demotilassa ei voi epäonnistua, Supabase-tilassa virhe näytetään käyttäjälle.
async function persistShifts() {
  try {
    await saveShifts(shifts);
  } catch (error) {
    console.error("[Kotova] Vuorojen tallennus epäonnistui:", error);
    showToast("Tallennus palvelimelle epäonnistui. Muutos on tallessa tässä selaimessa.");
  }
  refresh();
}

async function persistOrders() {
  try {
    await saveOrders(orders);
  } catch (error) {
    console.error("[Kotova] Tilausten tallennus epäonnistui:", error);
    showToast("Tilauksen tallennus palvelimelle epäonnistui. Muutos on tallessa tässä selaimessa.");
  }
}

async function persistEmployees(change) {
  try {
    await saveEmployees(employees, change);
  } catch (error) {
    console.error("[Kotova] Työntekijöiden tallennus epäonnistui:", error);
    showToast("Tallennus palvelimelle epäonnistui. Muutos on tallessa tässä selaimessa.");
  }
}

// --- Näkymät ---

function updateCalendarHeading() {
  const end = new Date(weekStart);
  end.setDate(end.getDate() + 6);
  const { week, year } = getISOWeekInfo(weekStart);
  const heading = $("calendarHeading");
  const range = $("calendarRange");

  if (calendarView === "month") {
    heading.textContent = `${MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getFullYear()}`;
    range.textContent = "Kuukausinäkymä · 6 viikon kalenteriruudukko";
  } else {
    heading.innerHTML = `Viikko ${week} <span class="muted">/ ${year}</span>`;
    range.textContent = `${formatDateFI(weekStart)} – ${formatDateFI(end)}`;
  }

  if (currentView === "calendar") {
    $("pageEyebrow").textContent = weekDates().includes(todayISO())
      ? formatDateLongFI(new Date()).toLocaleUpperCase("fi-FI")
      : `VIIKKO ${week} / ${year}`;
  }

  document.querySelectorAll("[data-calendar-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.calendarView === calendarView);
    button.setAttribute("aria-pressed", String(button.dataset.calendarView === calendarView));
  });
  $("calendarDate").value = formatDateFI(weekStart);
}

function showView(view) {
  currentView = view;
  document.querySelectorAll(".nav-item").forEach(btn => btn.classList.toggle("active", btn.dataset.view === view));
  $("calendarPanel").classList.toggle("hidden", view !== "calendar");
  $("employeesPanel").classList.toggle("hidden", view !== "employees");
  $("ordersPanel").classList.toggle("hidden", view !== "orders");
  $("addShiftBtn").classList.toggle("hidden", view !== "calendar");
  $("exportCsvBtn").classList.toggle("hidden", view !== "calendar");
  $("addEmployeeBtn").classList.toggle("hidden", view !== "employees");
  $("addOrderBtn").classList.toggle("hidden", view !== "orders");

  const titles = {
    calendar: ["Vuorokalenteri", null],
    employees: ["Työntekijät", "HENKILÖSTÖ"],
    orders: ["Tilaukset", "UUDET TILAUKSET"]
  };
  $("pageTitle").textContent = titles[view][0];
  if (titles[view][1]) $("pageEyebrow").textContent = titles[view][1];
  refresh();
}

function updateCalendarFilterOptions() {
  const select = $("calendarEmployeeFilter");
  const previous = calendarEmployeeFilter;
  select.replaceChildren(new Option("Kaikki työntekijät", "all"));
  [...employees]
    .sort((a, b) => a.name.localeCompare(b.name, "fi"))
    .forEach(employee => select.appendChild(new Option(employee.name, employee.id)));
  select.value = employees.some(e => String(e.id) === String(previous)) ? previous : "all";
  calendarEmployeeFilter = select.value;
}

function refresh() {
  updateCalendarHeading();
  updateCalendarFilterOptions();
  renderCalendar(calendar, shifts, employees, weekStart, showDetails, {
    view: calendarView,
    employeeId: calendarEmployeeFilter,
    type: calendarTypeFilter,
    search: calendarSearch,
    onDrop: moveShiftToDate,
    onResize: resizeShiftDuration,
    onCreateAt: openQuickShiftForm
  });
  $("orderCount").textContent = orders.length;
  const openCount = shifts.filter(s => s.status === "open" && s.date >= todayISO()).length;
  $("openShiftCount").textContent = openCount;
  $("openShiftCount").classList.toggle("hidden", openCount === 0);
  if (currentView === "employees") renderEmployees();
  if (currentView === "orders") renderOrders();
}

// --- Työntekijät ---

function openEmployeeForm() {
  $("employeeForm").reset();
  $("employeeFormError").textContent = "";
  openModal("employeeBackdrop");
  $("employeeNameInput").focus();
}

function generateInitials(name) {
  const parts = name.trim().split(/\s+/);
  return (parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

async function handleAddEmployee(event) {
  event.preventDefault();
  const name = $("employeeNameInput").value.trim();
  if (!name) {
    $("employeeFormError").textContent = "Syötä työntekijän nimi.";
    return;
  }
  const employee = {
    id: createId("e"),
    name,
    initials: $("employeeInitialsInput").value.trim().toUpperCase() || generateInitials(name),
    active: true,
    status: "active"
  };
  employees.push(employee);
  employees.sort((a, b) => a.name.localeCompare(b.name, "fi"));
  closeModal("employeeBackdrop");
  refresh();
  await persistEmployees({ added: employee });
  showToast(`${employee.name} lisätty.`);
}

async function handleDeleteEmployee(employeeId) {
  const employee = employees.find(e => e.id === employeeId);
  if (!employee) return;
  const upcoming = findUpcomingShifts(shifts, employeeId, todayISO());
  const warning = upcoming.length ? ` Hänen ${upcoming.length} tulevaa vuoroaan muuttuvat avoimiksi.` : "";
  if (!confirm(`Poistetaanko työntekijä ${employee.name}?${warning}`)) return;

  employees = employees.filter(e => e.id !== employeeId);
  shifts.forEach(s => {
    if (s.employeeId === employeeId) {
      s.employeeId = "";
      s.status = "open";
    }
  });
  await persistEmployees({ removedId: employeeId });
  await persistShifts();
  showToast(`${employee.name} poistettu.`);
}

async function setEmployeeStatus(employeeId, status) {
  const employee = employees.find(e => e.id === employeeId);
  if (!employee || !STATUS_LABELS[status]) return;
  employee.status = status;
  await persistEmployees();
  refresh();

  if (status === "active") {
    showToast(`${employee.name}: aktiivinen`);
    return;
  }
  // Poikkeustilanne: sairastuneen tai poissa olevan tulevat vuorot pitää hoitaa.
  const upcoming = findUpcomingShifts(shifts, employeeId, todayISO());
  if (!upcoming.length) {
    showToast(`${employee.name}: ${STATUS_LABELS[status].toLowerCase()}. Ei tulevia vuoroja.`);
    return;
  }
  openAbsenceDialog(employee, upcoming);
}

function openAbsenceDialog(employee, upcoming) {
  absenceContext = { employeeId: employee.id };
  const soon = new Date();
  soon.setDate(soon.getDate() + 7);
  const soonISO = toISODate(soon);

  $("absenceTitle").textContent = `${employee.name}: ${STATUS_LABELS[employee.status].toLowerCase()}`;
  $("absenceDescription").textContent =
    `Hänellä on ${upcoming.length} tulevaa vuoroa. Valitse vuorot, jotka avataan korvattaviksi. ` +
    "Seuraavan 7 päivän vuorot on valittu valmiiksi.";
  $("absenceShiftList").innerHTML = upcoming.map(shift => `
    <label class="absence-row">
      <input type="checkbox" value="${escapeHTML(shift.id)}" ${shift.date <= soonISO ? "checked" : ""}>
      <span class="absence-date">${escapeHTML(formatDateLongFI(shift.date))}</span>
      <span class="absence-time">${escapeHTML(shift.start)}–${escapeHTML(shift.end)}</span>
      <span class="absence-site">${escapeHTML(shift.site)}</span>
    </label>`).join("");
  openModal("absenceBackdrop");
}

async function confirmAbsence() {
  const selectedIds = [...$("absenceShiftList").querySelectorAll("input:checked")].map(input => input.value);
  closeModal("absenceBackdrop");
  if (!selectedIds.length || !absenceContext) {
    absenceContext = null;
    return;
  }
  const opened = shifts.filter(s => selectedIds.includes(String(s.id)));
  opened.forEach(shift => {
    shift.employeeId = "";
    shift.status = "open";
  });
  absenceContext = null;
  await persistShifts();
  showToast(`${opened.length} vuoroa avattu. Valitse korvaajat.`);
  startReplacementQueue(opened);
}

// --- Korvaajan valinta ---

function startReplacementQueue(openShifts) {
  replacementQueue = [...openShifts].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  replacementTotal = replacementQueue.length;
  showNextReplacement();
}

function showNextReplacement() {
  const shift = replacementQueue.shift();
  if (!shift) {
    closeModal("replacementBackdrop");
    return;
  }
  const position = replacementTotal - replacementQueue.length;
  const candidates = rankReplacementCandidates(employees, shifts, shift);

  $("replacementProgress").textContent = replacementTotal > 1 ? `VUORO ${position} / ${replacementTotal}` : "KORVAAJAN VALINTA";
  $("replacementDescription").textContent =
    `${shift.site} · ${formatDateLongFI(shift.date)} · ${shift.start}–${shift.end}. ` +
    "Ehdotuksissa on vain aktiivisia työntekijöitä, joilla ei ole päällekkäistä vuoroa. Vähiten kuormitettu ensin.";
  $("leaveOpen").textContent = replacementQueue.length ? "Jätä avoimeksi, seuraava" : "Jätä avoimeksi";

  const options = $("replacementOptions");
  if (!candidates.length) {
    options.innerHTML = '<p class="empty-state">Vapaita työntekijöitä ei löytynyt. Vuoro jää avoimeksi ja näkyy kalenterissa oranssina.</p>';
  } else {
    options.innerHTML = candidates.map(({ employee, shiftsThatDay, minutesThatDay }) => {
      const load = shiftsThatDay
        ? `${shiftsThatDay} muuta vuoroa samana päivänä (${(minutesThatDay / 60).toLocaleString("fi-FI", { maximumFractionDigits: 1 })} h)`
        : "Ei muita vuoroja samana päivänä";
      return `<button type="button" class="replacement-option" data-employee="${escapeHTML(employee.id)}">
        <span class="avatar">${escapeHTML(employee.initials)}</span>
        <span class="replacement-person"><strong>${escapeHTML(employee.name)}</strong><small>${load}</small></span>
        <span class="replacement-arrow">›</span>
      </button>`;
    }).join("");
    options.querySelectorAll("[data-employee]").forEach(button =>
      button.addEventListener("click", () => assignReplacement(shift, button.dataset.employee))
    );
  }
  openModal("replacementBackdrop");
}

async function assignReplacement(shift, employeeId) {
  const employee = employees.find(e => e.id === employeeId);
  const target = shifts.find(s => s.id === shift.id);
  if (!employee || !target) return;
  // Tarkistetaan uudelleen siltä varalta, että tilanne muuttui jonon aikana.
  if (hasTimeConflict(shifts, { ...target, employeeId, status: "scheduled" })) {
    showToast(`${employee.name} ei ole enää vapaa tähän aikaan.`);
    replacementQueue.unshift(target);
    showNextReplacement();
    return;
  }
  target.employeeId = employee.id;
  target.status = "scheduled";
  await persistShifts();
  showToast(`${employee.name} korvaa vuoron ${formatDateFI(target.date)} klo ${target.start}.`);
  showNextReplacement();
}

// --- Tilaukset ---

function openOrderForm() {
  $("orderForm").reset();
  $("orderFormError").textContent = "";
  $("orderDate").value = formatDateFI(weekStart < new Date() ? new Date() : weekStart);
  $("orderStart").value = "09:00";
  $("orderEnd").value = "12:00";
  openModal("orderBackdrop");
  $("orderSite").focus();
}

async function saveOrder(event) {
  event.preventDefault();
  const order = {
    id: createId("o"),
    site: $("orderSite").value.trim(),
    preferredDate: parseDateFI($("orderDate").value),
    preferredStart: parseTimeFI($("orderStart").value),
    preferredEnd: parseTimeFI($("orderEnd").value),
    type: $("orderType").value,
    note: $("orderNote").value.trim()
  };
  const error = validateTimes(order.site, order.preferredDate, order.preferredStart, order.preferredEnd);
  if (error) return ($("orderFormError").textContent = error);

  orders.unshift(order);
  closeModal("orderBackdrop");
  showView("orders");
  await persistOrders();
  showToast("Tilaus lisätty. Sijoita se kalenteriin.");
}

function validateTimes(site, date, start, end) {
  if (!site) return "Anna siivouskohteelle nimi.";
  if (!date) return "Anna päivämäärä muodossa pp.kk.vvvv.";
  if (!start || !end) return "Anna kellonajat muodossa tt:mm.";
  if (start >= end) return "Päättymisajan täytyy olla aloitusajan jälkeen.";
  return "";
}

async function deleteOrder(orderId) {
  const order = orders.find(o => o.id === orderId);
  if (!order || !confirm(`Poistetaanko tilaus "${order.site}"?`)) return;
  orders = orders.filter(o => o.id !== orderId);
  refresh();
  await persistOrders();
  showToast("Tilaus poistettu.");
}

function renderOrders() {
  const list = $("ordersList");
  if (!orders.length) {
    list.innerHTML = '<p class="empty-state">Ei sijoittamattomia tilauksia. Lisää tilaus yläkulman painikkeesta.</p>';
    return;
  }
  list.innerHTML = orders.map(order => `
    <article class="order-card">
      <div class="order-main">
        <div class="order-type-dot type-${escapeHTML(order.type)}"></div>
        <div class="order-info">
          <strong>${escapeHTML(order.site)}</strong>
          <small>${escapeHTML(TYPE_LABELS[order.type])} · ${escapeHTML(formatDateLongFI(order.preferredDate))} · ${escapeHTML(order.preferredStart)}–${escapeHTML(order.preferredEnd)}</small>
          ${order.note ? `<p class="order-note">${escapeHTML(order.note)}</p>` : ""}
        </div>
      </div>
      <div class="order-actions">
        <button class="primary-btn" data-order="${escapeHTML(order.id)}">Sijoita kalenteriin</button>
        <button class="secondary-btn danger-btn" data-delete-order="${escapeHTML(order.id)}">Poista</button>
      </div>
    </article>`).join("");
  list.querySelectorAll("[data-order]").forEach(btn =>
    btn.addEventListener("click", () => {
      const order = orders.find(o => o.id === btn.dataset.order);
      if (order) openAssignForm(order);
    })
  );
  list.querySelectorAll("[data-delete-order]").forEach(btn =>
    btn.addEventListener("click", () => deleteOrder(btn.dataset.deleteOrder))
  );
}

// --- Vuorolomake ---

function fillShiftForm({ title, shiftId = "", orderId = "", site = "", date, start = "09:00", end = "12:00", type = "home", employeeId = "" }) {
  $("shiftForm").reset();
  $("formError").textContent = "";
  $("modalTitle").textContent = title;
  $("modalEyebrow").textContent = orderId ? "SIJOITA KALENTERIIN" : "TYÖVUORO";
  $("shiftId").value = shiftId;
  $("orderId").value = orderId;
  $("site").value = site;
  $("date").value = formatDateFI(date || toISODate(weekStart));
  $("start").value = start;
  $("end").value = end;
  $("type").value = type;
  populateEmployees(employeeId, date || toISODate(weekStart), start, end, shiftId);
  openModal("modalBackdrop");
}

function openAssignForm(order) {
  showView("calendar");
  fillShiftForm({
    title: "Sijoita tilaus kalenteriin",
    orderId: order.id,
    site: order.site,
    date: order.preferredDate,
    start: order.preferredStart,
    end: order.preferredEnd,
    type: order.type
  });
}

function openQuickShiftForm(date, start) {
  const end = minutesToTime(Math.min(23 * 60 + 45, timeToMinutes(start) + 180));
  fillShiftForm({ title: "Lisää vuoro", date, start, end });
}

function openEditShiftForm(shift) {
  if (!shift) return fillShiftForm({ title: "Lisää vuoro" });
  fillShiftForm({
    title: "Muokkaa vuoroa",
    shiftId: shift.id,
    site: shift.site,
    date: shift.date,
    start: shift.start,
    end: shift.end,
    type: shift.type,
    employeeId: shift.employeeId
  });
}

/** Työntekijävalikko: aktiiviset ensin, päällekkäisyydestä varoitus jo valikossa. */
function populateEmployees(selectedId, date, start, end, shiftId) {
  const select = $("employee");
  const options = employees
    .filter(e => isEmployeeAvailable(e) || e.id === selectedId)
    .map(e => {
      const conflict = hasTimeConflict(shifts, { id: shiftId, employeeId: e.id, date, start, end, status: "scheduled" });
      let label = e.name;
      if (!isEmployeeAvailable(e)) label += ` (${STATUS_LABELS[e.status].toLowerCase()})`;
      else if (conflict) label += " – päällekkäinen vuoro";
      return `<option value="${escapeHTML(e.id)}">${escapeHTML(label)}</option>`;
    });
  select.innerHTML = `<option value="">Avoin vuoro (ei tekijää)</option>${options.join("")}`;
  select.value = selectedId || "";
}

async function saveShift(event) {
  event.preventDefault();
  const orderId = $("orderId").value;
  const existingId = $("shiftId").value;
  const employeeId = $("employee").value;
  const candidate = {
    id: existingId || createShiftId(),
    site: $("site").value.trim(),
    date: parseDateFI($("date").value),
    employeeId,
    start: parseTimeFI($("start").value),
    end: parseTimeFI($("end").value),
    type: $("type").value,
    status: employeeId ? "scheduled" : "open"
  };
  const error = validateTimes(candidate.site, candidate.date, candidate.start, candidate.end);
  if (error) return ($("formError").textContent = error);

  const assignee = employees.find(e => e.id === employeeId);
  const previous = shifts.find(s => s.id === existingId);
  if (assignee && !isEmployeeAvailable(assignee) && previous?.employeeId !== employeeId) {
    return ($("formError").textContent = `${assignee.name} on merkitty tilaan ${STATUS_LABELS[assignee.status].toLowerCase()}. Valitse toinen työntekijä.`);
  }
  if (hasTimeConflict(shifts, candidate)) {
    return ($("formError").textContent = "Työntekijällä on jo päällekkäinen vuoro. Valitse toinen työntekijä tai aika.");
  }

  const index = shifts.findIndex(s => s.id === candidate.id);
  if (index >= 0) shifts[index] = candidate;
  else shifts.push(candidate);
  if (orderId) {
    orders = orders.filter(o => o.id !== orderId);
    persistOrders();
  }
  closeModal("modalBackdrop");
  showView("calendar");
  await persistShifts();
  showToast(orderId ? "Tilaus sijoitettu kalenteriin." : (candidate.status === "open" ? "Avoin vuoro tallennettu." : "Vuoro tallennettu."));
}

// --- Vuoron tiedot ---

function showDetails(id) {
  const shift = shifts.find(s => String(s.id) === String(id));
  if (!shift) return;
  selectedShiftId = shift.id;
  const employee = employees.find(e => e.id === shift.employeeId);
  const isOpen = shift.status === "open";
  const statusNote = employee && !isEmployeeAvailable(employee)
    ? `<div class="detail-alert"><span>⚠ ${escapeHTML(employee.name)} on merkitty tilaan ${escapeHTML(STATUS_LABELS[employee.status].toLowerCase())}.</span><button type="button" class="primary-btn" id="detailFindReplacement">Etsi korvaaja</button></div>`
    : "";
  $("detailTitle").textContent = shift.site;
  $("detailContent").innerHTML = `
    <div class="detail-line"><span>Päivä</span><strong>${escapeHTML(formatDateLongFI(shift.date))}</strong></div>
    <div class="detail-line"><span>Aika</span><strong>${escapeHTML(shift.start)}–${escapeHTML(shift.end)}</strong></div>
    <div class="detail-line"><span>Työntekijä</span><strong>${escapeHTML(employee?.name || "Ei osoitettu")}</strong></div>
    <div class="detail-line"><span>Työn tyyppi</span><strong>${escapeHTML(TYPE_LABELS[shift.type])}</strong></div>
    <div class="detail-line"><span>Tila</span><strong>${isOpen ? "Avoin – korvaaja tarvitaan" : "Vahvistettu"}</strong></div>
    ${isOpen ? '<div class="detail-alert"><span>⚑ Vuorolla ei ole tekijää.</span><button type="button" class="primary-btn" id="detailFindReplacement">Etsi korvaaja</button></div>' : statusNote}`;
  $("detailFindReplacement")?.addEventListener("click", async () => {
    closeModal("detailBackdrop");
    if (!isOpen) {
      shift.employeeId = "";
      shift.status = "open";
      await persistShifts();
    }
    startReplacementQueue([shift]);
  });
  openModal("detailBackdrop");
}

async function returnShiftToOrder() {
  const shift = shifts.find(s => s.id === selectedShiftId);
  if (!shift) return;
  orders.unshift({
    id: createId("o"),
    site: shift.site,
    preferredDate: shift.date,
    preferredStart: shift.start,
    preferredEnd: shift.end,
    type: shift.type,
    note: ""
  });
  shifts = shifts.filter(s => s.id !== shift.id);
  closeModal("detailBackdrop");
  persistOrders();
  await persistShifts();
  showToast("Vuoro palautettu tilaukseksi.");
}

// --- Raahaus ja venytys kalenterissa ---

async function moveShiftToDate(shiftId, newDate, newStart = null) {
  const shift = shifts.find(s => String(s.id) === String(shiftId));
  if (!shift || !newDate) return;

  const candidate = { ...shift, date: newDate };
  if (newStart) {
    const [oldStart, oldEnd] = getShiftInterval(shift.start, shift.end);
    const startMinutes = timeToMinutes(newStart);
    const endMinutes = startMinutes + (oldEnd - oldStart);
    if (endMinutes > 24 * 60) {
      showToast("Vuoroa ei voi siirtää vuorokauden vaihteen yli.");
      return;
    }
    candidate.start = minutesToTime(startMinutes);
    candidate.end = minutesToTime(endMinutes % (24 * 60));
  }
  if (candidate.date === shift.date && candidate.start === shift.start) return;
  if (hasTimeConflict(shifts, candidate)) {
    showToast("Siirto estetty: työntekijällä on jo päällekkäinen vuoro.");
    return;
  }
  Object.assign(shift, candidate);
  await persistShifts();
  showToast(`Vuoro siirretty: ${formatDateFI(candidate.date)} klo ${candidate.start}.`);
}

async function resizeShiftDuration(shiftId, direction, deltaMinutes) {
  const shift = shifts.find(s => String(s.id) === String(shiftId));
  if (!shift || deltaMinutes === 0) return;

  const previous = { ...shift };
  let [startMin, endMin] = getShiftInterval(shift.start, shift.end);
  if (direction === "top") startMin = Math.min(Math.max(0, startMin + deltaMinutes), endMin - 15);
  else endMin = Math.max(Math.min(24 * 60 - 15, endMin + deltaMinutes), startMin + 15);
  shift.start = minutesToTime(startMin);
  shift.end = minutesToTime(endMin % (24 * 60));

  if (hasTimeConflict(shifts, shift)) {
    Object.assign(shift, previous);
    showToast("Venytys estetty: päällekkäinen vuoro.");
    refresh();
    return;
  }
  await persistShifts();
  showToast(`Vuoron aika päivitetty: ${shift.start}–${shift.end}`);
}

// --- Työntekijälista ---

function renderEmployees() {
  const counts = { active: 0, sick: 0, absent: 0 };
  employees.forEach(e => { if (counts[e.status] !== undefined) counts[e.status]++; });
  $("countAll").textContent = employees.length;
  $("countActive").textContent = counts.active;
  $("countSick").textContent = counts.sick;
  $("countAbsent").textContent = counts.absent;
  document.querySelectorAll("#statusSummary .status-chip").forEach(chip =>
    chip.classList.toggle("active", chip.dataset.filter === employeeFilter)
  );

  if (!employees.length) {
    $("employeeList").innerHTML = '<p class="empty-state">Ei työntekijöitä. Lisää ensimmäinen työntekijä yläkulman painikkeesta.</p>';
    return;
  }

  const query = $("employeeSearch").value.trim().toLocaleLowerCase("fi");
  const thisWeek = weekDatesFrom(getMonday());
  const list = employees.filter(e =>
    (employeeFilter === "all" || e.status === employeeFilter) &&
    (!query || e.name.toLocaleLowerCase("fi").includes(query))
  );

  $("employeeList").innerHTML = list.map(employee => {
    const upcoming = findUpcomingShifts(shifts, employee.id, todayISO()).length;
    const weekCount = shifts.filter(s => s.employeeId === employee.id && s.status !== "open" && thisWeek.includes(s.date)).length;
    return `<article class="employee-card status-${escapeHTML(employee.status)}">
      <span class="avatar employee-avatar">${escapeHTML(employee.initials)}</span>
      <div class="employee-info">
        <strong>${escapeHTML(employee.name)}</strong>
        <small>${weekCount} vuoroa tällä viikolla · ${upcoming} tulevaa</small>
      </div>
      <div class="employee-actions">
        <label class="status-select-wrap">
          <span class="visually-hidden">Tila</span>
          <select class="status-select" data-employee="${escapeHTML(employee.id)}" aria-label="Työntekijän ${escapeHTML(employee.name)} tila">
            ${Object.entries(STATUS_LABELS).map(([value, label]) =>
              `<option value="${value}" ${employee.status === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
        <button type="button" class="secondary-btn danger-btn small-btn" data-delete-employee="${escapeHTML(employee.id)}">Poista</button>
      </div>
    </article>`;
  }).join("") || '<p class="empty-state">Ei työntekijöitä hakuehdoilla.</p>';

  $("employeeList").querySelectorAll(".status-select").forEach(select =>
    select.addEventListener("change", () => setEmployeeStatus(select.dataset.employee, select.value))
  );
  $("employeeList").querySelectorAll("[data-delete-employee]").forEach(btn =>
    btn.addEventListener("click", () => handleDeleteEmployee(btn.dataset.deleteEmployee))
  );
}

// --- CSV ja demodata ---

function exportWeekCSV() {
  const csv = buildShiftsCSV(shifts, employees, weekDates(), TYPE_LABELS);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `kotova-vuorot-viikko-${getISOWeekInfo(weekStart).week}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Viikon vuorot ladattu CSV-tiedostona.");
}

async function handleResetDemo() {
  if (!confirm("Palautetaanko esimerkkidata? Kaikki tässä selaimessa tehdyt muutokset korvataan.")) return;
  resetDemoData();
  await loadData();
  weekStart = getMonday();
  showView("calendar");
  showToast("Esimerkkidata palautettu.");
}

// --- Tapahtumat ---

function bindEvents() {
  const on = (id, event, handler) => $(id).addEventListener(event, handler);
  const closeOnBackdrop = id => on(id, "click", e => { if (e.target === $(id)) closeModal(id); });

  on("calendarNav", "click", () => showView("calendar"));
  on("employeesNav", "click", () => showView("employees"));
  on("ordersNav", "click", () => showView("orders"));

  on("addShiftBtn", "click", () => openEditShiftForm());
  on("exportCsvBtn", "click", exportWeekCSV);
  on("addEmployeeBtn", "click", openEmployeeForm);
  on("addOrderBtn", "click", openOrderForm);
  on("resetDemoBtn", "click", handleResetDemo);

  on("employeeForm", "submit", handleAddEmployee);
  on("orderForm", "submit", saveOrder);
  on("shiftForm", "submit", saveShift);

  [["closeEmployeeModal", "employeeBackdrop"], ["cancelEmployeeModal", "employeeBackdrop"],
   ["closeOrderModal", "orderBackdrop"], ["cancelOrderModal", "orderBackdrop"],
   ["closeModal", "modalBackdrop"], ["cancelModal", "modalBackdrop"],
   ["closeDetail", "detailBackdrop"], ["closeDetailBottom", "detailBackdrop"]
  ].forEach(([button, modal]) => on(button, "click", () => closeModal(modal)));
  ["employeeBackdrop", "orderBackdrop", "modalBackdrop", "detailBackdrop"].forEach(closeOnBackdrop);

  on("editShift", "click", () => {
    closeModal("detailBackdrop");
    openEditShiftForm(shifts.find(s => s.id === selectedShiftId));
  });
  on("returnToOrder", "click", returnShiftToOrder);

  on("absenceConfirm", "click", confirmAbsence);
  on("absenceSkip", "click", () => { absenceContext = null; closeModal("absenceBackdrop"); });
  on("closeAbsence", "click", () => { absenceContext = null; closeModal("absenceBackdrop"); });

  on("leaveOpen", "click", showNextReplacement);
  on("closeReplacement", "click", () => { replacementQueue = []; closeModal("replacementBackdrop"); });

  on("prevWeek", "click", () => moveCalendar(-1));
  on("nextWeek", "click", () => moveCalendar(1));
  on("thisWeek", "click", () => {
    const now = new Date();
    weekStart = calendarView === "month" ? new Date(now.getFullYear(), now.getMonth(), 1) : getMonday();
    refresh();
  });
  document.querySelectorAll("[data-calendar-view]").forEach(button =>
    button.addEventListener("click", () => {
      calendarView = button.dataset.calendarView;
      weekStart = calendarView === "month"
        ? new Date(weekStart.getFullYear(), weekStart.getMonth(), 1)
        : getMonday(weekStart);
      refresh();
    })
  );
  on("calendarDate", "change", event => {
    const iso = parseDateFI(event.target.value);
    if (!iso) return;
    const [year, month, day] = iso.split("-").map(Number);
    weekStart = calendarView === "month" ? new Date(year, month - 1, 1) : getMonday(new Date(year, month - 1, day));
    refresh();
  });
  on("calendarEmployeeFilter", "change", e => { calendarEmployeeFilter = e.target.value; refresh(); });
  on("calendarTypeFilter", "change", e => { calendarTypeFilter = e.target.value; refresh(); });
  on("calendarSearch", "input", e => { calendarSearch = e.target.value.trim(); refresh(); });
  on("employeeSearch", "input", renderEmployees);
  on("statusSummary", "click", e => {
    const chip = e.target.closest("[data-filter]");
    if (!chip) return;
    employeeFilter = chip.dataset.filter;
    renderEmployees();
  });

  // Lomakkeen kenttien vaihtuessa päivitetään työntekijävalikon päällekkäisyysvaroitukset.
  ["date", "start", "end"].forEach(id => on(id, "change", () => {
    const date = parseDateFI($("date").value);
    const start = parseTimeFI($("start").value);
    const end = parseTimeFI($("end").value);
    if (date && start && end) populateEmployees($("employee").value, date, start, end, $("shiftId").value);
  }));

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || document.querySelector(".fi-datepicker")) return;
    ["replacementBackdrop", "absenceBackdrop", "modalBackdrop", "detailBackdrop", "orderBackdrop", "employeeBackdrop"]
      .forEach(id => closeModal(id));
    replacementQueue = [];
  });

  ["calendarDate", "orderDate", "date"].forEach(id => attachFiDatePicker($(id)));
  ["start", "end", "orderStart", "orderEnd"].forEach(id => attachFiTimeInput($(id)));
}

function moveCalendar(direction) {
  weekStart = calendarView === "month"
    ? new Date(weekStart.getFullYear(), weekStart.getMonth() + direction, 1)
    : new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + direction * 7);
  refresh();
}

// --- Käynnistys ---

async function loadData() {
  const data = await loadAll();
  employees = data.employees.sort((a, b) => a.name.localeCompare(b.name, "fi"));
  shifts = data.shifts;
  orders = data.orders;
}

async function boot() {
  const isDemo = DATA_MODE === "demo";
  $("modeLabel").textContent = isDemo ? "DEMOTILA · SELAIN" : "SUPABASE";
  $("resetDemoBtn").classList.toggle("hidden", !isDemo);
  bindEvents();
  try {
    await loadData();
  } catch (error) {
    console.error("[Kotova] Tietojen lataus epäonnistui:", error);
    showToast("Tietojen lataus epäonnistui.");
  }
  showView("calendar");
}

boot();
