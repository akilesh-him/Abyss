/* Tests for the in-page Dalvik interpreter.
 *
 * The fixture is a real (if tiny) classes.dex assembled by hand:
 *
 *   package demo;
 *   public class Demo {
 *     public static int compute() { int a = 21; return a * 2; }
 *   }
 *
 * Running it exercises the header/tables reader, class data, the instruction
 * decoder and the arithmetic opcodes end to end.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { DexFile } from "../static/runtimes/apk/dex-reader.mjs";
import { DalvikVm, VmThrow } from "../static/runtimes/apk/dalvik.mjs";
import { createFramework } from "../static/runtimes/apk/framework.mjs";

function pushU16(target, value) {
  target.push(value & 0xff, (value >>> 8) & 0xff);
}

function pushU32(target, value) {
  target.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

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

function buildDemoDex() {
  const strings = ["I", "Ldemo/Demo;", "Ljava/lang/Object;", "V", "compute", "()I", "Demo.java", "<init>"];
  const stringIndex = new Map(strings.map((value, index) => [value, index]));
  const types = ["I", "Ldemo/Demo;", "Ljava/lang/Object;", "V"];

  const headerSize = 112;
  const stringIdsOff = headerSize;
  const typeIdsOff = stringIdsOff + strings.length * 4;
  const protoIdsOff = typeIdsOff + types.length * 4;
  const methodIdsOff = protoIdsOff + 2 * 12;
  const classDefsOff = methodIdsOff + 2 * 8;
  const dataOff = classDefsOff + 32;

  const data = [];
  const stringOffsets = strings.map((value) => {
    const offset = dataOff + data.length;
    data.push(...uleb(value.length));
    for (const char of value) data.push(char.charCodeAt(0));
    data.push(0);
    return offset;
  });

  while (data.length % 4) data.push(0);
  const codeOff = dataOff + data.length;

  const insns = [
    0x0013, 21, // const/16 v0, #21
    0x12 | (1 << 8) | (2 << 12), // const/4 v1, #2
    0x0092, 0x0100, // mul-int v0, v0, v1
    0x000f, // return v0
  ];
  pushU16(data, 2); // registers
  pushU16(data, 0); // ins
  pushU16(data, 1); // outs
  pushU16(data, 0); // tries
  pushU32(data, 0); // debug info
  pushU32(data, insns.length);
  for (const insn of insns) pushU16(data, insn);

  while (data.length % 4) data.push(0);
  const classDataOff = dataOff + data.length;
  data.push(...uleb(0)); // static fields
  data.push(...uleb(0)); // instance fields
  data.push(...uleb(1)); // direct methods
  data.push(...uleb(0)); // virtual methods
  data.push(...uleb(1)); // method_idx_diff → demo.Demo.compute
  data.push(...uleb(0x0009)); // public static
  data.push(...uleb(codeOff));

  const fileSize = dataOff + data.length;
  const bytes = new Uint8Array(fileSize);
  const view = new DataView(bytes.buffer);

  bytes.set([0x64, 0x65, 0x78, 0x0a, 0x30, 0x33, 0x35, 0x00], 0); // "dex\n035\0"
  view.setUint32(32, fileSize, true);
  view.setUint32(36, headerSize, true);
  view.setUint32(40, 0x12345678, true);
  view.setUint32(56, strings.length, true);
  view.setUint32(60, stringIdsOff, true);
  view.setUint32(64, types.length, true);
  view.setUint32(68, typeIdsOff, true);
  view.setUint32(72, 2, true);
  view.setUint32(76, protoIdsOff, true);
  view.setUint32(88, 2, true);
  view.setUint32(92, methodIdsOff, true);
  view.setUint32(96, 1, true);
  view.setUint32(100, classDefsOff, true);
  view.setUint32(104, data.length, true);
  view.setUint32(108, dataOff, true);

  stringOffsets.forEach((offset, index) => view.setUint32(stringIdsOff + index * 4, offset, true));
  types.forEach((descriptor, index) => view.setUint32(typeIdsOff + index * 4, stringIndex.get(descriptor), true));

  // Proto 0: ()I   Proto 1: ()V
  view.setUint32(protoIdsOff, stringIndex.get("I"), true);
  view.setUint32(protoIdsOff + 4, 0, true);
  view.setUint32(protoIdsOff + 8, 0, true);
  view.setUint32(protoIdsOff + 12, stringIndex.get("V"), true);
  view.setUint32(protoIdsOff + 16, 3, true);
  view.setUint32(protoIdsOff + 20, 0, true);

  // Method 0: java.lang.Object.<init>()V   Method 1: demo.Demo.compute()I
  view.setUint16(methodIdsOff, 2, true);
  view.setUint16(methodIdsOff + 2, 1, true);
  view.setUint32(methodIdsOff + 4, stringIndex.get("<init>"), true);
  view.setUint16(methodIdsOff + 8, 1, true);
  view.setUint16(methodIdsOff + 10, 0, true);
  view.setUint32(methodIdsOff + 12, stringIndex.get("compute"), true);

  view.setUint32(classDefsOff, 1, true); // class_idx → demo.Demo
  view.setUint32(classDefsOff + 4, 0x0001, true); // public
  view.setUint32(classDefsOff + 8, 2, true); // superclass → java.lang.Object
  view.setUint32(classDefsOff + 12, 0, true);
  view.setUint32(classDefsOff + 16, stringIndex.get("Demo.java"), true);
  view.setUint32(classDefsOff + 20, 0, true);
  view.setUint32(classDefsOff + 24, classDataOff, true);
  view.setUint32(classDefsOff + 28, 0, true);

  bytes.set(data, dataOff);
  return bytes;
}

const noFramework = { find: () => null };

function firstValue(generator) {
  const step = generator.next();
  assert.equal(step.done, true, "generator should finish without yielding");
  return step.value;
}

test("DEX reader decodes classes, methods and code items", () => {
  const dex = new DexFile(buildDemoDex());
  assert.deepEqual(dex.classNames(), ["demo.Demo"]);
  const cls = dex.loadClass("demo.Demo");
  assert.ok(cls, "class should load");
  assert.equal(cls.superName, "java.lang.Object");
  assert.equal(cls.definition.sourceFile, "Demo.java");

  const method = cls.methods.get("compute()I");
  assert.ok(method, "compute()I should be decoded");
  assert.equal(method.isStatic, true);
  assert.equal(method.params.length, 0);
  assert.equal(method.code.registersSize, 2);
  assert.deepEqual(Array.from(method.code.insns), [0x0013, 21, 0x2112, 0x0092, 0x0100, 0x000f]);
});

test("Dalvik interpreter executes bytecode from the DEX", () => {
  const dex = new DexFile(buildDemoDex());
  const vm = new DalvikVm({ dexes: [dex], framework: noFramework, log: () => {} });
  const value = firstValue(vm.callStatic("demo.Demo", "compute", []));
  assert.equal(value, 42);
  assert.equal(vm.diagnostics.length, 0);
});

test("missing framework methods surface as a typed java exception", () => {
  const dex = new DexFile(buildDemoDex());
  const vm = new DalvikVm({ dexes: [dex], framework: noFramework, log: () => {} });
  assert.throws(
    () => firstValue(vm.callStatic("demo.Demo", "absent", [])),
    (error) => error instanceof VmThrow && error.value.__javaName === "java.lang.NoSuchMethodError",
  );
});

test("framework module exposes the classes the runtime depends on", () => {
  const framework = createFramework({ host: { replaceChildren() {}, appendChild() {} }, packageName: "demo", log: () => {} });
  for (const name of [
    "java.lang.Object",
    "java.lang.String",
    "java.lang.StringBuilder",
    "java.lang.Math",
    "java.lang.System",
    "java.util.ArrayList",
    "java.util.HashMap",
    "java.lang.Thread",
    "android.app.Activity",
    "android.view.View",
    "android.widget.TextView",
    "android.widget.LinearLayout",
    "android.graphics.Canvas",
    "android.graphics.Paint",
    "android.view.SurfaceView",
    "android.os.Handler",
    "java.util.concurrent.atomic.AtomicReferenceFieldUpdater",
    "java.util.concurrent.atomic.AtomicIntegerFieldUpdater",
    "java.util.concurrent.atomic.AtomicLongFieldUpdater",
    "java.util.concurrent.CopyOnWriteArraySet",
  ]) {
    assert.ok(framework.find(name), "missing framework class " + name);
  }
});

test("field updaters reach the instance field the updater was created for", () => {
  const framework = createFramework({
    host: { replaceChildren() {}, appendChild() {} },
    packageName: "demo",
    log: () => {},
  });
  const vm = { stringValue: (value) => (typeof value === "string" ? value : value && value.text) };
  const desc = framework.find("java.util.concurrent.atomic.AtomicReferenceFieldUpdater");
  const updater = desc.staticMethods["newUpdater/3"](vm, null, [{}, {}, "state"]);
  const target = { __fields: new Map([["state:Ljava/lang/Object;", null]]) };

  desc.methods["set/2"](vm, updater, [updater, target, "ready"]);
  assert.equal(desc.methods["get/1"](vm, updater, [updater, target]), "ready");
  assert.equal(desc.methods["compareAndSet/3"](vm, updater, [updater, target, "stale", "no"]), 0);
  assert.equal(desc.methods["compareAndSet/3"](vm, updater, [updater, target, "ready", "done"]), 1);
  assert.equal(target.__fields.get("state:Ljava/lang/Object;"), "done");
});

test("thrown framework exceptions expose their message in the log", () => {
  const dex = new DexFile(buildDemoDex());
  const framework = createFramework({
    host: { replaceChildren() {}, appendChild() {} },
    packageName: "demo",
    log: () => {},
  });
  const vm = new DalvikVm({ dexes: [dex], framework, log: () => {} });
  const error = framework.find("java.lang.IllegalStateException");
  const thrown = { __fw: error, message: "getLifecycle() returned null" };
  assert.equal(
    vm.describeError(new VmThrow(thrown)),
    "thrown java.lang.IllegalStateException: getLifecycle() returned null",
  );
});

/* ------------------------------------------------------------------ UI flow */

function fakeNode(tag = "div") {
  const node = {
    tagName: tag,
    style: {},
    className: "",
    children: [],
    textContent: "",
    classList: { add() {}, remove() {} },
    appendChild(child) {
      node.children.push(child);
      return child;
    },
    removeChild(child) {
      node.children = node.children.filter((item) => item !== child);
    },
    replaceChildren() {
      node.children = [];
    },
    addEventListener() {},
    setAttribute() {},
    querySelector() {
      return null;
    },
    getContext() {
      return { fillRect() {}, save() {}, restore() {} };
    },
  };
  return node;
}

/* demo.Hello extends android.app.Activity:
 *
 *   protected void onCreate(Bundle b) {
 *     TextView view = new TextView(this);
 *     view.setText("Hello");
 *     setContentView(view);
 *   }
 */
function buildHelloDex() {
  const strings = ["V", "Ldemo/Hello;", "Landroid/app/Activity;", "Landroid/widget/TextView;",
    "Landroid/content/Context;", "Landroid/view/View;", "Ljava/lang/CharSequence;",
    "Landroid/os/Bundle;", "setContentView", "<init>", "setText", "onCreate", "Hello", "Hello.java"];
  const stringIndex = new Map(strings.map((value, index) => [value, index]));
  const types = ["V", "Ldemo/Hello;", "Landroid/app/Activity;", "Landroid/widget/TextView;",
    "Landroid/content/Context;", "Landroid/view/View;", "Ljava/lang/CharSequence;", "Landroid/os/Bundle;"];
  const protos = [{ params: [5], ret: 0 }, { params: [4], ret: 0 }, { params: [6], ret: 0 }, { params: [7], ret: 0 }];
  const methods = [
    { owner: 2, proto: 0, name: "setContentView" },
    { owner: 3, proto: 1, name: "<init>" },
    { owner: 3, proto: 2, name: "setText" },
    { owner: 1, proto: 3, name: "onCreate" },
  ];

  const stringIdsOff = 112;
  const typeIdsOff = stringIdsOff + strings.length * 4;
  const protoIdsOff = typeIdsOff + types.length * 4;
  const methodIdsOff = protoIdsOff + protos.length * 12;
  const classDefsOff = methodIdsOff + methods.length * 8;
  const dataOff = classDefsOff + 32;

  const data = [];
  const align4 = () => { while (data.length % 4) data.push(0); };

  const paramOffsets = protos.map((proto) => {
    if (!proto.params.length) return 0;
    align4();
    const offset = dataOff + data.length;
    pushU32(data, proto.params.length);
    for (const type of proto.params) pushU16(data, type);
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

  align4();
  const codeOff = dataOff + data.length;
  const insns = [
    0x0022, 3, // new-instance v0, TextView
    0x2070, 1, 0x0020, // invoke-direct {v0, v2}, TextView.<init>(Context)
    0x011a, stringIndex.get("Hello"), // const-string v1, "Hello"
    0x206e, 2, 0x0010, // invoke-virtual {v0, v1}, setText(CharSequence)
    0x206e, 0, 0x0002, // invoke-virtual {v2, v0}, setContentView(View)
    0x000e, // return-void
  ];
  pushU16(data, 4); // registers
  pushU16(data, 2); // ins (this, Bundle)
  pushU16(data, 3); // outs
  pushU16(data, 0); // tries
  pushU32(data, 0);
  pushU32(data, insns.length);
  for (const insn of insns) pushU16(data, insn);

  align4();
  const classDataOff = dataOff + data.length;
  data.push(...uleb(0)); // static fields
  data.push(...uleb(0)); // instance fields
  data.push(...uleb(0)); // direct methods
  data.push(...uleb(1)); // virtual methods
  data.push(...uleb(3)); // method_idx_diff → demo.Hello.onCreate
  data.push(...uleb(0x0004)); // protected
  data.push(...uleb(codeOff));

  const fileSize = dataOff + data.length;
  const bytes = new Uint8Array(fileSize);
  const view = new DataView(bytes.buffer);
  bytes.set([0x64, 0x65, 0x78, 0x0a, 0x30, 0x33, 0x35, 0x00], 0);
  view.setUint32(32, fileSize, true);
  view.setUint32(36, 112, true);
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
    view.setUint32(base + 4, proto.ret, true);
    view.setUint32(base + 8, paramOffsets[index], true);
  });

  methods.forEach((method, index) => {
    const base = methodIdsOff + index * 8;
    view.setUint16(base, method.owner, true);
    view.setUint16(base + 2, method.proto, true);
    view.setUint32(base + 4, stringIndex.get(method.name), true);
  });

  view.setUint32(classDefsOff, 1, true);
  view.setUint32(classDefsOff + 4, 0x0001, true);
  view.setUint32(classDefsOff + 8, 2, true); // super → android.app.Activity
  view.setUint32(classDefsOff + 12, 0, true);
  view.setUint32(classDefsOff + 16, stringIndex.get("Hello.java"), true);
  view.setUint32(classDefsOff + 20, 0, true);
  view.setUint32(classDefsOff + 24, classDataOff, true);
  view.setUint32(classDefsOff + 28, 0, true);

  bytes.set(data, dataOff);
  return bytes;
}

test("an Activity DEX runs and draws through the Android view shim", () => {
  const previousDocument = globalThis.document;
  const host = fakeNode("div");
  globalThis.document = { createElement: (tag) => fakeNode(tag) };
  try {
    const dex = new DexFile(buildHelloDex());
    const errors = [];
    const framework = createFramework({ host, packageName: "demo", log: () => {} });
    const vm = new DalvikVm({
      dexes: [dex],
      framework,
      log: () => {},
      onStatus: (event) => errors.push(event.message),
    });

    vm.start(vm.runActivityClass("demo.Hello"));

    assert.deepEqual(errors, [], "activity should start without runtime errors");
    assert.equal(host.children.length, 1, "setContentView should mount a view");
    assert.equal(host.children[0].textContent, "Hello");
    vm.stop();
  } finally {
    globalThis.document = previousDocument;
  }
});
