/* classes.dex inspection.
 *
 * This does not execute bytecode. It reads the DEX header, the string/type
 * tables and the class definitions so the launch window can show what the app
 * contains and what a real runtime would have to support.
 */

const DEX_MAGIC = /^dex\n0(3[5-9]|4[0-9])\0/;

function u16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes, offset) {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
  );
}

function readUleb128(bytes, offset) {
  let result = 0;
  let shift = 0;
  let cursor = offset;
  for (let i = 0; i < 5; i++) {
    const byte = bytes[cursor++];
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result >>> 0, next: cursor };
}

function readMutf8String(bytes, offset) {
  const { value: utf16Length, next } = readUleb128(bytes, offset);
  let cursor = next;
  let out = "";
  let produced = 0;
  while (produced < utf16Length && cursor < bytes.length && bytes[cursor] !== 0) {
    let ch = bytes[cursor++];
    if (ch & 0x80) {
      if ((ch & 0xe0) === 0xc0) {
        ch = ((ch & 0x1f) << 6) | (bytes[cursor++] & 0x3f);
      } else if ((ch & 0xf0) === 0xe0) {
        ch = ((ch & 0x0f) << 12) | ((bytes[cursor++] & 0x3f) << 6) | (bytes[cursor++] & 0x3f);
      } else {
        ch = 0xfffd;
      }
    }
    out += String.fromCharCode(ch);
    produced++;
  }
  return out;
}

function descriptorToName(descriptor) {
  if (!descriptor) return descriptor;
  const trimmed = descriptor.replace(/^L/, "").replace(/;$/, "");
  return trimmed.replace(/\//g, ".");
}

export function parseDex(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 112) throw new Error("classes.dex is too small to be a DEX file");

  const magic = String.fromCharCode(...bytes.subarray(0, 8));
  if (!DEX_MAGIC.test(magic)) throw new Error("Not a DEX file (bad magic " + JSON.stringify(magic.slice(0, 4)) + ")");

  const stringIdsSize = u32(bytes, 0x38);
  const stringIdsOff = u32(bytes, 0x3c);
  const typeIdsSize = u32(bytes, 0x40);
  const typeIdsOff = u32(bytes, 0x44);
  const classDefsSize = u32(bytes, 0x60);
  const classDefsOff = u32(bytes, 0x64);

  const stringCache = new Map();
  function stringAt(index) {
    if (index >= stringIdsSize) return null;
    if (stringCache.has(index)) return stringCache.get(index);
    const offset = u32(bytes, stringIdsOff + index * 4);
    const value = readMutf8String(bytes, offset);
    stringCache.set(index, value);
    return value;
  }

  function typeAt(index) {
    if (index >= typeIdsSize) return null;
    return stringAt(u32(bytes, typeIdsOff + index * 4));
  }

  const classes = [];
  for (let i = 0; i < classDefsSize; i++) {
    const descriptor = typeAt(u32(bytes, classDefsOff + i * 32));
    if (descriptor) classes.push(descriptorToName(descriptor));
  }

  return {
    version: magic.slice(4, 7),
    stringCount: stringIdsSize,
    typeCount: typeIdsSize,
    classCount: classDefsSize,
    classes,
    checksum: u32(bytes, 0x8),
  };
}

export function inspectApkArchive(archive) {
  const names = archive.names();
  const dexNames = names.filter((name) => /^classes\d*\.dex$/.test(name)).sort();
  const nativeLibs = names.filter((name) => /^lib\/[^/]+\/[^/]+\.so$/.test(name));
  const architectures = [...new Set(nativeLibs.map((name) => name.split("/")[1]))];
  return { dexNames, nativeLibs, architectures };
}

export async function readDex(archive, names) {
  const results = [];
  for (const name of names) {
    try {
      results.push({ name, ...parseDex(await archive.read(name)) });
    } catch (error) {
      results.push({ name, error: error.message });
    }
  }
  return results;
}
