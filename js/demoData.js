// Kuvitteellinen esimerkkidata. Kaikki nimet ja kohteet ovat keksittyjä.
// Vuorot luodaan suhteessa kuluvaan viikkoon, jotta kalenterissa on aina sisältöä.

export const DEMO_DATA_VERSION = 3;

const pad = n => String(n).padStart(2, "0");
const iso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function mondayOf(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDay();
  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
  return result;
}

export const DEMO_EMPLOYEES = [
  { id: "demo-e1", name: "Aino Lehtinen", initials: "AL" },
  { id: "demo-e2", name: "Mikko Salonen", initials: "MS" },
  { id: "demo-e3", name: "Sanna Koskinen", initials: "SK" },
  { id: "demo-e4", name: "Jari Heikkinen", initials: "JH" },
  { id: "demo-e5", name: "Leena Mäkelä", initials: "LM" },
  { id: "demo-e6", name: "Oskari Rantanen", initials: "OR" },
  { id: "demo-e7", name: "Nadia Haddad", initials: "NH" },
  { id: "demo-e8", name: "Elina Nieminen", initials: "EN" }
];

const SITES = {
  home: [
    "Perhe Aaltonen, Pitäjänmäki",
    "Koti Lauttasaari, 3. krs",
    "Rivitalo Konala B4",
    "Kerrostalo Munkkiniemi, A 12",
    "Omakotitalo Kannelmäki",
    "Koti Tapiola, ovikoodi 4521"
  ],
  office: [
    "Toimisto Laituri Oy",
    "Hammaslääkäriasema Hymy",
    "Mainostoimisto Kipinä",
    "Tilitoimisto Saldo"
  ],
  move: [
    "Muuttosiivous Herttoniemi 2h+k",
    "Muuttosiivous Espoo, Leppävaara"
  ]
};

// [päivä maanantaista, työntekijä, alkaa, päättyy, tyyppi, kohteen indeksi]
const WEEK_TEMPLATE = [
  [0, 0, "08:00", "11:00", "home", 0],
  [0, 1, "07:00", "09:30", "office", 0],
  [0, 2, "12:00", "15:00", "home", 1],
  [0, 3, "09:00", "14:00", "move", 0],
  [0, 4, "16:00", "18:00", "office", 1],
  [1, 0, "09:00", "12:00", "home", 2],
  [1, 5, "08:00", "11:00", "home", 3],
  [1, 6, "17:00", "19:30", "office", 2],
  [1, 1, "12:30", "15:30", "home", 4],
  [2, 2, "08:00", "10:30", "home", 5],
  [2, 3, "07:00", "09:00", "office", 3],
  [2, 7, "10:00", "13:00", "home", 0],
  [2, 4, "12:00", "17:00", "move", 1],
  [3, 0, "08:00", "11:00", "home", 1],
  [3, 5, "12:00", "15:00", "home", 2],
  [3, 6, "16:00", "18:30", "office", 0],
  [3, 1, "07:00", "09:30", "office", 0],
  [4, 2, "09:00", "12:00", "home", 3],
  [4, 7, "08:00", "10:30", "home", 4],
  [4, 3, "13:00", "16:00", "home", 5],
  [4, 4, "16:30", "18:30", "office", 1],
  [5, 5, "10:00", "14:00", "move", 0]
];

export function createDemoData(today = new Date()) {
  const monday = mondayOf(today);
  const employees = DEMO_EMPLOYEES.map(employee => ({ ...employee, active: true, status: "active" }));

  const shifts = [];
  for (let week = 0; week < 2; week++) {
    WEEK_TEMPLATE.forEach(([day, employeeIndex, start, end, type, siteIndex], index) => {
      const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + week * 7 + day);
      const list = SITES[type];
      shifts.push({
        id: `demo-s${week}-${index}`,
        employeeId: employees[(employeeIndex + week * 3) % employees.length].id,
        site: list[(siteIndex + week) % list.length],
        date: iso(date),
        start,
        end,
        type,
        status: "scheduled"
      });
    });
  }

  // Yksi valmiiksi avoin vuoro, jotta poikkeustilanteen käsittelyä voi kokeilla heti.
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  shifts.push({
    id: "demo-open-1",
    employeeId: "",
    site: "Koti Kaarela, avain toimistolla",
    date: iso(tomorrow),
    start: "13:00",
    end: "15:30",
    type: "home",
    status: "open"
  });

  const inDays = days => iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
  const orders = [
    { id: "demo-o1", site: "As Oy Koivupiha, porraskäytävät", preferredDate: inDays(2), preferredStart: "08:00", preferredEnd: "10:00", type: "office", note: "Avain huoltoyhtiöltä, 3 rappua" },
    { id: "demo-o2", site: "Perhe Virta, Etelä-Haaga", preferredDate: inDays(3), preferredStart: "12:00", preferredEnd: "15:00", type: "home", note: "Kissa kotona, ei pölynimuria makuuhuoneeseen" },
    { id: "demo-o3", site: "Muuttosiivous Malmi 3h+k", preferredDate: inDays(5), preferredStart: "09:00", preferredEnd: "15:00", type: "move", note: "Luovutus seuraavana aamuna" }
  ];

  return { employees, shifts, orders };
}
