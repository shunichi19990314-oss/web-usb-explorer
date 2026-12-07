// web-usb-explorer — browser UI for the WebUSB API.
// All pure logic lives in usb.js; this file only touches the DOM and navigator.usb.
import {
  parseHex,
  bytesToHex,
  summarizeDevice,
  toCSV,
  makeSimulatedDevice,
} from "./usb.js";

const $ = (id) => document.getElementById(id);
const logEl = $("log");
const deviceListEl = $("device-list");
const detailEl = $("device-detail");
const transferEl = $("transfer-panel");

let devices = []; // { source: "real" | "simulated", device }
let selectedIndex = -1;
let openedDevice = null;

function log(message, kind = "info") {
  const time = new Date().toLocaleTimeString();
  const line = document.createElement("div");
  line.className = `log-line ${kind}`;
  line.textContent = `[${time}] ${message}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function renderDeviceList() {
  deviceListEl.innerHTML = "";
  if (devices.length === 0) {
    deviceListEl.innerHTML = "<li class='empty'>No devices yet. Connect a device or start the simulator.</li>";
    return;
  }
  devices.forEach((entry, i) => {
    const li = document.createElement("li");
    li.className = i === selectedIndex ? "selected" : "";
    const d = entry.device;
    li.innerHTML = `<strong>${esc(d.productName || "Unknown device")}</strong>
      <span>${esc(entry.source === "simulated" ? "SIM" : "USB")} · ${esc(d.vendorId?.toString(16).padStart(4, "0") ?? "?")}:${esc(d.productId?.toString(16).padStart(4, "0") ?? "?")}</span>`;
    li.addEventListener("click", () => {
      selectedIndex = i;
      renderDeviceList();
      renderDetail();
    });
    deviceListEl.appendChild(li);
  });
}

function renderDetail() {
  const entry = devices[selectedIndex];
  if (!entry) {
    detailEl.innerHTML = "<p class='muted'>Select a device to inspect its descriptors.</p>";
    transferEl.hidden = true;
    return;
  }
  const s = summarizeDevice(entry.device);
  const rows = [
    ["VID:PID", s.vidPid],
    ["Product", s.productName],
    ["Manufacturer", s.manufacturerName],
    ["Serial number", s.serialNumber],
    ["USB version", s.usbVersion],
    ["Device class", s.deviceClassName],
    ["Subclass / Protocol", `${s.deviceSubclass ?? "?"} / ${s.deviceProtocol ?? "?"}`],
    ["State", s.opened ? "Opened" : "Closed"],
  ];
  let html = "<table>" + rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v ?? "—")}</td></tr>`).join("") + "</table>";
  s.configurations.forEach((cfg) => {
    html += `<h3>Configuration ${cfg.configurationValue}${cfg.configurationName ? ` — ${esc(cfg.configurationName)}` : ""}</h3>`;
    cfg.interfaces.forEach((iface) => {
      html += `<h4>Interface ${iface.interfaceNumber}</h4>`;
      iface.alternates.forEach((alt) => {
        html += `<p>Alternate ${alt.alternateSetting} · ${esc(alt.interfaceClassName)} (class 0x${alt.interfaceClass.toString(16).padStart(2, "0")}, subclass ${alt.interfaceSubclass}, protocol ${alt.interfaceProtocol})${alt.interfaceName ? ` · ${esc(alt.interfaceName)}` : ""}</p><ul>`;
        alt.endpoints.forEach((ep) => { html += `<li>${esc(ep.label)}</li>`; });
        html += "</ul>";
      });
    });
  });
  detailEl.innerHTML = html;
  transferEl.hidden = false;
  $("btn-open").disabled = s.opened;
  $("btn-close").disabled = !s.opened;
  $("btn-transfer").disabled = !s.opened && entry.source !== "simulated";
}

async function refreshRealDevices() {
  if (!("usb" in navigator)) {
    log("WebUSB is not available in this browser. Try Chrome or Edge, or use the simulator.", "warn");
    return;
  }
  try {
    const real = await navigator.usb.getDevices();
    devices = devices.filter((e) => e.source === "simulated")
      .concat(real.map((device) => ({ source: "real", device })));
    renderDeviceList();
    log(`Found ${real.length} authorized USB device(s).`);
  } catch (err) {
    log(`Failed to list devices: ${err.message}`, "error");
  }
}

$("btn-connect").addEventListener("click", async () => {
  if (!("usb" in navigator)) {
    log("WebUSB is not available in this browser.", "error");
    return;
  }
  try {
    const device = await navigator.usb.requestDevice({ filters: [] });
    devices.push({ source: "real", device });
    selectedIndex = devices.length - 1;
    renderDeviceList();
    renderDetail();
    log(`Selected ${device.productName || "unknown device"} (${device.vendorId.toString(16)}:${device.productId.toString(16)}).`);
  } catch (err) {
    if (err.name !== "NotFoundError") log(`Device request failed: ${err.message}`, "error");
  }
});

$("btn-simulator").addEventListener("click", () => {
  devices.push({ source: "simulated", device: makeSimulatedDevice() });
  selectedIndex = devices.length - 1;
  renderDeviceList();
  renderDetail();
  log("Simulator device added — no hardware needed.");
});

$("btn-refresh").addEventListener("click", refreshRealDevices);

$("btn-open").addEventListener("click", async () => {
  const entry = devices[selectedIndex];
  if (!entry) return;
  try {
    if (entry.source === "simulated") {
      entry.device.opened = true;
    } else {
      await entry.device.open();
      if (entry.device.configuration === null) await entry.device.selectConfiguration(1);
      await entry.device.claimInterface(0);
    }
    openedDevice = entry.device;
    renderDetail();
    log(`Opened ${entry.device.productName || "device"}.`);
  } catch (err) {
    log(`Open failed: ${err.message}`, "error");
  }
});

$("btn-close").addEventListener("click", async () => {
  const entry = devices[selectedIndex];
  if (!entry) return;
  try {
    if (entry.source === "simulated") {
      entry.device.opened = false;
    } else {
      await entry.device.close();
    }
    openedDevice = null;
    renderDetail();
    log("Device closed.");
  } catch (err) {
    log(`Close failed: ${err.message}`, "error");
  }
});

$("btn-transfer").addEventListener("click", async () => {
  const entry = devices[selectedIndex];
  if (!entry) return;
  const direction = $("transfer-direction").value;
  const endpointNumber = parseInt($("transfer-endpoint").value, 10);
  let data;
  try {
    data = parseHex($("transfer-data").value);
  } catch (err) {
    log(`Invalid hex data: ${err.message}`, "error");
    return;
  }
  if (entry.source === "simulated") {
    const reply = direction === "in"
      ? new Uint8Array([0xde, 0xad, 0xbe, 0xef])
      : new Uint8Array(0);
    log(`SIM ${direction.toUpperCase()} ep ${endpointNumber}: sent ${bytesToHex(data)}` +
      (direction === "in" ? ` → received ${bytesToHex(reply)}` : " → OK"));
    return;
  }
  try {
    if (direction === "out") {
      const result = await entry.device.transferOut(endpointNumber, data);
      log(`OUT ep ${endpointNumber}: ${result.status}, ${result.bytesWritten} byte(s) written.`);
    } else {
      const result = await entry.device.transferIn(endpointNumber, 64);
      const received = new Uint8Array(result.data?.buffer ?? new ArrayBuffer(0));
      log(`IN ep ${endpointNumber}: ${result.status}, received ${bytesToHex(received)}`);
    }
  } catch (err) {
    log(`Transfer failed: ${err.message}`, "error");
  }
});

$("btn-export-json").addEventListener("click", () => {
  const entry = devices[selectedIndex];
  if (!entry) return;
  download(`usb-device-${entry.device.productId?.toString(16) ?? "unknown"}.json`,
    JSON.stringify(summarizeDevice(entry.device), null, 2), "application/json");
  log("Device summary exported as JSON.");
});

$("btn-export-csv").addEventListener("click", () => {
  const entry = devices[selectedIndex];
  if (!entry) return;
  const s = summarizeDevice(entry.device);
  const rows = [["field", "value"],
    ["vidPid", s.vidPid], ["productName", s.productName],
    ["manufacturerName", s.manufacturerName], ["serialNumber", s.serialNumber],
    ["usbVersion", s.usbVersion], ["deviceClass", s.deviceClassName]];
  s.configurations.forEach((cfg) => cfg.interfaces.forEach((iface) =>
    iface.alternates.forEach((alt) => alt.endpoints.forEach((ep) =>
      rows.push([`config ${cfg.configurationValue} / interface ${iface.interfaceNumber}`, ep.label])))));
  download("usb-device.csv", toCSV(rows), "text/csv");
  log("Device summary exported as CSV.");
});

$("btn-clear-log").addEventListener("click", () => { logEl.innerHTML = ""; });

function download(filename, text, mime) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

if ("usb" in navigator) {
  navigator.usb.addEventListener("connect", (e) => {
    devices.push({ source: "real", device: e.device });
    renderDeviceList();
    log(`USB device connected: ${e.device.productName || "unknown device"}.`);
  });
  navigator.usb.addEventListener("disconnect", (e) => {
    devices = devices.filter((entry) => entry.device !== e.device);
    if (selectedIndex >= devices.length) selectedIndex = devices.length - 1;
    renderDeviceList();
    renderDetail();
    log(`USB device disconnected: ${e.device.productName || "unknown device"}.`, "warn");
  });
  refreshRealDevices();
} else {
  log("WebUSB is not supported in this browser — simulator mode still works.", "warn");
}

renderDeviceList();
