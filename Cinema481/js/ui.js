"use strict";

// Shared controls, navigation and page rendering.

function icon(name) {
  return `<span class="icon icon-${e(name)}" aria-hidden="true">${iconMarks[name] || ""}</span>`;
}
const iconMarks = {
  chart: "▥", log: "≡", lock: "♙", star: "★", split: "⇄", ticket: "", home: "⊞", film: "▤",
  food: "♨", saved: "▣", scan: "⌗", search: "", devices: "♬", calendar: "▦", screen: "▭",
  people: "♟", approval: "☑", help: "?", chevron: "›", left: "‹", clock: "◷", check: "✓",
  warning: "⚠︎", error: "!", monitor: "▣", print: "▤", barcode: "▦", close: "×", plus: "+", minus: "−",
  wheel: "♿︎", companion: "♙", entrance: "⇥", card: "▭", cash: "$", gift: "◇", phone: "◈", briefcase: "□",
  rotate: "↻", message: "▱"
};
function button(label, action, id = "", options = {}) {
  const {kind = "", glyph = "", disabled = false, extra = ""} = options;
  return `<button type="button" class="btn ${kind}" data-do="${action}" data-id="${e(id)}" ${disabled ? "disabled": ""} ${extra}>${glyph ? icon(glyph) : ""}${e(label)}</button>`;
}
function iconButton(label, action, id, glyph, disabled = false) {
  return `<button class="icon-button" type="button" aria-label="${e(label)}" title="${e(label)}" data-do="${action}" data-id="${e(id)}" ${disabled ? "disabled": ""}>${icon(glyph)}</button>`;
}
function choice(label, action, id, selected, glyph = "", extra = "") {
  return `<button type="button" class="choice" data-do="${action}" data-id="${e(id)}" aria-pressed="${Boolean(selected)}" ${extra}>${glyph ? icon(glyph): ""}${e(label)}</button>`;
}
function status(label, kind = "") {
  const glyph = {good: "check", warn: "warning", bad: "error"}[kind] || "clock";
  return `<span class="status ${kind}">${icon(glyph)}${e(label)}</span>`;
}
function notice(message, kind = "", id = "") {
  return `<div class="notice ${kind}" ${id ?`id="${id}"`: ""} ${kind === "bad" ? 'role="alert"': ""}>${e(message)}</div>`;
}
function heading(title, description = "", actions = "") {
  if (/<\/span>Back to /.test(actions)) return `<div class="pagehead has-back"><div class="actions">${actions}</div><div><h1>${e(title)}</h1>${description ?`<p>${e(description)}</p>`: ""}</div></div>`;
  return `<div class="pagehead"><div><h1>${e(title)}</h1>${description ?`<p>${e(description)}</p>`: ""}</div>${actions ?`<div class="actions">${actions}</div>`: ""}</div>`;
}
const previousSaleStep = {
  screening: ["movies", "Back to movies"], seats: ["screening", "Back to screening"],
  food: ["seats", "Back to seats"], payment: ["food", "Back to food"]
};
function saleHeading(title, description) {
  const previous = previousSaleStep[page];
  const canGoBack = previous && !locked() && (page !== "food" || order().kind === "ticket");
  const [target, label] = canGoBack ? previous : ["dashboard", "Back to dashboard"];
  return `<div class="sale-back">${button(label, target === "dashboard" ? "go": "edit-step", target, {glyph: "left"})}</div>`+ heading(title, description);
}
function panel(title, body, action = "", classes = "") {
  return `<section class="panel ${classes}"><div class="panel-top"><h2>${e(title)}</h2>${action}</div>${body}</section>`;
}
function table(headers, rows, limit = false) {
  return `<div class="table-scroll ${limit ? "limit": ""}"><table><thead><tr>${headers.map(h =>`<th scope="col">${e(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells =>`<tr>${cells.map(cell =>`<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function field(label, id, value = "", type = "text", attrs = "") {
  return `<div class="field-group"><label class="field-label" for="${id}">${e(label)}</label><input class="field" id="${id}" type="${type}" value="${e(value)}" ${attrs}></div>`;
}
function select(label, id, options, value, attrs = "") {
  return `<div class="field-group"><label class="field-label" for="${id}">${e(label)}</label><select class="field" id="${id}" ${attrs}>${options.map(([key, text]) =>`<option value="${e(key)}" ${String(value) === String(key) ? "selected": ""}>${e(text)}</option>`).join("")}</select></div>`;
}
function search(label, id, value = "", placeholder = "") {
  return `<div class="searchbox"><label class="sr-only" for="${id}">${e(label)}</label>${icon("search")}<input type="search" id="${id}" value="${e(value)}" placeholder="${e(placeholder || label)}" autocomplete="off"></div>`;
}
function poster(index, cls = "") {
  const film = films[index];
  if (!film) return "";
  if (film.poster) {
    return `<img class="poster ${cls}" src="posters/${encodeURIComponent(film.poster)}" alt="" width="68" height="92">`;
  }
  const label = cls === "stage-title" ? film.posterTitle || film.name : film.mark;
  return `<span class="poster ${cls}" style="--poster-color:${film.posterColor}" aria-hidden="true"><span>${e(label)}</span></span>`;
}
function movieId(index, meta = "", cls = "") {
  const film = films[index];
  return `<div class="movie-id">${poster(index, cls)}<div><strong class="movie-title">${e(film.name)}</strong>${meta ?`<small>${e(meta)}</small>`: ""}</div></div>`;
}
function screenText(screen) {
  return screen ? `${shortDate(screen.date)} · ${timeLabel(screen.time)} · ${halls[screen.hall].name}` : "Screening to be selected";
}
function theatreWording(value) {
  return String(value ?? "").replace(/\b[Aa]uditoriums?\b/g, word =>
    (word[0] === "A" ? "Theatre": "theatre") + (word.endsWith("s") ? "s": ""));
}
function row(label, value) { return `<div class="summary-line"><span>${e(label)}</span><b>${value}</b></div>`; }
function detailsRows(entries) { return entries.map(([label, value]) =>`<div class="kv"><span>${e(label)}</span><span>${value}</span></div>`).join(""); }
function dataValue(value) { return value.trim().toUpperCase(); }

const navGroups = [
  ["Counter", [["dashboard", "Dashboard", "home"], ["movies", "Ticket sales", "ticket"], ["concessions", "Food & drinks", "food"], ["saved", "Saved orders", "saved"]]],
  ["Guest services", [["cases", "Open cases", "message"], ["admissions", "Admissions", "scan"], ["exchanges", "Change tickets", "ticket"], ["bookings", "Seat disputes", "search"], ["devices", "Hearing-assist devices", "devices"]]],
  ["Supervisor", [["messages", "Staff messages", "message"], ["screenings", "Screenings", "screen"], ["analytics", "Demand analytics", "chart"], ["till", "Close till", "cash"], ["audit", "Audit log", "log"], ["schedule", "Staff schedule", "calendar"], ["employees", "Employees", "people"], ["approvals", "Approval queue", "approval"]]]
];
const labels = {dashboard: "Dashboard", movies: "Now showing", screening: "Screening", seats: "Seats", food: "Food & drinks", payment: "Review & pay", issued: "Order complete", concessions: "Food & drinks", saved: "Saved orders", admissions: "Admissions", cases: "Open cases", exchanges: "Change tickets", bookings: "Seat disputes", devices: "Hearing-assist devices", device: "Device details", till: "Close till", messages: "Staff messages", screenings: "Screenings", move: "Move screening", schedule: "Staff schedule", employees: "Employees", access: "Permissions", approvals: "Approval queue", analytics: "Demand analytics", audit: "Audit log", help: "Help & shortcuts"};
const navKeys = {movies: "Alt+M", saved: "Alt+R", admissions: "Alt+V"};
function navPage() {
  if (onSale()) return order()?.kind === "food" ? "concessions" : "movies";
  return ({move: "screenings", device: "devices", access: "employees"})[page] || page;
}
function drawNav() {
  const active = navPage();
  const okGroup = {Counter: true, "Guest services": role !== "Ticket Staff", Supervisor: role === "Supervisor"};
  $("#navigation").innerHTML = navGroups.map(([group, links]) => {const ok = okGroup[group];
    const label = group === "Supervisor" ? "Supervisor": group;
    if (group === "Counter" && !mayManage()) links = [...links, ["messages", "Messages to supervisor", "message"]];
    if (!ok) return `<div class="nav-group"><span class="nav-label">${label} (locked)</span><p class="nav-locked-note">${icon("lock")} ${group === "Supervisor" ? "Supervisors only": "Guest Services and Supervisors only"}</p></div>`;
    return `<div class="nav-group"><span class="nav-label">${label}</span>${links.map(([id, text, glyph]) =>`<button class="nav-link" data-do="nav" data-id="${id}" ${navKeys[id] ?`title="Shortcut ${navKeys[id]}" aria-keyshortcuts="${navKeys[id]}"`: ""} ${active === id ? 'aria-current="page"': ""}>${icon(glyph)}${text}${id === "messages" && mayManage() ? messageBadge(): ""}${navKeys[id] ?`<kbd class="nav-key">${navKeys[id]}</kbd>`: ""}</button>`).join("")}</div>`;}).join("");
  document.body.dataset.role = role;
  $("#account-role").textContent = activeAccount.label;
  $("#help-link").toggleAttribute("aria-current", page === "help");
  if (page === "help") $("#help-link").setAttribute("aria-current", "page");
  $("#location").innerHTML = (onSale() ? `<span class="muted">${order()?.kind === "food" ? "Concessions": "Ticket sales"}</span>${icon("chevron")}`: "")
    + e(page === "dashboard" ? activeAccount.label + " dashboard": page === "messages" && !mayManage() ? "Messages to supervisor" : labels[page]);
  document.body.classList.toggle("manager", mayManage());
}
function openPage(next, focus = true) {
  if (!activeAccount) return;
  if (["admissions", "bookings", "cases", "exchanges", "devices", "device"].includes(next) && role === "Ticket Staff") { notify("Sign in as Guest Services or Supervisor to use this area."); return; }
  if (["screenings", "move", "schedule", "employees", "access", "approvals", "analytics", "audit", "till"].includes(next) && !mayManage()) {
    notify("Sign in as Supervisor to manage this area.");
    return;
  }
  page = next;
  document.body.classList.remove("menu-open");
  $("#menu-button").setAttribute("aria-expanded", "false");
  render();
  if (focus) {
    window.scrollTo(0, 0);
    main.focus({preventScroll: true});
  }
}
function render(keepFocus = false) {
  if (!activeAccount) return;
  const focused = keepFocus ? document.activeElement : null;
  const focusId = focused?.id;
  const focusAction = focused?.dataset.do;
  const focusKey = focused?.dataset.id;
  drawNav();
  main.innerHTML = views[page]();
  if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus({preventScroll: true});
  else if (focusAction) [...main.querySelectorAll("[data-do]")].find(node => node.dataset.do === focusAction && node.dataset.id === focusKey)?.focus({preventScroll: true});
}
function modal(title, body, actions, wide = false, footClass = "") {
  stopCamera();
  delete dialog.dataset.paymentPrompt;
  delete dialog.dataset.scanTarget;
  dialog.className = wide ? "wide": "";
  dialog.innerHTML =`<header class="dialog-head"><h2 id="dialog-title">${e(title)}</h2>${iconButton("Close", "close-dialog", "", "close")}</header><div class="dialog-body">${body}</div><footer class="dialog-foot ${footClass}">${actions}</footer>`;
  if (!dialog.open) dialog.showModal();
}
