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
  const items = [...db.audit].sort((a, b) => b.t - a.t).filter(item => [item.who, theatreWording(item.text)].join(" ").toLowerCase().includes(query));
  return items.length ? table(["When", "Role", "Action"], items.map(item => [
    e(shortDate(today) + " · " + clockLabel(item.t)), e(item.who), e(theatreWording(item.text))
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
function moveOptions(show) {
  // When no theatre is free at the booked time, suggest the nearest workable theatre and showtime.
  const found = [];
  for (const id of Object.keys(halls)) {
    if (Number(id) === show.hall) continue;
    for (let step = 1; step <= 16; step++) {
      const minutes = timeMinutes(show.time) + step * 15;
      if (minutes > 23 * 60) break;
      const time = String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
      if (moveCheck({...show, time}, id)[1] === "good") { found.push({id, time, minutes}); break; }
    }
  }
  return found.sort((a, b) => a.minutes - b.minutes).slice(0, 3);
}
function moveView() {
  const show = screenBy(chosenMove);
  const current = halls[show.hall];
  const target = chosenTime ? {...show, time: chosenTime}: show;
  const selected = chosenHall ? moveCheck(target, chosenHall): null;
  const anyFree = Object.keys(halls).some(id => Number(id) !== show.hall && moveCheck(show, id)[1] === "good");
  const rows = Object.entries(halls).map(([id, hall]) => {
    const [description, kind] = moveCheck(show, id);
    const action = Number(id) === show.hall ? '<span class="small muted">Current</span>'
      : kind === "good" ? choice(chosenHall === id && !chosenTime ? "Selected": "Select", "pick-hall", id, chosenHall === id && !chosenTime, "",`aria-label="Select ${hall.name}"`)
      : '<span class="small muted">Not available</span>';
    return [`<strong>${hall.name}</strong>`,`${hall.capacity} seats`, status(description, kind), action];
  });
  const options = anyFree ? []: moveOptions(show);
  const alternatives = anyFree ? "": panel("No theatre is free at " + timeLabel(show.time),
    `<div class="stack"><p class="small">Every working theatre is busy or too small at this time. Choose the nearest later showtime that keeps all booked seats.</p>
    ${options.length ? options.map(o => choice(`${halls[o.id].name} at ${timeLabel(o.time)}`, "pick-alt", o.id + "|" + o.time, chosenHall === o.id && chosenTime === o.time, "clock")).join("")
      : notice("No theatre is free later today. Ask guests to change to another screening at Guest Services, or record the cancellation in the approval queue.", "warn") + `<div class="actions">${button("Open Change tickets", "go", "exchanges", {kind: "slim"})}${button("Open approval queue", "go", "approvals", {kind: "slim"})}</div>`}
    <p class="small muted">Tickets stay valid. Guests who can't make the new time can change tickets at Guest Services.</p></div>`);
  return heading("Move screening", films[show.film].name + " · " + shortDate(show.date) + " · " + timeLabel(show.time), button("Back to screenings", "go", "screenings", {glyph: "left"}))
    +`<div class="split">${panel("Theatre availability at " + timeLabel(show.time), table(["Theatre", "Capacity", "Status", ""], rows, true), "", "flush")}
    <div class="stack">${panel("Screening details", detailsRows([["Current theatre", current.name], ["Booked seats", String(takenSeats(show.id).size)], ["Time", timeLabel(show.time)], ["Layout",`${current.rows.length} rows · ${current.capacity} seats`]]))}
    ${alternatives}
    ${panel("Relocation",`<div class="stack">${selected ? notice(selected[1] === "good" && chosenTime ? `${halls[chosenHall].name} at ${timeLabel(chosenTime)} · same seats and access`: selected[0], selected[1]): '<p class="small muted">Select a replacement. Seat assignments and payment stay with the screening.</p>'}
    ${button(chosenTime ? "Confirm theatre and time change": "Confirm theatre change", "confirm-move", "", {kind: "primary", disabled: !selected || selected[1] !== "good"})}</div>`)}</div></div>`;
}
function verifyMove() {
  const show = screenBy(chosenMove);
  const target = chosenTime ? {...show, time: chosenTime}: show;
  if (!mayManage() || moveCheck(target, chosenHall)[1] !== "good") return;
  modal(chosenTime ? "Confirm theatre and time change": "Confirm theatre change",`<p>Move ${e(films[show.film].name)} from ${halls[show.hall].name} at ${timeLabel(show.time)} to ${halls[chosenHall].name} at ${timeLabel(target.time)}.</p>
    <p>Admissions will show the new ${chosenTime ? "theatre and time": "theatre"}. Existing seats and ticket references stay valid.</p>
    ${chosenTime ? notice("Tell ticket holders about the new time. Guests who can't attend can change tickets at Guest Services.", "warn"): ""}`,
    button("Cancel", "close-dialog") + button("Move screening", "save-move", "", {kind: "primary"}));
}
function saveMove() {
  const show = screenBy(chosenMove);
  const target = chosenTime ? {...show, time: chosenTime}: show;
  if (!mayManage() || moveCheck(target, chosenHall)[1] !== "good") return;
  show.seedSeats = seededOccupied(show);
  show.moved = show.hall; show.hall = Number(chosenHall);
  if (chosenTime) { show.movedFrom = show.time; show.time = chosenTime; }
  const request = db.requests.find(entry => entry.screen === show.id && entry.kind === "Screening" && ["Pending", "Needs details"].includes(entry.status));
  if (request) { request.status = "Resolved"; request.notes = "Moved to " + halls[show.hall].name + (chosenTime ? " at " + timeLabel(show.time): ""); }
  chosenTime = "";
  dialog.close(); schedulingDate = show.date; logEvent("Moved " + films[show.film].name + " to " + halls[show.hall].name + " · " + screenText(show)); openPage("screenings"); notify(`Screening moved to ${halls[show.hall].name} at ${timeLabel(show.time)}. Admissions updated.`);
}
function staffFault(id) {
  composeStaffMessage(id);
}
function composeStaffMessage(screeningId = "") {
  if (!activeAccount || mayManage()) return;
  const show = screenBy(screeningId);
  const subject = show ? halls[show.hall].name + " unavailable" : "";
  const suggested = show ? `${subject} for ${films[show.film].name} at ${timeLabel(show.time)}. Can you confirm a replacement theatre?` : "";
  modal("Message supervisor", `<div class="stack">
    ${show ? notice(films[show.film].name + " · " + screenText(show), "warn") : ""}
    ${field("Subject", "staff-message-subject", subject, "text", 'maxlength="80" required')}
    <div><label class="field-label" for="staff-message-text">Message to supervisor</label>
    <textarea id="staff-message-text" rows="4" maxlength="500" required>${e(suggested)}</textarea></div>
    ${show ? '<p class="small muted">The Supervisor can open this screening from your message.</p>' :
      '<label class="device-toggle"><input type="checkbox" id="staff-message-review">Request supervisor review</label><p class="small muted">Select this if you need a decision in the Approval queue.</p>'}
    ${notice("", "bad", "staff-message-error")}</div>`,
    button("Cancel", "close-dialog") + button("Send message to supervisor", "send-staff-message", screeningId, {kind: "primary", glyph: "message"}));
  $(show ? "#staff-message-text" : "#staff-message-subject", dialog)?.focus();
}
function sendStaffMessage(screeningId) {
  const input = $("#staff-message-text", dialog), subjectField = $("#staff-message-subject", dialog);
  if (!activeAccount || mayManage() || !dialog.open || !input || !subjectField) return;
  const text = input.value.trim(), subject = subjectField.value.trim();
  if (!subject || subject.length > 80) {
    fieldProblem("staff-message-subject", subject ? "Keep the subject to 80 characters." : "Enter a subject.", "staff-message-error");
    return;
  }
  if (!text || text.length > 500) {
    fieldProblem("staff-message-text", text ? "Keep the message to 500 characters.": "Enter a message for the supervisor.", "staff-message-error");
    return;
  }
  const sentAt = Date.now();
  const id = sentAt.toString(36) + "-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
  const item = {id, sentAt, subject, text, screeningId, from: role, read: false};
  if ($("#staff-message-review", dialog)?.checked) {
    item.request = {status: "Pending", detail: text, notes: ""};
  }
  if (!storeStaffMessage(item)) {
    fieldProblem("staff-message-text", "Browser storage is unavailable. The message could not be sent.", "staff-message-error");
    return;
  }
  refreshStaffMessageViews();
  modal("Message sent", notice(item.request ? "The Supervisor can see your message in Staff messages and review your request in the Approval queue." : "The Supervisor can see your message in Staff messages.", "good"),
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
  const messages = orderedStaffMessages().filter(message => mayManage() || message.from === role);
  if (!messages.length) return `<p class="empty">${mayManage() ? "No messages from staff yet." : "You haven’t sent any messages yet."}</p>`;
  return messages.map(message =>`<button type="button" class="notice-row staff-message-row" data-do="read-staff-message" data-id="${e(message.id)}">
    <span class="notice-icon">${icon("message")}</span><span class="staff-message-preview"><strong>${e(theatreWording(message.subject))}</strong>
    <small>${e(message.from)} · ${e(theatreWording(message.text))}</small></span>
    ${message.request ? status(message.request.status, approvalTone(message.request.status)) : ""}
    ${mayManage() && !message.read ? '<span class="message-unread">New</span>' : ""}${icon("chevron")}</button>`).join("");
}
function staffMessagesView() {
  return (mayManage()
    ? heading("Staff messages", "Read updates from Ticket Staff and Guest Services.")
    : heading("Messages to supervisor", "Send an update or check the outcome of a request.", button("Send message", "compose-staff-message", "", {kind: "primary", glyph: "message"})))
    + panel(mayManage() ? "Inbox" : "Sent messages", `<div id="staff-message-list">${staffMessageRows()}</div>`, "", "flush");
}
function openStaffMessage(id) {
  const message = staffMessages.get(id);
  if (!activeAccount || !message || (!mayManage() && message.from !== role)) return;
  if (mayManage() && !message.read && storeStaffMessage({...message, read: true})) refreshStaffMessageViews();
  const show = screenBy(message.screeningId);
  const received = new Intl.DateTimeFormat("en-CA", {dateStyle: "medium", timeStyle: "short", timeZone: "America/Edmonton"}).format(message.sentAt);
  const request = message.request;
  const actions = button("Close", "close-dialog")
    + (mayManage() && show ? button("Open affected screening", "edit-move", show.id, {kind: "slim", glyph: "screen"}) : "")
    + (mayManage() && request ? button("Review request", "view-request", "message:" + id, {kind: "primary"}) : "")
    + (!mayManage() && request?.status === "Needs details" ? button("Send more details", "message-more-details", id, {kind: "primary"}) : "");
  modal(theatreWording(message.subject),`<div class="stack"><p class="small muted">From ${e(message.from)} · ${e(received)}</p>
    ${show ?`<p><strong>${e(films[show.film].name)} · ${e(screenText(show))}</strong></p>`: ""}
    <p class="staff-message-body">${e(theatreWording(request?.detail || message.text))}</p>
    ${request ? status(request.status, approvalTone(request.status)) : ""}
    ${request?.notes ? notice("Supervisor note · " + request.notes) : ""}</div>`, actions);
}
function staffMessageDetails(id) {
  const message = staffMessages.get(id);
  if (!activeAccount || mayManage() || message?.from !== role || message.request?.status !== "Needs details") return;
  modal("Send more details", `<div class="stack">${notice(message.request.notes)}
    <div><label class="field-label" for="staff-message-text">Additional details</label>
    <textarea id="staff-message-text" rows="4" maxlength="500"></textarea></div>
    ${notice("", "bad", "staff-message-error")}</div>`,
    button("Cancel", "read-staff-message", id) + button("Send details", "send-message-details", id, {kind: "primary"}));
  $("#staff-message-text", dialog)?.focus();
}
function sendStaffMessageDetails(id) {
  const message = staffMessages.get(id), text = $("#staff-message-text", dialog)?.value.trim();
  if (!dialog.open || !activeAccount || mayManage() || message?.from !== role || message.request?.status !== "Needs details") return;
  if (!text || text.length > 500) {
    fieldProblem("staff-message-text", text ? "Keep the details to 500 characters." : "Enter the additional details.", "staff-message-error");
    return;
  }
  const request = {...message.request, status: "Pending", detail: message.request.detail + "\n\nAdditional details: " + text};
  if (!storeStaffMessage({...message, request, read: false})) {
    fieldProblem("staff-message-text", "Browser storage is unavailable. The details could not be sent.", "staff-message-error");
    return;
  }
  dialog.close();
  refreshStaffMessageViews();
  notify("Details sent. The request is back in the Approval queue.");
}
function refreshStaffMessageViews() {
  if (!activeAccount) return;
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
  return db.access[index] || {role: employees[index][1], allowed: employees[index][1] === "Supervisor" ? permissions.map((_, i) => i): [0, 1, 2, 3, 4]};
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
    ${select("Role", "employee-role", ["Ticket Staff", "Guest Services", "Supervisor"].map(role => [role, role]), data.role)}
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
function shiftLabel(value) {
  return value === "Off" ? "Off": value.split("–").map(t => timeLabel(t).replace(":00 ", " ")).join(" – ");
}
function scheduleTable() {
  const days = weekDays(), clean = scheduleQuery.trim().toLowerCase();
  const list = employees.map(([name], i) => [name, i]).filter(([name]) => name.toLowerCase().includes(clean));
  const weekdayFormat = {weekday: "short"}, dayFormat = {month: "short", day: "numeric"};
  if (!list.length) return '<p class="empty">No employees match this name.</p>';
  return `<table class="week"><thead><tr><th scope="col">Employee</th>${days.map(day =>`<th scope="col">${dateObject(day).toLocaleDateString("en-CA", weekdayFormat)}<br>${dateObject(day).toLocaleDateString("en-CA", dayFormat)}</th>`).join("")}</tr></thead>
  <tbody>${list.map(([name, i]) =>`<tr><th scope="row">${name}</th>${days.map(day =>`<td>${button(shiftLabel(shiftValue(i, day)), "shift", i + "|" + day, {kind: "shift-cell slim", extra:`aria-label="${e(name + " " + shortDate(day) + ", " + shiftLabel(shiftValue(i, day)))}"`})}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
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
function approvalTone(value) {
  return value === "Declined" ? "bad" : ["Pending", "Needs details"].includes(value) ? "warn" : "good";
}
function approvalEntries() {
  const linked = orderedStaffMessages().filter(message => message.request).map(message => [
    "message:" + message.id, {...message.request, title: message.subject, kind: message.from}
  ]);
  return [...linked, ...db.requests.map((request, index) => [String(index), request])];
}
function approvalsView() {
  const entries = approvalEntries();
  const awaiting = entries.filter(([, request]) => request.status === "Pending");
  const rest = entries.filter(([, request]) => request.status !== "Pending");
  const rows = [...awaiting, ...rest].map(([key, request]) => [
    `<strong>${e(theatreWording(request.title))}</strong>`, e(request.kind), status(request.status, approvalTone(request.status)),
    button("View details", "view-request", key, {kind: "slim", extra:`aria-label="View details for ${e(theatreWording(request.title))}"`})
  ]);
  return heading("Approval queue", "Review requests that need a decision. Read general updates in Staff messages.",
    button("Staff messages", "go", "messages", {kind: "slim"}))
    + panel("Staff requests · " + awaiting.length + " pending", table(["Request", "From or category", "Status", ""], rows), "", "flush");
}
function viewRequest(key) {
  const request = approvalEntries().find(([id]) => id === String(key))?.[1];
  if (!mayManage() || !request) return;
  const completed = ["Approved", "Declined", "Resolved"].includes(request.status);
  modal(theatreWording(request.title),`<div class="stack"><p class="staff-message-body">${e(theatreWording(request.detail))}</p><p>${status(request.status, approvalTone(request.status))}</p>
    ${request.notes ? notice("Recorded note · " + request.notes) : ""}
    ${completed ? "" : '<label class="field-label" for="decision-note">Decision note (required)</label><textarea id="decision-note" maxlength="240" rows="3"></textarea>'}${notice("", "bad", "decision-error")}
    ${request.kind === "Screening" && !completed ? button("Open affected screening", "edit-move", request.screen, {glyph: "screen"}): ""}
    ${request.caseId ? button("Open guest case", "open-case", request.caseId, {glyph: "message"}) : ""}</div>`,
    button("Close", "close-dialog") + (completed ? "": button("Ask for details", "decision", key + "|Needs details") + button("Decline", "decision", key + "|Declined", {kind: "danger"}) + button("Approve", "decision", key + "|Approved", {kind: "primary"})));
}
function makeDecision(arg) {
  if (!mayManage() || !dialog.open) return;
  const [key, outcome] = arg.split("|"), note = $("#decision-note", dialog)?.value.trim();
  const message = key.startsWith("message:") ? staffMessages.get(key.slice("message:".length)) : null;
  const request = key.startsWith("message:") ? message?.request : db.requests[key];
  if (!request || !["Pending", "Needs details"].includes(request.status) || !["Approved", "Declined", "Needs details"].includes(outcome)) return;
  if (!note || note.length > 240) {
    fieldProblem("decision-note", note ? "Keep the note to 240 characters." : "Add a short note so staff know what to do next.", "decision-error");
    return;
  }
  if (message) {
    if (!storeStaffMessage({...message, read: true, request: {...request, notes: note, status: outcome}})) {
      fieldProblem("decision-note", "Browser storage is unavailable. The decision could not be saved.", "decision-error");
      return;
    }
  } else {
    request.notes = note;
    request.status = outcome;
    const item = guestCase(request.caseId);
    if (item && item.status !== "Resolved") {
      item.managerNote = outcome + " · " + note;
      item.status = outcome === "Needs details" ? "Needs details" : "Open";
    }
  }
  dialog.close(); logEvent("Recorded decision for " + (message?.subject || request.title) + " · " + outcome); render(); notify("Decision recorded.");
}

// End-of-shift cash check: compare the counted drawer with the float plus recorded cash sales.
let tillCount = "", tillResult = null;
function tillLog() {
  db.till ??= sampleTill();
  return db.till;
}
function tillExpected() {
  const till = tillLog();
  return till.float + till.entries.reduce((sum, item) => sum + item.amount, 0);
}
function clockLabel(t) {
  return new Intl.DateTimeFormat("en-CA", {hour: "numeric", minute: "2-digit", hour12: true}).format(t).replace(/\s?a\.m\./, " AM").replace(/\s?p\.m\./, " PM");
}
function tillView() {
  const till = tillLog(), expected = tillExpected();
  const rows = [[`<span class="muted">Start of shift</span>`, "Opening float", "—", dollars(till.float)],
    ...till.entries.map(item => [clockLabel(item.t), e(item.ref), e(item.who), dollars(item.amount)])];
  let result = "";
  if (till.closed) {
    result = notice(till.closed.diff === 0 ? `Till closed at ${clockLabel(till.closed.t)}. Counted ${dollars(till.closed.counted)}, which matches the expected amount.`
      : `Till closed at ${clockLabel(till.closed.t)} with a ${till.closed.diff < 0 ? "shortfall": "surplus"} of ${dollars(Math.abs(till.closed.diff))}. Case ${till.closed.caseId} records it for review.`, till.closed.diff === 0 ? "good": "warn")
      + `<div class="actions">${button("Start a new count", "till-reset", "", {kind: "slim"})}</div>`;
  } else if (tillResult) {
    const {counted, diff} = tillResult;
    result = diff === 0
      ? notice(`Till balances. Expected ${dollars(expected)}, counted ${dollars(counted)}.`, "good") + `<div class="actions">${button("Close till", "till-close", "", {kind: "primary", glyph: "check"})}</div>`
      : `<p class="cash-diff">${diff < 0 ? "Short by": "Over by"} ${dollars(Math.abs(diff))}</p>`
        + notice(`Expected ${dollars(expected)}, counted ${dollars(counted)}. Recount the drawer first. If it still differs, check the cash sales listed and record the discrepancy so it can be reviewed with the staff on shift.`, "bad")
        + `<div class="field-group"><label class="field-label" for="till-note">What you checked (required to record)</label><input class="field" id="till-note" maxlength="200" placeholder="e.g. Recounted twice. T1040 may have been given change for $100."></div><p id="till-note-error" class="notice bad" role="alert"></p>`
        + `<div class="actions">${button("Recount", "till-recount", "", {kind: "slim"})}${button("Record discrepancy & close till", "till-case", "", {kind: "primary"})}</div>`;
  }
  return heading("Close till", "Count the cash drawer at the end of the shift and compare it with the recorded cash sales.")
    + `<div class="split">${panel("Recorded cash · " + shortDate(today), table(["Time", "Order", "Role", "Amount"], rows, true)
      + `<div class="kv"><span><strong>Expected in drawer</strong></span><span><strong>${dollars(expected)}</strong></span></div>`, "", "flush")}
    <div class="stack">${panel("Count the drawer", `<div class="stack">${till.closed ? "": `<form id="till-form" class="stack">${field("Counted cash ($)", "till-count", tillCount, "text", 'inputmode="decimal" placeholder="e.g. 336.00" autocomplete="off"')}
      <p id="till-error" class="notice bad" role="alert"></p><button class="btn primary" type="submit">Compare with recorded sales</button></form>
      <p class="small muted">Training example: enter ${((expected - 1000) / 100).toFixed(2)} to see a $10.00 shortfall.</p>`}${result}</div>`)}</div></div>`;
}
function sampleTill() {
  const now = Date.now();
  return {float: 20000, closed: null, entries: [
    {ref: "T1039", amount: 3600, who: "Ticket Staff", t: now - 4.5 * 3600000},
    {ref: "F1037", amount: 1350, who: "Ticket Staff", t: now - 3.8 * 3600000},
    {ref: "T1040", amount: 5400, who: "Ticket Staff", t: now - 2.6 * 3600000},
    {ref: "T1041", amount: 2400, who: "Ticket Staff", t: now - 1.7 * 3600000},
    {ref: "F1040", amount: 850, who: "Ticket Staff", t: now - 0.9 * 3600000}]};
}
function recordTillCash(ref, amount) {
  tillLog().entries.push({ref, amount, who: role, t: Date.now()});
}
function compareTill() {
  const raw = $("#till-count")?.value || "";
  tillCount = raw;
  const counted = toCents(raw);
  if (!raw.trim()) { fieldProblem("till-count", "Enter the total cash counted in the drawer.", "till-error"); return; }
  if (Number.isNaN(counted)) { fieldProblem("till-count", "Enter dollars and cents, for example 336.00.", "till-error"); return; }
  tillResult = {counted, diff: counted - tillExpected()};
  render(true);
}
function closeTill(withCase) {
  const till = tillLog();
  if (!tillResult || till.closed) return;
  let caseId = "";
  if (withCase) {
    const note = ($("#till-note")?.value || "").trim();
    if (!note) { fieldProblem("till-note", "Add a short note about what you checked.", "till-note-error"); return; }
    const item = addGuestCase("cash", "", `Till ${tillResult.diff < 0 ? "short": "over"} by ${dollars(Math.abs(tillResult.diff))}. Expected ${dollars(tillExpected())}, counted ${dollars(tillResult.counted)}. ${note}`);
    caseId = item.id;
  }
  till.closed = {t: Date.now(), counted: tillResult.counted, diff: tillResult.diff, caseId};
  logEvent(`Till closed · counted ${dollars(tillResult.counted)} · ${tillResult.diff === 0 ? "balanced": (tillResult.diff < 0 ? "short ": "over ") + dollars(Math.abs(tillResult.diff))}`);
  tillResult = null; tillCount = "";
  persist(); render(true);
  notify(withCase ? `Till closed. Discrepancy recorded as case ${caseId}.`: "Till closed and balanced.");
}
