// web-usb-explorer — pure helpers for WebUSB device inspection.
// No DOM or navigator.usb access here, so this module is unit-testable in Node.

/** Parse a hex string ("01 0A ff" / "010Aff" / "0x01 0x0A") into a Uint8Array. */
export function parseHex(input) {
  if (typeof input !== "string") throw new TypeError("hex input must be a string");
  const cleaned = input.replace(/0x/gi, "").replace(/[^0-9a-fA-F]/g, "");
  if (cleaned.length === 0) return new Uint8Array(0);
  if (cleaned.length % 2 !== 0) throw new Error("hex string must have an even number of digits");
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Format bytes as space-separated lower-case hex, e.g. "01 0a ff". */
export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
}

/** "0x1234:0x5678" style VID:PID string. */
export function formatVidPid(vendorId, productId) {
  const hex = (n) => "0x" + n.toString(16).padStart(4, "0");
  return `${hex(vendorId)}:${hex(productId)}`;
}

/** Decode a BCD USB version number (e.g. 0x0210 -> "2.1.0"). */
export function usbVersionString(bcdUSB) {
  const major = (bcdUSB >> 8) & 0xff;
  const minor = (bcdUSB >> 4) & 0x0f;
  const sub = bcdUSB & 0x0f;
  return `${major}.${minor}.${sub}`;
}

const DEVICE_CLASSES = {
  0x00: "Defined at interface level",
  0x01: "Audio",
  0x02: "Communications (CDC)",
  0x03: "Human Interface Device (HID)",
  0x05: "Physical",
  0x06: "Image",
  0x07: "Printer",
  0x08: "Mass Storage",
  0x09: "Hub",
  0x0a: "CDC-Data",
  0x0b: "Smart Card",
  0x0d: "Content Security",
  0x0e: "Video",
  0x0f: "Personal Healthcare",
  0x10: "Audio/Video",
  0x11: "Billboard",
  0x12: "USB Type-C Bridge",
  0x3c: "I3C",
  0xdc: "Diagnostic",
  0xe0: "Wireless Controller",
  0xef: "Miscellaneous",
  0xfe: "Application Specific",
  0xff: "Vendor Specific",
};

/** Human-readable name for a USB device class code. */
export function describeDeviceClass(code) {
  return DEVICE_CLASSES[code] ?? `Unknown class 0x${code.toString(16).padStart(2, "0")}`;
}

const ENDPOINT_TYPES = { 0: "Control", 1: "Isochronous", 2: "Bulk", 3: "Interrupt" };

/** "Bulk IN" / "Interrupt OUT" style endpoint label. */
export function describeEndpoint(endpoint) {
  const type = ENDPOINT_TYPES[endpoint.type] ?? `Type ${endpoint.type}`;
  const dir = endpoint.direction === "in" ? "IN" : "OUT";
  return `${type} ${dir} (ep ${endpoint.endpointNumber}, max packet ${endpoint.packetSize})`;
}

/**
 * Summarize a USBDevice (or a plain object shaped like one) into JSON-safe data.
 * Missing optional fields become null instead of throwing.
 */
export function summarizeDevice(device) {
  return {
    vendorId: device.vendorId ?? null,
    productId: device.productId ?? null,
    vidPid: device.vendorId != null && device.productId != null
      ? formatVidPid(device.vendorId, device.productId)
      : null,
    productName: device.productName ?? null,
    manufacturerName: device.manufacturerName ?? null,
    serialNumber: device.serialNumber ?? null,
    deviceClass: device.deviceClass ?? null,
    deviceClassName: device.deviceClass != null ? describeDeviceClass(device.deviceClass) : null,
    deviceSubclass: device.deviceSubclass ?? null,
    deviceProtocol: device.deviceProtocol ?? null,
    usbVersion: device.usbVersionMajor != null
      ? `${device.usbVersionMajor}.${device.usbVersionMinor}.${device.usbVersionSubminor}`
      : null,
    opened: Boolean(device.opened),
    configurations: (device.configurations ?? []).map((c) => summarizeConfiguration(c)),
  };
}

/** Summarize one USBConfiguration into interfaces / alternates / endpoints. */
export function summarizeConfiguration(configuration) {
  return {
    configurationValue: configuration.configurationValue,
    configurationName: configuration.configurationName ?? null,
    interfaces: (configuration.interfaces ?? []).map((iface) => ({
      interfaceNumber: iface.interfaceNumber,
      alternates: (iface.alternates ?? []).map((alt) => ({
        alternateSetting: alt.alternateSetting,
        interfaceClass: alt.interfaceClass,
        interfaceClassName: describeDeviceClass(alt.interfaceClass),
        interfaceSubclass: alt.interfaceSubclass,
        interfaceProtocol: alt.interfaceProtocol,
        interfaceName: alt.interfaceName ?? null,
        endpoints: (alt.endpoints ?? []).map((ep) => ({
          endpointNumber: ep.endpointNumber,
          direction: ep.direction,
          type: ep.type,
          typeName: ENDPOINT_TYPES[ep.type] ?? `Type ${ep.type}`,
          packetSize: ep.packetSize,
          label: describeEndpoint(ep),
        })),
      })),
    })),
  };
}

/** Build CSV text from rows (array of arrays); quotes fields when needed. */
export function toCSV(rows) {
  const escape = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((row) => row.map(escape).join(",")).join("\n") + "\n";
}

/** A fake device used by the built-in simulator (no hardware needed). */
export function makeSimulatedDevice() {
  return {
    vendorId: 0x1234,
    productId: 0x5678,
    productName: "Simulated USB gadget",
    manufacturerName: "web-usb-explorer",
    serialNumber: "SIM-0001",
    deviceClass: 0x00,
    deviceSubclass: 0x00,
    deviceProtocol: 0x00,
    usbVersionMajor: 2,
    usbVersionMinor: 0,
    usbVersionSubminor: 0,
    opened: false,
    configurations: [
      {
        configurationValue: 1,
        configurationName: "Default",
        interfaces: [
          {
            interfaceNumber: 0,
            alternates: [
              {
                alternateSetting: 0,
                interfaceClass: 0xff,
                interfaceSubclass: 0x00,
                interfaceProtocol: 0x00,
                interfaceName: "Simulated bulk interface",
                endpoints: [
                  { endpointNumber: 1, direction: "out", type: 2, packetSize: 64 },
                  { endpointNumber: 1, direction: "in", type: 2, packetSize: 64 },
                  { endpointNumber: 2, direction: "in", type: 3, packetSize: 8 },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}
