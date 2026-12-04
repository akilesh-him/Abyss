/* Full classes.dex reader.
 *
 * Unlike dex.mjs (which only summarises the header for the inspector), this
 * module decodes everything an interpreter needs: string/type/proto/field and
 * method tables, class definitions, class data, code items with their try/catch
 * tables, static field values and instruction payloads.
 *
 * Checksums are not verified: the bytes come from an archive the user already
 * opened, and a bad checksum is not a reason to refuse to run code.
 */

const NO_INDEX = 0xffffffff;

function u16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function s16(bytes, offset) {
  const value = u16(bytes, offset);
  return value & 0x8000 ? value - 0x10000 : value;
}

function u32(bytes, offset) {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
  );
}

function s32(bytes, offset) {
  return u32(bytes, offset) | 0;
}

function readUleb(bytes, offset) {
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

function readSleb(bytes, offset) {
  let result = 0;
  let shift = 0;
  let cursor = offset;
  let byte = 0;
  for (let i = 0; i < 5; i++) {
    byte = bytes[cursor++];
    result |= (byte & 0x7f) << shift;
    shift += 7;
    if ((byte & 0x80) === 0) break;
  }
  if (shift < 32 && byte & 0x40) result |= -1 << shift;
  return { value: result | 0, next: cursor };
}

export function readMutf8(bytes, offset) {
  const { value: length, next } = readUleb(bytes, offset);
  let cursor = next;
  let out = "";
  let produced = 0;
  while (produced < length && cursor < bytes.length) {
    let ch = bytes[cursor++];
    if (ch === 0) break;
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

export function descriptorToClassName(descriptor) {
  if (typeof descriptor !== "string" || !descriptor.startsWith("L")) return descriptor;
  return descriptor.slice(1, -1).replace(/\//g, ".");
}

const PRIMITIVE_NAMES = {
  V: "void",
  Z: "boolean",
  B: "byte",
  S: "short",
  C: "char",
  I: "int",
  J: "long",
  F: "float",
  D: "double",
};

function readableType(descriptor) {
  if (!descriptor) return "?";
  if (PRIMITIVE_NAMES[descriptor]) return PRIMITIVE_NAMES[descriptor];
  if (descriptor[0] === "[") return readableType(descriptor.slice(1)) + "[]";
  return descriptorToClassName(descriptor);
}

/** Parses an encoded_value at `offset`. */
function readEncodedValue(bytes, offset) {
  const header = bytes[offset];
  const type = header & 0x1f;
  const arg = (header >> 5) & 0x7;
  const cursor = offset + 1;
  const size = arg + 1;

  function unsigned() {
    let value = 0;
    for (let i = 0; i < size; i++) value |= bytes[cursor + i] << (i * 8);
    return value >>> 0;
  }

  function signed() {
    let value = unsigned();
    if (arg < 4) {
      const signBit = 1 << (arg * 8 + 7);
      if (value & signBit) value -= 1 << (arg * 8 + 8);
    }
    return value | 0;
  }

  switch (type) {
    case 0x00: // byte
      return { value: (signed() << 24) >> 24, next: cursor + size };
    case 0x02: // short
      return { value: (signed() << 16) >> 16, next: cursor + size };
    case 0x03: // char
      return { value: unsigned(), next: cursor + size };
    case 0x04: // int
      return { value: signed(), next: cursor + size };
    case 0x06: { // long
      let value = 0n;
      for (let i = size - 1; i >= 0; i--) value = (value << 8n) | BigInt(bytes[cursor + i] & 0xff);
      const bits = BigInt(size * 8);
      if (size < 8) {
        const signBit = 1n << (bits - 1n);
        if (value & signBit) value -= 1n << bits;
      }
      return { value: { __wide: true, long: BigInt.asIntN(64, value) }, next: cursor + size };
    }
    case 0x10: { // float
      const buffer = new DataView(new ArrayBuffer(4));
      buffer.setUint32(0, unsigned(), true);
      return { value: buffer.getFloat32(0, true), next: cursor + size };
    }
    case 0x11: { // double
      let bits = 0n;
      for (let i = size - 1; i >= 0; i--) bits = (bits << 8n) | BigInt(bytes[cursor + i] & 0xff);
      const buffer = new DataView(new ArrayBuffer(8));
      buffer.setBigUint64(0, BigInt.asUintN(64, bits), true);
      return { value: buffer.getFloat64(0, true), next: cursor + size };
    }
    case 0x17: // string
      return { value: { __stringIndex: unsigned() }, next: cursor + size };
    case 0x18: // type
      return { value: { __typeIndex: unsigned() }, next: cursor + size };
    case 0x1c: { // encoded array
      const { value: count, next } = readUleb(bytes, cursor);
      const items = [];
      let at = next;
      for (let i = 0; i < count; i++) {
        const item = readEncodedValue(bytes, at);
        items.push(item.value);
        at = item.next;
      }
      return { value: items, next: at };
    }
    case 0x1d:
      return { value: null, next: cursor };
    case 0x1e:
      return { value: arg !== 0 ? 1 : 0, next: cursor };
    default:
      return { value: null, next: cursor + size };
  }
}

const FORMAT_FORM = {
  "10x": [1, 0],
  "12x": [1, 2],
  "11n": [1, 1],
  "11x": [1, 1],
  "10t": [1, 1],
  "20t": [2, 1],
  "22x": [2, 1],
  "21t": [2, 1],
  "21s": [2, 1],
  "21h": [2, 1],
  "21c": [2, 1],
  "23x": [2, 3],
  "22b": [2, 2],
  "22t": [2, 2],
  "22s": [2, 2],
  "22c": [2, 2],
  "30t": [3, 1],
  "31t": [3, 1],
  "31i": [3, 1],
  "31c": [3, 1],
  "32x": [3, 2],
  "35c": [3, 1],
  "3rc": [3, 1],
  "45cc": [4, 1],
  "4rcc": [4, 1],
  "51l": [5, 1],
};

/** Opcode table: [code, name, format]. Shared with the interpreter. */
export const OPCODES = (() => {
  const table = new Array(256);
  const add = (code, name, format) => {
    table[code] = { code, name, format };
  };

  add(0x00, "nop", "10x");
  add(0x01, "move", "12x");
  add(0x02, "move/from16", "22x");
  add(0x03, "move/16", "32x");
  add(0x04, "move-wide", "12x");
  add(0x05, "move-wide/from16", "22x");
  add(0x06, "move-wide/16", "32x");
  add(0x07, "move-object", "12x");
  add(0x08, "move-object/from16", "22x");
  add(0x09, "move-object/16", "32x");
  add(0x0a, "move-result", "11x");
  add(0x0b, "move-result-wide", "11x");
  add(0x0c, "move-result-object", "11x");
  add(0x0d, "move-exception", "11x");
  add(0x0e, "return-void", "10x");
  add(0x0f, "return", "11x");
  add(0x10, "return-wide", "11x");
  add(0x11, "return-object", "11x");
  add(0x12, "const/4", "11n");
  add(0x13, "const/16", "21s");
  add(0x14, "const", "31i");
  add(0x15, "const/high16", "21h");
  add(0x16, "const-wide/16", "21s");
  add(0x17, "const-wide/32", "31i");
  add(0x18, "const-wide", "51l");
  add(0x19, "const-wide/high16", "21h");
  add(0x1a, "const-string", "21c");
  add(0x1b, "const-string/jumbo", "31c");
  add(0x1c, "const-class", "21c");
  add(0x1d, "monitor-enter", "11x");
  add(0x1e, "monitor-exit", "11x");
  add(0x1f, "check-cast", "21c");
  add(0x20, "instance-of", "22c");
  add(0x21, "array-length", "12x");
  add(0x22, "new-instance", "21c");
  add(0x23, "new-array", "22c");
  add(0x24, "filled-new-array", "35c");
  add(0x25, "filled-new-array/range", "3rc");
  add(0x26, "fill-array-data", "31t");
  add(0x27, "throw", "11x");
  add(0x28, "goto", "10t");
  add(0x29, "goto/16", "20t");
  add(0x2a, "goto/32", "30t");
  add(0x2b, "packed-switch", "31t");
  add(0x2c, "sparse-switch", "31t");
  add(0x2d, "cmpl-float", "23x");
  add(0x2e, "cmpg-float", "23x");
  add(0x2f, "cmpl-double", "23x");
  add(0x30, "cmpg-double", "23x");
  add(0x31, "cmp-long", "23x");

  const ifs = ["eq", "ne", "lt", "ge", "gt", "le"];
  ifs.forEach((name, index) => add(0x32 + index, "if-" + name, "22t"));
  ifs.forEach((name, index) => add(0x38 + index, "if-" + name + "z", "21t"));

  const arrays = ["aget", "aput", "aget-wide", "aput-wide", "aget-object", "aput-object",
    "aget-boolean", "aput-boolean", "aget-byte", "aput-byte", "aget-char", "aput-char",
    "aget-short", "aput-short"];
  arrays.forEach((name, index) => add(0x44 + index, name, "23x"));

  const instanceFields = ["iget", "iput", "iget-wide", "iput-wide", "iget-object", "iput-object",
    "iget-boolean", "iput-boolean", "iget-byte", "iput-byte", "iget-char", "iput-char",
    "iget-short", "iput-short"];
  instanceFields.forEach((name, index) => add(0x52 + index, name, "22c"));

  const staticFields = ["sget", "sput", "sget-wide", "sput-wide", "sget-object", "sput-object",
    "sget-boolean", "sput-boolean", "sget-byte", "sput-byte", "sget-char", "sput-char",
    "sget-short", "sput-short"];
  staticFields.forEach((name, index) => add(0x60 + index, name, "21c"));

  add(0x6e, "invoke-virtual", "35c");
  add(0x6f, "invoke-super", "35c");
  add(0x70, "invoke-direct", "35c");
  add(0x71, "invoke-static", "35c");
  add(0x72, "invoke-interface", "35c");
  add(0x74, "invoke-virtual/range", "3rc");
  add(0x75, "invoke-super/range", "3rc");
  add(0x76, "invoke-direct/range", "3rc");
  add(0x77, "invoke-static/range", "3rc");
  add(0x78, "invoke-interface/range", "3rc");

  const unops = ["neg-int", "not-int", "neg-long", "not-long", "neg-float", "neg-double",
    "int-to-long", "int-to-float", "int-to-double", "long-to-int", "long-to-float",
    "long-to-double", "float-to-int", "float-to-long", "float-to-double", "double-to-int",
    "double-to-long", "double-to-float", "int-to-byte", "int-to-char", "int-to-short"];
  unops.forEach((name, index) => add(0x7b + index, name, "12x"));

  const binops = ["add-int", "sub-int", "mul-int", "div-int", "rem-int", "and-int", "or-int",
    "xor-int", "shl-int", "shr-int", "ushr-int", "add-long", "sub-long", "mul-long",
    "div-long", "rem-long", "and-long", "or-long", "xor-long", "shl-long", "shr-long",
    "ushr-long", "add-float", "sub-float", "mul-float", "div-float", "rem-float",
    "add-double", "sub-double", "mul-double", "div-double", "rem-double"];
  binops.forEach((name, index) => add(0x90 + index, name, "23x"));
  binops.forEach((name, index) => add(0xb0 + index, name + "/2addr", "12x"));

  const lit16 = ["add-int/lit16", "rsub-int", "mul-int/lit16", "div-int/lit16", "rem-int/lit16",
    "and-int/lit16", "or-int/lit16", "xor-int/lit16"];
  lit16.forEach((name, index) => add(0xd0 + index, name, "22s"));

  const lit8 = ["add-int/lit8", "rsub-int/lit8", "mul-int/lit8", "div-int/lit8",
    "rem-int/lit8", "and-int/lit8", "or-int/lit8", "xor-int/lit8", "shl-int/lit8",
    "shr-int/lit8", "ushr-int/lit8"];
  lit8.forEach((name, index) => add(0xd8 + index, name, "22b"));

  add(0xfa, "invoke-polymorphic", "45cc");
  add(0xfb, "invoke-polymorphic/range", "4rcc");
  add(0xfc, "invoke-custom", "35c");
  add(0xfd, "invoke-custom/range", "3rc");
  add(0xfe, "const-method-handle", "21c");
  add(0xff, "const-method-type", "21c");

  return table;
})();

export function instructionSize(format) {
  const form = FORMAT_FORM[format] || FORMAT_FORM["10x"];
  return form[0];
}

export class DexClass {
  constructor(file, definition) {
    this.file = file;
    this.definition = definition;
    this.descriptor = definition.descriptor;
    this.name = descriptorToClassName(definition.descriptor);
    this.accessFlags = definition.accessFlags;
    this.superDescriptor = definition.superDescriptor;
    this.superName = definition.superDescriptor ? descriptorToClassName(definition.superDescriptor) : null;
    this.interfaceDescriptors = definition.interfaceDescriptors || [];
    this.fields = new Map(); // "name:type" -> field
    this.staticFields = new Map();
    this.methods = new Map(); // "name(proto)" -> method
    this.methodsByArity = new Map(); // "name/arity" -> [method]
    this.statics = new Map();
    this.initialized = false;
    this.initializing = false;
  }

  get isInterface() {
    return (this.accessFlags & 0x0200) !== 0;
  }

  findMethod(name, protoDescriptor, arity) {
    const exact = this.methods.get(name + (protoDescriptor || ""));
    if (exact) return exact;
    const bucket = this.methodsByArity.get(name + "/" + arity);
    return bucket && bucket.length ? bucket[0] : null;
  }
}

export class DexFile {
  constructor(bytes, name = "classes.dex") {
    this.name = name;
    this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (this.bytes.length < 112) throw new Error("classes.dex is too small to be a DEX file");
    const magic = String.fromCharCode(...this.bytes.subarray(0, 8));
    if (!/^dex\n0[0-9]{2}\0/.test(magic)) {
      throw new Error("Not a DEX file (bad magic " + JSON.stringify(magic.slice(0, 4)) + ")");
    }
    this.version = magic.slice(4, 7);
    this.stringIdsSize = u32(this.bytes, 0x38);
    this.stringIdsOff = u32(this.bytes, 0x3c);
    this.typeIdsSize = u32(this.bytes, 0x40);
    this.typeIdsOff = u32(this.bytes, 0x44);
    this.protoIdsSize = u32(this.bytes, 0x48);
    this.protoIdsOff = u32(this.bytes, 0x4c);
    this.fieldIdsSize = u32(this.bytes, 0x50);
    this.fieldIdsOff = u32(this.bytes, 0x54);
    this.methodIdsSize = u32(this.bytes, 0x58);
    this.methodIdsOff = u32(this.bytes, 0x5c);
    this.classDefsSize = u32(this.bytes, 0x60);
    this.classDefsOff = u32(this.bytes, 0x64);
    this._strings = new Map();
    this._protos = new Map();
    this._methods = new Map();
    this._fields = new Map();
    this._classDefs = new Map();
    this.classes = new Map();
  }

  string(index) {
    if (index == null || index >= this.stringIdsSize) return null;
    if (this._strings.has(index)) return this._strings.get(index);
    const offset = u32(this.bytes, this.stringIdsOff + index * 4);
    const value = readMutf8(this.bytes, offset);
    this._strings.set(index, value);
    return value;
  }

  type(index) {
    if (index == null || index >= this.typeIdsSize) return null;
    return this.string(u32(this.bytes, this.typeIdsOff + index * 4));
  }

  typeList(offset) {
    if (!offset) return [];
    const size = u32(this.bytes, offset);
    const list = new Array(size);
    for (let i = 0; i < size; i++) list[i] = this.type(u16(this.bytes, offset + 4 + i * 2));
    return list;
  }

  proto(index) {
    if (index == null || index >= this.protoIdsSize) return null;
    if (this._protos.has(index)) return this._protos.get(index);
    const base = this.protoIdsOff + index * 12;
    const shorty = this.string(u32(this.bytes, base));
    const returnType = this.type(u32(this.bytes, base + 4));
    const parameters = this.typeList(u32(this.bytes, base + 8));
    const value = {
      index,
      shorty,
      returnType,
      parameters,
      descriptor: "(" + parameters.join("") + ")" + returnType,
    };
    this._protos.set(index, value);
    return value;
  }

  fieldRef(index) {
    if (index == null || index >= this.fieldIdsSize) return null;
    if (this._fields.has(index)) return this._fields.get(index);
    const base = this.fieldIdsOff + index * 8;
    const classDescriptor = this.type(u16(this.bytes, base));
    const typeDescriptor = this.type(u16(this.bytes, base + 2));
    const name = this.string(u32(this.bytes, base + 4));
    const value = {
      index,
      file: this,
      classDescriptor,
      className: descriptorToClassName(classDescriptor),
      typeDescriptor,
      name,
      key: name + ":" + typeDescriptor,
    };
    this._fields.set(index, value);
    return value;
  }

  methodRef(index) {
    if (index == null || index >= this.methodIdsSize) return null;
    if (this._methods.has(index)) return this._methods.get(index);
    const base = this.methodIdsOff + index * 8;
    const classDescriptor = this.type(u16(this.bytes, base));
    const proto = this.proto(u16(this.bytes, base + 2));
    const name = this.string(u32(this.bytes, base + 4));
    const value = {
      index,
      file: this,
      classDescriptor,
      className: descriptorToClassName(classDescriptor),
      name,
      proto,
      params: proto.parameters,
      returnType: proto.returnType,
      key: name + "/" + proto.parameters.length,
      signature: name + proto.descriptor,
    };
    this._methods.set(index, value);
    return value;
  }

  getClassDescriptor(index) {
    if (index == null || index >= this.classDefsSize) return this._classDefs.get(index) || null;
    if (this._classDefs.has(index)) return this._classDefs.get(index);
    const base = this.classDefsOff + index * 32;
    const definition = {
      index,
      descriptor: this.type(u32(this.bytes, base)),
      accessFlags: u32(this.bytes, base + 4),
      superDescriptor: u32(this.bytes, base + 8) === NO_INDEX ? null : this.type(u32(this.bytes, base + 8)),
      interfacesOff: u32(this.bytes, base + 12),
      sourceFile: u32(this.bytes, base + 16) === NO_INDEX ? null : this.string(u32(this.bytes, base + 16)),
      annotationsOff: u32(this.bytes, base + 20),
      classDataOff: u32(this.bytes, base + 24),
      staticValuesOff: u32(this.bytes, base + 28),
    };
    definition.interfaceDescriptors = this.typeList(definition.interfacesOff);
    this._classDefs.set(index, definition);
    return definition;
  }

  /** Builds a DexClass (fields + methods), caching it by name. */
  loadClass(nameOrDescriptor) {
    const descriptor = nameOrDescriptor.startsWith("L") && nameOrDescriptor.endsWith(";")
      ? nameOrDescriptor
      : "L" + nameOrDescriptor.replace(/\./g, "/") + ";";
    if (this.classes.has(descriptor)) return this.classes.get(descriptor);

    let definition = null;
    for (let i = 0; i < this.classDefsSize; i++) {
      const candidate = this.getClassDescriptor(i);
      if (candidate && candidate.descriptor === descriptor) {
        definition = candidate;
        break;
      }
    }
    if (!definition) return null;

    const cls = new DexClass(this, definition);
    this.classes.set(descriptor, cls);
    this._readClassData(cls, definition);
    return cls;
  }

  _readClassData(cls, definition) {
    if (!definition.classDataOff) return;
    let cursor = definition.classDataOff;
    const read = () => {
      const result = readUleb(this.bytes, cursor);
      cursor = result.next;
      return result.value;
    };

    const staticFieldCount = read();
    const instanceFieldCount = read();
    const directMethodCount = read();
    const virtualMethodCount = read();

    let fieldIndex = 0;
    for (let i = 0; i < staticFieldCount; i++) {
      fieldIndex += read();
      const accessFlags = read();
      const ref = this.fieldRef(fieldIndex);
      if (!ref) continue;
      cls.staticFields.set(ref.key, { ...ref, accessFlags, owner: cls });
    }
    fieldIndex = 0;
    for (let i = 0; i < instanceFieldCount; i++) {
      fieldIndex += read();
      const accessFlags = read();
      const ref = this.fieldRef(fieldIndex);
      if (!ref) continue;
      cls.fields.set(ref.key, { ...ref, accessFlags, owner: cls });
    }

    const readMethods = (count, isDirect) => {
      let methodIndex = 0;
      for (let i = 0; i < count; i++) {
        methodIndex += read();
        const accessFlags = read();
        const codeOffset = read();
        const ref = this.methodRef(methodIndex);
        if (!ref) continue;
        const method = {
          ...ref,
          accessFlags,
          owner: cls,
          code: codeOffset ? this._readCode(codeOffset) : null,
          isStatic: (accessFlags & 0x0008) !== 0,
          isNative: (accessFlags & 0x0100) !== 0,
          isAbstract: (accessFlags & 0x0400) !== 0,
          isConstructor: ref.name === "<init>",
          isStaticInitializer: ref.name === "<clinit>",
        };
        cls.methods.set(method.name + method.proto.descriptor, method);
        const key = method.name + "/" + method.params.length;
        if (!cls.methodsByArity.has(key)) cls.methodsByArity.set(key, []);
        cls.methodsByArity.get(key).push(method);
      }
    };
    readMethods(directMethodCount, true);
    readMethods(virtualMethodCount, false);
  }

  _readCode(offset) {
    const bytes = this.bytes;
    const registersSize = u16(bytes, offset);
    const insSize = u16(bytes, offset + 2);
    const outsSize = u16(bytes, offset + 4);
    const triesSize = u16(bytes, offset + 6);
    const debugInfoOff = u32(bytes, offset + 8);
    const insnsSize = u32(bytes, offset + 12);

    const insns = new Uint16Array(insnsSize);
    for (let i = 0; i < insnsSize; i++) insns[i] = u16(bytes, offset + 16 + i * 2);

    let triesBase = offset + 16 + insnsSize * 2;
    if (triesSize && insnsSize & 1) triesBase += 2;
    let handlersBase = triesBase + triesSize * 8;

    const tries = [];
    if (triesSize) {
      // Catch handler offsets are relative to the start of the handler list.
      const handlerListStart = handlersBase;
      for (let i = 0; i < triesSize; i++) {
        const base = triesBase + i * 8;
        const start = u32(bytes, base);
        const count = u16(bytes, base + 4);
        const handlerOff = u16(bytes, base + 6);
        const tryItem = { start, end: start + count, handlers: [], catchAll: null };
        let cursor = handlerListStart + handlerOff;
        const size = readSleb(bytes, cursor);
        cursor = size.next;
        const handlerCount = Math.abs(size.value);
        for (let h = 0; h < handlerCount; h++) {
          const typeResult = readUleb(bytes, cursor);
          cursor = typeResult.next;
          const addrResult = readUleb(bytes, cursor);
          cursor = addrResult.next;
          tryItem.handlers.push({ typeDescriptor: this.type(typeResult.value), address: addrResult.value });
        }
        if (size.value <= 0) {
          const addrResult = readUleb(bytes, cursor);
          tryItem.catchAll = addrResult.value;
        }
        tries.push(tryItem);
      }
    }

    const lineNumbers = [];
    if (debugInfoOff) {
      try {
        let at = debugInfoOff;
        readUleb(bytes, at); // line_start
        const params = readUleb(bytes, at + 1);
        at = params.next + params.value * 4;
        const readDebug = readUleb(bytes, at);
        const count = readDebug.value;
        at = readDebug.next;
        let address = 0;
        for (let i = 0; i < count; i++) {
          const result = readUleb(bytes, at);
          at = result.next;
          address += result.value;
          const line = readSleb(bytes, at);
          at = line.next;
          lineNumbers.push([address, line.value]);
        }
      } catch {
        // Debug info is optional; a malformed table only costs line numbers.
      }
    }

    return { registersSize, insSize, outsSize, insns, tries, lineNumbers };
  }

  staticValuesFor(definition) {
    if (!definition.staticValuesOff) return [];
    const bytes = this.bytes;
    const { value: count, next } = readUleb(bytes, definition.staticValuesOff);
    const values = [];
    let cursor = next;
    for (let i = 0; i < count; i++) {
      const item = readEncodedValue(bytes, cursor);
      values.push(item.value);
      cursor = item.next;
    }
    return values;
  }

  describe() {
    return {
      name: this.name,
      version: this.version,
      classCount: this.classDefsSize,
      classes: this.classNames(),
    };
  }

  classNames() {
    const names = [];
    for (let i = 0; i < this.classDefsSize; i++) {
      const definition = this.getClassDescriptor(i);
      if (definition) names.push(descriptorToClassName(definition.descriptor));
    }
    return names;
  }
}

export { readableType, FORMAT_FORM };
