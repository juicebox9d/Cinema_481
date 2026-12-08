"use strict";

// Action routing, event handlers and workspace startup.

const helpItems = [
  ["Find a movie", "Search by title or choose a showtime on the dashboard. Press Alt+M to open Movies and focus the search."],
  ["Message a supervisor", "From either staff dashboard, choose Send message. For a decision, select Request supervisor review. Check the result under Messages to supervisor. The Supervisor receives messages and requests in the same browser and site."],
  ["Pause a sale", "Use Save & pause order in the order summary. Open Saved orders and choose Resume. Press Alt+R to jump to Saved orders."],
  ["Check admission", "Choose Guest Services, open Admissions and enter the reference under the ticket QR code. T1042-H2 is a training ticket. Alt+V opens Admissions."],
  ["Print or show a ticket", "After payment, the print screen shows a demo QR and entry reference for each seat. Print ticket runs the demo print and shows confirmation."],
  ["Take cash or split payments", "Use Pay now to enter exact, rounded or custom cash. The cash dialog shows change before print. Split payments record the first and second amounts separately."],
  ["Use a training gift card", "In Gift card, enter DEMO20 or DEMO50, or use the demo card button. Enter a custom amount or apply the available balance and pay the remainder separately."],
  ["Seat map key", "Each label in the key explains a seat color, symbol or pattern. The headphones and teal underline mean hearing assist."],
  ["Replace a hearing-assist device", "As Guest Services, open case C-101. Replace HA-04 with checked device HA-03. The old unit goes out of service and the loan stays with the booking."],
  ["Change tickets", "Look up T1046 under Change tickets, choose a movie, date and showtime, then choose replacement seats. Review any price difference before confirming. Use the replacement references for entry."],
  ["Close the till", "As Supervisor, open Close till at the end of the shift. Enter the cash counted in the drawer and choose Compare. If it differs, recount, then record the discrepancy with a note; it becomes a case for review."],
  ["Move a screening", "As Supervisor, open Screenings and choose Move. Only theatres that fit are selectable. If none is free at the booked time, the page suggests the nearest later showtime."],
  ["Lock the workspace",`The workspace locks after two idle minutes. Press Alt+L to demonstrate immediately. Use training PIN ${trainingPin} to resume.`],
  ["Review screening demand", "As Supervisor, open Demand analytics, select a date, and compare occupancy by film and screening."]
];
function helpResults() {
  const found = helpItems.filter(item => item.join(" ").toLowerCase().includes(helpQuery.trim().toLowerCase()));
  return found.length ? found.map(([title, body]) =>`<div class="review-line"><div><strong>${title}</strong><p>${body}</p></div></div>`).join(""): '<p class="empty">No matching help topics. Try “payment”, “ticket” or “seat”.</p>';
}
function helpView() {
  return heading("Help & shortcuts", "Find instructions for common counter and guest-service tasks.")
    +`<section class="panel stack">${search("Search help", "help-search", helpQuery)}<div id="help-results">${helpResults()}</div>
    <details><summary>Training data</summary><p class="small muted">Bookings, payments and device updates are simulated and saved in this browser. Training records can be reset to the starting scenario.</p>
    ${button("Reset training records", "reset-demo", "", {kind: "danger slim"})}</details></section>`;
}
function resetDemo() {
  modal("Reset training records?", '<p>This clears bookings, payments and staff changes made in this browser and returns to the original training scenario.</p>',
    button("Cancel", "close-dialog") + button("Reset records", "confirm-reset", "", {kind: "danger"}));
}
const views = {
  dashboard, movies: moviesView, screening: screeningView, seats: seatsView, food: foodView, payment: paymentView, issued: issuedView, saved: savedView,
  admissions: admissionsView, bookings: comparisonView, cases: casesView, exchanges: exchangesView, devices: devicesView, device: deviceView, screenings: screeningsView, move: moveView,
  schedule: scheduleView, employees: employeesView, access: accessView, approvals: approvalsView, messages: staffMessagesView, analytics: analyticsView, audit: auditView, till: tillView, help: helpView
};
function advance(stage) {
  if (stage === "seats" && activeScreen()?.date === showDay && !halls[activeScreen().hall].fault) openOrder(stage);
  if (stage === "payment" && (order().kind === "food" ? countItems(order().cart) > 0 : order().seats.length > 0)) { pendingEdit = ""; openOrder(stage); }
}
function editStep(stage) {
  if (locked()) return;
  const sale = order();
  if (stage === "screening" && !sale.film && sale.film !== 0) return;
  if (stage === "seats" && !sale.screen) return;
  if (stage === "movies") pendingEdit = "";
  openOrder(stage);
}
const actions = {
  go: openPage, nav: navigate, menu: () => { $("#menu-button").setAttribute("aria-expanded", String(document.body.classList.toggle("menu-open"))); },
  "sign-out": signOut,
  new: kind => requestNew(kind), "start-screen": id => requestNew("ticket", id), "resume-active": resumeActive,
  "create-new": arg => createNew(...arg.split("|")), "resume-recent": resumeRecent,
  "close-dialog": () => dialog.close(), pause: () => pauseDialog(), "pause-confirm": confirmPause, restore,
  "stage-film": changeStageFilm, "stage-step": arg => changeStageFilm(arg, true),
  "toggle-grid": () => { browseGrid = !browseGrid; movieQuery = ""; moviePage = 0; render(true); },
  "movie-page": delta => { moviePage += Number(delta); render(true); }, "select-film": id => selectFilm(Number(id)),
  "poster-sale": id => {const i = Number(id), o = order(); if (!o) {createNew("ticket"); selectFilm(i)} else if (o.kind === "ticket" && !locked()) selectFilm(i); else requestNew("ticket", screeningsToday(i).find(show => !halls[show.hall].fault)?.id || "")},
  "promo-apply": () => applyPromo(),
  deliver: handOffFood,
  "cash-take": id => takeCash(Number(id)),
  "cash-custom": () => { $("#cash-custom", dialog).hidden = false; $("#cash-received", dialog).focus(); },
  "cash-record": () => takeCash(toCents($("#cash-received", dialog).value), true),
  "cash-done": finishPayment,
  "gift-scan": revealCamera, "camera-open": openCamera,
  "camera-close": () => { stopCamera(); $("#camera-video", dialog).hidden = true; $("#camera-area", dialog).hidden = true; },
  "gift-demo": id => { selectedGift = id; giftDialog(); }, "gift-new": () => { selectedGift = ""; giftDialog(); },
  "gift-lookup": lookupGift, "gift-use": id => applyGift(Number(id)),
  "gift-custom": () => applyGift(toCents($("#gift-amount", dialog).value)),
  "card-confirm": () => { if (recordTender("card", remaining())) finishPayment(); },
  "promo-remove": () => { if (locked())return; delete order().promo; persist(); render(true); payNow(); },
  "pay-split": beginSplit, "split-confirm": confirmSplit, "split-final": splitFinal,

  "show-day": date => { showDay = date; render(true); }, "select-screen": pickScreen, "apply-change": () => { const update = pendingConfirmation; pendingConfirmation = null; dialog.close(); update?.(); },
  stage: advance, "edit-step": editStep, "seat-filter": id => { seatFilter = seatFilter === id ? "": id; render(true); showSeatIfSet(); },
  seat: toggleSeat, "seat-next": seatNext, "food-category": cat => { foodCategory = cat; render(true); }, qty: changeQty,
  unlink: () => { order().linked = ""; order().delivery = "pickup"; persist(); render(); },
  delivery: mode => { if (mode === "pickup" || eligibleDelivery().length) { order().delivery = mode; persist(); render(true); } },
  "review-edit": stage => { pendingEdit = "payment"; editStep(stage); },
  method: method => { order().method = method; resetTender(); persist(); render(true); },
  "pay-now": payNow, "pay-method": showPaymentMethod,
  resolve: resolveTender, "resolve-result": settle, issue, customer: customerView, print: printOrder, codes: showCodes,
  unreadable: () => { admission.error = ""; admission.ref = ""; admission.unreadable = true; admission.result = null; render(); $("#admission-ref").focus(); },
  "new-case": newCase, "save-case": saveCase, "open-case": openCase,
  "case-escalate": id => recordCaseOutcome(id, true), "case-resolve": recordCaseOutcome,
  "case-admit": openAdmission, "scan-admission": scanAdmission, "door-match": openAdmission,
  "case-compare": caseComparison, "case-device": id => { const item = guestCase(id); dialog.close(); if (item?.device && db.devices[item.device]) { chosenDevice = item.device; openPage("device"); } else openPage("devices"); },
  "case-exchange": id => goToExchange(guestCase(id)?.ref || "", id),
  "open-exchange": goToExchange,
  "exchange-lookup": exchangeLookup,
  "exchange-keep": () => { exchangeSeats = [...liveBooking(exchangeRef).seats]; render(true); },
  "exchange-seat": selectExchangeSeat,
  "exchange-review": reviewExchange, "exchange-confirm": confirmExchange,
  "device-loan": loanDevice, "device-loan-confirm": confirmLoan, "device-replace": replaceDevice, "device-swap": confirmReplacement,
  admit, escalate: escalateComparison, device: id => { chosenDevice = id; openPage("device"); }, "device-state": setDeviceState,
  "device-test": deviceTest, "test-result": testResult, "device-support": deviceSupport, "save-support": saveSupport,
  "move-filter": () => { moveFilter = !moveFilter; render(true); }, "edit-move": id => { if (dialog.open) dialog.close(); chosenMove = id; chosenHall = ""; chosenTime = ""; openPage("move"); },
  "pick-hall": id => { chosenHall = id; chosenTime = ""; render(true); }, "pick-alt": arg => { [chosenHall, chosenTime] = arg.split("|"); render(true); }, "staff-fault": staffFault, "confirm-move": verifyMove, "save-move": saveMove,
  "compose-staff-message": () => composeStaffMessage(), "send-staff-message": sendStaffMessage, "read-staff-message": openStaffMessage,
  "message-more-details": staffMessageDetails, "send-message-details": sendStaffMessageDetails,
  "edit-access": id => { chosenEmployee = Number(id); openPage("access"); }, "save-access": saveAccess,
  week: delta => { calendarOffset = Number(delta) ? calendarOffset + Number(delta): 0; render(true); }, shift: shiftDialog, "save-shift": saveShift,
  "till-close": () => closeTill(false), "till-case": () => closeTill(true), "till-recount": () => { tillResult = null; render(true); $("#till-count")?.focus(); }, "till-reset": () => { tillLog().closed = null; tillResult = null; tillCount = ""; persist(); render(true); },
  "view-request": viewRequest, decision: makeDecision, "reset-demo": resetDemo,
  "confirm-reset": () => { db = seed(); clearStaffMessages(); admission = {ref: "", screen: "0-0-1", result: null, error: "", unreadable: false}; comparison = {first: "BK-301", second: "BK-302", screen: "spider-first", show: false, error: ""}; pendingEdit = ""; calendarOffset = 0; moveFilter = false; scheduleQuery = ""; helpQuery = ""; persist(); dialog.close(); openPage("dashboard"); notify("Training records reset."); }
};
function showSeatIfSet() { if (currentSeat) showSeat(currentSeat); }
document.addEventListener("click", event => {
  const control = event.target.closest("button[data-do]");
  if (!activeAccount || sessionLocked || !control || control.disabled) return;
  actions[control.dataset.do]?.(control.dataset.id || "");
});
document.addEventListener("input", event => {
  if (!activeAccount) return;
  const {id, value} = event.target;
  if (id === "movie-search") { movieQuery = value; moviePage = 0; $("#film-results").innerHTML = programmeResults(); }
  if (id === "audit-search") { auditQuery = value; $("#audit-rows").innerHTML = auditRows(); }
  if (id === "staff-search") { scheduleQuery = value; $("#schedule-table").innerHTML = scheduleTable(); }
  if (id === "shift-start" || id === "shift-end") clearShiftError();
  if (id === "till-count") tillCount = value;
  if (id === "help-search") { helpQuery = value; $("#help-results").innerHTML = helpResults(); }
  if (event.target.closest?.('dialog[data-payment-prompt="true"]') && event.target.hasAttribute("aria-invalid")) {
    event.target.removeAttribute("aria-invalid"); event.target.removeAttribute("aria-describedby");
    $("#payment-dialog-error", dialog).textContent = "";
  }
  if (["staff-message-subject", "staff-message-text"].includes(id) && event.target.hasAttribute("aria-invalid")) {
    event.target.removeAttribute("aria-invalid");
    event.target.removeAttribute("aria-describedby");
    $("#staff-message-error").textContent = "";
  }
  if (id === "admission-ref") { admission.ref = value; admission.result = null; $("#admission-result").innerHTML = ""; }
});
document.addEventListener("change", event => {
  if (!activeAccount) return;
  const {id, value, checked} = event.target;
  if (["exchange-film", "exchange-date", "exchange-show"].includes(id)) changeExchangeSelection(id, value);
  if (id === "schedule-screen-date") { schedulingDate = value; render(true); }
  if (id === "analytics-date") { demandDate = value; render(true); }
  if (id === "hearing-request") { order().hearing = checked; if (checked) seatFilter = "hearing"; persist(); render(true); showSeatIfSet(); }
  if (id === "door-screen") { admission.screen = value; admission.error = ""; render(true); }
  if (id === "shift-off") {
    $("#shift-start").disabled = checked; $("#shift-end").disabled = checked;
    clearShiftError();
  }
});
window.addEventListener("storage", event => {
  const reviewingBookings = page === "bookings" && comparison.show && !document.activeElement?.closest?.("input, select");
  if (event.key === storageKey && activeAccount && !dialog.open && (["dashboard", "approvals", "cases"].includes(page) || reviewingBookings) && !storageUnavailable) {
    loadWorkspace();
    render(true);
    return;
  }
  if (!event.key?.startsWith(staffMessagePrefix)) return;
  const id = event.key.slice(staffMessagePrefix.length);
  const existing = staffMessages.has(id);
  const message = readStaffMessageRecord(event.newValue);
  if (message) staffMessages.set(id, message);
  else staffMessages.delete(id);
  if (activeAccount && !dialog.open && (page === "approvals" || page === "dashboard" && mayManage())) render(true);
  else refreshStaffMessageViews();
  if (mayManage() && message && !message.read && !existing) notify("New message from " + message.from + ". Open Staff messages.");
});
document.addEventListener("submit", event => {
  if (!activeAccount) return;
  const handlers = {"link-form": linkBooking, "admission-form": findTicket, "compare-form": compareBookings, "till-form": compareTill, "pause-form": confirmPause};
  const handler = handlers[event.target.id];
  if (handler) { event.preventDefault(); handler(); }
});
main.addEventListener("pointerover", event => {
  const seat = event.target.closest("[data-do=seat]");
  if (seat) showSeat(seat.dataset.id);
});
main.addEventListener("focusin", event => {
  const seat = event.target.closest("[data-do=seat]");
  if (seat) showSeat(seat.dataset.id);
});
document.addEventListener("keydown", event => {
  if (!activeAccount) return;
  if (!sessionLocked && event.key === "Enter" && !event.isComposing && event.target.id === "exchange-ref") {
    event.preventDefault();
    exchangeLookup();
    return;
  }
  if (sessionLocked || dialog.open || !event.altKey || event.ctrlKey || event.metaKey) return;
  const key = (event.code || "").startsWith("Key") ? event.code.slice(3).toLowerCase(): event.key.toLowerCase();
  if (key === "m") {
    event.preventDefault();
    if (order()?.kind === "ticket" && !locked()) editStep("movies");
    else if (!order()) createNew("ticket");
    else requestNew("ticket");
    $("#movie-search")?.focus();
  }
  if (key === "r") { event.preventDefault(); openPage("saved"); }
  if (key === "v") { event.preventDefault(); if (!serviceAccess()) { notify("Alt+V opens Admissions for Guest Services and Supervisors. Sign in with one of those roles."); return; } openPage("admissions"); $("#admission-ref")?.focus(); }
});
function startWorkspace() {
  loadWorkspace();
  $("#brand-icon").innerHTML = icon("ticket");
  $("#login-brand-icon").innerHTML = icon("ticket");
  $("#help-link").insertAdjacentHTML("afterbegin", icon("help"));
  $("#work-date").textContent = fullDate(today);
  loadStaffMessages();
  idleSession = setupIdleLock();
  setupSignIn();
  showSignedInAccount(savedDemoAccount());
}
startWorkspace();
