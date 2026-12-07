# WebUSB Explorer

[![CI](https://github.com/shunichi19990314-oss/web-usb-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/shunichi19990314-oss/web-usb-explorer/actions/workflows/ci.yml)


Inspect USB devices, descriptors and endpoints — right in the browser, no install needed.

**Live demo:** https://shunichi19990314-oss.github.io/web-usb-explorer/

## What it does

- Lists USB devices authorized via `navigator.usb.getDevices()` and picked with `navigator.usb.requestDevice()`
- Shows device descriptors: VID:PID, product / manufacturer / serial, USB version, device class
- Expands the full configuration tree: interfaces, alternates and endpoints (type, direction, max packet size)
- Opens a device, selects a configuration and claims an interface, then runs bulk / interrupt transfer tests with hex data
- Exports the device summary as JSON or CSV
- **Simulator mode:** a built-in fake device lets you explore the whole UI without any hardware

## Why this exists

Debugging a USB gadget usually means installing a native tool (`lsusb`, USBPcap, vendor utilities) or writing throwaway code against libusb. WebUSB has been in Chrome and Edge for years, yet there is almost no open-source browser tool that shows the descriptor tree *and* lets you send test transfers. This fills that gap: open a page, pick a device, inspect, poke.

## Usage

1. Open the [live demo](https://shunichi19990314-oss.github.io/web-usb-explorer/) in Chrome or Edge (WebUSB needs a secure context: https or localhost).
2. Click **Connect USB device…** and pick a device, or click **Add simulator device** to try it without hardware.
3. Select a device to see its descriptors, then **Open device** and use **Transfer test** to send hex data to an endpoint.
4. Export the summary with **Export JSON** / **Export CSV**.

## Development

No build step, no dependencies. The pure logic lives in `usb.js` (ES module) and is covered by `node:test`:

```sh
node --test tests/
```

## Browser support

| Browser | WebUSB |
| ------- | ------ |
| Chrome / Edge | ✅ |
| Firefox / Safari | ❌ (no WebUSB support — simulator mode still works) |

## Security notes

- WebUSB requires a user gesture and explicit device selection; a page can only talk to devices the user picked.
- Some devices (keyboards, system devices) are blocked by the browser for safety.
- All processing happens locally; device data never leaves your machine.

## License

MIT — see [LICENSE](LICENSE).
