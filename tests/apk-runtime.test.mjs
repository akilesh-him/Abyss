import { test } from "node:test";
import assert from "node:assert/strict";

import { ZipArchive } from "../static/runtimes/apk/zip.mjs";
import { parseAndroidManifest } from "../static/runtimes/apk/axml.mjs";
import { pickIconEntry } from "../static/runtimes/apk/apk-icon.mjs";
import { parseDex } from "../static/runtimes/apk/dex.mjs";

/* ---------- fixtures ---------- */

function buildZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const [name, contents] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = contents instanceof Uint8Array ? Buffer.from(contents) : Buffer.from(String(contents), "utf8");

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0, 8);
    entry.writeUInt16LE(0, 10); // stored
    entry.writeUInt32LE(0, 12);
    entry.writeUInt32LE(0, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);

    chunks.push(local, nameBytes, data);
    central.push(Buffer.concat([entry, nameBytes]));
    offset += local.length + nameBytes.length + data.length;
  }

  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, directory, end]);
}

const ANDROID_NS = "http://schemas.android.com/apk/res/android";

function buildManifestXml({ packageName = "com.example.demo", label = "Demo App", icon = "@0x7f010001" } = {}) {
  const strings = [];
  const index = new Map();
  const string = (value) => {
    if (!index.has(value)) {
      index.set(value, strings.length);
      strings.push(value);
    }
    return index.get(value);
  };

  const packageIdx = string("package");
  const versionNameIdx = string("versionName");
  const labelIdx = string("label");
  const iconIdx = string("icon");
  const nameIdx = string("name");
  const mainIdx = string("android.intent.action.MAIN");
  const launcherIdx = string("android.intent.category.LAUNCHER");
  const minSdkIdx = string("minSdkVersion");
  const nsIdx = string(ANDROID_NS);
  string(packageName);
  string("1.2.3");
  string(label);
  string(icon);
  string("com.example.demo.MainActivity");

  // Element names must exist in the pool before it is serialised.
  ["manifest", "application", "activity", "intent-filter", "action", "category", "uses-sdk"].forEach(string);

  const poolStrings = strings.slice();
  const encoded = poolStrings.map((value) => {
    const bytes = Buffer.from(value, "utf8");
    const utf16 = Buffer.from(value, "utf16le");
    const length = utf16.length / 2;
    return Buffer.concat([Buffer.from([length, bytes.length]), bytes, Buffer.from([0])]);
  });

  let dataOffset = 0;
  const offsets = encoded.map((buffer) => {
    const value = dataOffset;
    dataOffset += buffer.length;
    return value;
  });
  const data = Buffer.concat(encoded);
  const paddedData = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
  const headerSize = 28;
  const stringsStart = headerSize + offsets.length * 4;
  const poolSize = stringsStart + paddedData.length;

  const pool = Buffer.alloc(poolSize);
  pool.writeUInt16LE(0x0001, 0);
  pool.writeUInt16LE(headerSize, 2);
  pool.writeUInt32LE(poolSize, 4);
  pool.writeUInt32LE(offsets.length, 8);
  pool.writeUInt32LE(0, 12);
  pool.writeUInt32LE(0x100, 16); // UTF-8
  pool.writeUInt32LE(stringsStart, 20);
  offsets.forEach((value, i) => pool.writeUInt32LE(value, headerSize + i * 4));
  paddedData.copy(pool, stringsStart);

  const attribute = (ns, name, raw, dataType, dataValue) => {
    const buffer = Buffer.alloc(20);
    buffer.writeUInt32LE(ns, 0);
    buffer.writeUInt32LE(name, 4);
    buffer.writeUInt32LE(raw, 8);
    buffer.writeUInt16LE(8, 12);
    buffer.writeUInt8(0, 14);
    buffer.writeUInt8(dataType, 15);
    buffer.writeUInt32LE(dataValue >>> 0, 16);
    return buffer;
  };

  const element = (name, attributes = []) => {
    const header = Buffer.alloc(16);
    header.writeUInt16LE(0x0102, 0);
    header.writeUInt16LE(16, 2);
    header.writeUInt32LE(16 + 20 + attributes.length * 20, 4);
    header.writeUInt32LE(1, 8);

    const ext = Buffer.alloc(20);
    ext.writeUInt32LE(0xffffffff, 0); // no namespace on the element
    ext.writeUInt32LE(string(name), 4);
    ext.writeUInt16LE(20, 8);
    ext.writeUInt16LE(20, 10);
    ext.writeUInt16LE(attributes.length, 12);
    return Buffer.concat([header, ext, ...attributes]);
  };

  const endElement = (name) => {
    const buffer = Buffer.alloc(24);
    buffer.writeUInt16LE(0x0103, 0);
    buffer.writeUInt16LE(16, 2);
    buffer.writeUInt32LE(24, 4);
    buffer.writeUInt32LE(0xffffffff, 16);
    buffer.writeUInt32LE(string(name), 20);
    return buffer;
  };

  const chunks = [
    element("manifest", [
      attribute(0xffffffff, packageIdx, strings.indexOf(packageName), 0x03, strings.indexOf(packageName)),
      attribute(nsIdx, versionNameIdx, strings.indexOf("1.2.3"), 0x03, strings.indexOf("1.2.3")),
    ]),
    element("application", [
      attribute(nsIdx, labelIdx, strings.indexOf(label), 0x03, strings.indexOf(label)),
      attribute(nsIdx, iconIdx, strings.indexOf(icon), 0x01, 0x7f010001),
    ]),
    element("activity", [attribute(nsIdx, nameIdx, strings.indexOf("com.example.demo.MainActivity"), 0x03, strings.indexOf("com.example.demo.MainActivity"))]),
    element("intent-filter"),
    element("action", [attribute(nsIdx, nameIdx, mainIdx, 0x03, mainIdx)]),
    endElement("action"),
    element("category", [attribute(nsIdx, nameIdx, launcherIdx, 0x03, launcherIdx)]),
    endElement("category"),
    endElement("intent-filter"),
    endElement("activity"),
    endElement("application"),
    element("uses-sdk", [attribute(nsIdx, minSdkIdx, 0xffffffff, 0x10, 24)]),
    endElement("uses-sdk"),
    endElement("manifest"),
  ];

  const header = Buffer.alloc(8);
  header.writeUInt16LE(0x0003, 0);
  header.writeUInt16LE(8, 2);
  header.writeUInt32LE(8 + poolSize + chunks.reduce((total, chunk) => total + chunk.length, 0), 4);

  return Buffer.concat([header, pool, ...chunks]);
}

function buildDex(className = "Lcom/example/Demo;") {
  const buffer = Buffer.alloc(256);
  buffer.write("dex\n035\0", 0, "utf8");
  buffer.writeUInt32LE(256, 0x20); // file_size
  buffer.writeUInt32LE(112, 0x24); // header_size
  buffer.writeUInt32LE(1, 0x38); // string_ids_size
  buffer.writeUInt32LE(112, 0x3c); // string_ids_off
  buffer.writeUInt32LE(1, 0x40); // type_ids_size
  buffer.writeUInt32LE(116, 0x44); // type_ids_off
  buffer.writeUInt32LE(1, 0x60); // class_defs_size
  buffer.writeUInt32LE(120, 0x64); // class_defs_off

  buffer.writeUInt32LE(152, 112); // string data offset
  buffer.writeUInt32LE(0, 116); // type descriptor_idx = 0
  buffer.writeUInt32LE(0, 120); // class_def class_idx = 0

  const name = Buffer.from(className, "utf8");
  buffer[152] = name.length;
  name.copy(buffer, 153);
  return buffer;
}

/* ---------- zip ---------- */

test("ZipArchive reads entries from a stored archive", async () => {
  const zip = new ZipArchive(buildZip({ "AndroidManifest.xml": "hello", "classes.dex": new Uint8Array([1, 2, 3]) }));
  assert.deepEqual(zip.names().sort(), ["AndroidManifest.xml", "classes.dex"]);
  assert.equal(await zip.text("AndroidManifest.xml"), "hello");
  assert.deepEqual([...await zip.read("classes.dex")], [1, 2, 3]);
  assert.equal(zip.has("missing.txt"), false);
  await assert.rejects(() => zip.read("missing.txt"), /no entry/);
});

/* ---------- manifest ---------- */

test("parseAndroidManifest extracts app metadata from binary XML", () => {
  const manifest = parseAndroidManifest(buildManifestXml());

  assert.equal(manifest.packageName, "com.example.demo");
  assert.equal(manifest.versionName, "1.2.3");
  assert.equal(manifest.label, "Demo App");
  assert.equal(manifest.icon, "@0x7f010001");
  assert.equal(manifest.launcherActivity, "com.example.demo.MainActivity");
  assert.deepEqual(manifest.activities, ["com.example.demo.MainActivity"]);
  assert.equal(manifest.minSdk, 24);
  assert.deepEqual(manifest.permissions, []);
});

test("parseAndroidManifest rejects non-AXML buffers", () => {
  assert.throws(() => parseAndroidManifest(Buffer.from("<manifest/>")), /binary AndroidManifest/);
});

/* ---------- icon ---------- */

test("pickIconEntry prefers launcher bitmaps at the highest density", () => {
  const names = [
    "res/drawable/splash.png",
    "res/mipmap-mdpi/ic_launcher.png",
    "res/mipmap-xxxhdpi/ic_launcher.png",
    "res/mipmap-anydpi-v26/ic_launcher.xml",
    "res/raw/other.webp",
  ];
  assert.equal(pickIconEntry(names), "res/mipmap-xxxhdpi/ic_launcher.png");

  const literal = pickIconEntry(names, "res/drawable/splash.png");
  assert.equal(literal, "res/drawable/splash.png");

  assert.equal(pickIconEntry(["classes.dex"]), null);
});

/* ---------- dex ---------- */

test("parseDex reads the class table", () => {
  const dex = parseDex(buildDex("Lcom/example/demo/MainActivity;"));
  assert.equal(dex.version, "035");
  assert.equal(dex.classCount, 1);
  assert.deepEqual(dex.classes, ["com.example.demo.MainActivity"]);
});

test("parseDex rejects other binaries", () => {
  assert.throws(() => parseDex(new Uint8Array(200)), /Not a DEX file/);
});
