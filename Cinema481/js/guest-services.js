"use strict";

// Guest cases, admissions, ticket changes and assistive devices.

const caseKinds = {"seat": "Seat dispute", "entry": "Admission issue", "exchange": "Ticket exchange", "device": "Hearing-assist device", "cash": "Cash discrepancy", "other": "Other guest issue"};
function sampleCases() {
  return [
    {id: "C-101", kind: "device", ref: "T1042", device: "HA-04", status: "Open", note: "Receiver has no sound. Guest is waiting for a checked replacement.", createdAt: Date.now() - 1200000},
    {id: "C-102", kind: "seat", ref: "BK-301", otherRef: "BK-302", status: "Open", note: "Two guests claim seat H2. Check whether both tickets are for the same performance.", createdAt: Date.now() - 780000},
    {id: "C-103", kind: "exchange", ref: "T1046", status: "Open", note: "Guest wants a later Inside Out 2 showing. Neither ticket has been admitted.", createdAt: Date.now() - 300000}
  ];
}
function liveBooking(ref) {
  return Object.hasOwn(db.bookings, ref) && !db.bookings[ref].exchangedTo ? db.bookings[ref]: null;
}
function currentBookingRef(ref) {
  while (db.bookings[ref]?.exchangedTo) ref = db.bookings[ref].exchangedTo;
  return ref;
}
function splitTicketReference(value) {
  const match = value.match(/^(.+)-([A-Z][1-9]\d?)$/);
  return match ? match.slice(1): [value, ""];
}
function serviceAccess() { return role === "Guest Services" || mayManage(); }
const guestCase = id => db.cases.find(item => item.id === id);
function addGuestCase(kind, ref, note) {
  const item = {id: "C-" + (++db.caseSerial), kind, ref, note, status: "Open", createdAt: Date.now()};
  db.cases.unshift(item);
  logEvent("Opened case " + item.id + " · " + caseKinds[kind] + (ref ? " · " + ref: ""));
  return item;
}
function resolveGuestCase(item, note) {
  item.status = "Resolved";
  item.resolution = note;
  item.closedAt = Date.now();
  item.closedBy = role;
  const request = db.requests.find(r => r.caseId === item.id && ["Pending", "Needs details"].includes(r.status));
  if (request) { request.status = "Resolved"; request.notes = note; }
}
function caseQueue(items) {
  if (!items.length) return '<p class="empty">No cases in this list.</p>';
  return items.map(item =>`<button class="notice-row case-row" data-do="open-case" data-id="${e(item.id)}">
    <span class="notice-icon ${item.status === "Waiting for supervisor" ? "warn": ""}">${icon(item.kind === "device" ? "devices": "message")}</span>
    <span><strong>${e(item.id)} · ${e(caseKinds[item.kind])}${item.ref ? " · " + e(item.ref): ""}</strong><small>${e(item.note)}</small></span>
    ${status(item.status, item.status === "Resolved" ? "good": ["Waiting for supervisor", "Needs details"].includes(item.status) ? "warn": "")}${icon("chevron")}</button>`).join("");
}
function casesView() {
  const active = db.cases.filter(item => item.status !== "Resolved");
  const complete = db.cases.filter(item => item.status === "Resolved");
  return heading("Open cases", "Pick up an issue, check the booking, and leave a resolution for the next shift.", button("New case", "new-case", "", {kind: "primary", glyph: "plus"}))
    + panel("Waiting for action · " + active.length, caseQueue(active), "", "flush")
    + (complete.length ? panel("Resolved", caseQueue(complete), "", "flush"): "");
}
function newCase(data = "") {
  if (!serviceAccess()) return;
  const [kind = "other", ref = ""] = data ? data.split("|"): [];
  modal("New guest case",`<div class="stack">
    ${select("Issue type", "case-kind", Object.entries(caseKinds), kind)}
    ${field("Booking reference (optional)", "case-ref", ref, "text", 'maxlength="24" autocomplete="off"')}
    <div><label class="field-label" for="case-note">What happened?</label><textarea id="case-note" rows="3" maxlength="280" placeholder="Include what the guest needs next."></textarea></div>
    ${notice("", "bad", "case-error")}</div>`,
    button("Cancel", "close-dialog") + button("Save case", "save-case", "", {kind: "primary"}));
}
function saveCase() {
  const kind = $("#case-kind").value, ref = dataValue($("#case-ref").value), note = $("#case-note").value.trim();
  if (ref && !Object.hasOwn(db.bookings, ref)) { fieldProblem("case-ref", "Check the booking reference, or leave it blank for an unlinked case.", "case-error"); return; }
  if (!note) { fieldProblem("case-note", "Describe what the guest needs help with.", "case-error"); return; }
  const item = addGuestCase(kind, ref, note);
  dialog.close();
  openPage("cases");
  notify("Case " + item.id + " saved.");
}
function openCase(id) {
  const item = guestCase(id);
  if (!serviceAccess() || !item) return;
  const active = item.status !== "Resolved";
  const routes = active ? [
    item.kind === "seat" ? button("Compare tickets", "case-compare", id, {glyph: "search"}): "",
    item.kind === "device" ? button("Open device board", "case-device", id, {glyph: "devices"}): "",
    item.kind === "exchange" ? button("Change tickets", "case-exchange", id, {glyph: "ticket"}): "",
    item.kind === "entry" && item.ref ? button("Check ticket", "case-admit", item.ref, {glyph: "scan"}): ""
  ].join(""): "";
  modal(caseKinds[item.kind] + " · " + id,`<div class="stack">
    ${detailsRows([["Status", status(item.status, active ? "warn": "good")], ["Booking", e(item.ref || "None")], ["Issue", e(item.note)]])}
    ${item.resolution ? notice("Outcome · " + item.resolution, "good"): ""}
    ${item.managerNote ? notice("Supervisor note · " + item.managerNote): ""}
    ${routes ?`<div class="actions">${routes}</div>`: ""}
    ${active ?`<div><label class="field-label" for="case-resolution">Resolution or handoff note</label>
      <textarea id="case-resolution" maxlength="280" rows="2"></textarea></div>${notice("", "bad", "case-error")}`: ""}</div>`,
    button("Close", "close-dialog") + (active ? button(item.status === "Waiting for supervisor" ? "Supervisor notified" : item.status === "Needs details" ? "Send more details" : "Ask supervisor", "case-escalate", id, {disabled: item.status === "Waiting for supervisor"})
      + button("Mark resolved", "case-resolve", id, {kind: "primary", glyph: "check"}): ""), true);
}
function recordCaseOutcome(id, escalate = false) {
  const item = guestCase(id);
  if (!item || item.status === "Resolved" || (escalate && item.status === "Waiting for supervisor")) return;
  const note = $("#case-resolution").value.trim();
  if (!note) { fieldProblem("case-resolution", "Enter a short note about the action taken or help needed.", "case-error"); return; }
  if (escalate) {
    const linked = liveBooking(item.ref);
    const awaitingDetails = db.requests.find(request => request.caseId === id && request.status === "Needs details");
    if (awaitingDetails) {
      awaitingDetails.detail += "\n\nAdditional details: " + note;
      awaitingDetails.status = "Pending";
    } else {
      db.requests.push({kind: "Guest case", caseId: id, title: id + " · " + caseKinds[item.kind], detail: item.note + " Handoff: " + note, screen: linked?.screen || "", status: "Pending", notes: ""});
    }
    item.status = "Waiting for supervisor";
  } else {
    resolveGuestCase(item, note);
  }
  logEvent((escalate ? "Escalated case ": "Resolved case ") + id);
  dialog.close(); render();
  notify(escalate ? "The case is in the supervisor’s approval queue.": "Case " + id + " resolved.");
}
function caseComparison(id) {
  const item = guestCase(id);
  const booking = liveBooking(item?.ref);
  if (!item) return;
  comparison = {first: item.ref, second: item.otherRef || "", screen: booking?.screen || comparison.screen, show: false, error: ""};
  dialog.close();
  openPage("bookings");
}
let exchangeRef = "", exchangeTarget = "", exchangeCase = "", exchangeSeats = [], exchangeError = "";
let exchangeFilm = "", exchangeDate = "";

function resetExchangeSelection() {
  exchangeFilm = ""; exchangeDate = ""; exchangeTarget = ""; exchangeSeats = [];
}
function goToExchange(ref = "", caseId = "") {
  if (!serviceAccess()) return;
  exchangeRef = ref; exchangeCase = caseId; exchangeError = "";
  resetExchangeSelection();
  if (dialog.open) dialog.close();
  openPage("exchanges");
}
function scheduledReplacements(booking) {
  return db.screens.filter(show => show.id !== booking.screen && show.date >= today && !halls[show.hall].fault)
    .sort((a, b) =>`${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}
function replacementSeats(show) {
  const taken = takenSeats(show.id);
  return screenSeats(show).filter(id => !taken.has(id));
}
function exchangeIssue(booking, target, seats) {
  if (!booking) return "Find an active booking first.";
  if (booking.admitted.length) return "A seat on this booking was already admitted. Ask a supervisor to review the change.";
  if (!target || target.id === booking.screen || target.date < today || halls[target.hall].fault) return "Choose an available replacement screening.";
  if (seats.length !== booking.seats.length) return "Choose one replacement seat for each original ticket.";
  const available = new Set(replacementSeats(target));
  if (new Set(seats).size !== seats.length || seats.some(id => !available.has(id))) return "A replacement seat is no longer available. Choose a different seat.";
  const before = booking.seats.map(seatInfo), after = seats.map(seatInfo);
  if (["wheel", "companion"].some(flag => before.filter(seat => seat[flag]).length > after.filter(seat => seat[flag]).length)
    || booking.hearing && !after.some(seat => seat.hearing)) return "Choose seats that keep the original wheelchair, companion or hearing-assist needs.";
  return "";
}
function changeExchangeSelection(id, value) {
  if (id === "exchange-film") exchangeFilm = value;
  if (id === "exchange-date") exchangeDate = value;
  exchangeTarget = id === "exchange-show" ? value: "";
  exchangeSeats = [];
  render(true);
  if (exchangeTarget) $("#replacement-title")?.focus({preventScroll: true});
}
function selectExchangeSeat(id) {
  const booking = liveBooking(exchangeRef), target = screenBy(exchangeTarget);
  if (!booking || !target || !replacementSeats(target).includes(id)) return;
  if (exchangeSeats.includes(id)) exchangeSeats = exchangeSeats.filter(seat => seat !== id);
  else if (exchangeSeats.length < booking.seats.length) exchangeSeats.push(id);
  else { notify("Deselect a seat before choosing another."); return; }
  exchangeSeats.sort((a, b) => a.localeCompare(b, "en", {numeric: true}));
  render(true);
}
function exchangeLookup() {
  const typed = dataValue($("#exchange-ref").value), [ref, seat] = splitTicketReference(typed);
  const booking = liveBooking(ref), replacement = currentBookingRef(ref);
  const found = booking && (!seat || booking.seats.includes(seat));
  exchangeRef = found ? ref: ""; exchangeCase = "";
  resetExchangeSelection();
  exchangeError = found ? "": replacement !== ref
    ? "This ticket was changed. Use replacement reference " + replacement + "."
    : typed ? "Booking not found. Check the ticket reference or use T1046 for training.": "Enter the reference printed on the ticket.";
  render(true);
  if (exchangeError) {
    $("#exchange-ref").value = typed;
    fieldProblem("exchange-ref", exchangeError, "exchange-error");
  } else $("#exchange-film")?.focus();
}
function exchangeQuote(booking, seats) {
  const paid = booking.paid ?? seatTotal(booking.seats);
  const price = seatTotal(seats);
  return {paid, price, difference: price - paid};
}
function exchangeAmounts({paid, price, difference}) {
  const label = difference > 0 ? "Extra to pay": difference < 0 ? "Refund due": "Price difference";
  return row("Already paid for tickets", dollars(paid)) + row("Replacement tickets", dollars(price))
    +`<div class="total"><span>${label}</span><strong>${dollars(Math.abs(difference))}</strong></div>`;
}
function exchangeScreeningFields(booking) {
  const shows = scheduledReplacements(booking);
  const titles = [...new Set(shows.map(show => show.film))].sort((a, b) => films[a].name.localeCompare(films[b].name));
  const dates = [...new Set(shows.map(show => show.date))];
  const slots = shows.filter(show => (!exchangeFilm || String(show.film) === exchangeFilm) && (!exchangeDate || show.date === exchangeDate))
    .map(show => ({show, available: replacementSeats(show).length}))
    .filter(({available}) => available >= booking.seats.length);
  return `<div class="exchange-filters">
    ${select("Movie", "exchange-film", [["", "All movies"], ...titles.map(id => [id, films[id].name])], exchangeFilm)}
    ${select("Date", "exchange-date", [["", "Any scheduled date"], ...dates.map(date => [date, fullDate(date)])], exchangeDate)}
    ${select("Showtime", "exchange-show", [["", "Select a showtime"], ...slots.map(({show, available}) => [show.id,`${films[show.film].name} · ${screenText(show)} · ${available} left`])], exchangeTarget, slots.length ? "": "disabled")}
    </div>${slots.length ? "": notice("No showtimes with enough seats match these filters. Try another movie or date.", "warn")}`;
}
function exchangesView() {
  const booking = liveBooking(exchangeRef), original = booking && screenBy(booking.screen), target = screenBy(exchangeTarget);
  const issue = exchangeIssue(booking, target, exchangeSeats);
  const complete = booking && target && exchangeSeats.length === booking.seats.length;
  const available = target ? new Set(replacementSeats(target)): null;
  const keepOriginal = booking && available && booking.seats.every(id => available.has(id));
  const lookup =`<section class="panel stack"><h2>${booking ? "Original booking": "Find the original booking"}</h2>
    <div class="stack">${field("Original booking reference", "exchange-ref", exchangeRef, "text", 'maxlength="24" autocomplete="off" placeholder="e.g. T1046"')}
    ${notice(exchangeError, "bad", "exchange-error")}<div class="actions">${button("Find booking", "exchange-lookup", "", {kind: booking ? "": "primary"})}</div></div>
    ${original ? detailsRows([["Movie", e(films[original.film].name)], ["Screening", e(screenText(original))], ["Seats", e(booking.seats.join(", "))], ["Ticket total", dollars(exchangeQuote(booking, []).paid)], ["Entry", status(booking.admitted.length ? "Already admitted": "No seats admitted", booking.admitted.length ? "warn": "good")]])
      : notice("Training example · T1046 is an unused booking with two seats.")}</section>`;
  const headingHtml = heading("Change tickets", "Choose a different movie, date or showtime for an existing booking.", button("Back to admissions", "go", "admissions", {glyph: "left"}));
  if (!booking) return headingHtml +`<div class="ops-toolbar">${lookup}</div>`;
  if (booking.admitted.length) return headingHtml +`<div class="split">${panel("Supervisor review required", notice(issue, "warn") +`<div class="actions form-actions">${button("Open a case", "new-case", "exchange|" + exchangeRef, {kind: "primary"})}</div>`)}${lookup}</div>`;
  const replacement =`<section class="panel stack" aria-label="Replacement screening">
    <h2 id="replacement-title" tabindex="-1">${target ? "Choose replacement seats": "Find a screening"}</h2>
    <details ${target ? "": "open"}><summary>${target ? "Choose a different screening": "Movie, date and showtime"}</summary>
    ${exchangeScreeningFields(booking)}</details>
    ${target ?`<div class="exchange-map">
      <div class="seat-tools"><div><strong>${e(films[target.film].name)}</strong><p class="small muted">${e(screenText(target))}</p></div>
      <div class="actions">${keepOriginal ? button("Keep original seats", "exchange-keep", "", {kind: "light slim"}): ""}<span class="small muted">${exchangeSeats.length} of ${booking.seats.length} selected</span></div></div>
      ${theatreSeatMap(target, exchangeSeats, {action: "exchange-seat"})}
    </div>`: ""}</section>`;
  const review = panel("Ticket change",`<div class="stack">${complete ? exchangeAmounts(exchangeQuote(booking, exchangeSeats)): '<p class="small muted">Choose replacement seats to see the price difference.</p>'}
    ${complete && issue ? notice(issue, "warn"): ""}
    ${button("Review ticket change", "exchange-review", "", {kind: "primary", disabled: Boolean(issue)})}
    ${button("Open a case", "new-case", "exchange|" + exchangeRef, {kind: "slim"})}</div>`, "", "exchange-review");
  return headingHtml +`<div class="split">${replacement}<aside class="stack">${review}${lookup}</aside></div>`;
}
function reviewExchange() {
  if (!serviceAccess() || page !== "exchanges") return;
  const booking = liveBooking(exchangeRef), target = screenBy(exchangeTarget);
  const issue = exchangeIssue(booking, target, exchangeSeats);
  if (issue) { notify(issue); return; }
  const quote = exchangeQuote(booking, exchangeSeats), amount = quote.difference;
  const original = screenBy(booking.screen);
  const originalText =`${films[original.film].name} · ${screenText(original)} · Seats ${booking.seats.join(", ")}`;
  const newText =`${films[target.film].name} · ${screenText(target)} · Seats ${exchangeSeats.join(", ")}`;
  const changesDelivery = !exchangeSeats.some(id => seatInfo(id).tier === "Platinum") &&
    Object.values(db.foodOrders).some(item => item.linked === exchangeRef && !item.done && item.delivery.startsWith("Deliver to seat"));
  paymentPrompt("Review ticket change",`${detailsRows([["Original", e(originalText)], ["Replacement", e(newText)]])}
    <div class="payment-breakdown">${exchangeAmounts(quote)}</div>
    ${amount > 0 ? select("Payment method", "exchange-method", [["card", "Card"], ["cash", "Cash"]], "card"): ""}
    ${amount !== 0 ? '<p class="small muted">The price difference is recorded as a simulated transaction.</p>': ""}
    ${changesDelivery ? notice("The replacement seats do not offer seat delivery. The food order will be moved to counter pickup.", "warn"): ""}
    <p class="small muted">Confirming issues replacement tickets and cancels the originals.</p>`,
    button("Back", "close-dialog") + button(amount > 0 ? "Record " + dollars(amount) + " & change tickets": amount < 0 ? "Record " + dollars( - amount) + " refund & change tickets": "Confirm ticket change",
      "exchange-confirm", String(amount), {kind: "primary", glyph: amount > 0 ? "card": "check"}));
}
function confirmExchange(quotedAmount) {
  if (!serviceAccess() || page !== "exchanges" || !dialog.open) return;
  const originalRef = exchangeRef, booking = liveBooking(originalRef), target = screenBy(exchangeTarget);
  const issue = exchangeIssue(booking, target, exchangeSeats);
  if (issue) { dialog.close(); render(); notify(issue); return; }
  const quote = exchangeQuote(booking, exchangeSeats), amount = quote.difference;
  if (String(amount) !== String(quotedAmount)) {
    dialog.close(); render(); notify("The price changed. Review the new total before confirming."); return;
  }
  const method = amount > 0 ? $("#exchange-method", dialog)?.value: amount < 0 ? "refund": "none";
  if (amount > 0 && !["card", "cash"].includes(method)) {
    $("#payment-dialog-error", dialog).textContent = "Choose cash or card for the price difference.";
    return;
  }
  const newRef = "T" + (++db.serial), platinum = exchangeSeats.filter(id => seatInfo(id).tier === "Platinum");
  db.bookings[newRef] = {...booking, screen: target.id, seats: [...exchangeSeats], admitted: [], paid: quote.price, previousRef: originalRef,
    exchangeSettlement: {amount, method, recordedAt: Date.now()}};
  booking.exchangedTo = newRef;
  if (method === "cash" && amount > 0) recordTillCash(newRef, amount);
  for (const item of Object.values(db.foodOrders)) {
    if (item.done || item.linked !== originalRef) continue;
    item.linked = newRef;
    if (item.delivery.startsWith("Deliver to seat")) item.delivery = platinum.length ? "Deliver to seats " + platinum.join(", "): "Counter pickup";
  }
  for (const device of Object.values(db.devices)) if (device.loan?.ref === originalRef) device.loan.ref = newRef;
  const item = guestCase(exchangeCase);
  if (item && item.status !== "Resolved") resolveGuestCase(item, "Changed tickets from " + originalRef + " to " + newRef + ".");
  const settlement = amount > 0 ? methodNames[method] + " payment " + dollars(amount): amount < 0 ? "Refund " + dollars( - amount): "No price difference";
  logEvent(`Changed tickets ${originalRef} to ${newRef} · ${films[target.film].name} · ${screenText(target)} · ${settlement}`);
  goToExchange(newRef);
  showCodes(newRef);
  notify("Tickets changed. Use the replacement references for entry.");
}
function openAdmission(ref) {
  if (dialog.open) dialog.close();
  const item = liveBooking(ref);
  if (item) admission.screen = item.screen;
  admission.ref = ref;
  openPage("admissions");
  findTicket();
}
function scanAdmission() {
  modal("Scan ticket QR code", '<p class="small muted">For demo tickets, use the printed reference below the QR.</p>' + cameraControls(), button("Use manual lookup", "close-dialog"));
  dialog.dataset.scanTarget = "ticket";
  revealCamera();
}

function screeningOptions() {
  return db.screens.map(s => [s.id,`${films[s.film].name} · ${shortDate(s.date)} · ${timeLabel(s.time)} · ${halls[s.hall].name}`]);
}
function admissionsView() {
  const show = screenBy(admission.screen) || db.screens.find(s => !halls[s.hall].fault), info = admission.result && liveBooking(admission.result.ref);
  const result = info ? admissionResult(admission.result.ref, admission.result.seat):`<section class="panel stack"><h2>Ticket details</h2><p class="small muted">Enter a reference or scan a ticket to check its venue, screening and entry status.</p>${notice("Training example: T1042 matches Sunrise on the Reaping at 7:30 PM.")}</section>`;
  return heading("Admissions", "Check the screening and confirm entry for each seat.", button("Change tickets", "open-exchange", "", {glyph: "ticket"}))
    +`<div class="split"><section class="panel stack"><div>
    ${select("Screening at this door", "door-screen", screeningOptions(), show.id)}</div>
    ${show.moved ? notice(`Screening moved to ${halls[show.hall].name}. Existing tickets remain valid.`, "good"): ""}
    ${halls[show.hall].fault ? notice("Theatre is out of service. Check the new location with a supervisor.", "warn"): ""}
    ${admission.unreadable ? notice("QR code unreadable. Ticket validity is still unknown. Type the printed reference below.", "warn"): ""}
    <form id="admission-form" class="stack">
      ${field("Scan or type a ticket reference", "admission-ref", admission.ref, "text", 'autocomplete="off" maxlength="24" placeholder="e.g. T1042 or T1042-H2"')}
      ${notice(admission.error, "bad", "admission-error")}
      <div class="actions"><button class="btn primary" type="submit">${icon("search")}Check ticket</button>
      ${button("Scan ticket QR code", "scan-admission", "", {kind: "light", glyph: "scan"})}${button("Simulate unreadable scan", "unreadable", "", {kind: "slim"})}${admission.error || admission.unreadable ? button("Open a case", "new-case", "entry", {kind: "slim"}): ""}</div>
    </form></section><div id="admission-result" class="stack">${result}</div></div>`;
}
function admissionResult(ref, oneSeat) {
  const ticket = liveBooking(ref), bookedShow = screenBy(ticket.screen), door = screenBy(admission.screen);
  const matches = ticket.screen === door?.id && !halls[door?.hall]?.fault;
  const seats = oneSeat ? [oneSeat]: ticket.seats;
  const left = seats.filter(id => !ticket.admitted.includes(id));
  const screeningMatch = matches ? left.length ? status("Valid for this screening", "good"): status("Already admitted", "warn") : status("Screening mismatch or unavailable", "bad");
  return panel(ref, detailsRows([["Cinema", e(cinema)], ["Screening", e(films[bookedShow.film].name)],
    ["Date & time", e(fullDate(bookedShow.date) + " · " + timeLabel(bookedShow.time))], ["Theatre", e(halls[bookedShow.hall].name)]])
    +`<div class="section-rule">${matches ? "": notice(ticket.screen === door?.id ? "Wait for a supervisor to confirm the new theatre.": "This ticket belongs to a different screening. Direct the guest to the location and time listed above.", "warn")}${seats.map(id =>`<div class="summary-line"><span>Seat ${id}</span>${ticket.admitted.includes(id) ? status("Admitted", "good"): matches ? button("Admit " + id, "admit", ref + "|" + id, {kind: "primary slim"}): status("Entry not recorded")}</div>`).join("")}</div>`
    +`<div class="actions section-rule">${!matches && !halls[bookedShow.hall].fault ? button("Switch to booked screening", "door-match", ref, {kind: "light"}): ""}
    ${button("Show tickets", "codes", ref, {kind: "slim", glyph: "barcode"})}
    ${button("Change film, date or time", "open-exchange", ref, {kind: "light", disabled: ticket.admitted.length > 0})}
    ${button("Open a case", "new-case", "entry|" + ref, {kind: "slim"})}</div>`, screeningMatch);
}
function findTicket() {
  const value = dataValue($("#admission-ref").value);
  if (value === demoQrValue) {
    admission.ref = "";
    admission.result = null;
    admission.unreadable = false;
    admission.error = "Enter the ticket’s reference printed below the demo QR.";
    render(true);
    fieldProblem("admission-ref", admission.error, "admission-error");
    return;
  }
  admission.ref = value;
  const [ref, seat] = splitTicketReference(value);
  const record = liveBooking(ref);
  const replacement = currentBookingRef(ref);
  if (!record || seat && !record.seats.includes(seat)) {
    admission.result = null;
    admission.error = replacement !== ref ? "These tickets were changed. Look up " + replacement + ".": value ? "Ticket not found. Check the reference and seat number on the ticket.": "Enter the reference printed under the QR code.";
    render(true); fieldProblem("admission-ref", admission.error, "admission-error"); return;
  }
  admission.error = ""; admission.unreadable = false; admission.result = {ref, seat};
  render();
  $("#admission-result").setAttribute("tabindex", "-1"); $("#admission-result").focus();
}
function admit(value) {
  const [ref, seat] = value.split("|"), item = liveBooking(ref), show = screenBy(item?.screen);
  if (!item || item.screen !== admission.screen || halls[show.hall].fault || !item.seats.includes(seat) || item.admitted.includes(seat)) return;
  item.admitted.push(seat); logEvent("Admitted " + ref + " · " + seat + " · " + halls[show.hall].name); render(); notify(`Seat ${seat} admitted. Direct the guest to ${halls[show.hall].name}.`);
}
function comparisonView() {
  return heading("Seat disputes", "Compare both bookings against the screening the guests are attending.")
    +`<div class="stack"><section class="panel"><form id="compare-form">
    <div class="fields three">${select("Current screening", "dispute-screen", screeningOptions(), comparison.screen)}
    ${field("First booking reference", "compare-first", comparison.first, "text", 'autocomplete="off" maxlength="20"')}
    ${field("Second booking reference", "compare-second", comparison.second, "text", 'autocomplete="off" maxlength="20"')}</div>
    <div class="actions form-actions"><button type="submit" class="btn primary">${icon("search")}Compare bookings</button>${notice(comparison.error, "bad", "compare-error")}</div>
    </form></section>${comparison.show ? compareResults(): ""}</div>`;
}
function compareResults() {
  const refs = [comparison.first, comparison.second], tickets = refs.map(ref => db.bookings[ref]), shows = tickets.map(t => screenBy(t.screen));
  const request = db.requests[db.comparisons[refs.slice().sort().join("|")]];
  const values = [
    ["Film", ...shows.map(s => films[s.film].name)], ["Date", ...shows.map(s => fullDate(s.date))],
    ["Time", ...shows.map(s => timeLabel(s.time))], ["Theatre", ...shows.map(s => halls[s.hall].name)],
    ["Seats", ...tickets.map(t => t.seats.join(", "))], ["Payment", ...tickets.map(t => dollars(t.paid) + " paid")],
    ["Entry recorded", ...tickets.map(t => t.admitted.join(", ") || "None")]
  ];
  const matched = tickets.map((t, i) => t.screen === comparison.screen ? refs[i]: "").filter(Boolean);
  const overlap = tickets[0].seats.filter(id => tickets[1].seats.includes(id));
  let next = "";
  if (matched.length === 1) next =`${matched[0]} matches the current screening. Verify that guest’s seat and refer the other guest to the box office for booking help.`;
  else if (!matched.length) next = "Neither booking matches the current screening. Check the dates and ask a supervisor for help if needed.";
  else next = overlap.length ? "Both bookings claim " + overlap.join(", ") + ". Ask a supervisor to review before moving either guest.": "Both bookings match the screening and list different seats.";
  return panel("Booking comparison",`<div class="table-scroll"><table><thead><tr><th scope="col">Details</th>${refs.map((ref, i) =>`<th scope="col">${e(ref)}<br>${tickets[i].screen === comparison.screen ? status("Matches current screening", "good"): status("Different screening", "warn")}</th>`).join("")}</tr></thead>
    <tbody>${values.map(([label, a, b]) =>`<tr${a !== b ? ' class="match"': ""}><th scope="row">${label}</th><td>${e(a)}</td><td>${e(b)}</td></tr>`).join("")}</tbody></table></div>
    <div class="stack" style="padding:10px 12px">${notice(next, matched.length === 1 ? "good": "warn")}
    ${request ? status(request.status, approvalTone(request.status)) : ""}
    ${request?.notes ? notice("Supervisor note · " + request.notes) : ""}
    ${request?.status === "Needs details" ? field("Additional details", "comparison-details", "", "text", 'maxlength="280" required') + notice("", "bad", "comparison-details-error") : ""}
    <div class="actions">${!request || request.status === "Needs details" ? button(request ? "Send more details" : "Request supervisor help", "escalate", "", {kind: "light", glyph: "approval"}) : ""}${button("Open a case", "new-case", "seat|" + refs[0], {kind: "slim"})}</div></div>`, "", "flush");
}
function compareBookings() {
  const first = dataValue($("#compare-first").value), second = dataValue($("#compare-second").value);
  comparison = {...comparison, first, second, screen: $("#dispute-screen").value, show: false, error: ""};
  let invalid = "";
  if (!liveBooking(first)) invalid = "compare-first";
  else if (!liveBooking(second) || first === second) invalid = "compare-second";
  if (invalid) {
    comparison.error = first === second && db.bookings[first] ? "Enter a different reference for the second guest.": "Booking not found. Check the printed reference.";
    render(true); fieldProblem(invalid, comparison.error, "compare-error"); return;
  }
  comparison.show = true; render();
}
function escalateComparison() {
  if (!serviceAccess() || !comparison.show) return;
  const key = [comparison.first, comparison.second].sort().join("|");
  const request = db.requests[db.comparisons[key]];
  if (request) {
    if (request.status !== "Needs details") return;
    const note = $("#comparison-details")?.value.trim();
    if (!note || note.length > 280) {
      fieldProblem("comparison-details", "Enter up to 280 characters about the dispute.", "comparison-details-error");
      return;
    }
    request.detail += "\n\nAdditional details: " + note;
    request.status = "Pending";
    logEvent("Sent more details for bookings " + comparison.first + " and " + comparison.second);
    render(true); notify("Details sent. The request is back in the Approval queue.");
    return;
  }
  const show = screenBy(comparison.screen);
  db.comparisons[key] = db.requests.length;
  db.requests.push({kind: "Booking", title:`Seat dispute · ${comparison.first} and ${comparison.second}`,
    detail:`Compare these bookings against ${films[show.film].name}, ${screenText(show)}.`,
    refs: [comparison.first, comparison.second], screen: show.id, status: "Pending", notes: ""});
  logEvent("Requested supervisor review for bookings " + comparison.first + " and " + comparison.second);
  render(true); notify("Supervisor request recorded.");
}
function deviceStatus(device) {
  if (device.state === "Issued") return status("With guest", "good");
  if (device.state === "Out of service" || device.test === "Failed") return status("Out of service", "bad");
  if (device.state === "Needs charging" || device.battery < 25) return status("Needs charging", "warn");
  return ready(device) ? status("Ready to issue", "good"): status("Listening check needed", "warn");
}
function devicesView() {
  const items = Object.entries(db.devices);
  const readyCount = items.filter(([, item]) => ready(item)).length;
  const loanCount = items.filter(([, item]) => item.state === "Issued").length;
  return heading("Hearing-assist devices", "Track checked units, guest loans, returns and replacements.")
    +`<div class="stats">${stat(readyCount, "Ready to issue")}${stat(loanCount, "With guests")}${stat(items.length - readyCount - loanCount, "Need attention")}</div>
    <div class="inventory-grid">${items.map(([id, item]) =>`<section class="panel stack">
      <div class="panel-top"><h2>${e(id)}</h2>${deviceStatus(item)}</div>
      ${detailsRows([["Battery", item.battery + "%"], ["Listening test", e(item.test)],
        ["Booking", e(item.loan?.ref || "—")], ["Support", e(item.support || "None")]])}
      <div class="actions">${button("Manage " + id, "device", id, {kind: "light slim"})}
      ${item.state === "Issued" ? button("Replace device", "device-replace", id, {kind: "slim"}): ""}</div></section>`).join("")}</div>`;
}
function deviceView() {
  const item = db.devices[chosenDevice], issued = item.state === "Issued";
  return heading(chosenDevice, "Hearing-assist device · Guest Services", button("Back to devices", "go", "devices", {glyph: "left"}))
    +`<div class="split equal">
    ${panel("Device checks", detailsRows([["Status", deviceStatus(item)], ["Battery", item.battery + "%"],
       ["Listening test", e(item.test)], ["Support", e(item.support || "None")]])
       +`<div class="actions section-rule">${!issued ? button("Record listening test", "device-test", "", {kind: "light", disabled: item.battery < 25 || item.state !== "Available"})
       + button("Mark charged", "device-state", "charge", {kind: "slim", disabled: item.state === "Out of service"})
       + (item.state === "Out of service" ? button("Return from service", "device-state", "service-return", {kind: "slim"}): button("Mark out of service", "device-state", "out", {kind: "slim"})): ""}</div>`)}
    <div class="stack">${panel("Guest handoff",`<div class="stack">${notice(issued ? "Loaned to " + (item.loan?.ref || "a guest") + ". Record its return or choose a checked replacement.": ready(item) ? "This device is ready. Link the loan to the guest’s booking.": "Record a passing listening test before handing this device to a guest.", issued || ready(item) ? "good": "warn")}
        <div class="actions">${issued ? button("Record return", "device-state", "return", {kind: "primary"}) + button("Replace device", "device-replace", chosenDevice, {kind: "light"}): button("Issue to guest", "device-loan", chosenDevice, {kind: "primary", disabled: !ready(item)})}</div></div>`)}
    ${panel("Technical support", button(item.support ? "Update support request": "Request technical support", "device-support", "", {glyph: "help"}))}</div></div>`;
}
function setDeviceState(action) {
  const item = db.devices[chosenDevice];
  if (!item) return;
  const wasIssued = item.state === "Issued";
  if (action === "return" && wasIssued) {
    item.state = item.battery >= 25 ? "Available": "Needs charging"; item.test = "Not checked"; delete item.loan;
  } else if (action === "service-return" && item.state === "Out of service") {
    item.state = item.battery >= 25 ? "Available": "Needs charging"; item.test = "Not checked"; item.support = "";
  } else if (action === "charge" && !wasIssued && item.state !== "Out of service") {
    item.battery = 100; item.test = "Not checked"; item.state = "Available";
  } else if (action === "out" && !wasIssued) {
    item.state = "Out of service"; item.test = "Not checked";
  } else return;
  logEvent(chosenDevice + " · " + ({return: "returned by guest", "service-return": "returned from service", charge: "charge recorded", out: "marked out of service"})[action]);
  render(true);
  notify(chosenDevice + " updated.");
}
function loanDevice(id) {
  if (!ready(db.devices[id])) return;
  modal("Issue " + id,`<div class="stack">${field("Guest booking reference", "loan-ref", "", "text", 'maxlength="24" autocomplete="off" placeholder="e.g. T1042"')}
    <p class="small muted">Hand the checked device to the guest after confirming the booking.</p>${notice("", "bad", "loan-error")}</div>`,
    button("Cancel", "close-dialog") + button("Confirm handoff", "device-loan-confirm", id, {kind: "primary"}));
}
function confirmLoan(id) {
  const unit = db.devices[id], ref = dataValue($("#loan-ref").value);
  if (!liveBooking(ref)) { fieldProblem("loan-ref", "Enter a valid active booking reference.", "loan-error"); return; }
  if (!ready(unit)) { $("#loan-error").textContent = "That device is no longer ready to issue."; return; }
  unit.state = "Issued"; unit.loan = {ref, at: Date.now()};
  logEvent("Issued " + id + " to booking " + ref);
  dialog.close(); render(); notify(id + " has been issued.");
}
function replaceDevice(id) {
  const unit = db.devices[id];
  if (unit?.state !== "Issued") return;
  const replacements = Object.entries(db.devices).filter(([, item]) => ready(item)).map(([id]) => [id, id + " · Ready to issue"]);
  modal("Replace " + id,`<div class="stack">${notice(unit.loan?.ref ? "Guest booking · " + unit.loan.ref: "Guest loan · " + id)}
     ${replacements.length ? select("Checked replacement", "replacement-id", replacements, replacements[0][0]): notice("There are no ready replacements. Record a listening check on another unit first.", "warn")}
     ${field("Reason for replacement", "replacement-reason", "No sound from receiver", "text", 'maxlength="120"')}
     ${notice("", "bad", "replacement-error")}</div>`,
     button("Cancel", "close-dialog") + button("Confirm replacement", "device-swap", id, {kind: "primary", disabled: !replacements.length}));
}
function confirmReplacement(id) {
  const old = db.devices[id], replacementId = $("#replacement-id")?.value;
  const replacement = db.devices[replacementId], reason = $("#replacement-reason").value.trim();
  if (!reason) { fieldProblem("replacement-reason", "Record why the guest needs a replacement.", "replacement-error"); return; }
  if (old?.state !== "Issued" || !replacement || !ready(replacement)) { $("#replacement-error").textContent = "Choose a currently checked replacement."; return; }
  replacement.state = "Issued";
  replacement.loan = {ref: old.loan?.ref || "", at: Date.now()};
  old.state = "Out of service"; old.test = "Failed"; old.support = reason; delete old.loan;
  const item = db.cases.find(entry => entry.kind === "device" && entry.device === id && entry.status !== "Resolved");
  if (item) resolveGuestCase(item, "Replaced " + id + " with " + replacementId + ". " + reason);
  logEvent("Replaced " + id + " with " + replacementId + (replacement.loan.ref ? " · " + replacement.loan.ref: "") + " · " + reason);
  dialog.close(); openPage("devices"); notify(replacementId + " issued. " + id + " is out of service.");
}

function deviceTest() {
  modal("Record a physical listening test", '<p>Turn on the device and listen through the headset. Record the result after you check the sound.</p>',
    button("Cancel", "close-dialog") + button("Test failed", "test-result", "Failed", {kind: "danger"}) + button("Test passed", "test-result", "Passed", {kind: "primary"}));
}
function testResult(result) {
  const item = db.devices[chosenDevice];
  if (item.battery < 25 || item.state !== "Available") return;
  item.test = result;
  if (result === "Failed") { item.state = "Out of service"; item.support = "Listening test failed"; }
  dialog.close(); logEvent(chosenDevice + " listening test · " + result.toLowerCase()); render(); notify(`${chosenDevice} physical test: ${result.toLowerCase()}.`);
}
function deviceSupport() {
  const suggested = db.devices[chosenDevice].support || (db.devices[chosenDevice].battery < 25 ? "Device needs charging.": "Please check the device and headset.");
  modal("Request technical support",`<p class="small muted" style="margin-bottom:7px">Request for ${chosenDevice} · Guest services</p>
    <label for="support-note" class="field-label">Issue or test result</label><textarea id="support-note" maxlength="240" rows="3">${e(suggested)}</textarea>${notice("", "bad", "support-error")}`,
    button("Cancel", "close-dialog") + button("Record request", "save-support", "", {kind: "primary"}));
}
function saveSupport() {
  const note = $("#support-note").value.trim();
  if (!note) { fieldProblem("support-note", "Enter what support needs to check.", "support-error"); return; }
  db.devices[chosenDevice].support = note; dialog.close(); logEvent("Support requested for " + chosenDevice + " · " + note); render(); notify(`Support request recorded for ${chosenDevice}.`);
}
