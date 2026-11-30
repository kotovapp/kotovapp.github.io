
import {
  isSupabaseEnabled,
  fetchEmployees,
  upsertEmployee,
  deleteEmployeeRemote,
  fetchShifts,
  fetchOrders,
  replaceAllShifts,
  replaceAllOrders
} from "./api.js";

const EMPLOYEES_KEY = "cleanops-employees-v1";
const SHIFTS_KEY = "cleanops-demo-shifts-v2";
const EMPLOYEE_STATUS_KEY = "cleanops-demo-employee-status-v1";
const ORDERS_KEY = "cleanops-demo-orders-v1";

// --- TYÖNTEKIJÄT ---

export async function loadEmployees() {
  if (isSupabaseEnabled()) {
    try {
      const remote = await fetchEmployees();
      localStorage.setItem(EMPLOYEES_KEY, JSON.stringify(remote));
      return remote;
    } catch (error) {
      console.error("[Kotova] Supabase employees load failed; using local cache:", error);
    }
  }

  try {
    const saved = localStorage.getItem(EMPLOYEES_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

export async function saveNewEmployee(employee, allEmployees) {
  localStorage.setItem(EMPLOYEES_KEY, JSON.stringify(allEmployees));

  if (isSupabaseEnabled()) {
    await upsertEmployee(employee);
  }
}

export async function removeEmployee(employeeId, allEmployees) {
  localStorage.setItem(EMPLOYEES_KEY, JSON.stringify(allEmployees));

  if (isSupabaseEnabled()) {
    await deleteEmployeeRemote(employeeId);
  }
}

// --- VUOROT ---

export async function loadShifts() {
  if (isSupabaseEnabled()) {
    try {
      const remote = await fetchShifts();
      localStorage.setItem(SHIFTS_KEY, JSON.stringify(remote));
      return remote;
    } catch (error) {
      console.error("[Kotova] Supabase shifts load failed; using local cache:", error);
    }
  }

  try {
    const saved = localStorage.getItem(SHIFTS_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

export async function saveShifts(shifts) {
  localStorage.setItem(SHIFTS_KEY, JSON.stringify(shifts));

  if (isSupabaseEnabled()) {
    try {
      await replaceAllShifts(shifts);
    } catch (error) {
      console.error("Vuorojen tallennus Supabaseen epäonnistui:", error);
      throw error;
    }
  }
}

// --- TILAUKSET ---

export async function loadOrders() {
  if (isSupabaseEnabled()) {
    try {
      const remote = await fetchOrders();
      localStorage.setItem(ORDERS_KEY, JSON.stringify(remote));
      return remote;
    } catch (error) {
      console.error("[Kotova] Supabase orders load failed; using local cache:", error);
    }
  }

  try {
    const saved = localStorage.getItem(ORDERS_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

export async function saveOrders(orders) {
  localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));

  if (isSupabaseEnabled()) {
    try {
      await replaceAllOrders(orders);
    } catch (error) {
      console.error("Tilausten tallennus Supabaseen epäonnistui:", error);
      throw error;
    }
  }
}

// --- TYÖNTEKIJÖIDEN TILAT ---

export function loadEmployeeStatuses() {
  try {
    const saved = localStorage.getItem(EMPLOYEE_STATUS_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
}

export function saveEmployeeStatuses(statusMap) {
  localStorage.setItem(
    EMPLOYEE_STATUS_KEY,
    JSON.stringify(statusMap)
  );
}
