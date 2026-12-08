"use strict";

// Concessions handoff, analytics and manager workflows.

function deliveryDetails(item) {
  const booking = liveBooking(item.linked);
  const show = booking && screenBy(booking.screen);
  const inSeat = item.delivery.startsWith("Deliver to seat");
  const items = Object.entries(item.items).map(([i, q]) => q + " × " + foodMenu[i][0]).join(", ");
  const route = inSeat ? item.delivery: "Collect at concessions";
  return {inSeat, items, route, location: show ? films[show.film].name + " · " + screenText(show): "Standalone food order"};
}
function deliveriesPanel() {
  const orders = Object.entries(db.foodOrders).reverse();
  const waiting = orders.filter(([, item]) => !item.done);
  const recent = orders.filter(([, item]) => item.done).slice(0, 5);
  const list = entries => entries.map(([ref, item]) => {
    const {inSeat, items, route, location} = deliveryDetails(item);
    return `<div class="delivery">
      <span class="tag ${inSeat ? "seat": "pickup"}">${inSeat ? "Deliver to seat": "Counter pickup"}</span>
      <div><strong>${e(ref)} · ${e(items)}</strong><small>${e(route)} · ${e(location)}</small></div>
      ${item.done ? status(inSeat ? "Delivered": "Collected", "good"): button(inSeat ? "Delivered": "Collected", "deliver", ref, {kind: "light slim", glyph: "check", extra:`aria-label="${inSeat ? "Mark delivered": "Mark collected"} ${ref}"`})}</div>`;
  }).join("");
  return `<section class="panel deliveries" aria-labelledby="food-delivery-heading">
    <div class="panel-top"><h2 id="food-delivery-heading">Food deliveries</h2><span class="muted small">${waiting.length} waiting</span></div>
    <div class="delivery-list">${waiting.length ? list(waiting): '<p class="small muted">No deliveries or counter pickups waiting.</p>'}</div>
    ${recent.length ?`<details><summary>Recently completed</summary>${list(recent)}</details>`: ""}</section>`;
}
function handOffFood(ref) {
  if (!mayHandOffFood()) return;
  const item = db.foodOrders[ref];
  if (!item || item.done) return;
  item.done = true;
  item.completedAt = Date.now();
  item.completedBy = role;
  const verb = deliveryDetails(item).inSeat ? "delivered": "collected";
  logEvent("Food order " + ref + " " + verb);
  render(true);
  notify("Order " + ref + " marked as " + verb + ".");
}
function demand(show) {
  const capacity = halls[show.hall].capacity;
  const booked = takenSeats(show.id).size;
  const tracked = Object.values(db.bookings).filter(b => !b.exchangedTo && b.screen === show.id && b.bookedAt > Date.now() - 3600000)
    .reduce((sum, b) => sum + b.seats.length, 0);
  const sampleRate = Math.round(seededOccupied(show).length * filmDemand[show.film] * .18);
  return {capacity, booked, share: booked / capacity, pace: sampleRate + tracked};
}
function dayShows() {
  return db.screens.filter(show => show.date === demandDate && !halls[show.hall].fault);
}
function filmDemandRows(shows) {
  return films.map((film, index) => {
    const entries = shows.filter(show => show.film === index).map(show => ({show, ...demand(show)}));
    if (!entries.length) return null;
    const peak = entries.reduce((best, x) => x.share > best.share ? x: best);
    return {index, film, peak, entries};
  }).filter(Boolean).sort((a, b) => b.peak.share - a.peak.share || b.peak.pace - a.peak.pace);
}
const stat = (value, label) =>`<div class="panel stat"><strong>${value}</strong><span class="muted">${e(label)}</span></div>`;
const ratioText = share => Math.round(share * 100) + "%";
function fillBar(share) {
  return `<span class="bar" aria-hidden="true"><i class="${share >= nearFullThreshold ? "hot": ""}" style="width:${Math.round(share * 100)}%"></i></span> ${ratioText(share)}`;
}
function analyticsView() {
  const shows = dayShows().sort((a, b) => a.time.localeCompare(b.time));
  const rows = shows.map(show => ({show, ...demand(show)}));
  const capacity = rows.reduce((sum, x) => sum + x.capacity, 0);
  const booked = rows.reduce((sum, x) => sum + x.booked, 0);
  const byFilm = filmDemandRows(shows);
  return heading("Demand analytics", "Training sales plus orders recorded in this demo.")
    +`<div class="ops-toolbar">${select("Screening date", "analytics-date", [0, 1, 2].map(day => {const date = stepDate(today, day); return [date, shortDate(date)]}), demandDate)}</div>
    <div class="stats">${stat(booked + "/" + capacity, "Seats booked")}${stat(capacity ? ratioText(booked / capacity): "—", "Overall occupancy")}${stat(rows.filter(x => x.share >= nearFullThreshold).length, "At least 85% full")}</div>
    <div class="split equal"><div>${panel("Demand by film", table(["Film", "Peak show", "Sales / hour"], byFilm.map(item => [
      e(item.film.name), fillBar(item.peak.share), String(item.peak.pace)
    ]), true), "", "flush")}</div><div>${panel("By screening", table(["Film & time", "Theatre", "Booked", "Left"], rows.map(({show, booked, capacity}) => [
      "<strong>" + e(films[show.film].name) + "</strong><br><span class='small muted'>" + timeLabel(show.time) + "</span>", String(show.hall), booked + "/" + capacity, String(capacity - booked)
    ]), true), "", "flush")}</div></div>
    <p class="small muted ops-footnote">Sales per hour combine seeded training activity and bookings made in the last hour of this session. Out-of-service theatres are excluded.</p>`;
}
function auditRows() {
  const query = theatreWording(auditQuery.trim()).toLowerCase();
  const items = db.audit.filter(item => [item.who, theatreWording(item.text)].join(" ").toLowerCase().includes(query));
  return items.length ? table(["When", "Role", "Action"], items.map(item => [
    e(new Intl.DateTimeFormat("en-CA", {month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Edmonton"}).format(item.t)), e(item.who), e(theatreWording(item.text))
  ]), true): '<p class="empty">No matching activity.</p>';
}
function auditView() {
  return heading("Audit log", "Latest activity first. Up to 200 events are kept in this browser.", button("Back to dashboard", "go", "dashboard", {glyph: "left"}))
    + panel("Activity",`<div class="ops-toolbar">${search("Filter by role, reference or action", "audit-search", auditQuery)}</div><div id="audit-rows">${auditRows()}</div>`, "", "flush");
}

function showInterval(show) {
  const start = Date.parse(show.date + "T00:00:00Z") / 60000 + timeMinutes(show.time);
  return [start, start + films[show.film].time + turnoverMinutes];
}
function conflictAt(show, hall) {
  const [start, end] = showInterval(show);
  return db.screens.find(item => {
    if (item.id === show.id || item.hall !== Number(hall)) return false;
    const [otherStart, otherEnd] = showInterval(item);
    return start < otherEnd && otherStart < end;
  });
}
function moveCheck(show, hallId) {
  const hall = halls[hallId], previous = halls[show.hall];
  if (!hall) return ["Choose a replacement theatre.", "warn"];
  if (Number(hallId) === show.hall) return [hall.fault || "Current theatre. Choose a different theatre.", hall.fault ? "bad": "warn"];
  if (hall.fault) return [hall.fault, "bad"];
  const clash = conflictAt(show, hallId);
  if (clash) return [`Occupied by ${films[clash.film].name} at ${timeLabel(clash.time)}`, "bad"];
  if (previous.access && !hall.access) return ["Accessibility differs", "bad"];
  const heldSeats = [db.active, ...db.saved].filter(sale => sale?.screen === show.id && !sale.issued).flatMap(sale => sale.seats);
  const required = [...takenSeats(show.id), ...heldSeats];
  if (required.some(seat => !hall.seats.includes(seat))) return ["Some booked or saved seats are missing", "bad"];
  return ["Available · same seats and access", "good"];
}
function screeningsView() {
  const shows = db.screens.filter(show => show.date === schedulingDate).sort((a, b) => {
    return Number(Boolean(halls[b.hall].fault)) - Number(Boolean(halls[a.hall].fault)) ||
      Number(Boolean(b.moved)) - Number(Boolean(a.moved)) || a.time.localeCompare(b.time);
  });
  const rows = shows.filter(show => !moveFilter || halls[show.hall].fault || show.moved).map(show => [
    `<strong>${e(films[show.film].name)}</strong><br><span class="muted small">${show.format}</span>`, timeLabel(show.time),
    halls[show.hall].name, takenSeats(show.id).size,
    halls[show.hall].fault ? status("Needs relocation", "bad"): show.moved ? status("Moved", "good"): status("Scheduled"),
    button("Move", "edit-move", show.id, {kind: "slim", extra:`aria-label="Move ${e(films[show.film].name + " " + timeLabel(show.time))}"`})
  ]);
  return heading("Screenings", fullDate(schedulingDate))
    +`<div class="ops-toolbar">${select("Screening date", "schedule-screen-date", [0, 1, 2].map(day => {const date = stepDate(today, day); return [date, shortDate(date)];}), schedulingDate)}</div>`
    + panel("Theatre assignments", rows.length ? table(["Film", "Showtime", "Theatre", "Booked", "Status", ""], rows, true): '<p class="empty">No affected screenings.</p>',
      choice("Affected screenings", "move-filter", "", moveFilter, "warning"), "flush");
}
function moveView() {
  const show = screenBy(chosenMove);
  const current = halls[show.hall];
  const selected = chosenHall ? moveCheck(show, chosenHall): null;
  const rows = Object.entries(halls).map(([id, hall]) => {
    const [description, kind] = moveCheck(show, id);
    return [`<strong>${hall.name}</strong>`,`${hall.capacity} seats`, status(description, kind),
      Number(id) === show.hall ? "": choice(chosenHall === id ? "Selected": "Select", "pick-hall", id, chosenHall === id, "",`aria-label="Select ${hall.name}"`)];
  });
  return heading("Move screening", films[show.film].name + " · " + shortDate(show.date) + " · " + timeLabel(show.time), button("Back to screenings", "go", "screenings", {glyph: "left"}))
    +`<div class="split">${panel("Theatre availability", table(["Theatre", "Capacity", "Status", ""], rows, true), "", "flush")}
    <div class="stack">${panel("Screening details", detailsRows([["Current theatre", current.name], ["Booked seats", String(takenSeats(show.id).size)], ["Time", timeLabel(show.time)], ["Layout",`${current.rows.length} rows · ${current.capacity} seats`]]))}
    ${panel("Relocation",`<div class="stack">${selected ? notice(selected[0], selected[1]): '<p class="small muted">Select a replacement. Seat assignments and payment stay with the screening.</p>'}
    ${button("Confirm theatre change", "confirm-move", "", {kind: "primary", disabled: !selected || selected[1] !== "good"})}</div>`)}</div></div>`;
}
function verifyMove() {
  const show = screenBy(chosenMove);
  if (!mayManage() || moveCheck(show, chosenHall)[1] !== "good") return;
  modal("Confirm theatre change",`<p>Move ${e(films[show.film].name)} from ${halls[show.hall].name} to ${halls[chosenHall].name} at ${timeLabel(show.time)}.</p>
    <p>Admissions will show the new theatre. Existing seats and ticket references stay valid.</p>`,
    button("Cancel", "close-dialog") + button("Move screening", "save-move", "", {kind: "primary"}));
}
function saveMove() {
  const show = screenBy(chosenMove);
  if (!mayManage() || moveCheck(show, chosenHall)[1] !== "good") return;
  show.seedSeats = seededOccupied(show);
  show.moved = show.hall; show.hall = Number(chosenHall);
  const request = db.requests.find(entry => entry.screen === show.id && entry.kind === "Screening" && entry.status === "Pending");
  if (request) { request.status = "Resolved"; request.notes = "Moved to " + halls[show.hall].name; }
  dialog.close(); schedulingDate = show.date; logEvent("Moved " + films[show.film].name + " to " + halls[show.hall].name + " · " + screenText(show)); openPage("screenings"); notify(`Screening moved to ${halls[show.hall].name}. Admissions updated.`);
}
function staffFault(id) {
  const show = screenBy(id);
  if (!show) return;
  const film = films[show.film].name, room = halls[show.hall].name, time = timeLabel(show.time);
  const suggested =`${room} is unavailable for ${film} at ${time}. Can you confirm a replacement theatre?`;
  modal("Theatre unavailable",`<div class="stack"><p>${e(film)} at ${time} is affected by a projector fault.</p>
    <div><label class="field-label" for="staff-message-text">Message to manager</label>
    <textarea id="staff-message-text" rows="4" maxlength="500">${e(suggested)}</textarea></div>
    ${notice("", "bad", "staff-message-error")}</div>`,
    button("Cancel", "close-dialog") + button("Send message to manager", "send-staff-message", id, {kind: "primary", glyph: "message"}));
}
function sendStaffMessage(screeningId) {
  const input = $("#staff-message-text"), show = screenBy(screeningId);
  if (!dialog.open || !input || !show) return;
  const text = input.value.trim();
  if (!text || text.length > 500) {
    fieldProblem("staff-message-text", text ? "Keep the message to 500 characters.": "Enter a message for the manager.", "staff-message-error");
    return;
  }
  const sentAt = Date.now();
  const id = sentAt.toString(36) + "-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
  const subject = halls[show.hall].name + " unavailable";
  const item = {id, sentAt, subject, text, screeningId, from: role, read: false};
  if (!storeStaffMessage(item)) {
    fieldProblem("staff-message-text", "Browser storage is unavailable. The message could not be sent.", "staff-message-error");
    return;
  }
  refreshStaffMessageViews();
  modal("Message sent", notice("The message is now on the Manager dashboard.", "good"),
    button("Done", "close-dialog", "", {kind: "primary"}));
}
function orderedStaffMessages() {
  return [...staffMessages.values()].sort((a, b) => b.sentAt - a.sentAt || b.id.localeCompare(a.id));
}
function messageBadge() {
  const count = [...staffMessages.values()].filter(message => !message.read).length;
  return `<span id="staff-message-badge" class="nav-count" ${count ? "": "hidden"}>${count}<span class="sr-only"> unread</span></span>`;
}
function dashboardStaffMessage() {
  const messages = orderedStaffMessages();
  const message = messages.find(item => !item.read) || messages[0];
  if (!message) return "";
  return `<section class="staff-message-strip" aria-label="Staff messages">
    <div class="notice-icon">${icon("message")}</div>
    <div class="staff-message-preview"><strong>${message.read ? "Latest staff message": "New staff message"} · ${e(theatreWording(message.subject))}</strong>
    <p>${e(theatreWording(message.text))}</p></div>
    ${button("View message", "read-staff-message", message.id, {kind: "light slim"})}</section>`;
}
function staffMessageRows() {
  const messages = orderedStaffMessages();
  if (!messages.length) return '<p class="empty">No messages from staff yet.</p>';
  return messages.map(message =>`<button type="button" class="notice-row staff-message-row" data-do="read-staff-message" data-id="${e(message.id)}">
    <span class="notice-icon">${icon("message")}</span><span class="staff-message-preview"><strong>${e(theatreWording(message.subject))}</strong>
    <small>${e(message.from)} · ${e(theatreWording(message.text))}</small></span>
    ${message.read ? "": '<span class="message-unread">New</span>'}${icon("chevron")}</button>`).join("");
}
function staffMessagesView() {
  return heading("Staff messages", "Read updates and questions from cinema staff.")
    + panel("Inbox",`<div id="staff-message-list">${staffMessageRows()}</div>`, "", "flush");
}
function openStaffMessage(id) {
  const message = staffMessages.get(id);
  if (!mayManage() || !message) return;
  if (!message.read && storeStaffMessage({...message, read: true})) refreshStaffMessageViews();
  const show = screenBy(message.screeningId);
  const received = new Intl.DateTimeFormat("en-CA", {dateStyle: "medium", timeStyle: "short", timeZone: "America/Edmonton"}).format(message.sentAt);
  modal(theatreWording(message.subject),`<div class="stack"><p class="small muted">From ${e(message.from)} · ${e(received)}</p>
    ${show ?`<p><strong>${e(films[show.film].name)} · ${e(screenText(show))}</strong></p>`: ""}
    <p class="staff-message-body">${e(theatreWording(message.text))}</p></div>`,
    button("Close", "close-dialog") + (show ? button("Open affected screening", "edit-move", show.id, {kind: "primary", glyph: "screen"}): ""));
}
function refreshStaffMessageViews() {
  if (!mayManage()) return;
  const openButton = document.activeElement?.closest('[data-do="read-staff-message"]');
  const badge = $("#staff-message-badge"), dashboardMessages = $("#dashboard-staff-messages"), list = $("#staff-message-list");
  if (badge) badge.outerHTML = messageBadge();
  if (dashboardMessages) dashboardMessages.innerHTML = dashboardStaffMessage();
  if (list) list.innerHTML = staffMessageRows();
  if (openButton) {
    const replacement = [...main.querySelectorAll('[data-do="read-staff-message"]')].find(button => button.dataset.id === openButton.dataset.id);
    (replacement || $('#navigation [data-id="messages"]'))?.focus({preventScroll: true});
  }
}
function employeeData(index) {
  return db.access[index] || {role: employees[index][1], allowed: employees[index][1] === "Manager" ? permissions.map((_, i) => i): [0, 1, 2, 3, 4]};
}
function employeesView() {
  return heading("Employees", "Review staff roles and workspace permissions.", button("Staff schedule", "go", "schedule", {glyph: "calendar"}))
    + panel("Staff directory", table(["Employee", "Role", "Permissions", ""], employees.map(([name], i) => [
      `<strong>${name}</strong>`, e(employeeData(i).role), employeeData(i).allowed.length + " enabled", button("Edit access", "edit-access", i, {kind: "slim", extra:`aria-label="Edit access for ${name}"`})
    ])), "", "flush");
}
function accessView() {
  const [name] = employees[chosenEmployee], data = employeeData(chosenEmployee);
  return heading("Manage permissions", name, button("Back to employees", "go", "employees", {glyph: "left"}))
    +`<div class="split"><section class="panel stack">
    ${select("Role", "employee-role", ["Ticket Staff", "Guest Services", "Manager"].map(role => [role, role]), data.role)}
    <fieldset style="border:0;padding:0;margin:0;min-width:0"><legend><h2>Allowed actions</h2></legend>
    <div class="fields">${permissions.map((label, i) =>`<label class="check-line"><input type="checkbox" name="permission" value="${i}" ${data.allowed.includes(i) ? "checked": ""}>${e(label)}</label>`).join("")}</div></fieldset>
    <div class="actions">${button("Save permissions", "save-access", "", {kind: "primary"})}${button("Cancel", "go", "employees")}</div></section>
    ${panel("Access settings", '<p class="muted small">Manage orders covers food orders and saved sales. This training workspace records your settings for the staff directory.</p>')}</div>`;
}
function saveAccess() {
  if (!mayManage()) return;
  db.access[chosenEmployee] = {role: $("#employee-role").value, allowed: [...main.querySelectorAll("[name=permission]:checked")].map(box => Number(box.value))};
  logEvent("Staff permission settings saved"); openPage("employees"); notify("Staff permissions saved.");
}
const minimumShiftHours = 4;
function weekStart() { return stepDate(today, calendarOffset * 7 - dateObject(today).getDay()); }
function weekDays() { return Array.from({length: 7}, (_, i) => stepDate(weekStart(), i)); }
function shiftValue(employee, date) {
  return db.shifts[`${employee}|${date}`] || (dateObject(date).getDay() === 0 ? "Off": (employee + dateObject(date).getDay()) % 2 ? "12:00–18:00": "09:00–15:00");
}
function scheduleTable() {
  const days = weekDays(), clean = scheduleQuery.trim().toLowerCase();
  const list = employees.map(([name], i) => [name, i]).filter(([name]) => name.toLowerCase().includes(clean));
  const weekdayFormat = {weekday: "short"}, dayFormat = {month: "short", day: "numeric"};
  if (!list.length) return '<p class="empty">No employees match this name.</p>';
  return `<table class="week"><thead><tr><th scope="col">Employee</th>${days.map(day =>`<th scope="col">${dateObject(day).toLocaleDateString("en-CA", weekdayFormat)}<br>${dateObject(day).toLocaleDateString("en-CA", dayFormat)}</th>`).join("")}</tr></thead>
  <tbody>${list.map(([name, i]) =>`<tr><th scope="row">${name}</th>${days.map(day =>`<td>${button(shiftValue(i, day), "shift", i + "|" + day, {kind: "shift-cell slim", extra:`aria-label="${e(name + " " + shortDate(day) + ", " + shiftValue(i, day))}"`})}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
function scheduleView() {
  const days = weekDays(), title = shortDate(days[0]) + " – " + shortDate(days[6]);
  return heading("Staff schedule", "Select a shift to edit hours or mark the employee off.")
    +`<section class="panel"><div class="panel-top"><div><h2>${title}</h2><p class="small muted">${calendarOffset === 0 ? "This week": calendarOffset === 1 ? "Next week": calendarOffset === - 1 ? "Last week": ""}</p></div>
    <div class="actions">${iconButton("Previous week", "week", "-1", "left")}${button("This week", "week", "0", {kind: "slim"})}${iconButton("Next week", "week", "1", "chevron")}</div></div>
    <div class="actions">${search("Find employee", "staff-search", scheduleQuery)}</div>
    <div class="week-wrap" id="schedule-table">${scheduleTable()}</div></section>`;
}
function shiftDialog(arg) {
  const [index, day] = arg.split("|"), value = shiftValue(Number(index), day);
  const [start = "09:00", end = "15:00"] = value === "Off" ? []: value.split("–");
  modal("Edit shift",`<div class="stack"><p class="muted">${employees[index][0]} · ${fullDate(day)}</p>
    <label class="check-line"><input type="checkbox" id="shift-off" ${value === "Off" ? "checked": ""}>Off this day</label>
    <div class="fields">${field("From", "shift-start", start, "time", value === "Off" ? "disabled": "")}${field("To", "shift-end", end, "time", value === "Off" ? "disabled": "")}</div>
    <p class="small muted">Working shifts must be at least ${minimumShiftHours} hours.</p>
    ${notice("", "bad", "shift-error")}</div>`, button("Cancel", "close-dialog") + button("Save shift", "save-shift", arg, {kind: "primary"}));
}
function saveShift(arg) {
  if (!mayManage()) return;
  const start = $("#shift-start").value, end = $("#shift-end").value, off = $("#shift-off").checked;
  if (!off) {
    if (!start || !end) {
      fieldProblem(!start ? "shift-start": "shift-end", !start ? "Enter a shift start time.": "Enter a shift end time.", "shift-error");
      return;
    }
    const duration = timeMinutes(end) - timeMinutes(start);
    if (!Number.isFinite(duration) || duration <= 0) {
      fieldProblem("shift-end", "Choose an end time after the start on the same day.", "shift-error");
      return;
    }
    if (duration < minimumShiftHours * 60) {
      const length =`${Math.floor(duration / 60)}h ${duration % 60}m`;
      fieldProblem("shift-end",`This shift is ${length}. Adjust the times to schedule at least ${minimumShiftHours} hours.`, "shift-error");
      return;
    }
  }
  db.shifts[arg] = off ? "Off": start + "–" + end;
  dialog.close(); logEvent("Updated staff shift · " + arg.replace("|", " · ")); render(); notify("Shift saved.");
}
function clearShiftError() {
  $("#shift-error", dialog).textContent = "";
  for (const id of ["#shift-start", "#shift-end"]) {
    $(id, dialog).removeAttribute("aria-invalid");
    $(id, dialog).removeAttribute("aria-describedby");
  }
}
function approvalsView() {
  return heading("Approval queue", "Review staff requests and record the outcome.")
    + panel("Staff requests", table(["Request", "Category", "Status", ""], db.requests.map((request, i) => [
      `<strong>${e(theatreWording(request.title))}</strong>`, e(request.kind), status(request.status, request.status === "Pending" || request.status === "Needs details" ? "warn": request.status === "Declined" ? "bad": "good"),
      button("View details", "view-request", i, {kind: "slim", extra:`aria-label="View details for ${e(theatreWording(request.title))}"`})
    ])), "", "flush");
}
function viewRequest(i) {
  const request = db.requests[i];
  if (!mayManage() || !request) return;
  const completed = ["Approved", "Declined", "Resolved"].includes(request.status);
  modal(theatreWording(request.title),`<div class="stack"><p>${e(theatreWording(request.detail))}</p><p>${status(request.status, completed ? "good": "warn")}</p>
    <label class="field-label" for="decision-note">${completed ? "Recorded note": "Decision note (required)"}</label><textarea id="decision-note" maxlength="240" rows="3" ${completed ? "readonly": ""}>${e(completed ? theatreWording(request.notes): request.notes)}</textarea>${notice("", "bad", "decision-error")}
    ${request.kind === "Screening" && !completed ? button("Open affected screening", "edit-move", request.screen, {glyph: "screen"}): ""}</div>`,
    button("Close", "close-dialog") + (completed ? "": button("Ask for details", "decision", i + "|Needs details") + button("Decline", "decision", i + "|Declined", {kind: "danger"}) + button("Approve", "decision", i + "|Approved", {kind: "primary"})));
}
function makeDecision(arg) {
  if (!mayManage()) return;
  const [index, outcome] = arg.split("|"), note = $("#decision-note").value.trim();
  if (!note) { fieldProblem("decision-note", "Add a short note so staff know what to do next.", "decision-error"); return; }
  const request = db.requests[index];
  request.notes = note; request.status = outcome;
  const item = guestCase(request.caseId);
  if (item && item.status !== "Resolved") { item.managerNote = outcome + " · " + note; item.status = "Open"; }
  dialog.close(); logEvent("Recorded decision for " + request.title + " · " + outcome); render(); notify("Decision recorded.");
}
