"use strict";

// Checkout, tender methods and validation.

function reviewSection(title, description, target) {
  return `<div class="review-line"><div><strong>${e(title)}</strong><p>${e(description)}</p></div>${locked() || !target ? "": button("Edit", "review-edit", target, {kind: "slim", extra:`aria-label="Edit ${e(title.toLowerCase())}"`})}</div>`;
}
function paymentReview() {
  const sale = order(), show = activeScreen(), isTicket = sale.kind === "ticket";
  const food = Object.entries(sale.cart).map(([i, qty]) =>`${qty} × ${foodMenu[i][0]}`).join(", ");
  const seats = Object.keys(prices).map(tier => {
    const ids = sale.seats.filter(id => seatInfo(id).tier === tier);
    return ids.length ?`${ids.join(", ")} ${tier} (${dollars(prices[tier])} each)`: "";
  }).filter(Boolean).join(" · ");
  const access = sale.seats.flatMap(id => {const seat = seatInfo(id); return seat.wheel ? ["Wheelchair space " + id]: seat.companion ? ["Companion seat " + id]: []; });
  if (sale.hearing) access.push("Hearing device requested");
  return panel("Review order", (isTicket ?
    reviewSection("Screening", films[show.film].name + " · " + screenText(show), "screening")
      + reviewSection("Seats & accessibility", [seats, ...access].join(" · "), "seats")
    : reviewSection("Booking", sale.linked ? sale.linked + " · Tickets already paid": "Standalone concessions order", "food"))
    + reviewSection("Food & drinks", food ? food + " · " + shelterText(sale): "None", "food"));
}
function paymentDetails() {
  const sale = order();
  if (sale.uncertain) return notice("The card terminal did not respond. Check the result before collecting another payment.", "warn")
    +`<div class="actions form-actions">${button("Record terminal result", "resolve", "", {kind: "primary"})}</div>`;
  if (remaining() === 0) return notice("Payment received. Finish the order when you are ready.", "good");
  const instructions = paidTotal() > 0
    ? "A partial payment has been recorded. Select Pay now to pay the remaining balance."
    : "Select Pay now to choose cash, card or gift card.";
  return `<div class="stack"><p class="muted">${e(instructions)}</p>${notice(paymentError, "bad", "payment-error")}</div>`;
}
function paymentView() {
  const sale = order(), next = Boolean((sale.seats.length || countItems(sale.cart)) && remaining() === 0 && !sale.uncertain);
  const ticket = sale.kind === "ticket";
  const label = next ? (ticket ? "Continue to print ticket": "Confirm food order"): "Pay now";
  const tenderHistory = sale.payments.map(leg => row(methodNames[leg.method], dollars(leg.amount) + (leg.change ? " · " + dollars(leg.change) + " change": ""))).join("");
  return saleHeading("Review & pay", ticket ? "Confirm the screening, seats and total before taking payment.": "Review the additional concessions charge.") + progress()
  +`<div class="split"><div>${paymentReview()}${panel("Payment method", paymentDetails())}</div>
    ${summary((tenderHistory ?`<div class="tender-history">${tenderHistory}</div>`: "")
    + button(label, next ? "issue": "pay-now", "", {kind: "primary", glyph: next ? "ticket": "card", disabled: (!next && (Boolean(sale.uncertain) || remaining() <= 0))})
    + button("Show to customer", "customer", "", {kind: "light", glyph: "monitor"}))}</div>`;
}
function canPromptPayment() {
  const sale = order();
  return page === "payment" && Boolean(sale && !sale.issued && !sale.uncertain && remaining() > 0);
}
function paymentPrompt(title, body, actions) {
  modal(title,`<div class="stack">${body}${notice("", "bad", "payment-dialog-error")}</div>`, actions, false, "payment-dialog-foot");
  dialog.dataset.paymentPrompt = "true";
  // Move focus to the new title when switching between steps of the prompt.
  const promptTitle = $("#dialog-title", dialog);
  if (promptTitle) {
    promptTitle.setAttribute("tabindex", "-1");
    promptTitle.focus({preventScroll: true});
  }
}
function payNow() {
  if (!canPromptPayment()) return;
  if (order().splitPending) { splitSecond(); return; }
  const sale = order(), balance = remaining(), partial = paidTotal() > 0, off = promoCents(sale);
  const rows = partial ? row("Order total", dollars(total())) + row("Paid so far", dollars(paidTotal())) + row("Balance due",`<span class="balance-due">${dollars(balance)}</span>`)
    : (off ? row("Promo " + e(sale.promo), "\u2212" + dollars(off)): "") + row("Amount due",`<span class="balance-due">${dollars(balance)}</span>`);
  const methods = [["pay-method", "cash", "Cash"], ["pay-method", "card", "Card"], ["pay-method", "gift", "Gift card"], ["pay-split", "", "Split payment"]];
  const glyph = {cash: "cash", card: "card", gift: "gift", "": "split"};
  const promo =`<section class="promo" aria-labelledby="promo-h"><h3 id="promo-h">${icon("star")}Promo code</h3>`+ (sale.promo
    ?`<div class="promo-row"><span class="promo-on">${e(sale.promo)} applied, saves ${dollars(off)}</span>${partial ? "": button("Remove", "promo-remove", "", {kind: "slim"})}</div>`
    :`<div class="promo-row"><input id="promo-code" class="promo-input" type="text" maxlength="12" autocomplete="off" placeholder="Enter code" aria-label="Promo code" ${partial ? "disabled": ""}>${button("Apply", "promo-apply", "", {kind: "light", disabled: partial})}</div><p class="small muted">${partial ? "Promotions can only be added before the first payment.": "Applied before payment. Training codes: STAR10 or MOVIE5."}</p>`) +`</section>`;
  paymentPrompt(partial ? "Pay remaining balance": "Choose payment method",
    `<div class="payment-breakdown">${rows}</div>`+ (partial ? notice("Partial payment recorded. Choose how to pay the remaining balance.", "good"): '<p class="muted">How would the customer like to pay?</p>')
    +`<div class="payment-choices" aria-label="Payment methods">${methods.map(([act, id, label]) => button(label, act, id, {kind: "light", glyph: glyph[id], disabled: act === "pay-split" && balance < 2})).join("")}</div>`
    + promo,
    button("Cancel", "close-dialog"));
}
function applyPromo() {
  const sale = order(); if (!canPromptPayment() || paidTotal() > 0) return;
  if ((sale.promoTries || 0) >= 3) { paymentProblem("Too many invalid codes. Ask a supervisor to apply the promotion."); return; }
  const code = ($("#promo-code", dialog)?.value || "").trim().toUpperCase();
  if (!code) { paymentProblem("Type a promo code first, for example STAR10.", "promo-code"); return; }
  if (!["STAR10", "MOVIE5"].includes(code)) { sale.promoTries = (sale.promoTries || 0) + 1; persist(); paymentProblem("That code isn\u2019t valid. Check the spelling or ask the customer to confirm it. " + (3 - sale.promoTries) + " tries left.", "promo-code"); return; }
  sale.promo = code; logEvent("Promo " + code + " applied to order " + sale.id);
  render(true);
  if (remaining() > 0) payNow(); else dialog.close();
  notify("Promo " + code + " applied.");
}
function cashDialog() {
  if (!canPromptPayment()) return;
  const balance = remaining(), rounded = (Math.floor(balance / 1000) + 1) * 1000;
  paymentPrompt("Cash payment",`<div class="payment-breakdown">${row("Amount due", dollars(balance))}</div>
    <div class="cash-opts">${button("Exact " + dollars(balance), "cash-take", String(balance), {kind: "light"})}
    ${button("Round up to " + dollars(rounded), "cash-take", String(rounded), {kind: "light"})}
    ${button("Enter cash amount", "cash-custom", "", {kind: "light"})}</div>
    <div id="cash-custom" hidden><div class="stack">${field("Cash received", "cash-received", "", "text", 'inputmode="decimal" autocomplete="off" maxlength="12" placeholder="e.g. 60.00"')}
    <div class="actions">${button("Record cash", "cash-record", "", {kind: "primary"})}</div></div></div>`,
    button("Back to payment methods", "pay-now", "", {glyph: "left"}));
}
function takeCash(received, custom = false) {
  if (!canPromptPayment()) return;
  const balance = remaining();
  if (!Number.isInteger(received) || received < balance) {
    paymentProblem("Enter cash received of at least " + dollars(balance) + ".", "cash-received"); return;
  }
  const change = received - balance;
  if (!recordTender("cash", balance, {change})) return;
  if (!custom && !change) { finishPayment(); return; }
  paymentPrompt("Change owed",`<div class="change-owed"><span>${change ? "Give the customer": "No change owed"}</span><strong>${dollars(change)}</strong></div>
    <div class="payment-breakdown">${row("Cash received", dollars(received))}${row("Amount paid", dollars(balance))}</div>`,
    button(order().kind === "ticket" ? "Continue to print ticket": "Continue to receipt", "cash-done", "", {kind: "primary", glyph: "print"}));
}
let selectedGift = "";

function giftDialog() {
  if (!canPromptPayment()) return;
  const due = remaining(), balance = selectedGift ? db.gift[selectedGift]: 0, use = Math.min(due, balance);
  const content = selectedGift
    ? `<div class="payment-breakdown">${row("Amount due", dollars(due))}${row("Gift card balance", dollars(balance))}</div>
       ${balance < due ? notice("Insufficient gift card balance. Apply what is available and pay the rest by card or cash.", "warn"): ""}
       ${balance > 0 ? field("Custom amount to use", "gift-amount", (use / 100).toFixed(2), "text", 'inputmode="decimal" maxlength="12" autocomplete="off"'): ""}`
    : `<div class="actions">${button("Scan gift card", "gift-scan", "", {kind: "light", glyph: "scan"})}
       ${button("Use $20 demo card", "gift-demo", "DEMO20", {kind: "slim"})}</div>${cameraControls()}
       ${field("Gift card code", "gift-number", "", "text", 'autocomplete="off" maxlength="40" placeholder="DEMO20 or DEMO50"')}
       <div class="actions">${button("Look up card", "gift-lookup", "", {kind: "light"})}</div>`;
  paymentPrompt("Gift card", content, button("Back to payment methods", "pay-now", "", {glyph: "left"})
    + (selectedGift ? button("Use another card", "gift-new", "", {kind: "slim"}): "")
    + (use > 0 ? button(use < due ? "Use " + dollars(use) + " as partial payment": "Pay " + dollars(use), "gift-use", String(use), {kind: "primary", glyph: "gift"})
      + button("Apply custom amount", "gift-custom", "", {kind: "light"}): ""));
}
function lookupGift() {
  if (!canPromptPayment()) return;
  const code = dataValue($("#gift-number", dialog).value);
  const key = code === "DEMO-4821" ? "DEMO20": code;
  if (!Object.hasOwn(db.gift, key)) {
    paymentProblem(code ? "Gift card not found. Check the code or try DEMO20.": "Enter the code printed on the gift card.", "gift-number");
    return;
  }
  selectedGift = key;
  giftDialog();
}
function applyGift(amount) {
  const balance = db.gift[selectedGift] || 0;
  if (!canPromptPayment() || !selectedGift) return;
  if (!Number.isInteger(amount) || amount <= 0) { paymentProblem("Enter a gift card amount greater than $0.00.", "gift-amount"); return; }
  if (amount > balance) { paymentProblem("This card has " + dollars(balance) + ". Enter a smaller amount.", "gift-amount"); return; }
  if (amount > remaining()) { paymentProblem("Only " + dollars(remaining()) + " is due. Enter a smaller amount.", "gift-amount"); return; }
  if (!recordTender("gift", amount, {gift: selectedGift})) return;
  selectedGift = "";
  if (remaining() > 0) payNow(); else finishPayment();
}
function beginSplit() {
  if (!canPromptPayment() || remaining() < 2) return;
  const balance = remaining();
  paymentPrompt("Split payment · 1 of 2",`<div class="payment-breakdown">${row("Amount due", dollars(balance))}</div>
    ${select("First payment method", "split-first", [["card", "Card"], ["cash", "Cash"]], "card")}
    ${field("First amount", "split-amount", (Math.floor(balance / 2) / 100).toFixed(2), "text", 'inputmode="decimal" autocomplete="off" maxlength="12"')}`,
    button("Back to payment methods", "pay-now", "", {glyph: "left"}) + button("Confirm first payment", "split-confirm", "", {kind: "primary"}));
}
function confirmSplit() {
  if (!canPromptPayment()) return;
  const amount = toCents($("#split-amount", dialog).value);
  if (!Number.isInteger(amount) || amount <= 0 || amount >= remaining()) {
    paymentProblem("Enter an amount from $0.01 to " + dollars(remaining() - 1) + ".", "split-amount"); return;
  }
  if (!recordTender($("#split-first", dialog).value, amount, {splitPending: true})) return;
  splitSecond();
}
function splitSecond() {
  const first = order().payments.at( - 1);
  paymentPrompt("Split payment · 2 of 2",`${notice("First payment confirmed · " + dollars(first.amount) + " by " + methodNames[first.method].toLowerCase() + ".", "good")}
    <div class="payment-breakdown">${row("Still to pay", dollars(remaining()))}</div>
    ${select("Second payment method", "split-second", [["card", "Card"], ["cash", "Cash"]], first.method === "card" ? "cash": "card")}
    <p class="small muted">Cash records the exact remaining amount in this step.</p>`,
    button("Close and resume later", "close-dialog") + button("Confirm second payment", "split-final", "", {kind: "primary", glyph: "check"}));
}
function splitFinal() {
  if (!order()?.splitPending || !recordTender($("#split-second", dialog).value, remaining())) return;
  finishPayment();
}
function showPaymentMethod(method) {
  if (!canPromptPayment()) return;
  if (method === "cash") cashDialog();
  if (method === "gift") { selectedGift = ""; giftDialog(); }
  if (method === "card") paymentPrompt("Card payment",`<div class="payment-breakdown">${row("Amount due", dollars(remaining()))}</div>
    <p class="muted">Confirm the simulated terminal payment.</p>`, button("Back to payment methods", "pay-now", "", {glyph: "left"})
    + button("Pay " + dollars(remaining()), "card-confirm", "", {kind: "primary", glyph: "card"}));
}
function recordTender(method, amount, {change = 0, gift = "", splitPending = false} = {}) {
  const sale = order(), show = activeScreen();
  if (!canPromptPayment() || !["card", "cash", "gift"].includes(method) || !Number.isInteger(amount) || amount <= 0 || amount > remaining()) return false;
  if (sale.kind === "ticket") {
    if (!show || halls[show.hall].fault || !sale.seats.length) {
      paymentProblem("This screening is unavailable. Ask a supervisor before taking payment."); return false;
    }
    const taken = takenSeats(show.id), inventory = screenSeats(show);
    if (sale.seats.some(id => taken.has(id) || !inventory.includes(id))) {
      paymentProblem("One or more seats are unavailable. Return to seat selection or ask a supervisor about the amount already paid."); return false;
    }
    if (sale.hearing && (!findReady() || !sale.seats.some(id => seatInfo(id).hearing))) {
      paymentProblem("Ask Guest Services to check a device and confirm a hearing-assist seat before taking payment."); return false;
    }
  }
  sale.payments.push({method, amount, change, gift, next: ""});
  if (gift) db.gift[gift] -= amount;
  sale.method = method;
  sale.splitPending = splitPending;
  sale.uncertain = null;
  if (method === "cash") recordTillCash(sale.id, amount);
  logEvent(methodNames[method] + " recorded · " + sale.id + " · " + dollars(amount));
  render(true);
  return true;
}
function finishPayment() {
  if (dialog.open) dialog.close();
  issue();
}

function toCents(input) {
  const raw = input.trim();
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(raw)) return NaN;
  return Math.round(Number(raw) * 100);
}
function paymentProblem(message, id = "") {
  paymentError = message;
  if (dialog.open && dialog.dataset.paymentPrompt === "true") {
    const error = $("#payment-dialog-error", dialog);
    if (error) error.textContent = message;
    if (id && document.getElementById(id)) fieldProblem(id, message, "payment-dialog-error");
    return;
  }
  render(true);
  if (id && document.getElementById("payment-error")) fieldProblem(id, message, "payment-error");
}
function applyPayment(leg) {
  const sale = order();
  if (leg.gift) db.gift[leg.gift] -= leg.amount;
  sale.payments.push(leg);
  if (leg.next) sale.method = leg.next;
  sale.uncertain = null;
  resetTender(); persist(); render(true);
  notify(remaining() ? "Payment recorded. " + dollars(remaining()) + " remains.": leg.change ? "Payment received. Give " + dollars(leg.change) + " change.": "Payment received.");
}
function resolveTender() {
  modal("Check terminal result", '<p>Check the terminal for this payment, then record what it shows.</p>',
    button("Keep unresolved", "close-dialog") + button("No charge found", "resolve-result", "declined", {kind: "danger"}) + button("Payment received", "resolve-result", "received", {kind: "primary"}));
}
function settle(method) {
  const leg = order().uncertain;
  if (!leg) return;
  dialog.close();
  if (method === "received") applyPayment(leg);
  else {
    order().uncertain = null; resetTender(); persist();
    paymentProblem("No charge was recorded. You can take payment again.");
  }
}
