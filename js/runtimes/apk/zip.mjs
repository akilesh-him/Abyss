/* Minimal ZIP reader for APK files.
 *
 * APKs are ZIP archives, so the only thing needed to inspect one in the
 * browser is a central-directory reader plus a decompressor. `deflate-raw` is
 * available through DecompressionStream in every current browser, which keeps
 * this dependency-free (no jszip in this repo).
 *
 * ZIP64 archives are rejected explicitly rather than silently mis-read.
 */

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const EOCD_MIN = 22;
const MAX_COMMENT = 0xffff;

function u16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes, offset) {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
  );
}

function findEndOfCentralDirectory(bytes) {
  const start = Math.max(0, bytes.length - EOCD_MIN - MAX_COMMENT);
  for (let i = bytes.length - EOCD_MIN; i >= start; i--) {
    if (u32(bytes, i) === EOCD_SIG) return i;
  }
  throw new Error("Not a ZIP archive: end of central directory not found.");
}

async function inflateRaw(data) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser cannot decompress APK entries (DecompressionStream missing).");
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class ZipArchive {
  constructor(input) {
    if (input instanceof Uint8Array) this.bytes = input;
    else this.bytes = new Uint8Array(input);
    this.entries = new Map();
    this.#readCentralDirectory();
  }

  static async fromBlob(blob) {
    return new ZipArchive(await blob.arrayBuffer());
  }

  #readCentralDirectory() {
    const bytes = this.bytes;
    const eocd = findEndOfCentralDirectory(bytes);
    const count = u16(bytes, eocd + 10);
    const offset = u32(bytes, eocd + 16);
    const END_SIZE = 0xffffffff;

    if (offset === END_SIZE || count === 0xffff) {
      throw new Error("ZIP64 archives are not supported.");
    }

    let cursor = offset;
    for (let i = 0; i < count; i++) {
      if (u32(bytes, cursor) !== CENTRAL_SIG) {
        throw new Error("Corrupt ZIP central directory at entry " + i + ".");
      }
      const flags = u16(bytes, cursor + 8);
      const method = u16(bytes, cursor + 10);
      const compressedSize = u32(bytes, cursor + 20);
      const size = u32(bytes, cursor + 24);
      const nameLength = u16(bytes, cursor + 28);
      const extraLength = u16(bytes, cursor + 30);
      const commentLength = u16(bytes, cursor + 32);
      const localOffset = u32(bytes, cursor + 42);
      const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));

      this.entries.set(name, { name, method, compressedSize, size, localOffset, flags });
      cursor += 46 + nameLength + extraLength + commentLength;
    }
  }

  names() {
    return [...this.entries.keys()];
  }

  has(name) {
    return this.entries.has(name);
  }

  entry(name) {
    return this.entries.get(name);
  }

  async read(name) {
    const entry = this.entries.get(name);
    if (!entry) throw new Error("APK has no entry named " + name);
    const bytes = this.bytes;
    const head = entry.localOffset;
    if (u32(bytes, head) !== LOCAL_SIG) {
      throw new Error("Corrupt local header for " + name);
    }
    const nameLength = u16(bytes, head + 26);
    const extraLength = u16(bytes, head + 28);
    const start = head + 30 + nameLength + extraLength;
    const raw = bytes.subarray(start, start + entry.compressedSize);

    if (entry.method === 0) return raw;
    if (entry.method === 8) return inflateRaw(raw);
    throw new Error("Unsupported ZIP compression method " + entry.method + " for " + name);
  }

  async text(name) {
    return new TextDecoder().decode(await this.read(name));
  }

  async blob(name, type) {
    const data = await this.read(name);
    return new Blob([data], type ? { type } : undefined);
  }
}

export async function openApk(file) {
  return ZipArchive.fromBlob(file);
}
