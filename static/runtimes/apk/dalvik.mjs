/* Dalvik bytecode interpreter.
 *
 * This executes real classes.dex code. Values follow the Dalvik register model,
 * with one deliberate simplification: a 64-bit value lives in a single tagged
 * box (the second half of the register pair is never read by valid code), so
 * long/double ambiguity at `const-wide` is resolved lazily by each operation.
 *
 * Frames are JavaScript generators. That lets `Thread.sleep`, `Handler.post` and
 * animation loops yield back to the browser instead of freezing the page: the
 * scheduler resumes them with requestAnimationFrame-ish timing.
 *
 * Android classes are not implemented here; the VM asks `framework.find(name)`
 * for them and calls the bound JavaScript functions.
 */

import { OPCODES, FORMAT_FORM, descriptorToClassName } from "./dex-reader.mjs";

const MAX_DEPTH = 900;
const STEP_BUDGET = 4_000_000;

export class VmThrow extends Error {
  constructor(value) {
    super("dalvik:throw");
    this.name = "VmThrow";
    this.value = value;
  }
}

export class VmError extends Error {
  constructor(message) {
    super(message);
    this.name = "VmError";
  }
}

function isGenerator(value) {
  return Boolean(value) && typeof value.next === "function" && typeof value.throw === "function";
}

export function isWide(value) {
  return Boolean(value) && typeof value === "object" && value.__wide === true;
}

function wideFromBits(bits) {
  const long = BigInt.asIntN(64, bits);
  const buffer = new DataView(new ArrayBuffer(8));
  buffer.setBigUint64(0, BigInt.asUintN(64, bits), true);
  return { __wide: true, long, dbl: buffer.getFloat64(0, true) };
}

export function wideFromLong(value) {
  const long = BigInt.asIntN(64, typeof value === "bigint" ? value : BigInt(Math.trunc(Number(value) || 0)));
  return { __wide: true, long, dbl: Number(long) };
}

export function toInt(value) {
  if (typeof value === "number") return value | 0;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (isWide(value)) return Number(value.long & 0xffffffffn | 0n) | 0;
  if (typeof value === "string") return value.length ? value.charCodeAt(0) : 0;
  return 0;
}

export function toLong(value) {
  if (isWide(value)) return value.long;
  if (typeof value === "number") return BigInt(Math.trunc(value));
  return 0n;
}

export function toDouble(value) {
  if (isWide(value)) return value.dbl;
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  return 0;
}

function defaultForType(descriptor) {
  switch (descriptor) {
    case "J":
    case "D":
      return descriptor === "J" ? wideFromLong(0) : 0;
    case "Z":
      return 0;
    case "V":
      return undefined;
    default:
      /* An object/array field that was never assigned is null, not 0. Using 0
         made framework maps return a Number where the app cast an object and
         crashed on a ClassCastException. */
      return descriptor && (descriptor[0] === "L" || descriptor[0] === "[") ? null : 0;
  }
}

function isPrimitiveDescriptor(descriptor) {
  return descriptor && descriptor.length === 1 && "ZBSCIJFDV".includes(descriptor);
}

export class DalvikVm {
  constructor({ dexes = [], framework, log, onStatus }) {
    this.dexes = dexes;
    this.framework = framework;
    this.log = typeof log === "function" ? log : () => {};
    this.onStatus = typeof onStatus === "function" ? onStatus : () => {};
    this.diagnostics = [];
    this.result = undefined;
    this.frames = [];
    this.depth = 0;
    this.steps = 0;
    this.tasks = [];
    this.pumping = false;
    this.timeout = 0;
    this.stopped = false;
    this.clock = typeof performance !== "undefined" && performance.now ? () => performance.now() : () => Date.now();
    this.classIndex = new Map();
    this.classCache = new Map();

    for (const dex of dexes) {
      for (const name of dex.classNames()) {
        if (!this.classIndex.has(name)) this.classIndex.set(name, dex);
      }
    }
  }

  trace(message) {
    this.diagnostics.push(message);
    this.log("debug", message);
  }

  warn(message) {
    this.diagnostics.push(message);
    this.log("warn", message);
  }

  /* ---------------------------------------------------------------- classes */

  findDexClass(name) {
    if (this.classCache.has(name)) return this.classCache.get(name);
    const dex = this.classIndex.get(name);
    const loaded = dex ? dex.loadClass(name) : null;
    this.classCache.set(name, loaded);
    return loaded;
  }

  classInfo(name) {
    const dexClass = this.findDexClass(name);
    if (dexClass) return { kind: "dex", cls: dexClass, name };
    const descriptor = this.framework && this.framework.find(name);
    if (descriptor) return { kind: "framework", desc: descriptor, name };
    return null;
  }

  *classChain(name) {
    let current = name;
    let guard = 0;
    while (current && guard++ < 64) {
      const info = this.classInfo(current);
      if (!info) return;
      yield info;
      current = info.kind === "dex" ? info.cls.superName : info.desc.super || null;
    }
  }

  superNames(name) {
    const names = [];
    let info = this.classInfo(name);
    let guard = 0;
    while (info && guard++ < 64) {
      names.push(info.name);
      const next = info.kind === "dex" ? info.cls.superName : info.desc.super;
      info = next ? this.classInfo(next) : null;
    }
    return names;
  }

  *ensureInitialized(cls) {
    if (!cls || cls.kind !== "dex" || cls.cls.initialized || cls.cls.initializing) return;
    const dexClass = cls.cls;
    dexClass.initializing = true;
    const definition = dexClass.definition;
    const values = dexClass.file.staticValuesFor(definition);
    let index = 0;
    for (const [key, field] of dexClass.staticFields) {
      if (index < values.length) {
        dexClass.statics.set(key, this.decodeStaticValue(values[index], dexClass.file));
      } else {
        dexClass.statics.set(key, defaultForType(field.typeDescriptor));
      }
      index++;
    }
    const clinit = dexClass.findMethod("<clinit>", "()V", 0);
    if (clinit && clinit.code) {
      try {
        yield* this.exec(clinit, []);
      } catch (error) {
        this.warn("static initializer of " + dexClass.name + " failed: " + this.describeError(error));
        throw error;
      }
    }
    dexClass.initializing = false;
    dexClass.initialized = true;
  }

  decodeStaticValue(value, file) {
    if (value && typeof value === "object") {
      if (value.__stringIndex != null) return file.string(value.__stringIndex);
      if (value.__typeIndex != null) {
        return { __classObject: true, name: descriptorToClassName(file.type(value.__typeIndex)) };
      }
    }
    return value;
  }

  /* ----------------------------------------------------------------- values */

  stringValue(value) {
    if (value == null) return "null";
    if (typeof value === "string") return value;
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") {
      if (Number.isInteger(value)) return String(value);
      return String(value);
    }
    if (isWide(value)) return String(value.long);
    if (value.__array) return "[" + value.items.map((item) => this.stringValue(item)).join(", ") + "]";
    if (value.__classObject) return "class " + value.name;
    if (value.__javaName) return value.message ? value.__javaName + ": " + value.message : value.__javaName;
    const cls = value.__cls ? value.__cls.name : value.__fw ? value.__fw.name : null;
    const text = value.__fields && value.__fields.get("text:java.lang.String");
    if (typeof text === "string") return text;
    /* An exception thrown by the app itself used to print as
       "IllegalStateException@1a2b3c", which hid the reason the launch failed.
       Its detailMessage already lives on the instance. */
    if (cls && /(Exception|Error|Throwable)$/.test(cls)) {
      let message = typeof value.message === "string" ? value.message : "";
      if (!message && value.__fields) {
        const detail = value.__fields.get("detailMessage") || value.__fields.get("detailMessage:java.lang.String");
        message = detail == null ? "" : this.stringValue(detail);
      }
      return cls + (message ? ": " + message : "");
    }
    if (cls) return cls.slice(cls.lastIndexOf(".") + 1) + "@" + (value.__hash || (value.__hash = (Math.random() * 0xffffff) | 0)).toString(16);
    return String(value);
  }

  classNameOf(value) {
    if (value == null) return null;
    if (typeof value === "string") return "java.lang.String";
    if (typeof value === "number") return "java.lang.Number";
    if (typeof value === "boolean") return "java.lang.Boolean";
    if (isWide(value)) return "java.lang.Long";
    if (value.__array) return value.descriptor || "[Ljava.lang.Object;";
    if (value.__classObject) return "java.lang.Class";
    if (value.__javaName) return value.__javaName;
    if (value.__cls) return value.__cls.name;
    if (value.__fw) return value.__fw.name;
    return "java.lang.Object";
  }

  isInstance(value, descriptor) {
    if (!descriptor) return false;
    if (descriptor === "Ljava/lang/Object;") return value != null;
    if (descriptor === "Ljava/lang/String;" || descriptor === "Ljava/lang/CharSequence;") return typeof value === "string";
    if (descriptor === "Ljava/lang/Class;") return Boolean(value && value.__classObject);
    if (descriptor === "Ljava/lang/Runnable;") {
      return Boolean(value) && this.superNames(this.classNameOf(value)).some((name) => name === "java.lang.Runnable");
    }
    if (descriptor[0] === "[") {
      if (!value || !value.__array) return false;
      return descriptor === "[Ljava/lang/Object;" || value.descriptor === descriptor || true;
    }
    if (isPrimitiveDescriptor(descriptor)) {
      if (descriptor === "J") return isWide(value);
      if (descriptor === "D") return typeof value === "number" || isWide(value);
      return typeof value === "number";
    }
    const target = descriptorToClassName(descriptor);
    const own = this.classNameOf(value);
    return this.superNames(own).includes(target) || this.interfaceNames(own).includes(target);
  }

  /* superNames() only walks extends; a cast to a collection or listener
     interface needs the interfaces each class declares. */
  interfaceNames(name) {
    const found = new Set();
    const visit = (current, depth) => {
      if (!current || depth > 24) return;
      const info = this.classInfo(current);
      if (!info) return;
      const declared = info.kind === "dex" ? info.cls.interfaceDescriptors : info.desc.interfaces;
      for (const item of declared || []) {
        const className = typeof item === "string" && item.startsWith("L") ? descriptorToClassName(item) : String(item);
        if (found.has(className)) continue;
        found.add(className);
        visit(className, depth + 1);
      }
      visit(info.kind === "dex" ? info.cls.superName : info.desc.super, depth + 1);
    };
    visit(name, 0);
    return [...found];
  }

  makeException(className, message) {
    const desc = this.framework && this.framework.find(className);
    const error = desc ? { __fw: desc } : { __javaName: className };
    error.message = message;
    error.__javaName = className;
    return error;
  }

  throwJava(className, message) {
    throw new VmThrow(this.makeException(className, message));
  }

  describeError(error) {
    if (error instanceof VmThrow) {
      const value = error.value;
      if (value && value.__javaName) return value.__javaName + (value.message ? ": " + value.message : "");
      return "thrown " + this.stringValue(value);
    }
    if (error instanceof VmError) return error.message;
    return error && error.message ? error.message : String(error);
  }

  /* ------------------------------------------------------------------ calls */

  *exec(method, args) {
    const code = method.code;
    if (!code) {
      this.throwJava("java.lang.UnsupportedOperationException", "No code for " + method.signature);
    }
    if (this.depth >= MAX_DEPTH) {
      throw new VmError("Call stack overflow (over " + MAX_DEPTH + " frames) in " + method.signature);
    }
    this.depth++;
    this.frames.push(method);
    try {
      return yield* this.runFrame(method, code, args);
    } finally {
      this.frames.pop();
      this.depth--;
    }
  }

  *runFrame(method, code, args) {
    const regs = new Array(code.registersSize).fill(0);
    let pendingException = null;
    let slot = code.registersSize - code.insSize;
    let argIndex = 0;
    if (!method.isStatic) {
      regs[slot++] = args[argIndex++];
    }
    for (const param of method.params) {
      const value = args[argIndex++];
      regs[slot] = value;
      if (param === "J" || param === "D") {
        regs[slot + 1] = value;
        slot += 2;
      } else {
        slot += 1;
      }
    }

    const insns = code.insns;
    const end = insns.length;
    let pc = 0;
    this.result = undefined;

    while (pc < end) {
      const instruction = insns[pc];
      const op = instruction & 0xff;
      const info = OPCODES[op];
      const at = pc;
      const nextPc = pc + (info ? FORMAT_FORM[info.format][0] : 1);
      const b1 = insns[pc + 1] | 0;
      const s1 = b1 & 0x8000 ? b1 - 0x10000 : b1;
      const a4 = (instruction >> 8) & 0xf;
      const b4 = (instruction >> 12) & 0xf;
      const aa = (instruction >> 8) & 0xff;
      const s8 = aa & 0x80 ? aa - 0x100 : aa;
      let branch = null;

      if (++this.steps > STEP_BUDGET) {
        throw new VmError(
          "Instruction budget exhausted inside " + (method.owner ? method.owner.name : "?") + "." + method.name +
          " — the app is stuck in a loop that never yields; this runtime cannot preempt it.",
        );
      }

      try {
        pc = nextPc;

        switch (op) {
          case 0x00: {
            // nop, or a data payload that was reached by falling through (skip it).
            if (instruction === 0x0100) pc = at + 4 + insns[at + 1] * 2;
            else if (instruction === 0x0200) pc = at + 2 + insns[at + 1] * 4;
            else if (instruction === 0x0300) pc = at + 4 + (((insns[at + 2] | (insns[at + 3] << 16)) >>> 0) * insns[at + 1]);
            break;
          }

          case 0x01: case 0x04: // move, move-wide
            regs[a4] = regs[b4];
            break;
          case 0x07: // move-object: a const/4 #0 holds null for a reference
            regs[a4] = regs[b4] === 0 ? null : regs[b4];
            break;
          case 0x02: case 0x05:
            regs[aa] = regs[b1];
            break;
          case 0x08:
            regs[aa] = regs[b1] === 0 ? null : regs[b1];
            break;
          case 0x03: case 0x06:
            regs[insns[at + 1]] = regs[insns[at + 2]];
            break;
          case 0x09:
            regs[insns[at + 1]] = regs[insns[at + 2]] === 0 ? null : regs[insns[at + 2]];
            break;

          case 0x0a: case 0x0b: case 0x0c:
            regs[aa] = this.result;
            break;
          case 0x0d:
            regs[aa] = pendingException;
            pendingException = null;
            break;

          case 0x0e:
            this.result = undefined;
            return undefined;
          case 0x0f: case 0x10: case 0x11:
            this.result = op === 0x11 && regs[aa] === 0 ? null : regs[aa];
            return this.result;

          case 0x12: // const/4
            regs[a4] = (b4 << 28) >> 28;
            break;
          case 0x13: // const/16
            regs[aa] = s1;
            break;
          case 0x14: // const
            regs[aa] = (insns[at + 1] | (insns[at + 2] << 16)) | 0;
            break;
          case 0x15: // const/high16
            regs[aa] = (s1 << 16) | 0;
            break;
          case 0x16: // const-wide/16
            regs[aa] = wideFromLong(BigInt(s1));
            break;
          case 0x17: // const-wide/32
            regs[aa] = wideFromLong(BigInt((insns[at + 1] | (insns[at + 2] << 16)) | 0));
            break;
          case 0x18: { // const-wide (raw bits)
            const lo = insns[at + 1] | (insns[at + 2] << 16);
            const hi = insns[at + 3] | (insns[at + 4] << 16);
            regs[aa] = wideFromBits((BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0));
            break;
          }
          case 0x19: // const-wide/high16 (raw bits)
            regs[aa] = wideFromBits(BigInt.asUintN(64, BigInt(s1) * 0x1000000000000n));
            break;

          case 0x1a:
            regs[aa] = method.file.string(b1);
            break;
          case 0x1b:
            regs[aa] = method.file.string((insns[at + 1] | (insns[at + 2] << 16)) >>> 0);
            break;
          case 0x1c: {
            const descriptor = method.file.type(b1);
            regs[aa] = { __classObject: true, name: descriptorToClassName(descriptor) };
            break;
          }

          case 0x1d: case 0x1e:
            break;

          case 0x1f: { // check-cast
            const descriptor = method.file.type(b1);
            const value = regs[aa];
            if (value != null && !this.isInstance(value, descriptor)) {
              this.throwJava("java.lang.ClassCastException",
                this.classNameOf(value) + " cannot be cast to " + descriptorToClassName(descriptor));
            }
            break;
          }

          case 0x20: { // instance-of
            const descriptor = method.file.type(b1);
            regs[a4] = this.isInstance(regs[b4], descriptor) ? 1 : 0;
            break;
          }

          case 0x21: { // array-length
            const array = regs[b4];
            if (array == null) this.throwJava("java.lang.NullPointerException", "array-length on null");
            regs[a4] = array.items ? array.items.length : 0;
            break;
          }

          case 0x22: { // new-instance
            const descriptor = method.file.type(b1);
            regs[aa] = yield* this.instantiate(descriptor);
            break;
          }

          case 0x23: { // new-array
            const descriptor = method.file.type(b1);
            const size = toInt(regs[b4]);
            if (size < 0) this.throwJava("java.lang.NegativeArraySizeException", String(size));
            regs[a4] = this.makeArray(descriptor, size);
            break;
          }

          case 0x24: case 0x25: { // filled-new-array
            const descriptor = method.file.type(b1);
            const argRegs = this.invokeRegisters(instruction, insns, at, op === 0x25);
            const items = argRegs.map((index) => regs[index]);
            this.result = this.makeArray(descriptor, items.length, items);
            break;
          }

          case 0x26: { // fill-array-data
            const array = regs[aa];
            if (!array) this.throwJava("java.lang.NullPointerException", "fill-array-data on null");
            let payload = at + ((insns[at + 1] | (insns[at + 2] << 16)) | 0);
            const ident = insns[payload];
            if (ident !== 0x0300) this.throwJava("java.lang.IllegalStateException", "bad fill-array-data payload");
            const width = insns[payload + 1];
            const size = insns[payload + 2] | (insns[payload + 3] << 16);
            const data = payload + 4;
            const view = new DataView(insns.buffer, insns.byteOffset + data * 2);
            for (let i = 0; i < size; i++) {
              let value;
              if (width === 1) value = view.getInt8(i);
              else if (width === 2) value = view.getInt16(i * 2, true);
              else if (width === 4) value = view.getInt32(i * 4, true);
              else value = wideFromBits(view.getBigInt64(i * 8, true));
              array.items[i] = value;
            }
            break;
          }

          case 0x27: { // throw
            throw new VmThrow(regs[aa]);
          }

          case 0x28:
            branch = at + s8;
            break;
          case 0x29:
            branch = at + s1;
            break;
          case 0x2a:
            branch = at + ((insns[at + 1] | (insns[at + 2] << 16)) | 0);
            break;

          case 0x2b: { // packed-switch
            const payload = at + ((insns[at + 1] | (insns[at + 2] << 16)) | 0);
            const size = insns[payload + 1];
            const firstKey = (insns[payload + 2] | (insns[payload + 3] << 16)) | 0;
            const key = toInt(regs[aa]);
            const offset = key - firstKey;
            if (offset >= 0 && offset < size) {
              const target = payload + 4 + offset * 2;
              branch = at + ((insns[target] | (insns[target + 1] << 16)) | 0);
            }
            break;
          }
          case 0x2c: { // sparse-switch
            const payload = at + ((insns[at + 1] | (insns[at + 2] << 16)) | 0);
            const size = insns[payload + 1];
            const key = toInt(regs[aa]);
            for (let i = 0; i < size; i++) {
              const keyAt = payload + 2 + i * 2;
              const candidate = (insns[keyAt] | (insns[keyAt + 1] << 16)) | 0;
              if (candidate === key) {
                const target = payload + 2 + size * 2 + i * 2;
                branch = at + ((insns[target] | (insns[target + 1] << 16)) | 0);
                break;
              }
            }
            break;
          }

          case 0x2d: case 0x2e: case 0x2f: case 0x30: { // cmp float/double
            const left = toDouble(regs[b1 & 0xff]);
            const right = toDouble(regs[(b1 >> 8) & 0xff]);
            let result;
            if (Number.isNaN(left) || Number.isNaN(right)) result = op === 0x2d || op === 0x2f ? -1 : 1;
            else result = left < right ? -1 : left > right ? 1 : 0;
            regs[aa] = result;
            break;
          }
          case 0x31: { // cmp-long
            const left = toLong(regs[b1 & 0xff]);
            const right = toLong(regs[(b1 >> 8) & 0xff]);
            regs[aa] = left < right ? -1 : left > right ? 1 : 0;
            break;
          }

          case 0x32: case 0x33: case 0x34: case 0x35: case 0x36: case 0x37: {
            const left = regs[a4];
            const right = regs[b4];
            if (this.compare(op - 0x32, left, right)) branch = at + s1;
            break;
          }
          case 0x38: case 0x39: case 0x3a: case 0x3b: case 0x3c: case 0x3d: {
            const left = regs[aa];
            if (this.compare(op - 0x38, left, 0)) branch = at + s1;
            break;
          }

          case 0x44: case 0x45: case 0x46: case 0x47: case 0x48: case 0x49: case 0x4a:
          case 0x4b: case 0x4c: case 0x4d: case 0x4e: case 0x4f: case 0x50: case 0x51:
            this.arrayOp(op, regs, aa, b1 & 0xff, (b1 >> 8) & 0xff);
            break;

          case 0x52: case 0x53: case 0x54: case 0x55: case 0x56: case 0x57: case 0x58:
          case 0x59: case 0x5a: case 0x5b: case 0x5c: case 0x5d: case 0x5e: case 0x5f: {
            const ref = method.file.fieldRef(b1);
            /* 0x52–0x58 read and 0x59–0x5f write, but the put half is not
               parity-aligned: iput-wide (0x5a) and iput-boolean (0x5c) are
               even, so `op & 1` sent reads to the write path. */
            const isPut = op >= 0x59;
            const kind = this.fieldKind(op);
            if (isPut) {
              this.writeField(regs[b4], ref, regs[a4], kind);
            } else {
              regs[a4] = this.readField(regs[b4], ref, kind);
            }
            break;
          }

          case 0x60: case 0x61: case 0x62: case 0x63: case 0x64: case 0x65: case 0x66:
          case 0x67: case 0x68: case 0x69: case 0x6a: case 0x6b: case 0x6c: case 0x6d: {
            const ref = method.file.fieldRef(b1);
            /* sget* run 0x60–0x66 and sput* 0x67–0x6d; sput-boolean (0x6a)
               and sput-char (0x6c) are even, so parity is not the split. */
            const isPut = op >= 0x67;
            const kind = this.fieldKind(op);
            if (isPut) {
              yield* this.writeStatic(ref, regs[aa], kind);
            } else {
              regs[aa] = yield* this.readStatic(ref, kind);
            }
            break;
          }

          case 0x6e: case 0x6f: case 0x70: case 0x71: case 0x72:
          case 0x74: case 0x75: case 0x76: case 0x77: case 0x78: {
            const isRange = op >= 0x74;
            const ref = method.file.methodRef(b1);
            const argRegs = this.invokeRegisters(instruction, insns, at, isRange);
            const args = argRegs.map((index) => regs[index]);
            let mode = "virtual";
            if (op === 0x6e || op === 0x74) mode = "virtual";
            else if (op === 0x6f || op === 0x75) mode = "super";
            else if (op === 0x70 || op === 0x76) mode = "direct";
            else if (op === 0x71 || op === 0x77) mode = "static";
            else mode = "interface";
            this.result = yield* this.invoke(ref, args, mode, method);
            break;
          }

          case 0x7b: case 0x7c: case 0x7d: case 0x7e: case 0x7f: case 0x80:
          case 0x81: case 0x82: case 0x83: case 0x84: case 0x85: case 0x86:
          case 0x87: case 0x88: case 0x89: case 0x8a: case 0x8b: case 0x8c:
          case 0x8d: case 0x8e: case 0x8f:
            regs[a4] = this.unop(op, regs[b4]);
            break;

          case 0x90: case 0x91: case 0x92: case 0x93: case 0x94: case 0x95: case 0x96:
          case 0x97: case 0x98: case 0x99: case 0x9a: case 0x9b: case 0x9c: case 0x9d:
          case 0x9e: case 0x9f: case 0xa0: case 0xa1: case 0xa2: case 0xa3: case 0xa4:
          case 0xa5: case 0xa6: case 0xa7: case 0xa8: case 0xa9: case 0xaa: case 0xab:
          case 0xac: case 0xad: case 0xae: case 0xaf:
            regs[aa] = this.binop(op, regs[b1 & 0xff], regs[(b1 >> 8) & 0xff]);
            break;

          case 0xb0: case 0xb1: case 0xb2: case 0xb3: case 0xb4: case 0xb5: case 0xb6:
          case 0xb7: case 0xb8: case 0xb9: case 0xba: case 0xbb: case 0xbc: case 0xbd:
          case 0xbe: case 0xbf: case 0xc0: case 0xc1: case 0xc2: case 0xc3: case 0xc4:
          case 0xc5: case 0xc6: case 0xc7: case 0xc8: case 0xc9: case 0xca: case 0xcb:
          case 0xcc: case 0xcd: case 0xce: case 0xcf:
            /* 12x: vA (low nibble) op= vB (high nibble). Writing to B instead
               of A clobbered the source register, which turned finite Kotlin
               loops into runaway ones (String.replace being the first). */
            regs[a4] = this.binop(op - 0x20, regs[a4], regs[b4]);
            break;

          case 0xd0: case 0xd1: case 0xd2: case 0xd3: case 0xd4: case 0xd5: case 0xd6: case 0xd7:
            regs[a4] = this.binopLit(op, regs[b4], s1);
            break;

          case 0xd8: case 0xd9: case 0xda: case 0xdb: case 0xdc: case 0xdd: case 0xde:
          case 0xdf: case 0xe0: case 0xe1: case 0xe2:
            regs[aa] = this.binopLit(op, regs[(b1 >> 8) & 0xff], (b1 & 0xff) << 24 >> 24);
            break;

          case 0xfa: case 0xfb: case 0xfc: case 0xfd:
            this.throwJava("java.lang.UnsupportedOperationException",
              "invoke-polymorphic/invoke-custom is not supported by this runtime");
            break;

          case 0xfe: case 0xff:
            this.throwJava("java.lang.UnsupportedOperationException",
              "method handles and method types are not supported by this runtime");
            break;

          default:
            this.throwJava("java.lang.UnsupportedOperationException",
              "unsupported opcode 0x" + op.toString(16) + " in " + method.signature);
        }

        if (branch != null) pc = branch;
      } catch (error) {
        if (!(error instanceof VmThrow)) throw error;
        const handler = this.findHandler(code, at, error.value);
        if (!handler) throw error;
        pendingException = error.value;
        pc = handler;
        this.result = undefined;
      }
    }
    this.result = undefined;
    return undefined;
  }

  /* -------------------------------------------------------------- operators */

  compare(condition, left, right) {
    // condition: 0 eq, 1 ne, 2 lt, 3 ge, 4 gt, 5 le
    let a;
    let b;
    if (isWide(left) || isWide(right)) {
      a = toLong(left);
      b = toLong(right);
    } else if (typeof left === "string" || typeof right === "string") {
      a = left == null ? null : left;
      b = right == null ? null : right;
      switch (condition) {
        case 0: return a === b;
        case 1: return a !== b;
        default: return false;
      }
    } else if (typeof left === "number" && typeof right === "number") {
      a = left;
      b = right;
    } else {
      a = this.hashCode(left);
      b = this.hashCode(right);
    }
    switch (condition) {
      case 0: return a === b;
      case 1: return a !== b;
      case 2: return a < b;
      case 3: return a >= b;
      case 4: return a > b;
      case 5: return a <= b;
      default: return false;
    }
  }

  hashCode(value) {
    if (value == null) return 0;
    if (typeof value === "string") {
      let hash = 0;
      for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
      return hash;
    }
    if (typeof value === "number") return value | 0;
    return (value.__hash || (value.__hash = (Math.random() * 0x7fffffff) | 0)) | 0;
  }

  unop(op, value) {
    switch (op) {
      case 0x7b: return (-toInt(value)) | 0;
      case 0x7c: return ~toInt(value);
      case 0x7d: return wideFromLong(-toLong(value));
      case 0x7e: return wideFromLong(~toLong(value));
      case 0x7f: return -toDouble(value);
      case 0x80: return -toDouble(value);
      case 0x81: return wideFromLong(BigInt(toInt(value)));
      case 0x82: return toInt(value);
      case 0x83: return toInt(value);
      case 0x84: return toInt(value);
      case 0x85: return toDouble(value);
      case 0x86: return toDouble(value);
      case 0x87: return Math.trunc(toDouble(value)) | 0;
      case 0x88: return wideFromLong(BigInt(Math.trunc(toDouble(value))));
      case 0x89: return toDouble(value);
      case 0x8a: return Math.trunc(toDouble(value)) | 0;
      case 0x8b: return wideFromLong(BigInt(Math.trunc(toDouble(value))));
      case 0x8c: return toDouble(value);
      case 0x8d: return (toInt(value) << 24) >> 24;
      case 0x8e: return toInt(value) & 0xffff;
      case 0x8f: return (toInt(value) << 16) >> 16;
      default: return 0;
    }
  }

  binop(op, left, right) {
    const group = op <= 0x9a ? 0 : op <= 0xa5 ? 1 : op <= 0xaa ? 2 : 3;
    switch (group) {
      case 0: { // int
        const a = toInt(left);
        const b = toInt(right);
        switch (op - 0x90) {
          case 0: return (a + b) | 0;
          case 1: return (a - b) | 0;
          case 2: return Math.imul(a, b);
          case 3: if (b === 0) this.throwJava("java.lang.ArithmeticException", "divide by zero"); return (a / b) | 0;
          case 4: if (b === 0) this.throwJava("java.lang.ArithmeticException", "divide by zero"); return (a % b) | 0;
          case 5: return a & b;
          case 6: return a | b;
          case 7: return a ^ b;
          case 8: return (a << (b & 31)) | 0;
          case 9: return a >> (b & 31);
          case 10: return (a >>> (b & 31)) | 0;
          default: return 0;
        }
      }
      case 1: { // long
        const a = toLong(left);
        const b = toLong(right);
        switch (op - 0x9b) {
          case 0: return wideFromLong(a + b);
          case 1: return wideFromLong(a - b);
          case 2: return wideFromLong(a * b);
          case 3: if (b === 0n) this.throwJava("java.lang.ArithmeticException", "divide by zero"); return wideFromLong(a / b);
          case 4: if (b === 0n) this.throwJava("java.lang.ArithmeticException", "divide by zero"); return wideFromLong(a % b);
          case 5: return wideFromLong(a & b);
          case 6: return wideFromLong(a | b);
          case 7: return wideFromLong(a ^ b);
          case 8: return wideFromLong(a << (b & 63n));
          case 9: return wideFromLong(a >> (b & 63n));
          case 10: return wideFromLong(BigInt.asIntN(64, BigInt.asUintN(64, a) >> (b & 63n)));
          default: return wideFromLong(0n);
        }
      }
      case 2: { // float
        const a = toDouble(left);
        const b = toDouble(right);
        switch (op - 0xa6) {
          case 0: return a + b;
          case 1: return a - b;
          case 2: return a * b;
          case 3: return a / b;
          case 4: return a % b;
          default: return 0;
        }
      }
      default: { // double
        const a = toDouble(left);
        const b = toDouble(right);
        switch (op - 0xab) {
          case 0: return a + b;
          case 1: return a - b;
          case 2: return a * b;
          case 3: return a / b;
          case 4: return a % b;
          default: return 0;
        }
      }
    }
  }

  binopLit(op, left, literal) {
    if (op === 0xd1 || op === 0xd9) return (literal - toInt(left)) | 0; // rsub-int[/lit8]
    const base = op >= 0xd8 ? 0x90 + (op - 0xd8) : 0x90 + (op - 0xd0);
    return this.binop(base, left, literal);
  }

  fieldKind(op) {
    /* Both halves share one layout: plain, wide, object, boolean, byte, char,
       short, then the same seven operations as writes. The old table was
       shifted by one, so object reads were widened and narrow reads were
       truncated as the wrong primitive. */
    const offset = op >= 0x60 ? op - 0x60 : op - 0x52;
    const slot = offset >= 7 ? offset - 7 : offset;
    if (slot === 1) return "wide";
    if (slot === 2) return "object";
    if (slot === 3) return "boolean";
    if (slot === 4) return "byte";
    if (slot === 5) return "char";
    if (slot === 6) return "short";
    return "int";
  }

  normalize(kind, value) {
    switch (kind) {
      case "boolean": return value ? 1 : 0;
      case "byte": return (toInt(value) << 24) >> 24;
      case "char": return toInt(value) & 0xffff;
      case "short": return (toInt(value) << 16) >> 16;
      default: return value;
    }
  }

  readField(instance, ref, kind) {
    if (instance == null) {
      this.throwJava("java.lang.NullPointerException", "read field " + ref.name + " of null");
    }
    let value;
    if (instance.__fields && instance.__fields.has(ref.key)) {
      value = instance.__fields.get(ref.key);
    } else if (Object.prototype.hasOwnProperty.call(instance, ref.name) || ref.name in instance) {
      value = instance[ref.name];
      if (typeof value === "function") value = undefined;
    } else {
      value = defaultForType(ref.typeDescriptor);
    }
    return this.normalize(kind, value);
  }

  writeField(instance, ref, value, kind) {
    if (instance == null) {
      this.throwJava("java.lang.NullPointerException", "write field " + ref.name + " of null");
    }
    const normalized = kind === "object" && value === 0 ? null : this.normalize(kind, value);
    if (instance.__fields) {
      instance.__fields.set(ref.key, normalized);
    } else {
      instance[ref.name] = normalized;
    }
  }

  *readStatic(ref, kind) {
    const info = this.classInfo(ref.className);
    if (!info) {
      this.throwJava("java.lang.NoClassDefFoundError", ref.className);
    }
    if (info.kind === "dex") {
      yield* this.ensureInitialized(info);
      const value = info.cls.statics.has(ref.key) ? info.cls.statics.get(ref.key) : defaultForType(ref.typeDescriptor);
      return this.normalize(kind, value);
    }
    const statics = info.desc.staticFields || {};
    const value = ref.name in statics ? statics[ref.name] : defaultForType(ref.typeDescriptor);
    return this.normalize(kind, value);
  }

  *writeStatic(ref, value, kind) {
    const info = this.classInfo(ref.className);
    if (!info) this.throwJava("java.lang.NoClassDefFoundError", ref.className);
    if (info.kind === "dex") {
      yield* this.ensureInitialized(info);
      info.cls.statics.set(ref.key, this.normalize(kind, value));
      return;
    }
    if (!info.desc.staticFields) info.desc.staticFields = {};
    info.desc.staticFields[ref.name] = this.normalize(kind, value);
  }

  makeArray(descriptor, size, items) {
    const array = { __array: true, descriptor, items: new Array(size) };
    if (!items) array.items.fill(defaultForType(descriptor.slice(1)));
    return array;
  }

  normalizeArrayValue(kind, value) {
    if (kind === "wide") return value;
    return this.normalize(kind, value);
  }

  arrayOp(op, regs, a, b, c) {
    const index = op - 0x44;
    const isPut = index & 1;
    const base = (index >> 1);
    const kinds = ["int", "wide", "object", "boolean", "byte", "char", "short"];
    const kind = kinds[base];
    const array = regs[b];
    const at = toInt(regs[c]);
    if (array == null) {
      this.throwJava("java.lang.NullPointerException", kind + " array is null");
    }
    if (!array.items) this.throwJava("java.lang.IllegalArgumentException", "not an array");
    if (at < 0 || at >= array.items.length) {
      this.throwJava("java.lang.ArrayIndexOutOfBoundsException", "index " + at + ", length " + array.items.length);
    }
    if (isPut) {
      array.items[at] = this.normalizeArrayValue(kind, regs[a]);
    } else {
      regs[a] = this.normalizeArrayValue(kind, array.items[at]);
    }
  }

  /* --------------------------------------------------------------- dispatch */

  findHandler(code, pc, value) {
    for (const item of code.tries) {
      if (pc < item.start || pc >= item.end) continue;
      const className = value && value.__javaName ? value.__javaName : this.classNameOf(value);
      for (const handler of item.handlers) {
        if (handler.typeDescriptor && this.isInstance(value, handler.typeDescriptor)) return handler.address;
      }
      if (item.catchAll != null) return item.catchAll;
      if (!className) return null;
    }
    return null;
  }

  *instantiate(descriptor) {
    const name = descriptorToClassName(descriptor);
    const info = this.classInfo(name);
    if (!info) {
      this.throwJava("java.lang.NoClassDefFoundError", name);
    }
    if (info.kind === "dex") {
      yield* this.ensureInitialized(info);
      return { __cls: info.cls, __fields: new Map(), __hash: (Math.random() * 0x7fffffff) | 0 };
    }
    return { __fw: info.desc, __hash: (Math.random() * 0x7fffffff) | 0 };
  }

  resolveMethod(className, name, protoDescriptor, arity, mode, receiver) {
    let start = className;
    if (mode === "virtual" || mode === "interface") {
      const dynamic = this.classNameOf(receiver);
      if (dynamic) start = dynamic;
    }
    for (const info of this.classChain(start)) {
      if (info.kind === "dex") {
        const method = info.cls.findMethod(name, protoDescriptor, arity);
        if (method) return { kind: "dex", method };
      } else {
        const methods = info.desc.methods || {};
        const fn = methods[name + "/" + arity];
        if (fn) return { kind: "framework", desc: info.desc, fn };
      }
    }
    // The declared class may not be in the receiver's chain (interface default
    // methods); fall back to the statically named class.
    if (start !== className) {
      for (const info of this.classChain(className)) {
        if (info.kind === "dex") {
          const method = info.cls.findMethod(name, protoDescriptor, arity);
          if (method) return { kind: "dex", method };
        } else {
          const fn = info.desc.methods && info.desc.methods[name + "/" + arity];
          if (fn) return { kind: "framework", desc: info.desc, fn };
        }
      }
    }
    return null;
  }

  *invoke(ref, args, mode, currentMethod) {
    const name = ref.name;
    const arity = ref.params.length;
    let className = ref.className;

    if (mode === "super") {
      const owner = currentMethod && currentMethod.owner;
      if (owner && owner.superName) className = owner.superName;
    }

    if (mode === "static") {
      const info = this.classInfo(className);
      if (!info) this.throwJava("java.lang.NoClassDefFoundError", className);
      if (info.kind === "dex") {
        yield* this.ensureInitialized(info);
      }
      const target = this.resolveTarget(className, name, ref.proto.descriptor, arity, "static");
      if (!target) {
        if (name === "<clinit>") return undefined;
        this.missingMethod(ref, className);
      }
      return yield* this.callTarget(target, args, ref);
    }

    const receiver = args[0];
    if (receiver == null || receiver === 0) {
      this.throwJava("java.lang.NullPointerException",
        "invoke " + className + "." + name + " on a null reference");
    }
    /* Dalvik nulls are the zero bit pattern; a const/4 #0 passed straight to a
       reference parameter has to arrive as null, not as the number zero. */
    const paramOffset = mode === "static" ? 0 : 1;
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] !== 0) continue;
      const descriptor = ref.params[i - paramOffset];
      if (typeof descriptor === "string" && (descriptor[0] === "L" || descriptor[0] === "[")) args[i] = null;
    }

    const target = this.resolveTarget(className, name, ref.proto.descriptor, arity, mode, receiver);
    if (!target) {
      if (name === "<init>") return undefined;
      this.missingMethod(ref, className);
    }
    return yield* this.callTarget(target, args, ref);
  }

  resolveTarget(className, name, protoDescriptor, arity, mode, receiver) {
    if (receiver && receiver.__methods && receiver.__methods[name + "/" + arity]) {
      return { kind: "framework", desc: receiver.__fw || { name: "java.lang.Object" }, fn: receiver.__methods[name + "/" + arity] };
    }
    let start = className;
    if (mode === "virtual" || mode === "interface") {
      start = this.classNameOf(receiver) || className;
    }
    const lookup = (info) => {
      if (info.kind === "dex") {
        const method = info.cls.findMethod(name, protoDescriptor, arity);
        return method ? { kind: "dex", method } : null;
      }
      const map = mode === "static" ? info.desc.staticMethods : info.desc.methods;
      const fn = map && map[name + "/" + arity];
      return fn ? { kind: "framework", desc: info.desc, fn, isStatic: mode === "static" } : null;
    };
    for (const info of this.classChain(start)) {
      const found = lookup(info);
      if (found) return found;
    }
    if (start !== className) {
      for (const info of this.classChain(className)) {
        const found = lookup(info);
        if (found) return found;
      }
    }
    return null;
  }

  missingMethod(ref, className) {
    this.throwJava(
      "java.lang.UnsupportedOperationException",
      "missing runtime implementation for " + (className || ref.className) + "." + ref.name + ref.proto.descriptor,
    );
  }

  *callTarget(target, args, ref) {
    if (target.kind === "dex") {
      const method = target.method;
      if (method.isNative) {
        const name = (method.owner ? method.owner.name : "") + "." + method.name + method.proto.descriptor;
        this.throwJava("java.lang.UnsupportedOperationException", "native method " + name + " has no runtime binding");
      }
      if (!method.code) {
        this.throwJava("java.lang.UnsupportedOperationException", "abstract method " + method.signature + " has no implementation");
      }
      return yield* this.exec(method, args);
    }

    if (ref && args.length && (ref.name === "<init>" || ref.name === "<clinit>")) {
      // Framework constructors receive the instance as `self`.
    }
    const self = target.isStatic ? null : args.length ? args[0] : null;
    const result = target.fn.call(target.desc, this, self, args);
    if (isGenerator(result)) return yield* result;
    return result;
  }

  /** Public helper: invoke a method on an object from framework code. */
  *callMethod(receiver, name, arity, args) {
    const className = this.classNameOf(receiver);
    const target = this.resolveTarget(className, name, "", arity, "virtual", receiver);
    if (!target) {
      this.throwJava("java.lang.UnsupportedOperationException", className + "." + name + "/" + arity + " is not implemented");
    }
    return yield* this.callTarget(target, [receiver, ...args]);
  }

  invokeRegisters(instruction, insns, at, isRange) {
    if (isRange) {
      const count = (instruction >> 8) & 0xff;
      const first = insns[at + 2];
      const registers = [];
      for (let i = 0; i < count; i++) registers.push(first + i);
      return registers;
    }
    // 35c: [op | G<<8 | A<<12] [BBBB index] [F|E|D|C] — A is the argument count.
    const count = (instruction >> 12) & 0xf;
    const word = insns[at + 2];
    const g = (instruction >> 8) & 0xf;
    const registers = [word & 0xf, (word >> 4) & 0xf, (word >> 8) & 0xf, (word >> 12) & 0xf, g];
    return registers.slice(0, count);
  }

  /* ------------------------------------------------------------ entrypoints */

  *runActivityClass(activityName) {
    const info = this.classInfo(activityName);
    if (!info) throw new VmError("The launcher activity " + activityName + " is not in this APK");
    if (info.kind !== "dex") throw new VmError("Launcher activity " + activityName + " is not app code");
    yield* this.ensureInitialized(info);
    const instance = yield* this.instantiate("L" + activityName.replace(/\./g, "/") + ";");

    const init = info.cls.findMethod("<init>", "()V", 0) ||
      info.cls.findMethod("<init>", "(Landroid/content/Context;)V", 1);
    if (init) {
      try {
        yield* this.callMethod(instance, "<init>", init.params.length, init.params.length ? [null] : []);
      } catch (error) {
        this.warn("constructor of " + activityName + " failed: " + this.describeError(error));
        throw error;
      }
    }

    yield* this.callMethod(instance, "onCreate", 1, [null]);
    return instance;
  }

  /** Runs a static dex method directly (used by tests and the runtime probe). */
  *callStatic(className, name, args = []) {
    const target = this.resolveTarget(className, name, "", args.length, "static");
    if (!target) {
      this.throwJava("java.lang.NoSuchMethodError", className + "." + name + "/" + args.length);
    }
    return yield* this.callTarget(target, args);
  }

  start(generator) {
    this.tasks.push({ gen: generator, at: 0 });
    this.pump();
  }

  post(generator) {
    this.tasks.push({ gen: generator, at: 0 });
    this.schedule();
  }

  pump() {
    if (this.stopped) return;
    if (this.pumping) return;
    this.pumping = true;
    const now = this.clock();
    const ready = this.tasks.filter((task) => task.at <= now);
    this.tasks = this.tasks.filter((task) => task.at > now);
    for (const task of ready) {
      this.steps = 0;
      let outcome;
      try {
        outcome = task.gen.next();
      } catch (error) {
        this.onStatus({ type: "error", message: this.describeError(error) });
        continue;
      }
      if (outcome.done) continue;
      const pause = outcome.value && typeof outcome.value.ms === "number" ? outcome.value.ms : 0;
      task.at = this.clock() + pause;
      this.tasks.push(task);
    }
    this.pumping = false;
    this.schedule();
  }

  schedule() {
    if (this.stopped || !this.tasks.length) return;
    if (this.timeout) clearTimeout(this.timeout);
    const next = Math.min(...this.tasks.map((task) => task.at));
    const delay = Math.max(0, Math.min(next - this.clock(), 250));
    this.timeout = setTimeout(() => {
      this.timeout = 0;
      this.pump();
    }, delay);
  }

  sleep(ms) {
    return { ms: Math.max(0, ms | 0) };
  }

  stop() {
    this.stopped = true;
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = 0;
    this.tasks = [];
  }
}
