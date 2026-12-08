"use strict";

// Demo sign-in, role sessions and idle lock.

const demoAccounts = [
  {username: "ticketstaff", role: "Ticket Staff", label: "Ticket Staff"},
  {username: "guestservices", role: "Guest Services", label: "Guest Services"},
  {username: "supervisor", role: "Supervisor", label: "Supervisor"}
];
const sessionKey = storageKey + ":session";
let activeAccount = null, idleSession;

function savedDemoAccount() {
  try {
    const username = sessionStorage.getItem(sessionKey);
    return demoAccounts.find(account => account.username === username) || null;
  } catch { return null; }
}
function showSignedInAccount(account) {
  if (dialog.open) dialog.close();
  activeAccount = account;
  role = account?.role || "";
  idleSession.reset();
  $("#sign-in").hidden = Boolean(account);
  $(".shell").hidden = !account;
  $("#skip-workspace").hidden = !account;
  window.scrollTo(0, 0);
  if (account) {
    if (!storageUnavailable) loadWorkspace();
    loadStaffMessages();
    openPage("dashboard");
    idleSession.arm();
    return;
  }
  page = "dashboard";
  main.innerHTML = "";
  dialog.innerHTML = "";
  $("#navigation").innerHTML = "";
  $("#account-role").textContent = "";
  $("#print-area").innerHTML = "";
  $("#live").textContent = "";
  document.body.dataset.role = "";
  document.body.classList.remove("manager", "menu-open");
  $("#login-username").focus({preventScroll: true});
}
function signIn() {
  const username = $("#login-username"), password = $("#login-password");
  const name = username.value.toLowerCase().replace(/\s+/g, "");
  if (!name || !password.value) {
    fieldProblem(!name ? "login-username": "login-password", !name ? "Enter your username.": "Enter your password.", "login-error");
    return;
  }
  const account = demoAccounts.find(entry => entry.username === name && password.value === entry.username);
  if (!account) {
    fieldProblem("login-password", "That username and password don’t match. Check the demo accounts below.", "login-error");
    return;
  }
  try { sessionStorage.setItem(sessionKey, account.username); } catch { /* Sign-in still works for this page. */ }
  resetSignInFields();
  showSignedInAccount(account);
}
function signOut() {
  try { sessionStorage.removeItem(sessionKey); } catch { /* The in-memory session will still end. */ }
  clearTimeout(flashTimer);
  printedRef = "";
  admission = {ref: "", screen: "0-0-1", result: null, error: "", unreadable: false};
  resetSignInFields();
  showSignedInAccount(null);
}
function clearSignInError() {
  $("#login-error").textContent = "";
  for (const id of ["#login-username", "#login-password"]) {
    $(id).removeAttribute("aria-invalid");
    $(id).removeAttribute("aria-describedby");
  }
}
function resetSignInFields() {
  $("#login-username").value = "";
  $("#login-password").value = "";
  setPasswordVisibility(false);
  clearSignInError();
}
function setPasswordVisibility(visible) {
  $("#login-password").type = visible ? "text": "password";
  $("#login-password-toggle").textContent = visible ? "Hide": "Show";
  $("#login-password-toggle").setAttribute("aria-label", visible ? "Hide password": "Show password");
}
function setupSignIn() {
  $("#login-accounts").innerHTML = demoAccounts.map(({label, username}) =>
    `<li><span>${e(label)}</span><code>${e(username)}</code></li>`).join("");
  $("#login-submit").addEventListener("click", signIn);
  $("#login-password-toggle").addEventListener("click", () => setPasswordVisibility($("#login-password").type === "password"));
  const form = $("#login-form");
  form.addEventListener("submit", event => { event.preventDefault(); signIn(); });
  form.addEventListener("input", clearSignInError);
  form.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || !["login-username", "login-password"].includes(event.target.id)) return;
    event.preventDefault();
    signIn();
  });
}

function setupIdleLock() {
  const delay = 120000, shell = $(".shell");
  const lock = document.createElement("div");
  lock.id = "lock"; lock.hidden = true;
  lock.setAttribute("role", "dialog");
  lock.setAttribute("aria-modal", "true");
  lock.setAttribute("aria-labelledby", "lock-title");
  lock.innerHTML =`<div class="lockbox">
    <h2 id="lock-title">Screen locked</h2>
    <p id="lock-hint" class="muted">Enter training PIN <strong>${trainingPin}</strong> to resume.</p>
    <label class="field-label" for="lock-pin">Training PIN</label>
    <input id="lock-pin" type="password" inputmode="numeric" enterkeyhint="done" autocomplete="off" aria-describedby="lock-hint lock-err">
    <p id="lock-err" role="alert"></p>
    <button id="unlock-session" class="btn primary" type="button">Unlock</button>
    <button id="sign-out-locked" class="btn ghost" type="button">Sign out</button>
  </div>`;
  document.body.append(lock);
  const pin = $("#lock-pin"), error = $("#lock-err");
  let timer, lastActive, previousFocus;
  function arm() {
    if (!activeAccount || sessionLocked) return;
    lastActive = Date.now();
    clearTimeout(timer);
    timer = setTimeout(lockNow, delay);
  }
  function lockNow() {
    if (!activeAccount || sessionLocked) return;
    clearTimeout(timer);
    if (dialog.open) dialog.close();
    stopCamera();
    previousFocus = document.activeElement;
    sessionLocked = true;
    shell.inert = true;
    lock.hidden = false;
    pin.value = ""; error.textContent = ""; pin.removeAttribute("aria-invalid");
    pin.focus();
  }
  function unlock() {
    if (!sessionLocked) return;
    if (pin.value.trim() !== trainingPin) {
      pin.setAttribute("aria-invalid", "true");
      error.textContent =`Enter the training PIN ${trainingPin} to unlock.`;
      pin.focus();
      pin.select();
      return;
    }
    pin.value = "";
    lock.hidden = true;
    shell.inert = false;
    sessionLocked = false;
    if (previousFocus?.isConnected) previousFocus.focus(); else main.focus();
    arm();
  }
  $("#unlock-session", lock).addEventListener("click", unlock);
  $("#sign-out-locked", lock).addEventListener("click", signOut);
  pin.addEventListener("keydown", ev => {
    if (ev.key !== "Enter" || ev.isComposing) return;
    ev.preventDefault();
    unlock();
  });
  pin.addEventListener("input", () => {
    error.textContent = "";
    pin.removeAttribute("aria-invalid");
  });
  document.addEventListener("keydown", ev => {
    if (!activeAccount) return;
    if (ev.altKey && !ev.ctrlKey && (ev.code === "KeyL" || ev.key.toLowerCase() === "l")) {
      ev.preventDefault(); lockNow(); return;
    }
    arm();
  });
  for (const name of ["pointerdown", "pointermove", "input", "wheel"]) document.addEventListener(name, arm, {passive: true});
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastActive >= delay) lockNow(); });
  dialog.addEventListener("close", stopCamera);
  return {arm, reset() {
    clearTimeout(timer);
    lock.hidden = true;
    pin.value = "";
    sessionLocked = false;
    shell.inert = !activeAccount;
  }};
}
