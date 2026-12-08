"use strict";

// Issue, display and print tickets and receipts.

function issue() {
  const sale = order();
  if (!sale || sale.issued || sale.uncertain || remaining() !== 0 || !(sale.seats.length || countItems(sale.cart))) return;
  if (sale.kind === "ticket") {
    if (!activeScreen() || halls[activeScreen().hall].fault || sale.seats.some(id => takenSeats(sale.screen).has(id))) {
      paymentProblem("The screening or seats changed after payment. Keep this payment and ask a supervisor to resolve the booking."); return;
    }
    const ref = "T" + (++db.serial);
    db.bookings[ref] = {screen: sale.screen, seats: [...sale.seats], admitted: [], paid: seatTotal() - Math.min(seatTotal(), promoCents(sale)), hearing: sale.hearing, bookedAt: Date.now()};
    sale.issued = ref;
  } else sale.issued = "F" + (++db.serial);
  const foodDiscount = Math.max(0, promoCents(sale) - (sale.kind === "ticket" ? seatTotal(): 0));
  if (countItems(sale.cart)) db.foodOrders[sale.issued] = {items: {...sale.cart}, total: cartTotal(sale.cart) - foodDiscount, linked: sale.kind === "ticket" ? sale.issued: sale.linked, delivery: shelterText(sale), createdAt: Date.now()};
  db.lastIssued = {...structuredClone(sale), issuedAt: Date.now(), stage: "issued"};
  for (const item of tillLog().entries) if (item.ref === sale.id) item.ref = sale.issued;
  logEvent("Order " + sale.issued + " issued, " + dollars(total()));
  openOrder("issued");
}
// This fixed sample encodes CINEMA-DEMO. The printed seat reference identifies the ticket.
const demoQrValue = "CINEMA-DEMO";
const demoQrRows = [
  "111111100111101111111",
  "100000101101001000001",
  "101110101001001011101",
  "101110101011001011101",
  "101110100000101011101",
  "100000100101001000001",
  "111111101010101111111",
  "000000001010000000000",
  "100000101111011001110",
  "010011011011111010001",
  "001000111000100001110",
  "010100000001110101111",
  "000100101001111001111",
  "000000001000110011000",
  "111111100111010100010",
  "100000100010011111110",
  "101110100111000100101",
  "101110100000111001100",
  "101110100101101010111",
  "100000100111010101100",
  "111111101101000010110"
];
const demoQrSquares = demoQrRows.flatMap((row, y) =>
  [...row.matchAll(/1/g)].map(match => `${match.index}em ${y}em #111`)
).join(", ");
function ticketQR(code) {
  return `<div class="barcode-frame">
    <span class="barcode" style="--qr-squares:${demoQrSquares}" aria-hidden="true"></span>
    <span class="ticket-qr-label">Demo QR · Entry reference</span>
    <code>${e(code)}</code>
  </div>`;
}
function ticketFace(ref, seats, separate = false, showCodes = true) {
  const item = db.bookings[ref], show = screenBy(item.screen), title = films[show.film].name;
  const theatre = halls[show.hall].name;
  const showtime =`${shortDate(show.date)} · ${timeLabel(show.time)} · ${show.format}`;
  const groups = separate ? seats.map(id => [id]): [seats];
  return groups.map(group =>`<article class="ticket-face"><p class="small muted">${cinema}</p><h2>${e(title)}</h2>
    <p class="ticket-location"><strong class="ticket-theatre">${e(theatre)}</strong><strong>${group.length === 1 ? "Seat": "Seats"} ${e(group.join(", "))}</strong></p>
    <p>${e(showtime)}</p><p class="small muted">Reference ${e(ref)}</p>
    ${showCodes ? group.map(id => ticketQR(ref + "-" + id)).join(""): ""}</article>`).join("");
}
function receipt(ref) {
  const food = db.foodOrders[ref];
  return `<article class="ticket-face"><p class="small muted">${cinema}</p><h2>Concessions receipt</h2>
  <p>Order ${e(ref)}${food.linked ? " · Booking " + e(food.linked): ""}</p>
  ${Object.entries(food.items).map(([i, qty]) => row(qty + " × " + foodMenu[i][0], dollars(qty * foodMenu[i][1]))).join("")}
  ${row("Total paid", dollars(food.total))}<p><strong>${e(food.delivery)}</strong></p></article>`;
}
function issuedView() {
  const sale = order(), isTicket = sale.kind === "ticket", done = printedRef === sale.issued;
  const replacement = currentBookingRef(sale.issued);
  if (isTicket && replacement !== sale.issued) {
    return saleHeading("Tickets changed", "Replacement reference " + replacement) + progress()
      + panel("Replacement tickets",`<div class="stack"><p>Use the replacement tickets for entry.</p>
      <div class="actions">${button("Show replacement tickets", "codes", replacement, {kind: "primary", glyph: "ticket"})}</div></div>`);
  }
  const primary = isTicket ? "Print ticket": "Print receipt";
  return saleHeading(primary, "Payment received · " + dollars(total()) + " · Reference " + sale.issued) + progress()
    +`<div class="print-screen"><div>${isTicket ? ticketFace(sale.issued, sale.seats): receipt(sale.issued)}</div>
    ${panel(isTicket ? "Ticket handoff": "Order handoff",`<div class="stack print-actions">
       <p class="small muted">${isTicket ? "Use the reference below each demo QR at admissions.": "Hand this receipt to the guest."}</p>
       ${countItems(sale.cart) ? notice(shelterText(sale)): ""}
       ${button(primary, "print", sale.issued, {kind: "primary", glyph: "print"})}
       ${button("Show to customer", "customer", "", {glyph: "monitor"})}
       ${button(isTicket ? "Start new sale": "New food order", "new", sale.kind, {kind: "ghost"})}</div>`)}
    ${done ? '<p class="printed-ok" role="status">Printed successfully</p>': ""}</div>`;
}
function showCodes(ref) {
  const item = liveBooking(ref);
  if (!item) return;
  modal("Tickets", '<p class="muted small" style="margin-bottom:8px">Enter the reference below each demo QR at admissions.</p>' + ticketFace(ref, item.seats, true),
    button("Back to staff view", "close-dialog") + (page === "exchanges" ? button("Open in Admissions", "case-admit", ref, {kind: "light"}): "")
      + button("Print tickets", "print", ref, {kind: "primary", glyph: "print"}), true);
}
function printOrder(ref) {
  const area = $("#print-area"), ticket = liveBooking(ref), food = db.foodOrders[ref];
  area.innerHTML = (ticket ? ticketFace(ref, ticket.seats, true): "") + (food ? receipt(ref): "");
  if (!area.innerHTML) return;
  printedRef = ref; logEvent("Demo print completed · " + ref);
  if (dialog.open) dialog.close(); render(true); notify("Printed successfully");
}
function customerView() {
  const sale = order(), show = activeScreen(), totalLabel = sale.issued ? "Total paid": "Your total";
  const info = show ?`<div class="panel">${movieId(show.film, screenText(show), "large")}${row("Seats", e(sale.seats.join(", ") || "To be selected"))}
    ${sale.hearing ? row("Accessibility", "Hearing device requested"): ""}</div>`: "";
  const foodInfo = countItems(sale.cart) ? panel("Food & drinks", Object.entries(sale.cart).map(([i, qty]) => row(qty + " × " + foodMenu[i][0], dollars(qty * foodMenu[i][1]))).join("") +`<p class="small muted">${e(shelterText(sale))}</p>`): "";
  modal(sale.issued ? "Your order is confirmed": show ? "Review your booking": "Review your food order",
    `<div class="stack">${info}${foodInfo}${sale.issued ? notice("Reference " + sale.issued, "good"): ""}</div>`,
    `<div class="total"><span>${totalLabel}</span><strong>${dollars(total())}</strong></div>`+ button("Back to staff view", "close-dialog", "", {kind: "primary", glyph: "monitor"}), true, "customer-foot");
}
