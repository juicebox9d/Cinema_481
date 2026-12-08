"use strict";

// Demo data, order totals and browser storage.

const $ = (selector, root = document) => root.querySelector(selector);
const main = $("#main");
const dialog = $("#dialog");
const today = "2026-12-04";
const cinema = "Cinema · Calgary";
const storageKey = "cinema-box-office-v2";
const trainingPin = "1234";
const staffMessagePrefix = storageKey + ":staff-message:";
const staffMessages = new Map();
const films = [
  {
    name: "The Hunger Games: Sunrise on the Reaping", poster: "sunrise-on-the-reaping.webp",
    posterTitle: "Sunrise on the Reaping", time: 158, rating: "PG-13", mark: "HG", posterColor: "#c1823e"
  },
  {
    name: "Dune: Part Three", poster: "dune-part-three.webp",
    time: 150, rating: "PG-13", mark: "D3", posterColor: "#e4ad5b"
  },
  {
    name: "Inside Out 2", poster: "inside-out-2.webp",
    time: 96, rating: "PG", mark: "IO", posterColor: "#a666d1"
  },
  {
    name: "The Batman", poster: "the-batman.webp",
    time: 176, rating: "PG-13", mark: "TB", posterColor: "#c84d55"
  },
  {
    name: "Oppenheimer", poster: "oppenheimer.webp",
    time: 180, rating: "R", mark: "OP", posterColor: "#df6b30"
  },
  {
    name: "The Dark Knight", poster: "the-dark-knight.webp",
    time: 152, rating: "PG-13", mark: "DK", posterColor: "#4e83b2"
  },
  {
    name: "The Odyssey", poster: "the-odyssey.webp",
    time: 125, rating: "PG", mark: "OD", posterColor: "#4ba39d"
  },
  {
    name: "Dune: Part Two", poster: "dune-part-two.webp",
    time: 166, rating: "PG-13", mark: "D2", posterColor: "#bb6d39"
  },
  { name: "Spider-Man", time: 121, rating: "PG", mark: "SM", posterColor: "#c25a77" }
];
function theatre(number, banks, {access = true, fault = ""} = {}) {
  const rows = banks.map(([left, right], index) => {
    const name = "ABCDEFGHI"[index];
    return {name, left, right, seats: Array.from({length: left + right}, (_, seat) => name + (seat + 1))};
  });
  const seats = rows.flatMap(row => row.seats);
  return {name: "Theatre " + number, rows, seats, capacity: seats.length, access, fault};
}
// Each pair is the number of seats to the left and right of the centre aisle.
const halls = {
  1: theatre(1, [[6, 6], [6, 6], [6, 6], [6, 7], [6, 7], [6, 6], [6, 6], [6, 6]]),
  2: theatre(2, [[6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6]], {fault: "Projector out of service"}),
  3: theatre(3, [[6, 6], [7, 7], [7, 7], [7, 7], [7, 7], [7, 7], [7, 7], [6, 6], [6, 6]]),
  4: theatre(4, [[6, 6], [6, 7], [6, 7], [6, 7], [6, 7], [6, 7], [6, 7], [6, 6]]),
  5: theatre(5, [[4, 5], [4, 5], [4, 5], [4, 5], [4, 4]], {access: false}),
  6: theatre(6, [[6, 6], [6, 6], [6, 6], [7, 7], [7, 7], [7, 7], [7, 7], [6, 6]]),
  7: theatre(7, [[6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 7]]),
  8: theatre(8, [[6, 7], [6, 7], [6, 7], [6, 6], [6, 6], [7, 7], [7, 7], [6, 6]])
};
const seatingSections = [
  {label: "Standard seating", rows: "ABC"},
  {label: "Gold seating", rows: "DE"},
  {label: "Platinum seating", rows: "FG"},
  {label: "Rear seating and accessible spaces", rows: "HI"}
];
const prices = { Standard: 1800, Gold: 2400, Platinum: 3000 };
const foodMenu = [
  ["Medium popcorn", 800, "Popcorn"], ["Medium fountain drink", 500, "Drinks"],
  ["Movie combo", 1200, "Combos"], ["Loaded nachos", 850, "Snacks"],
  ["Candy box", 425, "Snacks"], ["Soft pretzel", 550, "Snacks"],
  ["Gold combo", 2200, "Combos"], ["Platinum combo", 2800, "Combos"],
  ["Family combo", 3400, "Combos"], ["Date night combo", 2600, "Combos"]
];
const employees = [
  ["Abdul Khan", "Ticket Staff"], ["Baljot Singh", "Ticket Staff"], ["Aberaham Tesfaye", "Guest Services"],
  ["Qasim Ahmed", "Guest Services"], ["Janet Campbell", "Supervisor"]
];
const permissions = ["Sell tickets", "Manage orders", "Verify admissions", "Compare bookings", "Manage devices", "Move screenings", "Manage staff", "Review requests"];
const turnoverMinutes = 30;
const maxSeatsPerOrder = 12;
const nearFullThreshold = 0.85;
const filmDemand = [.93, .88, .60, .53, .45, .58, .78, .55, .4];
const defaultOccupied = "A1 A2 A8 B4 B5 B9 B10 C2 C3 C11 D7 D8 E3 E4 E9 F4 F5 G4 G5 G9 H7 H8".split(" ");
const methodNames = { card: "Card", cash: "Cash", gift: "Gift card", split: "Split payment" };
const e = value => String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[character]);
const dollars = cents => (cents / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD", currencyDisplay: "narrowSymbol" });
const dateObject = date => new Date(date + "T12:00:00");
const fullDate = date => dateObject(date).toLocaleDateString("en-CA", {weekday: "long", month: "long", day: "numeric", year: "numeric"});
const shortDate = date => dateObject(date).toLocaleDateString("en-CA", {month: "short", day: "numeric", year: "numeric"});
const stepDate = (date, days) => {
  const value = dateObject(date);
  value.setDate(value.getDate() + days);
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, "0"), String(value.getDate()).padStart(2, "0")].join("-");
};
function timeLabel(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}
function timeMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return 60 * hours + minutes;
}
function createOrder(kind, id) {
  return {id, kind, film: null, screen: null, seats: [], cart: {}, hearing: false, delivery: "pickup", linked: "", payments: [], uncertain: null, issued: "", method: "card"};
}
function seed() {
  const screens = [];
  function add(id, film, date, time, hall, format = "Standard", booked = 21) {
    screens.push({id, film, date, time, hall, format, seedSold: sampleSales(film, date, time, hall, booked)});
  }
  const schedule = [
    [[1, "16:00"], [1, "19:30"], [4, "22:15"]],
    [[3, "15:15"], [3, "19:00", "IMAX"], [3, "22:15", "IMAX"]],
    [[6, "15:30", "3D"], [6, "18:00"], [6, "20:30"]],
    [[7, "16:15"], [7, "19:45"], [6, "22:45"]],
    [[8, "14:30"], [8, "18:15"], [8, "22:00"]],
    [[1, "22:45"]], [[2, "19:30"]], [[5, "19:30"]]
  ];
  for (let day = 0; day < 3; day++) {
    schedule.forEach((times, film) => times.forEach(([hall, time, format], i) => {
      if (film === 6 && day > 0) hall = 4;
      add(`${film}-${day}-${i}`, film, stepDate(today, day), time, hall, format, film === 6 ? 32: 21);
    }));
  }
  add("spider-first", 8, "2026-09-01", "19:30", 6);
  add("spider-second", 8, "2026-09-02", "19:30", 6);
  const bookings = {
    T1042: {screen: "0-0-1", seats: ["H2"], admitted: [], paid: 1800},
    "BK-301": {screen: "spider-first", seats: ["H2"], admitted: [], paid: 1800},
    "BK-302": {screen: "spider-second", seats: ["H2"], admitted: [], paid: 1800},
    BK101: {screen: "7-0-0", seats: ["C4", "C5"], admitted: [], paid: 3600},
    T1043: {screen: "6-0-0", seats: ["C4", "C5"], admitted: [], paid: 3600},
    T1044: {screen: "0-0-1", seats: ["A5"], admitted: ["A5"], paid: 1800},
    T1045: {screen: "4-0-1", seats: ["F7", "F8"], admitted: [], paid: 6000},
    T1046: {screen: "2-0-1", seats: ["C5", "C6"], admitted: [], paid: 3600}
  };
  const pause = {...createOrder("ticket", "D-203"), film: 0, screen: "0-0-1", seats: ["F7", "F8"], stage: "seats", savedTotal: 3600, note: "Couple at counter 2, wants aisle seats", pausedAt: Date.now() - 1500000};
  return {
    screens, bookings, serial: 1046, draftSerial: 203, saved: [pause], active: null, foodOrders: {F1041: {items: {0: 1, 1: 2}, total: 1800, linked: "T1045", delivery: "Deliver to seats F7, F8"}, F1042: {items: {2: 1}, total: 1200, linked: "T1042", delivery: "Counter pickup"}}, audit: [{t: Date.now() - 5400000, who: "Supervisor", text: "Projector fault noted for Theatre 2"}, {t: Date.now() - 3600000, who: "Guest Services", text: "Hearing-assist device HA-03 passed its listening test"}, {t: Date.now() - 1800000, who: "Ticket Staff", text: "Order T1042 issued, $18.00"}], gift: {DEMO20: 2000, DEMO50: 5000},
    devices: {
      "HA-01": {battery: 0, test: "Not checked", state: "Needs charging", support: ""},
      "HA-02": {battery: 92, test: "Not checked", state: "Available", support: ""},
      "HA-03": {battery: 75, test: "Passed", state: "Available", support: ""},
      "HA-04": {battery: 61, test: "Passed", state: "Issued", support: "", loan: {ref: "T1042", at: Date.now() - 1200000}}
    },
    requests: [{kind: "Screening", title: "Theatre 2 equipment fault", detail: "The Odyssey begins at 7:30 PM. Move the screening to an available theatre.", screen: "6-0-0", status: "Pending", notes: ""}],
    shifts: {}, access: {}, comparisons: {}, cases: sampleCases(), caseSerial: 103
  };
}
let db, storageUnavailable = false;
function loadWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    db = saved?.screens?.length && saved.bookings && saved.devices ? saved : seed();
  } catch { db = seed(); }
  db.foodOrders ??= {};
  db.audit ??= [];
  db.gift ??= {DEMO20: 2000, DEMO50: 5000};
  if (!db.cases) {
    db.cases = sampleCases().filter(item => !item.ref || db.bookings[item.ref]);
    if (db.cases.some(item => item.device === "HA-04") && !db.devices["HA-04"]) {
      db.devices["HA-04"] = {battery: 61, test: "Passed", state: "Issued", support: "", loan: {ref: "T1042", at: Date.now()}};
    }
  }
  db.caseSerial ??= 103;
  if (db.active?.issued && !db.lastIssued) {
    const ref = db.active.issued;
    db.lastIssued = {...structuredClone(db.active), issuedAt: db.bookings[ref]?.bookedAt ?? db.foodOrders[ref]?.createdAt ?? Date.now()};
  }
}

let page = "dashboard", role = "", flashTimer;
let featuredMovie = 1, programmeMovie = 1, browseGrid = false;
let movieQuery = "", moviePage = 0, showDay = today, currentSeat = "", seatFilter = "", foodCategory = "All";
let pendingEdit = "", paymentError = "";
let admission = {ref: "", screen: "0-0-1", result: null, error: "", unreadable: false};
let comparison = {first: "BK-301", second: "BK-302", screen: "spider-first", show: false, error: ""};
let chosenDevice = "HA-01", chosenMove = "6-0-0", moveFilter = false, chosenHall = "", chosenTime = "", chosenEmployee = 0, calendarOffset = 0, scheduleQuery = "", helpQuery = "";
const order = () => db.active;
const screenBy = id => db.screens.find(item => item.id === id);
const activeScreen = () => screenBy(order()?.screen);
const paidTotal = (sale = order()) => sale?.payments.reduce((sum, leg) => sum + leg.amount, 0) || 0;
const cartTotal = cart => Object.entries(cart || {}).reduce((sum, [index, qty]) => sum + foodMenu[index][1] * qty, 0);
const countItems = cart => Object.values(cart || {}).reduce((sum, qty) => sum + qty, 0);
const seatTotal = (seats = order()?.seats || []) => seats.reduce((sum, id) => sum + seatInfo(id).price, 0);
const promoCents = (sale = order()) => { if (!sale?.promo) return 0; const sub = (sale.kind === "ticket" ? seatTotal(sale.seats): 0) + cartTotal(sale.cart); return sale.promo === "STAR10" ? Math.round(sub * .1): Math.min(500, sub); };
const total = (sale = order()) => sale ? Math.max(0, (sale.kind === "ticket" ? seatTotal(sale.seats): 0) + cartTotal(sale.cart) - promoCents(sale)) : 0;
let printedRef = "", demandDate = today, schedulingDate = today, auditQuery = "", sessionLocked = false;
const remaining = () => total() - paidTotal();
const locked = () => Boolean(paidTotal() || order()?.uncertain || order()?.issued);
const canPauseOrder = sale => Boolean(sale && !sale.issued && (sale.film != null || sale.screen || sale.linked || countItems(sale.cart)));
const mayManage = () => role === "Supervisor";
const mayHandOffFood = () => role === "Ticket Staff";
const onSale = () => ["movies", "screening", "seats", "food", "payment", "issued"].includes(page);
function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(db));
  } catch {
    if (!storageUnavailable) notify("Browser storage is unavailable. Changes will last until this page closes.");
    storageUnavailable = true;
  }
}
function notify(message) {
  clearTimeout(flashTimer);
  $("#live").textContent = message;
  flashTimer = setTimeout(() => { $("#live").textContent = ""; }, 4800);
}
function readStaffMessageRecord(raw) {
  try {
    const item = JSON.parse(raw);
    if (item && typeof item.id === "string" && typeof item.text === "string" && Number.isFinite(item.sentAt)) {
      return item;
    }
  } catch { /* Ignore an unreadable training record. */ }
  return null;
}
function loadStaffMessages() {
  try {
    const savedMessages = new Map();
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(staffMessagePrefix)) continue;
      const message = readStaffMessageRecord(localStorage.getItem(key));
      if (message) savedMessages.set(message.id, message);
    }
    staffMessages.clear();
    for (const [id, message] of savedMessages) staffMessages.set(id, message);
  } catch { /* A send attempt shows a storage error if this browser blocks it. */ }
}
function storeStaffMessage(message) {
  try {
    localStorage.setItem(staffMessagePrefix + message.id, JSON.stringify(message));
  } catch { return false; }
  staffMessages.set(message.id, message);
  return true;
}
function clearStaffMessages() {
  try {
    for (const id of staffMessages.keys()) localStorage.removeItem(staffMessagePrefix + id);
  } catch { /* The training session can still reset its displayed state. */ }
  staffMessages.clear();
}
function sampleSales(film, date, time, hall, fallback = 21) {
  if (date < today) return fallback;
  const hour = Number(time.slice(0, 2));
  const factor = hour >= 22 ? .57: hour >= 18 ? 1: .75;
  return Math.round(halls[hall].capacity * filmDemand[film] * factor * (date === today ? 1: .90));
}
function screenSeats(show) {
  return halls[show?.hall]?.seats || [];
}
function seededOccupied(show) {
  if (!show) return [];
  if (show.seedSeats) return show.seedSeats;
  const theatre = halls[show.hall], seats = screenSeats(show);
  const limit = show.seedSold ?? show.booked ?? 21;
  const protectedSeats = new Set(["A5", "C4", "C5", "C6", "D10", "E10", "F7", "F8", "H1", "H2", "H11", "H12"]);
  // Reserve the original demo seats first so saved orders keep their availability.
  const legacyRows = theatre.access ? "ABCDEFGH": "ABCD", legacyColumns = theatre.access ? 12: 9;
  const legacySeats = [...legacyRows].flatMap(row => Array.from({length: legacyColumns}, (_, i) => row + (i + 1)));
  const ordered = new Set([...defaultOccupied, ...legacySeats.filter((_, i) => i % 2 === 0), ...legacySeats, ...seats]);
  const available = new Set(seats);
  return [...ordered].filter(id => available.has(id) && !protectedSeats.has(id)).slice(0, limit);
}
function logEvent(text) {
  db.audit.unshift({t: Date.now(), who: role, text});
  db.audit.length = Math.min(db.audit.length, 200);
  persist();
}
