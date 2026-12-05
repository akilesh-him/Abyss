/*
 * Regression tests for the Dalvik interpreter and the framework shim.
 *
 * The fixtures are hand-assembled classes.dex files so the tests stay
 * dependency-free:
 *
 *   public class demo.Ops {
 *     public static int twice(int value) { int one = 1; value += one; return value; }
 *     public static Object nullObject() { return null; }
 *     public static Object forward() { return nullParam(null); }
 *     public static Object nullParam(Object value) { return value; }
 *   }
 *
 * `twice` pins the 12x two-address operand order (the bug wrote the source
 * register and clobbered arguments), and the null methods pin the const/4 #0
 * -> null normalisation used by move-object, invoke arguments and returns.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { DexFile } from "../static/runtimes/apk/dex-reader.mjs";
import { DalvikVm } from "../static/runtimes/apk/dalvik.mjs";
import { createFramework } from "../static/runtimes/apk/framework.mjs";

function uleb(value) {
  const out = [];
  let remaining = value >>> 0;
  do {
    let byte = remaining & 0x7f;
    remaining >>>= 7;
    if (remaining) byte |= 0x80;
    out.push(byte);
  } while (remaining);
  return out;
}

function buildOpsDex() {
  const methods = [
    { name: "twice", params: "I", returns: "I", registers: 2, ins: 1, insns: [
      0x1012, // const/4 v0, #1
      0x01b0, // add-int/2addr v1, v0
      0x010f, // return v1
    ] },
    { name: "nullObject", params: "", returns: "Ljava/lang/Object;", registers: 1, ins: 0, insns: [
      0x0012, // const/4 v0, #0
      0x0011, // return-object v0
    ] },
    { name: "forward", params: "", returns: "Ljava/lang/Object;", registers: 1, ins: 0, insns: [
      0x0012, // const/4 v0, #0
      0x1071, 3, 0x0000, // invoke-static {v0}, nullParam
      0x000c, // move-result-object v0
      0x0011, // return-object v0
    ] },
    { name: "nullParam", params: "Ljava/lang/Object;", returns: "Ljava/lang/Object;", registers: 1, ins: 1, insns: [
      0x0011, // return-object v0
    ] },
  ];

  const strings = [];
  const stringIndex = new Map();
  const typeIndex = new Map();
  const types = [];
  const addString = (value) => {
    if (!stringIndex.has(value)) {
      stringIndex.set(value, strings.length);
      strings.push(value);
    }
    return stringIndex.get(value);
  };
  const addType = (descriptor) => {
    if (!typeIndex.has(descriptor)) {
      addString(descriptor);
      typeIndex.set(descriptor, types.length);
      types.push(descriptor);
    }
    return typeIndex.get(descriptor);
  };

  const classDescriptor = "Ldemo/Ops;";
  addType(classDescriptor);
  addType("Ljava/lang/Object;");
  for (const method of methods) {
    addString(method.name);
    addType(method.returns);
    if (method.params) addType(method.params);
  }
  for (const method of ["twice", "nullObject", "forward", "nullParam"]) {
    addString(method + "(...)");
  }
  addString("Ops.java");

  const headerSize = 112;
  const stringIdsOff = headerSize;
  const typeIdsOff = stringIdsOff + strings.length * 4;
  const protos = methods.map((method) => ({ returns: method.returns, params: method.params ? [method.params] : [] }));
  const protoKey = new Map(protos.map((proto, index) => [proto.returns + proto.params.join(""), index]));
  const protoIdsOff = typeIdsOff + types.length * 4;
  const methodIdsOff = protoIdsOff + protos.length * 12;
  const classDefsOff = methodIdsOff + methods.length * 8;
  const dataOff = classDefsOff + 32;

  const data = [];
  const pushU32 = (value) => data.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
  const align4 = () => { while (data.length % 4) data.push(0); };

  const protoParamOffsets = protos.map((proto) => {
    if (!proto.params.length) return 0;
    align4();
    const offset = dataOff + data.length;
    pushU32(proto.params.length);
    for (const descriptor of proto.params) data.push(typeIndex.get(descriptor) & 0xff, typeIndex.get(descriptor) >> 8, 0, 0);
    return offset;
  });

  align4();
  const stringOffsets = strings.map((value) => {
    const offset = dataOff + data.length;
    data.push(...uleb(value.length));
    for (const char of value) data.push(char.charCodeAt(0));
    data.push(0);
    return offset;
  });

  const codeOffsets = [];
  for (const method of methods) {
    align4();
    codeOffsets.push(dataOff + data.length);
    data.push(
      method.registers & 0xff, (method.registers >> 8) & 0xff,
      method.ins & 0xff, (method.ins >> 8) & 0xff,
      0, 0, 0, 0,
      0, 0, 0, 0,
      method.insns.length & 0xff, (method.insns.length >> 8) & 0xff, 0, 0,
    );
    for (const insn of method.insns) data.push(insn & 0xff, (insn >> 8) & 0xff);
  }

  align4();
  const classDataOff = dataOff + data.length;
  data.push(...uleb(0), ...uleb(0), ...uleb(methods.length), ...uleb(0));
  methods.forEach((method, index) => {
    data.push(...uleb(index === 0 ? index : 1));
    data.push(...uleb(0x0009));
    data.push(...uleb(codeOffsets[index]));
  });

  const fileSize = dataOff + data.length;
  const bytes = new Uint8Array(fileSize);
  const view = new DataView(bytes.buffer);
  bytes.set([0x64, 0x65, 0x78, 0x0a, 0x30, 0x33, 0x35, 0x00], 0);
  view.setUint32(32, fileSize, true);
  view.setUint32(36, headerSize, true);
  view.setUint32(40, 0x12345678, true);
  view.setUint32(56, strings.length, true);
  view.setUint32(60, stringIdsOff, true);
  view.setUint32(64, types.length, true);
  view.setUint32(68, typeIdsOff, true);
  view.setUint32(72, protos.length, true);
  view.setUint32(76, protoIdsOff, true);
  view.setUint32(88, methods.length, true);
  view.setUint32(92, methodIdsOff, true);
  view.setUint32(96, 1, true);
  view.setUint32(100, classDefsOff, true);
  view.setUint32(104, data.length, true);
  view.setUint32(108, dataOff, true);

  stringOffsets.forEach((offset, index) => view.setUint32(stringIdsOff + index * 4, offset, true));
  types.forEach((descriptor, index) => view.setUint32(typeIdsOff + index * 4, stringIndex.get(descriptor), true));

  protos.forEach((proto, index) => {
    const base = protoIdsOff + index * 12;
    view.setUint32(base, stringIndex.get("V"), true);
    view.setUint32(base + 4, typeIndex.get(proto.returns), true);
    view.setUint32(base + 8, protoParamOffsets[index], true);
  });

  methods.forEach((method, index) => {
    const base = methodIdsOff + index * 8;
    const signature = method.returns + method.params;
    view.setUint16(base, typeIndex.get(classDescriptor), true);
    view.setUint16(base + 2, protoKey.get(signature), true);
    view.setUint32(base + 4, stringIndex.get(method.name), true);
  });

  view.setUint32(classDefsOff, typeIndex.get(classDescriptor), true);
  view.setUint32(classDefsOff + 4, 0x0001, true);
  view.setUint32(classDefsOff + 8, typeIndex.get("Ljava/lang/Object;"), true);
  view.setUint32(classDefsOff + 12, 0, true);
  view.setUint32(classDefsOff + 16, stringIndex.get("Ops.java"), true);
  view.setUint32(classDefsOff + 20, 0, true);
  view.setUint32(classDefsOff + 24, classDataOff, true);
  view.setUint32(classDefsOff + 28, 0, true);

  bytes.set(data, dataOff);
  return bytes;
}

function runStatic(vm, name, args = []) {
  const generator = vm.callStatic("demo.Ops", name, args);
  const step = generator.next();
  assert.equal(step.done, true, `${name} should finish without yielding`);
  return step.value;
}

function makeVm() {
  const framework = createFramework({ host: { replaceChildren() {}, appendChild() {} }, packageName: "demo", log: () => {} });
  return new DalvikVm({ dexes: [new DexFile(buildOpsDex())], framework, log: () => {}, onStatus: () => {} });
}

test("add-int/2addr writes the destination register, not the source", () => {
  const vm = makeVm();
  assert.equal(runStatic(vm, "twice", [41]), 42);
});

test("const/4 #0 returned as an object becomes null", () => {
  const vm = makeVm();
  assert.equal(runStatic(vm, "nullObject"), null);
});

test("const/4 #0 passed as a reference argument arrives as null", () => {
  const vm = makeVm();
  assert.equal(runStatic(vm, "forward"), null);
});

/* ------------------------------------------------------------ framework shims */

function frameworkInstance(descriptor) {
  const framework = createFramework({ host: { replaceChildren() {}, appendChild() {} }, packageName: "demo", log: () => {} });
  return framework.find(descriptor);
}

const fakeVm = { stringValue: (value) => (typeof value === "string" ? value : String(value && value.text ? value.text : value)) };

test("java.lang.Enum orders constants by ordinal", () => {
  const spec = frameworkInstance("java.lang.Enum");
  const first = {};
  const second = {};
  spec.methods["<init>/2"](fakeVm, first, [first, "FIRST", 0]);
  spec.methods["<init>/2"](fakeVm, second, [second, "SECOND", 1]);
  assert.equal(spec.methods["ordinal/0"](fakeVm, second), 1);
  assert.equal(spec.methods["compareTo/1"](fakeVm, second, [second, first]), 1);
  assert.equal(spec.methods["compareTo/1"](fakeVm, first, [first, second]), -1);
  assert.equal(spec.methods["toString/0"](fakeVm, second), "SECOND");
});

test("HashMap views behave like collections, not arrays", () => {
  const map = frameworkInstance("java.util.HashMap");
  const instance = {};
  map.methods["<init>/0"](fakeVm, instance);
  map.methods["put/2"](fakeVm, instance, [instance, "a", 1]);

  const keys = map.methods["keySet/0"](fakeVm, instance);
  assert.equal(keys.__fw.name, "java.util.HashSet");
  const iterator = keys.__fw.methods["iterator/0"](fakeVm, keys);
  assert.equal(iterator.__methods["hasNext/0"](), 1);
  assert.equal(iterator.__methods["next/0"](fakeVm), "a");

  const values = map.methods["values/0"](fakeVm, instance);
  assert.equal(values.__fw.name, "java.util.ArrayList");
  assert.deepEqual(values.items, [1]);
});

test("ArrayDeque exposes stack and queue operations", () => {
  const spec = frameworkInstance("java.util.ArrayDeque");
  const deque = {};
  spec.methods["<init>/0"](fakeVm, deque);
  spec.methods["push/1"](fakeVm, deque, [deque, 2]);
  spec.methods["push/1"](fakeVm, deque, [deque, 1]);
  assert.equal(spec.methods["pop/0"](fakeVm, deque), 1);
  assert.equal(spec.methods["peek/0"](fakeVm, deque), 2);
  assert.equal(spec.methods["poll/0"](fakeVm, deque), 2);
  assert.equal(spec.methods["poll/0"](fakeVm, deque), null);
});

test("ThreadLocal falls back to initialValue and Boolean.getBoolean is defined", () => {
  const threadLocal = frameworkInstance("java.lang.ThreadLocal");
  const instance = {
    __methods: { "initialValue/0": () => "seed" },
  };
  const gen = threadLocal.methods["get/0"]({ callMethod: function* (self) { return self.__methods["initialValue/0"](); } }, instance);
  assert.equal(gen.next().value, "seed");
  assert.equal(instance.value, "seed", "the initial value is cached");

  const booleanSpec = frameworkInstance("java.lang.Boolean");
  assert.equal(booleanSpec.staticMethods["getBoolean/1"](fakeVm, null, ["aegis.debug"]), 0);
});
