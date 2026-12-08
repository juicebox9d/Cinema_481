"use strict";

// Order flow, screenings, seat selection, concessions and paused orders.

function openOrder(next) {
  if (!order()) { openPage("dashboard"); return; }
  order().stage = next;
  persist();
  openPage(next);
}
function resumeActive() { openOrder(order().stage || (order().kind === "ticket" ? "movies": "food")); }
function requestNew(kind, screening = "") {
  const active = order(), paused = db.saved[0], completed = db.lastIssued;
  const previous = (paused && (paused.pausedAt ?? 0) >= (completed?.issuedAt ?? 0)) ? paused : completed;
  const recent = (canPauseOrder(active) || active?.issued) ? active : previous;
  if (!recent) { createNew(kind, screening); return; }

  const show = screenBy(recent.screen), amount = total(recent), paid = paidTotal(recent), items = countItems(recent.cart);
  const title = recent.kind === "ticket"
    ? movieId(recent.film, screenText(show))
    : `<div><strong>Food &amp; drinks</strong><p class="small muted">${items} ${items === 1 ? "item": "items"}${recent.linked ? " · " + e(recent.linked): ""}</p></div>`;
  const body =`<div class="recent-order">
    <div class="recent-order-head"><h3>Most recent order</h3><span class="small muted">${e(recent.issued || recent.id)}</span></div>
    ${title}
    <div class="recent-order-details">
    ${recent.kind === "ticket" ? row("Seats", e(recent.seats.join(", ") || "No seats selected")): ""}
    ${row("Payment", recent.issued ? status("Payment received", "good"): paymentStatus(recent))}
    ${row(recent.issued ? "Total paid": "Order total", dollars(amount))}
    ${!recent.issued && paid > 0 ? row("Balance due", dollars(amount - paid)): ""}
    </div></div>`;
  modal("Start a new order?", body + (canPauseOrder(active) ? '<p class="small muted recent-order-note">Starting a new order saves the current one in Saved orders.</p>': ""),
    button(recent.issued ? "View order": "Resume order", "resume-recent", recent.id)
    + button("Start new order", "create-new", kind + "|" + screening, {kind: "primary"}), false, "recent-order-actions");
}
function resumeRecent(id) {
  dialog.close();
  if (order()?.id === id) { resumeActive(); return; }
  if (db.saved.some(sale => sale.id === id)) { restore(id); return; }
  if (db.lastIssued?.id === id) {
    db.active = structuredClone(db.lastIssued);
    openOrder("issued");
  }
}
function createNew(kind, screening = "") {
  if (dialog.open) dialog.close();
  const paused = pauseSale(false);
  db.active = createOrder(kind, "D-" + (++db.draftSerial));
  movieQuery = ""; moviePage = 0; browseGrid = false; programmeMovie = featuredMovie; showDay = today; currentSeat = ""; seatFilter = ""; pendingEdit = ""; foodCategory = "All";
  resetTender();
  if (screening && kind === "ticket") {
    const picked = screenBy(screening);
    order().film = picked.film; order().screen = picked.id; showDay = picked.date;
    openOrder("screening");
  } else {
    openOrder(kind === "ticket" ? "movies": "food");
  }
  return paused;
}
function navigate(id) {
  if (id === "movies" || id === "concessions") {
    const kind = id === "movies" ? "ticket": "food";
    if (order()?.kind === kind) resumeActive();
    else if (kind === "food" && order()?.kind === "ticket") {
      const saved = createNew("food");
      if (saved) notify(storageUnavailable
        ? `Ticket order ${saved.id} saved for this session. Browser storage is unavailable.`
        : `Ticket order ${saved.id} saved in Saved orders.`);
    } else requestNew(kind);
  } else openPage(id);
}
function pauseDialog() {
  if (!canPauseOrder(order())) return;
  modal("Pause order " + order().id,`<p class="small muted">Add a name or note so you can recognise this order in Saved orders. You can skip this.</p>
    <form id="pause-form">${field("Customer name or note (optional)", "pause-note", order().note || "", "text", 'maxlength="60" autocomplete="off" placeholder="e.g. Priya, red jacket, wants aisle"')}</form>`,
    button("Cancel", "close-dialog") + button("Save & pause order", "pause-confirm", "", {kind: "primary", glyph: "saved"}));
  $("#pause-note", dialog)?.focus();
}
function confirmPause() {
  const note = ($("#pause-note", dialog)?.value || "").trim();
  if (order()) order().note = note;
  dialog.close(); pauseSale();
}
function pauseSale(navigateToList = true) {
  if (!canPauseOrder(order())) return;
  const paused = structuredClone(order());
  paused.savedTotal = total();
  paused.pausedAt = Date.now();
  db.saved = [paused, ...db.saved.filter(item => item.id !== paused.id)];
  db.active = null;
  if (navigateToList) { persist(); openPage("saved"); notify(`Order ${paused.id} paused.`); }
  return paused;
}
function restore(id) {
  const found = db.saved.find(item => item.id === id);
  if (!found) return;
  pauseSale(false);
  db.saved = db.saved.filter(item => item.id !== id);
  db.active = found;
  showDay = activeScreen()?.date || today; pendingEdit = ""; seatFilter = ""; currentSeat = ""; foodCategory = "All"; resetTender();
  const taken = takenSeats(found.screen), inventory = new Set(screenSeats(activeScreen()));
  const lost = found.seats.filter(seat => taken.has(seat) || !inventory.has(seat));
  if (lost.length && !locked()) {
    found.seats = found.seats.filter(seat => !lost.includes(seat));
    found.delivery = "pickup";
    openOrder("seats");
    notify(`Seats ${lost.join(", ")} are unavailable. Choose replacements before payment.`);
    return;
  }
  resumeActive();
  notify(total() === found.savedTotal ? "Order restored. Seats, total and payment status checked." : "Order restored. Review the updated total before taking payment.");
}
function resetTender() {
  paymentError = "";
}
function paymentStatus(sale = order()) {
  if (!sale) return status("Awaiting payment");
  if (sale.uncertain) return status("Payment unresolved", "warn");
  const sum = paidTotal(sale);
  if (total(sale) > 0 && sum === total(sale)) return status("Payment received", "good");
  return sum > 0 ? status("Partially paid", "warn") : status("Awaiting payment");
}
const stages = [["movies", "Movie"], ["screening", "Screening"], ["seats", "Seats"], ["food", "Food & drinks"], ["payment", "Review & pay"], ["issued", "Print ticket"]];
function progress() {
  if (order()?.kind !== "ticket") return "";
  const now = stages.findIndex(([key]) => key === page);
  return `<ol class="progress" aria-label="Ticket sale progress">${stages.map(([key, label], i) => {
    const allowed = i < now && !locked();
    return `<li>${allowed ?`<button class="step" data-do="edit-step" data-id="${key}">${icon("check")}${label}</button>`:`<span class="step" ${i === now ? 'aria-current="step"': ""}>${i < now ? icon("check"): ""}${label}</span>`}</li>`;
  }).join("")}</ol>`;
}
function summary(actions, includeTotal = true, headingLabel = "Current order") {
  const sale = order(), show = activeScreen();
  if (!sale) return "";
  const complete = Boolean(sale.issued);
  const owing = remaining() > 0 && paidTotal() > 0;
  const canPause = canPauseOrder(sale);
  return `<aside class="panel summary" aria-label="Order summary"><h2>${headingLabel}</h2><div class="summary-body">
    ${sale.film !== null && sale.kind === "ticket" ? movieId(sale.film, show ? screenText(show): "Choose a screening"): ""}
    ${sale.kind === "ticket" ? row("Seats", e(sale.seats.join(", ") || "No seats selected")): ""}
    ${sale.hearing ? row("Accessibility", "Hearing assist requested"): ""}
    ${sale.linked ? row("Linked booking", e(sale.linked)): ""}
    ${row("Food & drinks", countItems(sale.cart) ? countItems(sale.cart) + " · " + dollars(cartTotal(sale.cart)): "None")}
    ${row("Payment", paymentStatus())}
    ${complete ? row("Reference", e(sale.issued)): ""}
    </div><div class="summary-foot">
    ${includeTotal ?`<div class="total"><span>${owing ? "Balance due": complete ? "Total paid": "Order total"}</span><strong>${dollars(owing ? remaining(): total())}</strong></div>`: ""}
    ${actions}
    ${canPause ? button("Save & pause order", "pause", "", {kind: "ghost slim", glyph: "saved"}): ""}
    </div></aside>`;
}
function selectFilm(index) {
  if (locked()) return;
  const change = () => {
    if (order().film !== index) changeScreen(null);
    order().film = index;
    showDay = activeScreen()?.date || today;
    openOrder("screening");
  };
  if (order().film !== index && order().seats.length) confirmChange(change);
  else change();
}
let pendingConfirmation = null;
function confirmChange(change) {
  pendingConfirmation = change;
  modal("Change the screening?", '<p>The current seats will be cleared. Food and drink selections will stay with the order.</p>',
    button("Keep screening", "close-dialog") + button("Change screening", "apply-change", "", {kind: "primary"}));
}
function changeScreen(id) {
  if (order().screen === id) return;
  order().screen = id; order().seats = []; order().hearing = false; order().delivery = "pickup"; currentSeat = "";
}
function screeningView() {
  const film = films[order().film];
  const dates = [0, 1, 2].map(day => stepDate(today, day));
  const listings = db.screens.filter(s => s.film === order().film && s.date === showDay).sort((a, b) => a.time.localeCompare(b.time));
  return saleHeading("Choose a screening", film.name) + progress()
  +`<div class="split screening-layout"><section class="panel stack">
    ${movieId(order().film,`${film.rating} · ${film.time} min`, "large")}
    <div><h2>Screening date</h2><div class="chips" style="margin-top:7px">${dates.map(date => choice(shortDate(date), "show-day", date, date === showDay)).join("")}</div></div>
    <div><div class="panel-top"><h2>Showtimes</h2><span class="small muted">${e(fullDate(showDay))}</span></div><div class="show-grid">
    ${listings.map(s =>`<button class="choice" data-do="select-screen" data-id="${s.id}" aria-pressed="${order().screen === s.id}" ${halls[s.hall].fault ? "disabled": ""}><strong>${timeLabel(s.time)}</strong><small>${s.format} · ${halls[s.hall].name}</small>${halls[s.hall].fault ? status("Unavailable", "bad"): ""}</button>`).join("")}</div>
    ${listings.length ? "": notice("No screenings on this date. Choose another date or movie.")}</div>
    <div class="actions section-rule">${button("Choose seats", "stage", "seats", {kind: "primary", disabled: activeScreen()?.date !== showDay, glyph: "ticket"})}</div>
    </section>${summary(button("Show to customer", "customer", "", {kind: "light", glyph: "monitor", disabled: activeScreen()?.date !== showDay}), false)}</div>`;
}
function pickScreen(id) {
  const picked = screenBy(id);
  if (!picked || halls[picked.hall].fault || locked()) return;
  const change = () => { changeScreen(id); if (dialog.open) dialog.close(); persist(); render(true); };
  if (order().screen !== id && order().seats.length) confirmChange(change);
  else change();
}

function seatInfo(id) {
  const row = id[0], seat = Number(id.slice(1));
  const wheel = row === "H" && [1, 12].includes(seat);
  const companion = row === "H" && [2, 11].includes(seat);
  const near = "GH".includes(row) && (seat <= 2 || seat >= 11);
  const tier = wheel || companion ? "Standard": "FG".includes(row) ? "Platinum": "DEHI".includes(row) ? "Gold": "Standard";
  return {id, wheel, companion, near, hearing: "DEFGHI".includes(row), tier, price: prices[tier]};
}
function takenSeats(screenId, exceptRef = "") {
  const show = screenBy(screenId);
  const inventory = new Set(screenSeats(show)), seats = new Set(seededOccupied(show));
  Object.entries(db.bookings).filter(([ref, item]) => ref !== exceptRef && item.screen === screenId && !item.exchangedTo)
    .forEach(([, item]) => item.seats.filter(seat => inventory.has(seat)).forEach(seat => seats.add(seat)));
  return seats;
}
function ready(device) { return device?.state === "Available" && device.battery >= 25 && device.test === "Passed"; }
function findReady() { return Object.keys(db.devices).find(id => ready(db.devices[id])); }
function eligibleDelivery() {
  const seats = order()?.kind === "ticket" ? order().seats: db.bookings[order()?.linked]?.seats || [];
  return seats.filter(id => seatInfo(id).tier === "Platinum");
}
function shelterText(sale) {
  if (sale.delivery !== "seat") return "Counter pickup";
  const seats = sale.kind === "ticket" ? sale.seats : db.bookings[sale.linked]?.seats || [];
  return "Deliver to seats " + seats.filter(id => seatInfo(id).tier === "Platinum").join(", ");
}
function seatFeatures(seat) {
  return [seat.wheel ? "Wheelchair space": "", seat.companion ? "Companion seat": "", seat.near ? "Near accessible entrance": "", seat.hearing ? "Hearing assist supported": ""].filter(Boolean);
}
function showSeat(id) {
  const seat = seatInfo(id);
  const seatTaken = takenSeats(order().screen).has(id);
  const text = [id, seat.tier, dollars(seat.price), ...seatFeatures(seat), seatTaken ? "Taken": order().seats.includes(id) ? "Selected": "Available"].join(" · ");
  if ($("#seat-detail")) $("#seat-detail").textContent = text;
}
function theatreSeatMap(show, selectedSeats, {action = "seat", filter = "", readOnly = false, footer = ""} = {}) {
  const taken = takenSeats(show.id), theatre = halls[show.hall];
  const maxLeft = Math.max(...theatre.rows.map(row => row.left));
  const maxRight = Math.max(...theatre.rows.map(row => row.right));
  const space = '<span aria-hidden="true"></span>';
  const renderSeat = id => {
    const item = seatInfo(id), occupied = taken.has(id), selected = selectedSeats.includes(id);
    const label = [id, item.tier, dollars(item.price), ...seatFeatures(item), occupied ? "Taken": ""].filter(Boolean).join(", ");
    const dimmed = filter && !item[filter] && !(filter === "wheel" && item.companion);
    return `<button type="button" data-do="${action}" data-id="${id}" class="seat ${item.tier.toLowerCase()} ${item.hearing ? "hearing": ""} ${item.wheel ? "wheel": item.companion ? "companion": ""} ${dimmed ? "dim": ""}" title="${e(label)}" aria-label="${e(label)}" aria-pressed="${selected}" ${occupied || readOnly ? "disabled": ""}>${item.wheel ? icon("wheel"): item.companion ? icon("companion"): item.hearing ? icon("devices"): ""}${id}</button>`;
  };
  const sections = seatingSections.map(section => {
    const rows = theatre.rows.filter(row => section.rows.includes(row.name));
    if (!rows.length) return "";
    return `<div class="seat-section" role="group" aria-label="${section.label}">${rows.map(row => {
      const label =`<span class="rowlabel" aria-hidden="true">${row.name}</span>`;
      const left = row.seats.slice(0, row.left).map(renderSeat).join("");
      const right = row.seats.slice(row.left).map(renderSeat).join("");
      return `<div class="seatrow">${label}${space.repeat(maxLeft - row.left)}${left}${space}${right}${space.repeat(maxRight - row.right)}${label}</div>`;
    }).join("")}</div>`;
  }).join("");
  return `<div class="map-view${theatre.rows.length <= 5 ? " compact-map": ""}" style="--left-bank:${maxLeft};--right-bank:${maxRight}">
    <div class="screenline">Screen</div>${sections}<div class="legend" aria-label="Seat legend">
    ${[["standard", "Standard " + dollars(prices.Standard)], ["gold", "Gold " + dollars(prices.Gold)], ["platinum", "Platinum " + dollars(prices.Platinum)], ["hearing", "Hearing assist"], ["selected", "Selected"], ["taken", "Taken"]].map(([cls, label]) =>`<span><i class="key ${cls}"></i>${label}</span>`).join("")}
    </div>${footer}</div>`;
}
function seatsView() {
  const sale = order();
  const filters = [["wheel", "Wheelchair", "wheel"], ["near", "Near entrance", "entrance"], ["hearing", "Hearing assist", "devices"]];
  const footer =`<p id="seat-detail" class="seat-detail">${e(currentSeat ? "": "Focus or point to a seat for price and access details.")}</p>
    ${sale.hearing ? notice(findReady() ? "A checked device is available at guest services. Select a hearing-assist supported seat.": "No checked device is available. Ask guest services to check a replacement.", "warn"): ""}`;
  return saleHeading("Select seats", screenText(activeScreen())) + progress()
    +`<div class="split"><section class="panel seat-panel" aria-label="Theatre seat map">
    <div class="seat-tools"><div class="chips" aria-label="Highlight seats">${filters.map(([id, label, glyph]) => choice(label, "seat-filter", id, seatFilter === id, glyph)).join("")}</div>
    <label class="device-toggle"><input type="checkbox" id="hearing-request" ${sale.hearing ? "checked": ""}>Request hearing device</label></div>
    ${theatreSeatMap(activeScreen(), sale.seats, {filter: seatFilter, readOnly: locked(), footer})}</section>
    ${summary(button(pendingEdit === "payment" ? "Return to review": "Continue to food", "seat-next", "", {kind: "primary", disabled: !sale.seats.length})
    + button("Show to customer", "customer", "", {kind: "light", glyph: "monitor"}))}</div>`;
}
function toggleSeat(id) {
  if (locked() || !screenSeats(activeScreen()).includes(id) || takenSeats(order().screen).has(id)) return;
  const sale = order();
  if (!sale.seats.includes(id) && sale.seats.length >= maxSeatsPerOrder) { notify("An order can include up to " + maxSeatsPerOrder + " seats."); return; }
  sale.seats = sale.seats.includes(id) ? sale.seats.filter(seat => seat !== id): [...sale.seats, id];
  sale.seats.sort((a, b) => a.localeCompare(b, "en", {numeric: true}));
  if (!eligibleDelivery().length) sale.delivery = "pickup";
  currentSeat = id; persist(); render(true); showSeat(id);
}
function seatNext() {
  if (!order().seats.length) return;
  if (order().hearing && !order().seats.some(id => seatInfo(id).hearing)) {
    notify("Choose at least one seat marked for hearing assistance.");
    $("#hearing-request").focus();
    return;
  }
  const target = pendingEdit === "payment" ? "payment": "food";
  pendingEdit = ""; openOrder(target);
}
function cartEditor() {
  const sale = order();
  if (!countItems(sale.cart)) return '<p class="small muted">No items added.</p>';
  return Object.entries(sale.cart).map(([i, qty]) =>`<div class="cart-line"><span>${e(foodMenu[i][0])}</span><span class="qty">
    ${iconButton("Remove one " + foodMenu[i][0], "qty", i + "|-1", "minus")}<b>${qty}</b>${iconButton("Add one " + foodMenu[i][0], "qty", i + "|1", "plus")}</span><strong>${dollars(qty * foodMenu[i][1])}</strong></div>`).join("");
}
function foodView() {
  const sale = order(), linkedSale = sale.kind === "ticket", booking = db.bookings[sale.linked];
  return saleHeading("Food & drinks", linkedSale ? "Add concessions or continue to payment.": "Start a counter order or add food to a paid booking.") + progress()
  +`<div class="split"><div class="stack">
    ${(!linkedSale) ?`<section class="panel"><div class="panel-top"><h2>Link a paid booking <span class="small muted">(optional)</span></h2></div>
    ${booking ?`<div class="actions"><strong>${e(sale.linked)} · ${e(films[screenBy(booking.screen).film].name)}</strong>${status("Tickets already paid", "good")}${button("Remove link", "unlink", "", {kind: "slim"})}</div>`
      :`<form id="link-form" class="actions">${search("Booking reference", "link-ref", "", "Booking reference, e.g. BK101")}<button class="btn" type="submit">Find booking</button></form>${notice("", "bad", "link-error")}`}
    </section>`: ""}
    <section class="panel"><div class="panel-top"><h2>Concessions menu</h2></div>
    <div class="chips" aria-label="Food categories">${["All", "Popcorn", "Drinks", "Combos", "Snacks"].map(cat => choice(cat, "food-category", cat, foodCategory === cat)).join("")}</div>
    <div class="menu-grid">${foodMenu.map(([name, price, category], i) => foodCategory === "All" || foodCategory === category ?`<button data-do="qty" data-id="${i}|1" aria-label="${e("Add " + name + ", " + dollars(price))}"><strong>${name}</strong><span>${dollars(price)}${icon("plus")}</span></button>`: "").join("")}</div></section>
    </div><div class="stack">${summary(button(sale.kind === "ticket" && !countItems(sale.cart) ? "Skip food & review": "Review & pay", "stage", "payment", {kind: "primary", glyph: "card", disabled: !linkedSale && !countItems(sale.cart)}))}
    <section class="panel"><div class="panel-top"><h2>Items & pickup</h2></div>${cartEditor()}
    ${eligibleDelivery().length ?`<div class="chips section-rule" aria-label="Collection method">${choice("Counter pickup", "delivery", "pickup", sale.delivery === "pickup")}${choice("Deliver to seat", "delivery", "seat", sale.delivery === "seat")}</div>`: '<p class="small muted section-rule">Collect at the concessions counter.</p>'}</section></div></div>`;
}
function changeQty(arg) {
  if (locked()) return;
  const [index, delta] = arg.split("|").map(Number), sale = order();
  if (!foodMenu[index]) return;
  const qty = (sale.cart[index] || 0) + delta;
  if (qty > 25) { notify("The limit is 25 of each item per order."); return; }
  if (qty > 0) sale.cart[index] = qty;
  else delete sale.cart[index];
  persist(); render(true);
}
function fieldProblem(id, message, errorId) {
  const input = document.getElementById(id);
  if (input) {
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", errorId);
    input.focus();
  }
  document.getElementById(errorId).textContent = message;
}
function linkBooking() {
  const ref = dataValue($("#link-ref").value);
  if (!liveBooking(ref)) { fieldProblem("link-ref", ref ? "Booking not found. Check the printed reference and try again.": "Enter the reference printed on the tickets.", "link-error"); return; }
  order().linked = ref; persist(); render(); notify(`Food order linked to ${ref}.`);
}
function savedView() {
  const rows = db.saved.map(sale => {
    const show = screenBy(sale.screen);
    return [`<strong>${e(sale.id)}</strong><br><span class="small muted">Paused ${sale.pausedAt ? clockLabel(sale.pausedAt): "—"}</span>`, sale.note ? e(sale.note): '<span class="muted">No note</span>', sale.kind === "ticket" ?`${e(films[sale.film].name)}<br><span class="small muted">${e(screenText(show))}</span>`: "Concessions",
      e(sale.seats.join(", ") || "—"), dollars(total(sale)), paymentStatus(sale), button("Resume", "restore", sale.id, {kind: "slim", extra:`aria-label="Resume ${e(sale.id)}"`})];
  });
  return heading("Saved orders", "Pick up where you paused. Seats and payment are checked before you continue.",
    order() && !order().issued ? button("Current order", "resume-active", "", {kind: "light"}): button("Start a sale", "new", "ticket", {kind: "primary"}))
    + panel("Paused orders", rows.length ? table(["Draft", "Customer note", "Order", "Seats", "Total", "Payment", ""], rows, true): '<p class="empty">No paused orders. Use Save & pause order during a sale.</p>', "", "flush") +`<div class="page-actions">${button("Back to dashboard", "go", "dashboard", {glyph: "left"})}</div>`;
}
