
export const SUPABASE_URL = "https://psmaqapcyikffwumywcp.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_2SWwWw-50N2r_PHJtYsuFA_nHeBwRPg";

// Tämä vienti puuttui ja aiheutti import-virheen.
export const isSupabaseEnabled = () =>
  Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// Yleinen Supabase REST API -pyyntö
async function request(path, options = {}) {
  const { prefer, headers: customHeaders, ...fetchOptions } = options;

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...fetchOptions,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
      ...(customHeaders || {})
    }
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("Supabase API virhe:", res.status, errorText);
    throw new Error(`Supabase ${res.status}: ${errorText}`);
  }

  if (res.status === 204) return null;

  const body = await res.text();
  if (!body) return null;

  return JSON.parse(body);
}

// --- TYÖNTEKIJÄT ---

export async function fetchEmployees() {
  const rows = await request("employees?select=*&order=name.asc");
  return (rows || []).map(rowToEmployee);
}

export async function upsertEmployee(employee) {
  const rows = await request("employees?on_conflict=id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=representation",
    body: JSON.stringify(employeeToRow(employee))
  });

  return rows?.[0] ? rowToEmployee(rows[0]) : employee;
}

export async function deleteEmployeeRemote(id) {
  await request(`employees?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    prefer: "return=minimal"
  });
}

function rowToEmployee(row) {
  return {
    id: row.id,
    name: row.name,
    initials: row.initials || row.name?.slice(0, 1).toUpperCase() || "?",
    active: row.active ?? true
  };
}

function employeeToRow(employee) {
  return {
    id: employee.id,
    name: employee.name,
    initials: employee.initials,
    active: employee.active ?? true
  };
}

// --- VUOROT ---

export async function fetchShifts() {
  const rows = await request(
    "shifts?select=*&order=date.asc,start_time.asc"
  );
  return (rows || []).map(rowToShift);
}

export async function upsertShift(shift) {
  const rows = await request("shifts?on_conflict=id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=representation",
    body: JSON.stringify(shiftToRow(shift))
  });

  return rows?.[0] ? rowToShift(rows[0]) : shift;
}

export async function deleteShift(id) {
  await request(`shifts?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    prefer: "return=minimal"
  });
}

export async function replaceAllShifts(shifts) {
  // Upsert current records first; do not delete/recreate every row on each save.
  const existing = await request("shifts?select=id");
  const nextIds = new Set(shifts.map(shift => String(shift.id)));
  const removed = (existing || []).filter(row => !nextIds.has(String(row.id)));

  if (shifts.length) {
    await request("shifts?on_conflict=id", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: JSON.stringify(shifts.map(shiftToRow))
    });
  }

  // Delete only records explicitly removed from the in-memory collection.
  for (const row of removed) {
    await deleteShift(row.id);
  }
}

function rowToShift(row) {
  return {
    id: row.id,
    employeeId: row.employee_id || "",
    site: row.site,
    date: row.date,
    start: row.start_time?.slice?.(0, 5) || row.start_time,
    end: row.end_time?.slice?.(0, 5) || row.end_time,
    type: row.type,
    status: row.status || "scheduled"
  };
}

function shiftToRow(shift) {
  return {
    id: shift.id,
    employee_id: shift.employeeId || null,
    site: shift.site,
    date: shift.date,
    start_time:
      shift.start.length === 5 ? `${shift.start}:00` : shift.start,
    end_time:
      shift.end.length === 5 ? `${shift.end}:00` : shift.end,
    type: shift.type,
    status: shift.status || "scheduled"
  };
}

// --- TILAUKSET ---

export async function fetchOrders() {
  const rows = await request(
    "orders?select=*&order=preferred_date.asc"
  );
  return (rows || []).map(rowToOrder);
}

export async function upsertOrder(order) {
  const rows = await request("orders?on_conflict=id", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=representation",
    body: JSON.stringify(orderToRow(order))
  });

  return rows?.[0] ? rowToOrder(rows[0]) : order;
}

export async function deleteOrderRemote(id) {
  await request(`orders?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    prefer: "return=minimal"
  });
}

export async function replaceAllOrders(orders) {
  // Upsert current records and remove only IDs no longer present.
  const existing = await request("orders?select=id");
  const nextIds = new Set(orders.map(order => String(order.id)));
  const removed = (existing || []).filter(row => !nextIds.has(String(row.id)));

  if (orders.length) {
    await request("orders?on_conflict=id", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: JSON.stringify(orders.map(orderToRow))
    });
  }

  for (const row of removed) {
    await deleteOrderRemote(row.id);
  }
}

function rowToOrder(row) {
  return {
    id: row.id,
    site: row.site,
    preferredDate: row.preferred_date,
    preferredStart:
      row.preferred_start?.slice?.(0, 5) || row.preferred_start,
    preferredEnd:
      row.preferred_end?.slice?.(0, 5) || row.preferred_end,
    type: row.type,
    note: row.note || ""
  };
}

function orderToRow(order) {
  return {
    id: order.id,
    site: order.site,
    preferred_date: order.preferredDate,
    preferred_start:
      order.preferredStart.length === 5
        ? `${order.preferredStart}:00`
        : order.preferredStart,
    preferred_end:
      order.preferredEnd.length === 5
        ? `${order.preferredEnd}:00`
        : order.preferredEnd,
    type: order.type,
    note: order.note || ""
  };
}
