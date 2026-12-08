"use strict";

// Shared camera controls for ticket and gift card scanning.

let activeCamera = null;

function stopCamera() {
  if (!activeCamera) return;
  activeCamera.stream?.getTracks().forEach(track => track.stop());
  clearTimeout(activeCamera.timer);
  activeCamera = null;
}
function cameraControls() {
  return `<div id="camera-area" class="camera-area" hidden>
    <div class="actions">${button("Open camera", "camera-open", "", {kind: "light", glyph: "scan"})}${button("Close camera", "camera-close", "", {kind: "slim"})}</div>
    <p id="camera-status" class="small muted" role="status">Use your camera or enter the code manually.</p>
    <video id="camera-video" autoplay playsinline muted hidden></video></div>`;
}
function revealCamera() {
  $("#camera-area", dialog).hidden = false;
  $("[data-do=camera-open]", dialog).focus();
}
async function openCamera() {
  const box = $("#camera-area", dialog), message = $("#camera-status", dialog), video = $("#camera-video", dialog);
  if (!box || box.hidden || activeCamera) return;
  if (!navigator.mediaDevices?.getUserMedia) { message.textContent = "Camera access is unavailable here. Enter the code manually."; return; }
  const ticketScan = dialog.dataset.scanTarget === "ticket";
  const attempt = {};
  activeCamera = attempt;
  message.textContent = "Waiting for camera access…";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: "environment"}}, audio: false});
    if (activeCamera !== attempt || !dialog.open) { stream.getTracks().forEach(track => track.stop()); return; }
    attempt.stream = stream;
    video.hidden = false;
    video.srcObject = stream;
    if (!("BarcodeDetector" in window)) {
      message.textContent = "Camera is open. This browser cannot read the code automatically. Enter the printed code manually.";
      return;
    }
    const detector = new window.BarcodeDetector();
    message.textContent = ticketScan ? "Hold the ticket QR code in view.": "Hold the gift card code in view.";
    const scan = async() => {
      if (activeCamera !== attempt) return;
      let found = [];
      try { if (video.readyState >= 2) found = await detector.detect(video); } catch { /* Try the next frame. */ }
      if (activeCamera !== attempt) return;
      if (found.length) {
        stopCamera();
        video.hidden = true;
        const value = found[0].rawValue;
        if (ticketScan) {
          dialog.close();
          $("#admission-ref").value = value;
          findTicket();
        } else {
          $("#gift-number", dialog).value = value.slice(0, 40);
          lookupGift();
        }
        return;
      }
      attempt.timer = setTimeout(scan, 300);
    };
    scan();
  } catch {
    if (activeCamera !== attempt) return;
    stopCamera();
    message.textContent = "The camera could not open. Check permission or enter the printed code manually.";
  }
}
