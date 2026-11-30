import {
  loadEmployees,
  saveNewEmployee,
  removeEmployee,
  loadShifts,
  saveShifts,
  loadOrders,
  saveOrders,
  loadEmployeeStatuses,
  saveEmployeeStatuses
} from "./storage.js";
import { hasTimeConflict, getAvailableEmployees, createShiftId, isEmployeeAvailable } from "./shifts.js";
import { renderCalendar, toISODate, TYPE_LABELS, getISOWeekInfo } from "./calendar.js";
import { attachFiDatePicker, formatDateFI, formatDateLongFI, parseDateFI, parseTimeFI, attachFiTimeInput, MONTH_NAMES } from "./datepicker.js";

const STATUS_LABELS = {
  active: "Aktiivinen",
  sick: "Sairas",
  absent: "Poissa"
};

let employees = [];
let shifts = [];
let orders = [];
function getMonday(date = new Date()) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = monday.getDay();
  monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

let weekStart = getMonday();
let selectedShiftId = null;
let currentView = "calendar";
let calendarView = "week";
let calendarEmployeeFilter = "all";
let calendarTypeFilter = "all";
let calendarSearch = "";
let employeeFilter = "all";
const $ = id => document.getElementById(id);
const calendar = $("calendar");

function weekDates() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return toISODate(d);
  });
}

function currentWeekDates() {
  const monday = getMonday(new Date());
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    return toISODate(date);
  });
}

function persistEmployeeStatuses() {
  const map = {};
  employees.forEach(e => {
    map[e.id] = e.status;
  });
  saveEmployeeStatuses(map);
}

async function persistOrders() {
  await saveOrders(orders);
}

function setEmployeeStatus(employeeId, status) {
  const employee = employees.find(e => e.id === employeeId);
  if (!employee || !STATUS_LABELS[status]) return;
  employee.status = status;
  persistEmployeeStatuses();
  refresh();
  showToast(`${employee.name}: ${STATUS_LABELS[status].toLowerCase()}`);
}

function setActiveNav(view) {
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
}

function updateCalendarHeading() {
  const end = new Date(weekStart);
  end.setDate(end.getDate() + 6);
  const { week, year } = getISOWeekInfo(weekStart);
  const heading = $("calendarHeading");
  const range = $("calendarRange");

  if (calendarView === "month") {
    if (heading) heading.textContent = `${MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getFullYear()}`;
    if (range) range.textContent = "Kuukausinäkymä · 6 viikon kalenteriruudukko";
  } else if (calendarView === "day") {
    if (heading) heading.textContent = formatDateLongFI(weekStart);
    if (range) range.textContent = `Viikko ${week} / ${year}`;
  } else {
    if (heading) heading.innerHTML = `Viikko ${week} <span class="muted">/ ${year}</span>`;
    if (range) range.textContent = `${formatDateFI(weekStart)} – ${formatDateFI(end)}`;
  }

  const today = toISODate(new Date());
  const selectedWeekContainsToday = weekDates().includes(today);
  $("pageEyebrow").textContent = selectedWeekContainsToday
    ? formatDateLongFI(new Date()).toLocaleUpperCase("fi-FI")
    : `VIIKKO ${week} / ${year}`;

  document.querySelectorAll("[data-calendar-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.calendarView === calendarView);
    button.setAttribute("aria-pressed", String(button.dataset.calendarView === calendarView));
  });
  if ($("calendarDate")) $("calendarDate").value = formatDateFI(weekStart);
}

function showView(view) {
  currentView = view;
  setActiveNav(view);
  $("calendarPanel").classList.toggle("hidden", view !== "calendar");
  $("employeesPanel").classList.toggle("hidden", view !== "employees");
  $("ordersPanel").classList.toggle("hidden", view !== "orders");
  $("addShiftBtn").classList.toggle("hidden", view !== "calendar");
  $("addEmployeeBtn").classList.toggle("hidden", view !== "employees");
  $("addOrderBtn").classList.toggle("hidden", view !== "orders");

  if (view === "calendar") {
    $("pageTitle").textContent = "Vuorokalenteri";
    updateCalendarHeading();
  } else if (view === "employees") {
    $("pageTitle").textContent = "Työntekijät";
    $("pageEyebrow").textContent = "HENKILÖSTÖ";
    renderEmployees();
  } else if (view === "orders") {
    $("pageTitle").textContent = "Tilaukset";
    $("pageEyebrow").textContent = "UUSIA TILAUKSIA";
    renderOrders();
  }
  refresh();
}

function updateCalendarFilterOptions() {
  const select = $("calendarEmployeeFilter");
  if (!select) return;
  const previous = calendarEmployeeFilter;
  select.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "Kaikki työntekijät";
  select.appendChild(allOption);
  [...employees].sort((a, b) => a.name.localeCompare(b.name, "fi")).forEach(employee => {
    const option = document.createElement("option");
    option.value = employee.id;
    option.textContent = employee.name;
    select.appendChild(option);
  });
  select.value = employees.some(employee => String(employee.id) === String(previous)) ? previous : "all";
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
  if (currentView === "employees") renderEmployees();
  if (currentView === "orders") renderOrders();
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2600);
}

// --- TYÖNTEKIJÖIDEN LISÄYS JA POISTO ---

function openEmployeeForm() {
  $("employeeForm").reset();
  $("employeeFormError").textContent = "";
  $("employeeBackdrop").classList.remove("hidden");
  $("employeeNameInput").focus();
}

function closeEmployeeForm() {
  $("employeeBackdrop").classList.add("hidden");
}

function generateInitials(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

async function handleAddEmployee(event) {
  event.preventDefault();
  const name = $("employeeNameInput").value.trim();
  const rawInitials = $("employeeInitialsInput").value.trim().toUpperCase();

  if (!name) {
    $("employeeFormError").textContent = "Syötä työntekijän nimi.";
    return;
  }

  const newEmp = {
    id: `e${Date.now()}${Math.floor(Math.random() * 100)}`,
    name,
    initials: rawInitials || generateInitials(name),
    active: true,
    status: "active"
  };

  employees.push(newEmp);
  employees.sort((a, b) => a.name.localeCompare(b.name, "fi"));
  persistEmployeeStatuses();
  closeEmployeeForm();
  refresh();

  try {
    await saveNewEmployee(newEmp, employees);
    showToast(`${newEmp.name} lisätty Supabaseen.`);
  } catch (err) {
    console.error("Virhe työntekijän tallennuksessa:", err);
    showToast("Tallennettu paikallisesti (Supabase-virhe).");
  }
}

async function handleDeleteEmployee(employeeId) {
  const emp = employees.find(e => e.id === employeeId);
  if (!emp) return;

  if (!confirm(`Haluatko varmasti poistaa työntekijän "${emp.name}"? Hänen tulevat vuoronsa merkitään avoimiksi.`)) {
    return;
  }

  employees = employees.filter(e => e.id !== employeeId);
  persistEmployeeStatuses();

  // Muuta poistetun työntekijän vuorot avoimiksi vuoroiksi
  let affectedShifts = false;
  shifts.forEach(s => {
    if (s.employeeId === employeeId) {
      s.employeeId = "";
      s.status = "open";
      affectedShifts = true;
    }
  });

  refresh();

  try {
    await removeEmployee(employeeId, employees);
    if (affectedShifts) await saveShifts(shifts);
    showToast(`${emp.name} poistettu.`);
  } catch (err) {
    console.error("Virhe työntekijän poistossa:", err);
    showToast("Poistettu paikallisesti (Supabase-virhe).");
  }
}

// --- TILAUKSET JA VUOROT ---

function createOrderId() {
  return `o${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

function openOrderForm() {
  $("orderForm").reset();
  $("orderFormError").textContent = "";
  $("orderDate").value = formatDateFI(weekStart);
  $("orderStart").value = "09:00";
  $("orderEnd").value = "12:00";
  $("orderType").value = "home";
  $("orderBackdrop").classList.remove("hidden");
}

function closeOrderForm() {
  $("orderBackdrop").classList.add("hidden");
}

function saveOrder(event) {
  event.preventDefault();
  const site = $("orderSite").value.trim();
  const preferredDate = parseDateFI($("orderDate").value);
  const preferredStart = parseTimeFI($("orderStart").value);
  const preferredEnd = parseTimeFI($("orderEnd").value);
  const type = $("orderType").value;
  const note = $("orderNote").value.trim();

  if (!site) return ($("orderFormError").textContent = "Anna siivouskohteelle nimi.");
  if (!preferredStart || !preferredEnd) return ($("orderFormError").textContent = "Anna kellonajat muodossa tt:mm.");
  if (!preferredDate) return ($("orderFormError").textContent = "Anna päivämäärä muodossa pp.kk.vvvv.");
  if (preferredStart >= preferredEnd) {
    return ($("orderFormError").textContent = "Päättymisajan täytyy olla aloitusajan jälkeen.");
  }

  orders.unshift({
    id: createOrderId(),
    site,
    preferredDate,
    preferredStart,
    preferredEnd,
    type,
    note
  });
  persistOrders();
  closeOrderForm();
  showToast("Tilaus lisätty. Sijoita se kalenteriin Tilaukset-sivulta.");
  showView("orders");
}

function openAssignForm(order) {
  showView("calendar");
  $("shiftForm").reset();
  $("formError").textContent = "";
  $("shiftId").value = "";
  $("orderId").value = order.id;
  $("modalTitle").textContent = "Sijoita tilaus kalenteriin";
  $("site").value = order.site || "";
  $("date").value = formatDateFI(order.preferredDate || toISODate(weekStart));
  $("start").value = order.preferredStart || "09:00";
  $("end").value = order.preferredEnd || "12:00";
  $("type").value = order.type || "home";
  populateEmployees("");
  $("modalBackdrop").classList.remove("hidden");
}

function openQuickShiftForm(date, start) {
  const [hours, minutes] = start.split(":").map(Number);
  const endMinutes = Math.min(23 * 60 + 45, hours * 60 + minutes + 180);
  const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
  openEditShiftForm({ date, start, end });
}

function openEditShiftForm(shift) {
  $("shiftForm").reset();
  $("formError").textContent = "";
  $("shiftId").value = shift?.id || "";
  $("orderId").value = "";
  $("modalTitle").textContent = shift?.id ? "Muokkaa vuoroa" : "Lisää vuoro";
  $("site").value = shift?.site || "";
  $("date").value = formatDateFI(shift?.date || toISODate(weekStart));
  $("start").value = shift?.start || "09:00";
  $("end").value = shift?.end || "12:00";
  $("type").value = shift?.type || "home";
  populateEmployees(shift?.employeeId);
  $("modalBackdrop").classList.remove("hidden");
}

function populateEmployees(selectedId = "") {
  const options = employees.filter(e => isEmployeeAvailable(e) || e.id === selectedId);
  $("employee").innerHTML = options
    .map(e => {
      const label = isEmployeeAvailable(e) ? e.name : `${e.name} (${STATUS_LABELS[e.status]})`;
      return `<option value="${e.id}">${label}</option>`;
    })
    .join("");
  if (selectedId) $("employee").value = selectedId;
}

function closeForm() {
  $("modalBackdrop").classList.add("hidden");
}

function showDetails(id) {
  const shift = shifts.find(s => s.id === id);
  if (!shift) return;
  selectedShiftId = id;
  const employee = employees.find(e => e.id === shift.employeeId);
  $("detailTitle").textContent = shift.site;
  $("detailContent").innerHTML = `
    <div class="detail-line"><span>Päivä</span><strong>${formatDateLongFI(shift.date)}</strong></div>
    <div class="detail-line"><span>Aika</span><strong>${shift.start}–${shift.end}</strong></div>
    <div class="detail-line"><span>Työntekijä</span><strong>${employee?.name || "Ei osoitettu"}</strong></div>
    <div class="detail-line"><span>Työn tyyppi</span><strong>${TYPE_LABELS[shift.type]}</strong></div>
    <div class="detail-line"><span>Tila</span><strong>${shift.status === "open" ? "Avoin – korvaaja tarvitaan" : "Vahvistettu"}</strong></div>`;
  $("markAbsent").textContent = shift.status === "open" ? "Etsi korvaaja" : "Merkitse sairastuneeksi";
  $("detailBackdrop").classList.remove("hidden");
}

function closeDetails() {
  $("detailBackdrop").classList.add("hidden");
}

function saveShift(event) {
  event.preventDefault();
  const id = $("shiftId").value || createShiftId();
  const orderId = $("orderId").value;
  const candidate = {
    id,
    site: $("site").value.trim(),
    date: parseDateFI($("date").value),
    employeeId: $("employee").value,
    start: parseTimeFI($("start").value),
    end: parseTimeFI($("end").value),
    type: $("type").value,
    status: "scheduled"
  };
  if (!candidate.site) return ($("formError").textContent = "Anna siivouskohteelle nimi.");
  if (!candidate.start || !candidate.end) return ($("formError").textContent = "Anna kellonajat muodossa tt:mm.");
  if (!candidate.date) return ($("formError").textContent = "Anna päivämäärä muodossa pp.kk.vvvv.");
  if (candidate.start >= candidate.end) {
    return ($("formError").textContent = "Päättymisajan täytyy olla aloitusajan jälkeen.");
  }
  const assignee = employees.find(e => e.id === candidate.employeeId);
  if (assignee && !isEmployeeAvailable(assignee) && !$("shiftId").value) {
    return ($("formError").textContent = "Työntekijä ei ole aktiivinen. Valitse toinen.");
  }
  if (hasTimeConflict(shifts, candidate)) {
    return ($("formError").textContent =
      "Työntekijällä on jo toinen vuoro päällekkäisenä ajankohtana. Valitse toinen työntekijä tai aika.");
  }
  const index = shifts.findIndex(s => s.id === id);
  if (index >= 0) shifts[index] = candidate;
  else shifts.push(candidate);
  if (orderId) {
    orders = orders.filter(o => o.id !== orderId);
    persistOrders();
  }
  persist();
  closeForm();
  showToast(orderId ? "Tilaus sijoitettu kalenteriin." : "Vuoro tallennettu.");
  showView("calendar");
}

function markAbsent() {
  const shift = shifts.find(s => s.id === selectedShiftId);
  if (!shift) return;
  shift.status = "open";
  shift.employeeId = "";
  persist();
  closeDetails();
  showToast("Vuoro avattu. Etsitään vapaita työntekijöitä.");
  showReplacement(shift);
}

function returnShiftToOrder() {
  const shift = shifts.find(s => s.id === selectedShiftId);
  if (!shift) return;
  orders.unshift({
    id: `o${Date.now()}${Math.floor(Math.random() * 1000)}`,
    site: shift.site,
    preferredDate: shift.date,
    preferredStart: shift.start,
    preferredEnd: shift.end,
    type: shift.type,
    note: ""
  });
  shifts = shifts.filter(s => s.id !== shift.id);
  persistOrders();
  persist();
  closeDetails();
  showToast("Vuoro palautettu tilaukseksi.");
  showView("orders");
}

function deleteOrder(orderId) {
  orders = orders.filter(o => o.id !== orderId);
  persistOrders();
  refresh();
  showToast("Tilaus poistettu.");
}

function showReplacement(shift) {
  const available = getAvailableEmployees(employees, shifts, shift.date, shift.start, shift.end, shift.id);
  $("replacementDescription").textContent =
    `${shift.site} · ${formatDateFI(shift.date)} · ${shift.start}–${shift.end}. Valitse työntekijä, jolla ei ole päällekkäistä vuoroa.`;
  const options = $("replacementOptions");
  if (!available.length) {
    options.innerHTML = '<p class="empty-state">Vapaita työntekijöitä ei löytynyt. Vuoro jää avoimeksi.</p>';
  } else {
    options.innerHTML = available
      .map(employee => {
        const count = shifts.filter(
          s => s.employeeId === employee.id && s.status !== "open" && s.date === shift.date
        ).length;
        return `<button class="replacement-option" data-employee="${employee.id}">
        <span class="avatar">${employee.initials}</span><span class="replacement-person"><strong>${employee.name}</strong><small>${count ? `${count} muuta vuoroa kyseisenä päivänä` : "Ei muita vuoroja kyseisenä päivänä"}</small></span><span class="replacement-arrow">›</span>
      </button>`;
      })
      .join("");
    options.querySelectorAll("[data-employee]").forEach(button =>
      button.addEventListener("click", () => {
        const employee = employees.find(e => e.id === button.dataset.employee);
        shift.employeeId = employee.id;
        shift.status = "scheduled";
        persist();
        $("replacementBackdrop").classList.add("hidden");
        showToast(`${employee.name} lisätty vuoron korvaajaksi.`);
      })
    );
  }
  $("replacementBackdrop").classList.remove("hidden");
}

async function moveShiftToDate(shiftId, newDate, newStart = null) {
  const shift = shifts.find(s => String(s.id) === String(shiftId));
  if (!shift || !newDate) return;

  const previous = { ...shift };
  const candidate = { ...shift, date: newDate };
  if (newStart) {
    const [startHour, startMinute] = newStart.split(":").map(Number);
    const oldDuration = (() => {
      const [sh, sm] = shift.start.split(":").map(Number);
      let [eh, em] = shift.end.split(":").map(Number);
      let endMinutes = eh * 60 + em;
      if (endMinutes <= sh * 60 + sm) endMinutes += 1440;
      return endMinutes - (sh * 60 + sm);
    })();
    const startMinutes = startHour * 60 + startMinute;
    const endMinutes = startMinutes + oldDuration;
    if (endMinutes > 24 * 60) {
      showToast("Vuoroa ei voi siirtää tämän päivän loppumisen yli.");
      return;
    }
    const formatTime = minutes => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    candidate.start = formatTime(startMinutes);
    candidate.end = formatTime(endMinutes);
  }

  if (candidate.status !== "open" && hasTimeConflict(shifts, candidate)) {
    showToast("Siirto estetty: työntekijällä on jo päällekkäinen vuoro kyseisenä ajankohtana.");
    return;
  }
  if (candidate.date === shift.date && candidate.start === shift.start) return;

  Object.assign(shift, candidate);
  try {
    await persist();
    showToast(newStart ? `Vuoro siirretty: ${formatDateFI(candidate.date)} klo ${candidate.start}.` : "Vuoro siirretty uudelle päivälle.");
  } catch (error) {
    Object.assign(shift, previous);
    refresh();
    console.error("Vuoron siirto ei tallentunut:", error);
    showToast("Vuoron siirto ei tallentunut. Tarkista yhteys ja yritä uudelleen.");
  }
}

function updateStatusCounts() {
  const counts = { active: 0, sick: 0, absent: 0 };
  employees.forEach(e => {
    if (counts[e.status] !== undefined) counts[e.status]++;
  });
  if ($("countAll")) $("countAll").textContent = employees.length;
  if ($("countActive")) $("countActive").textContent = counts.active;
  if ($("countSick")) $("countSick").textContent = counts.sick;
  if ($("countAbsent")) $("countAbsent").textContent = counts.absent;
  document.querySelectorAll("#statusSummary .status-chip").forEach(chip => {
    chip.classList.toggle("active", chip.dataset.filter === employeeFilter);
  });
}

function renderEmployees() {
  updateStatusCounts();
  const query = ($("employeeSearch")?.value || "").trim().toLowerCase();
  const list = employees.filter(e => {
    if (employeeFilter !== "all" && e.status !== employeeFilter) return false;
    if (query && !e.name.toLowerCase().includes(query)) return false;
    return true;
  });

  if (!employees.length) {
    $("employeeList").innerHTML = '<p class="empty-state">Ei työntekijöitä tietokannassa. Lisää ensimmäinen työntekijä yläkulman painikkeesta.</p>';
    return;
  }

  $("employeeList").innerHTML =
    list
      .map(employee => {
        const assigned = shifts.filter(s => s.employeeId === employee.id && s.status !== "open");
        const thisWeek = assigned.filter(s => currentWeekDates().includes(s.date)).length;
        return `<article class="employee-card status-${employee.status}">
      <span class="avatar employee-avatar">${employee.initials}</span>
      <div class="employee-info">
        <strong>${employee.name}</strong>
        <small>${assigned.length} vuoroa yhteensä · ${thisWeek} tällä viikolla</small>
      </div>
      <div style="display:flex; gap:8px; align-items:center;">
        <label class="status-select-wrap">
          <span class="visually-hidden">Tila</span>
          <select class="status-select" data-employee="${employee.id}" aria-label="Työntekijän tila">
            <option value="active" ${employee.status === "active" ? "selected" : ""}>Aktiivinen</option>
            <option value="sick" ${employee.status === "sick" ? "selected" : ""}>Sairas</option>
            <option value="absent" ${employee.status === "absent" ? "selected" : ""}>Poissa</option>
          </select>
        </label>
        <button type="button" class="secondary-btn danger-btn" data-delete-employee="${employee.id}" title="Poista työntekijä" style="padding:6px 10px;">Poista</button>
      </div>
    </article>`;
      })
      .join("") || '<p class="empty-state">Ei työntekijöitä hakuehdoilla.</p>';

  $("employeeList").querySelectorAll(".status-select").forEach(select => {
    select.addEventListener("change", () => {
      setEmployeeStatus(select.dataset.employee, select.value);
    });
  });

  $("employeeList").querySelectorAll("[data-delete-employee]").forEach(btn => {
    btn.addEventListener("click", () => {
      handleDeleteEmployee(btn.dataset.deleteEmployee);
    });
  });
}

function renderOrders() {
  const list = $("ordersList");
  if (!orders.length) {
    list.innerHTML =
      '<p class="empty-state">Ei avoimia tilauksia. Lisää tilaus yläpalkin painikkeella.</p>';
    return;
  }
  list.innerHTML = orders
    .map(
      order => `
    <article class="order-card">
      <div class="order-main">
        <div class="order-type-dot type-${order.type}"></div>
        <div class="order-info">
          <strong>${order.site}</strong>
          <small>${TYPE_LABELS[order.type]} · ${formatDateFI(order.preferredDate)} · ${order.preferredStart}–${order.preferredEnd}</small>
          ${order.note ? `<p class="order-note">${order.note}</p>` : ""}
        </div>
      </div>
      <div class="order-actions">
        <button class="primary-btn order-assign" data-order="${order.id}">Sijoita kalenteriin</button>
        <button class="secondary-btn danger-btn order-delete" data-delete-order="${order.id}">Poista</button>
      </div>
    </article>
  `
    )
    .join("");
  list.querySelectorAll("[data-order]").forEach(btn => {
    btn.addEventListener("click", () => {
      const order = orders.find(o => o.id === btn.dataset.order);
      if (order) openAssignForm(order);
    });
  });
  list.querySelectorAll("[data-delete-order]").forEach(btn => {
    btn.addEventListener("click", () => {
      deleteOrder(btn.dataset.deleteOrder);
    });
  });
}

async function persist() {
  await saveShifts(shifts);
  refresh();
}

// Työntekijämodaalin tapahtumat
$("addEmployeeBtn")?.addEventListener("click", openEmployeeForm);
$("addShiftBtn")?.addEventListener("click", () => openEditShiftForm());
$("closeEmployeeModal")?.addEventListener("click", closeEmployeeForm);
$("cancelEmployeeModal")?.addEventListener("click", closeEmployeeForm);
$("employeeForm")?.addEventListener("submit", handleAddEmployee);
$("employeeBackdrop")?.addEventListener("click", e => {
  if (e.target === $("employeeBackdrop")) closeEmployeeForm();
});

$("orderForm").addEventListener("submit", saveOrder);
$("addOrderBtn").addEventListener("click", openOrderForm);
$("closeOrderModal").addEventListener("click", closeOrderForm);
$("cancelOrderModal").addEventListener("click", closeOrderForm);
$("orderBackdrop").addEventListener("click", e => {
  if (e.target === $("orderBackdrop")) closeOrderForm();
});

$("shiftForm").addEventListener("submit", saveShift);
$("closeModal").addEventListener("click", closeForm);
$("cancelModal").addEventListener("click", closeForm);
$("closeDetail").addEventListener("click", closeDetails);
$("closeDetailBottom").addEventListener("click", closeDetails);
$("editShift").addEventListener("click", () => {
  const shift = shifts.find(s => s.id === selectedShiftId);
  closeDetails();
  openEditShiftForm(shift);
});
$("markAbsent").addEventListener("click", markAbsent);
$("returnToOrder").addEventListener("click", returnShiftToOrder);
$("prevWeek").addEventListener("click", () => {
  if (calendarView === "month") weekStart = new Date(weekStart.getFullYear(), weekStart.getMonth() - 1, 1);
  else weekStart.setDate(weekStart.getDate() - (calendarView === "day" ? 1 : 7));
  refresh();
});
$("nextWeek").addEventListener("click", () => {
  if (calendarView === "month") weekStart = new Date(weekStart.getFullYear(), weekStart.getMonth() + 1, 1);
  else weekStart.setDate(weekStart.getDate() + (calendarView === "day" ? 1 : 7));
  refresh();
});
$("thisWeek").addEventListener("click", () => {
  weekStart = calendarView === "month" ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : (calendarView === "day" ? new Date() : getMonday());
  refresh();
});

document.querySelectorAll("[data-calendar-view]").forEach(button => {
  button.addEventListener("click", () => {
    calendarView = button.dataset.calendarView;
    if (calendarView === "week") weekStart = getMonday(weekStart);
    refresh();
  });
});

$("calendarDate")?.addEventListener("change", event => {
  const iso = parseDateFI(event.target.value);
  if (!iso) return;
  const [year, month, day] = iso.split("-").map(Number);
  const selected = new Date(year, month - 1, day);
  weekStart = calendarView === "week" ? getMonday(selected) : selected;
  refresh();
});

$("calendarEmployeeFilter")?.addEventListener("change", event => {
  calendarEmployeeFilter = event.target.value;
  refresh();
});
$("calendarTypeFilter")?.addEventListener("change", event => {
  calendarTypeFilter = event.target.value;
  refresh();
});
$("calendarSearch")?.addEventListener("input", event => {
  calendarSearch = event.target.value.trim();
  refresh();
});
$("modalBackdrop").addEventListener("click", e => {
  if (e.target === $("modalBackdrop")) closeForm();
});
$("detailBackdrop").addEventListener("click", e => {
  if (e.target === $("detailBackdrop")) closeDetails();
});
$("closeReplacement").addEventListener("click", () => $("replacementBackdrop").classList.add("hidden"));
$("leaveOpen").addEventListener("click", () => $("replacementBackdrop").classList.add("hidden"));
$("replacementBackdrop").addEventListener("click", e => {
  if (e.target === $("replacementBackdrop")) $("replacementBackdrop").classList.add("hidden");
});

$("calendarNav").addEventListener("click", () => showView("calendar"));
$("employeesNav").addEventListener("click", () => showView("employees"));
$("ordersNav").addEventListener("click", () => showView("orders"));
$("employeeSearch")?.addEventListener("input", renderEmployees);

$("statusSummary")?.addEventListener("click", e => {
  const chip = e.target.closest("[data-filter]");
  if (!chip) return;
  employeeFilter = chip.dataset.filter;
  renderEmployees();
});

async function boot() {
  console.info("[Kotova] Starting application data load...");
  const savedStatuses = loadEmployeeStatuses();

  // Load each dataset independently. One failed request must not clear the others.
  const [employeeResult, shiftResult, orderResult] = await Promise.allSettled([
    loadEmployees(),
    loadShifts(),
    loadOrders()
  ]);

  employees = employeeResult.status === "fulfilled"
    ? employeeResult.value.map(employee => ({
        ...employee,
        status: savedStatuses[employee.id] ||
          (employee.active === false ? "absent" : "active")
      }))
    : [];

  shifts = shiftResult.status === "fulfilled" ? shiftResult.value : [];
  orders = orderResult.status === "fulfilled" ? orderResult.value : [];

  const results = [employeeResult, shiftResult, orderResult];
  const labels = ["employees", "shifts", "orders"];
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error(`[Kotova] Failed to load ${labels[index]}:`, result.reason);
    }
  });

  console.info("[Kotova] Data ready:", {
    employees: employees.length,
    shifts: shifts.length,
    orders: orders.length,
    weekStart: toISODate(weekStart)
  });

  showView("calendar");
}

boot().catch(error => {
  console.error("[Kotova] Fatal startup error:", error);
  showView("calendar");
});

async function resizeShiftDuration(shiftId, direction, deltaMinutes) {
  const shift = shifts.find(s => String(s.id) === String(shiftId));
  if (!shift || deltaMinutes === 0) return;

  const previous = { ...shift };
  const timeToMin = t => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const minToTime = m => {
    const clamped = Math.max(0, Math.min(23 * 60 + 45, m));
    return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
  };

  let startMin = timeToMin(shift.start);
  let endMin = timeToMin(shift.end);
  if (endMin <= startMin) endMin += 24 * 60;

  if (direction === "top") {
    startMin += deltaMinutes;
    // Estetään vähimmäiskesto (vähintään 15 min) ja ettei mennä yli loppuajan
    if (endMin - startMin < 15) startMin = endMin - 15;
    shift.start = minToTime(startMin);
  } else if (direction === "bottom") {
    endMin += deltaMinutes;
    if (endMin - startMin < 15) endMin = startMin + 15;
    shift.end = minToTime(endMin % (24 * 60));
  }

  if (shift.status !== "open" && hasTimeConflict(shifts, shift)) {
    Object.assign(shift, previous);
    showToast("Venyttäminen epäonnistui: päällekkäinen vuoro.");
    refresh();
    return;
  }

  try {
    await persist();
    showToast(`Vuoron kesto päivitetty: ${shift.start}–${shift.end}`);
  } catch (error) {
    Object.assign(shift, previous);
    refresh();
    showToast("Tallennus epäonnistui.");
  }
}
["calendarDate", "orderDate", "date"].forEach(id => attachFiDatePicker($(id)));
["start", "end", "orderStart", "orderEnd"].forEach(id => attachFiTimeInput($(id)));
