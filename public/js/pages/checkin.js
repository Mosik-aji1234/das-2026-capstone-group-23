import { checkInTicket, getCurrentUser, listEvents } from "../api.js";
import { renderAccountNavigation } from "../navigation.js";
import { confirmAction, el } from "../ui.js";

const form = document.querySelector("#checkin-form");
const statusNode = document.querySelector("#checkin-status");
const eventSelect = document.querySelector("#checkin-event");
const codeInput = document.querySelector("#ticket-code");
const scanButton = document.querySelector("#start-scan");
const video = document.querySelector("#scanner-video");
let cameraStream;
let scannerTimer;
let barcodeDetector;
renderAccountNavigation(document.querySelector("#account-nav"));

// Show a staff check-in message without treating it as markup.
function showStatus(message, kind = "") {
  statusNode.textContent = message;
  statusNode.className = "loading-message" + (kind ? " " + kind : "");
}

// Stop the camera and release its browser-managed media tracks.
function stopCamera() {
  window.clearInterval(scannerTimer);
  scannerTimer = undefined;
  for (const track of cameraStream?.getTracks() ?? []) track.stop();
  cameraStream = undefined;
  video.srcObject = null;
  video.hidden = true;
  scanButton.textContent = "Scan with camera";
}

// Ask for camera access only after staff explicitly starts scanning.
async function startCamera() {
  if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
    showStatus("Camera scanning is unavailable here. Paste the ticket code instead.", "error");
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = cameraStream;
    video.hidden = false;
    await video.play();
    barcodeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
    scanButton.textContent = "Stop camera";
    showStatus("Point the camera at the attendee's QR code.");
    scannerTimer = window.setInterval(async () => {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const codes = await barcodeDetector.detect(video);
      if (!codes.length) return;
      codeInput.value = codes[0].rawValue;
      stopCamera();
      form.requestSubmit();
    }, 500);
  } catch {
    stopCamera();
    showStatus("The camera could not start. Paste the ticket code instead.", "error");
  }
}

// Confirm the account is staff and populate the event selector from public events.
async function prepareCheckIn() {
  try {
    const { user } = await getCurrentUser();
    if (user.role !== "staff") {
      showStatus("Only staff accounts can check in tickets.", "error");
      return;
    }
    const { events } = await listEvents();
    for (const event of events) {
      eventSelect.append(el("option", { value: event.id }, event.title + " · " + event.city));
    }
    form.hidden = false;
    showStatus(events.length ? "Select the event, then paste or scan a ticket." : "There are no published events.");
  } catch (error) {
    if (error?.error?.code === "UNAUTHENTICATED") {
      window.location.href = "/login.html?next=/checkin.html";
      return;
    }
    showStatus(error?.error?.message ?? "Staff access could not be checked.", "error");
  }
}

function normalizeTicketCode(value) {
  return value.replace(/\s+/g, "").trim();
}

// Send the selected event and signed ticket token to the staff-only API.
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const confirmed = await confirmAction({
      title: "Check in this ticket?",
      message: "This will admit the attendee to " + (eventSelect.selectedOptions[0]?.textContent ?? "the selected event") + ".",
      confirmLabel: "Check in",
      cancelLabel: "Go back",
    });
    if (!confirmed) return;
    const result = await checkInTicket(eventSelect.value, normalizeTicketCode(codeInput.value));
    showStatus("Admit ticket " + result.reference + ". Checked in at " + result.checkedInAt + ".", "success");
    codeInput.value = "";
  } catch (error) {
    showStatus(error?.error?.message ?? "This ticket could not be checked in.", "error");
  } finally {
    button.disabled = false;
  }
});

scanButton.addEventListener("click", () => {
  if (cameraStream) stopCamera();
  else startCamera();
});

await prepareCheckIn();
