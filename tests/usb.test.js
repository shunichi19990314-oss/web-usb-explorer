import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseHex,
  bytesToHex,
  formatVidPid,
  usbVersionString,
  describeDeviceClass,
  describeEndpoint,
  summarizeDevice,
  summarizeConfiguration,
  toCSV,
  makeSimulatedDevice,
} from "../usb.js";

test("parseHex accepts spaced, 0x-prefixed and plain hex", () => {
  assert.deepEqual([...parseHex("01 0A ff")], [1, 10, 255]);
  assert.deepEqual([...parseHex("0x01 0x0A")], [1, 10]);
  assert.deepEqual([...parseHex("010Aff")], [1, 10, 255]);
  assert.deepEqual([...parseHex("")], []);
  assert.deepEqual([...parseHex("  ")], []);
});

test("parseHex rejects odd-length hex", () => {
  assert.throws(() => parseHex("abc"), /even number/);
  assert.throws(() => parseHex(42), TypeError);
});

test("bytesToHex round-trips parseHex", () => {
  assert.equal(bytesToHex(new Uint8Array([0, 1, 10, 255])), "00 01 0a ff");
  assert.equal(bytesToHex(parseHex("de ad be ef")), "de ad be ef");
  assert.equal(bytesToHex(new Uint8Array(0)), "");
});

test("formatVidPid pads to four hex digits", () => {
  assert.equal(formatVidPid(0x1234, 0x5678), "0x1234:0x5678");
  assert.equal(formatVidPid(0x1, 0xab), "0x0001:0x00ab");
});

test("usbVersionString decodes BCD versions", () => {
  assert.equal(usbVersionString(0x0200), "2.0.0");
  assert.equal(usbVersionString(0x0210), "2.1.0");
  assert.equal(usbVersionString(0x0301), "3.0.1");
});

test("describeDeviceClass names common classes and flags unknown ones", () => {
  assert.equal(describeDeviceClass(0x03), "Human Interface Device (HID)");
  assert.equal(describeDeviceClass(0x08), "Mass Storage");
  assert.equal(describeDeviceClass(0xff), "Vendor Specific");
  assert.match(describeDeviceClass(0x42), /Unknown class 0x42/);
});

test("describeEndpoint labels direction and type", () => {
  assert.equal(
    describeEndpoint({ endpointNumber: 1, direction: "in", type: 2, packetSize: 64 }),
    "Bulk IN (ep 1, max packet 64)"
  );
  assert.equal(
    describeEndpoint({ endpointNumber: 2, direction: "out", type: 3, packetSize: 8 }),
    "Interrupt OUT (ep 2, max packet 8)"
  );
});

test("summarizeDevice keeps optional fields null-safe and decodes the tree", () => {
  const summary = summarizeDevice(makeSimulatedDevice());
  assert.equal(summary.vidPid, "0x1234:0x5678");
  assert.equal(summary.productName, "Simulated USB gadget");
  assert.equal(summary.usbVersion, "2.0.0");
  assert.equal(summary.deviceClassName, "Defined at interface level");
  assert.equal(summary.configurations.length, 1);
  const iface = summary.configurations[0].interfaces[0];
  assert.equal(iface.interfaceNumber, 0);
  assert.equal(iface.alternates[0].interfaceClassName, "Vendor Specific");
  assert.equal(iface.alternates[0].endpoints.length, 3);
  assert.equal(iface.alternates[0].endpoints[0].label, "Bulk OUT (ep 1, max packet 64)");
});

test("summarizeDevice tolerates a minimal device object", () => {
  const summary = summarizeDevice({ vendorId: 0x046d, productId: 0xc52b });
  assert.equal(summary.vidPid, "0x046d:0xc52b");
  assert.equal(summary.productName, null);
  assert.equal(summary.configurations.length, 0);
});

test("summarizeConfiguration handles empty interfaces", () => {
  assert.deepEqual(summarizeConfiguration({ configurationValue: 1, interfaces: [] }), {
    configurationValue: 1,
    configurationName: null,
    interfaces: [],
  });
});

test("toCSV quotes fields containing commas, quotes or newlines", () => {
  const csv = toCSV([
    ["name", "value"],
    ["plain", "1"],
    ["with,comma", 'say "hi"'],
    ["multi\nline", null],
  ]);
  assert.equal(
    csv,
    'name,value\nplain,1\n"with,comma","say ""hi"""\n"multi\nline",\n'
  );
});
