// Tallennuskerros. Sovellus kutsuu vain näitä funktioita, joten tallennustavan
// (selaimen localStorage tai Supabase) voi vaihtaa koskematta käyttöliittymään.

import { DATA_MODE } from "./config.js";
import { createDemoData, DEMO_DATA_VERSION } from "./demoData.js";
import {
  fetchEmployees,
  upsertEmployee,
  deleteEmployeeRemote,
  fetchShifts,
  fetchOrders,
  syncShifts,
  syncOrders
} from "./api.js";

const KEYS = {
  version: "kotova-demo-version",
  employees: "kotova-employees",
  shifts: "kotova-shifts",
  orders: "kotova-orders",
  statuses: "kotova-employee-statuses"
};

const useSupabase = DATA_MODE === "supabase";

function readLocal(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("[Kotova] localStorage ei ole käytettävissä:", error);
  }
}

/** Kirjoittaa kuvitteellisen esimerkkidatan selaimeen. */
export function resetDemoData() {
  const { employees, shifts, orders } = createDemoData();
  writeLocal(KEYS.employees, employees);
  writeLocal(KEYS.shifts, shifts);
  writeLocal(KEYS.orders, orders);
  writeLocal(KEYS.statuses, {});
  writeLocal(KEYS.version, DEMO_DATA_VERSION);
}

function ensureDemoData() {
  if (readLocal(KEYS.version, null) !== DEMO_DATA_VERSION) resetDemoData();
}

async function loadRemoteOrLocal(fetchRemote, key) {
  if (useSupabase) {
    try {
      const remote = await fetchRemote();
      writeLocal(key, remote);
      return remote;
    } catch (error) {
      console.error(`[Kotova] Supabase-haku epäonnistui (${key}), käytetään välimuistia:`, error);
    }
  }
  return readLocal(key, []);
}

// --- Lataus ---

export async function loadAll() {
  if (!useSupabase) ensureDemoData();
  const [employees, shifts, orders] = await Promise.all([
    loadRemoteOrLocal(fetchEmployees, KEYS.employees),
    loadRemoteOrLocal(fetchShifts, KEYS.shifts),
    loadRemoteOrLocal(fetchOrders, KEYS.orders)
  ]);

  // Supabasen taulussa ei ole tilakenttää, joten tila (sairas/poissa) säilytetään selaimessa.
  const statuses = readLocal(KEYS.statuses, {});
  return {
    employees: employees.map(employee => ({
      ...employee,
      status: statuses[employee.id] || employee.status || (employee.active === false ? "absent" : "active")
    })),
    shifts,
    orders
  };
}

// --- Tallennus ---

export async function saveEmployees(employees, { added = null, removedId = null } = {}) {
  writeLocal(KEYS.employees, employees);
  writeLocal(KEYS.statuses, Object.fromEntries(employees.map(e => [e.id, e.status])));
  if (!useSupabase) return;
  if (added) await upsertEmployee(added);
  if (removedId) await deleteEmployeeRemote(removedId);
}

export async function saveShifts(shifts) {
  writeLocal(KEYS.shifts, shifts);
  if (useSupabase) await syncShifts(shifts);
}

export async function saveOrders(orders) {
  writeLocal(KEYS.orders, orders);
  if (useSupabase) await syncOrders(orders);
}
