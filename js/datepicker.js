// Suomenkielinen päivämäärävalitsin ja päivämäärien muotoilu (pp.kk.vvvv).
// Sisäisesti sovellus käyttää ISO-muotoa (vvvv-kk-pp), käyttäjälle näytetään aina pp.kk.vvvv.

const pad = n => String(n).padStart(2, "0");

export const MONTH_NAMES = [
  "Tammikuu", "Helmikuu", "Maaliskuu", "Huhtikuu", "Toukokuu", "Kesäkuu",
  "Heinäkuu", "Elokuu", "Syyskuu", "Lokakuu", "Marraskuu", "Joulukuu"
];
export const WEEKDAY_NAMES = ["Sunnuntai", "Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai"];
const WEEKDAY_SHORT = ["Ma", "Ti", "Ke", "To", "Pe", "La", "Su"];

function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return null;
}

const isoOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Date tai ISO-merkkijono -> "pp.kk.vvvv" */
export function formatDateFI(value) {
  const date = toDate(value);
  if (!date || Number.isNaN(date.getTime())) return value ? String(value) : "";
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/** Date tai ISO-merkkijono -> "Maanantai 30.11.2026" */
export function formatDateLongFI(value) {
  const date = toDate(value);
  if (!date) return formatDateFI(value);
  return `${WEEKDAY_NAMES[date.getDay()]} ${formatDateFI(date)}`;
}

/** "pp.kk.vvvv" (myös p.k.vvvv, pp.kk.vv, pp/kk/vvvv) -> ISO "vvvv-kk-pp" tai null */
export function parseDateFI(text) {
  const value = String(text || "").trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2}|\d{4})$/);
  if (!match) return null;
  let [, d, m, y] = match.map(Number);
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return isoOf(date);
}

function isoWeek(date) {
  const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  return Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
}

let openPicker = null;

function closeOpenPicker() {
  if (openPicker) {
    openPicker.popup.remove();
    openPicker.input.setAttribute("aria-expanded", "false");
    openPicker = null;
  }
}

document.addEventListener("pointerdown", event => {
  if (!openPicker) return;
  if (openPicker.popup.contains(event.target) || openPicker.input.contains(event.target)) return;
  closeOpenPicker();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && openPicker) {
    const input = openPicker.input;
    closeOpenPicker();
    input.focus();
  }
});
window.addEventListener("resize", closeOpenPicker);
window.addEventListener("scroll", event => {
  if (openPicker && !openPicker.popup.contains(event.target)) closeOpenPicker();
}, true);

function commit(input, iso) {
  input.value = formatDateFI(iso);
  input.setCustomValidity("");
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function showPicker(input) {
  closeOpenPicker();
  const selectedISO = parseDateFI(input.value);
  const todayISO = isoOf(new Date());
  let view = toDate(selectedISO || todayISO);
  view = new Date(view.getFullYear(), view.getMonth(), 1);

  const popup = document.createElement("div");
  popup.className = "fi-datepicker";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", "Valitse päivämäärä");

  const render = () => {
    const year = view.getFullYear();
    const month = view.getMonth();
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7; // maanantai ensimmäisenä
    const gridStart = new Date(year, month, 1 - offset);
    const weeks = [];
    for (let w = 0; w < 6; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + d));
      }
      weeks.push(days);
    }
    popup.innerHTML = `
      <div class="fi-dp-head">
        <button type="button" class="fi-dp-nav" data-nav="-1" aria-label="Edellinen kuukausi">‹</button>
        <strong>${MONTH_NAMES[month]} ${year}</strong>
        <button type="button" class="fi-dp-nav" data-nav="1" aria-label="Seuraava kuukausi">›</button>
      </div>
      <table class="fi-dp-grid">
        <thead><tr><th class="fi-dp-week" title="Viikko">Vk</th>${WEEKDAY_SHORT.map(n => `<th>${n}</th>`).join("")}</tr></thead>
        <tbody>${weeks.map(days => `<tr><td class="fi-dp-week">${isoWeek(days[0])}</td>${days.map(day => {
          const iso = isoOf(day);
          const cls = [
            day.getMonth() !== month ? "outside" : "",
            iso === todayISO ? "today" : "",
            iso === selectedISO ? "selected" : ""
          ].join(" ");
          return `<td><button type="button" class="fi-dp-day ${cls}" data-iso="${iso}" aria-label="${formatDateLongFI(day)}">${day.getDate()}</button></td>`;
        }).join("")}</tr>`).join("")}</tbody>
      </table>
      <div class="fi-dp-foot"><button type="button" class="fi-dp-today" data-iso="${todayISO}">Tänään</button></div>`;
  };

  popup.addEventListener("click", event => {
    const nav = event.target.closest("[data-nav]");
    if (nav) {
      view = new Date(view.getFullYear(), view.getMonth() + Number(nav.dataset.nav), 1);
      render();
      return;
    }
    const pick = event.target.closest("[data-iso]");
    if (pick) {
      commit(input, pick.dataset.iso);
      closeOpenPicker();
      input.focus();
    }
  });

  render();
  document.body.appendChild(popup);

  const rect = input.getBoundingClientRect();
  const popupRect = popup.getBoundingClientRect();
  let top = rect.bottom + 6;
  if (top + popupRect.height > window.innerHeight - 8) top = Math.max(8, rect.top - popupRect.height - 6);
  let left = rect.left;
  if (left + popupRect.width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - popupRect.width - 8);
  popup.style.top = `${top}px`;
  popup.style.left = `${left}px`;

  input.setAttribute("aria-expanded", "true");
  openPicker = { input, popup };
}

/** Muuttaa tekstikentän suomalaiseksi päivämääräkentäksi valitsimella. */
export function attachFiDatePicker(input) {
  if (!input || input._fiDatePicker) return;
  input._fiDatePicker = true;
  input.type = "text";
  input.inputMode = "numeric";
  input.autocomplete = "off";
  input.placeholder = input.placeholder || "pp.kk.vvvv";
  input.setAttribute("aria-haspopup", "dialog");
  input.setAttribute("aria-expanded", "false");

  input.addEventListener("click", () => showPicker(input));
  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || (event.altKey && event.key === "ArrowDown")) {
      event.preventDefault();
      showPicker(input);
    }
  });
  input.addEventListener("input", event => {
    if (!event.isTrusted) return;
    input.setCustomValidity(input.value && !parseDateFI(input.value) ? "Anna päivämäärä muodossa pp.kk.vvvv" : "");
  });
  input.addEventListener("blur", () => {
    const iso = parseDateFI(input.value);
    if (iso && formatDateFI(iso) !== input.value) commit(input, iso);
  });
}

/** "9", "930", "9.30", "9:30" -> "09:30" tai null */
export function parseTimeFI(text) {
  const value = String(text || "").trim().replace(/\s/g, "");
  let match = value.match(/^(\d{1,2})(?:[:.](\d{1,2}))?$/);
  if (!match && /^\d{3,4}$/.test(value)) match = [value, value.slice(0, -2), value.slice(-2)];
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2] || 0);
  if (h > 23 || m > 59) return null;
  return `${pad(h)}:${pad(m)}`;
}

let timeListAdded = false;
/** Muuttaa kellonaikakentän 24 tunnin tekstikentäksi (tt:mm) ehdotuslistalla. */
export function attachFiTimeInput(input) {
  if (!input || input._fiTime) return;
  input._fiTime = true;
  if (!timeListAdded) {
    const list = document.createElement("datalist");
    list.id = "fi-time-options";
    for (let minutes = 6 * 60; minutes <= 22 * 60; minutes += 15) {
      const option = document.createElement("option");
      option.value = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
      list.appendChild(option);
    }
    document.body.appendChild(list);
    timeListAdded = true;
  }
  input.type = "text";
  input.inputMode = "numeric";
  input.autocomplete = "off";
  input.placeholder = "tt:mm";
  input.setAttribute("list", "fi-time-options");
  input.addEventListener("input", () => {
    input.setCustomValidity(input.value && !parseTimeFI(input.value) ? "Anna kellonaika muodossa tt:mm" : "");
  });
  input.addEventListener("blur", () => {
    const time = parseTimeFI(input.value);
    if (time && time !== input.value) {
      input.value = time;
      input.setCustomValidity("");
    }
  });
}
