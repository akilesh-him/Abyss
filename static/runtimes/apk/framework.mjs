/* Java + Android framework binding for the APK runtime.
 *
 * The interpreter calls these JavaScript functions for every class it cannot
 * find in classes.dex. Each entry is `methods`/`staticMethods` keyed by
 * "name/arity", matching the VM's dispatch table.
 *
 * Convention: every function receives (vm, self, args). For instance methods
 * `self` is args[0]; real parameters start at args[1].
 */

import { toInt, toDouble, toLong, wideFromLong, isWide } from "./dalvik.mjs";

const ANDROID_NOT_IMPL = "java.lang.UnsupportedOperationException";

function element(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function cssColor(value) {
  if (typeof value === "string") return value;
  const argb = value >>> 0;
  const alpha = ((argb >>> 24) & 0xff) / 255;
  const red = (argb >>> 16) & 0xff;
  const green = (argb >>> 8) & 0xff;
  const blue = argb & 0xff;
  return "rgba(" + red + "," + green + "," + blue + "," + Number(alpha.toFixed(3)) + ")";
}

function intString(value) {
  if (typeof value === "string") return value;
  if (isWide(value)) return String(value.long);
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export function createFramework({ host, packageName = "app", log = () => {}, toast = () => {} }) {
  const classes = new Map();
  const storagePrefix = "abyss.apk." + packageName + ".";

  function define(spec) {
    classes.set(spec.name, spec);
    return spec;
  }

  const framework = {
    find(name) {
      return classes.get(name) || null;
    },
    host,
    context: null,
    packageName,
  };

  function viewElement(self, tag = "div", className = "apk-view") {
    if (!self.element) {
      self.element = element(tag, className);
    }
    return self.element;
  }

  function childrenOf(self) {
    if (!self.children) self.children = [];
    return self.children;
  }

  function attach(parent, child) {
    if (!child || !child.element) return;
    parent.element.appendChild(child.element);
    childrenOf(parent).push(child);
  }

  function mountInto(vm, parent, view) {
    if (!view || !view.element) return;
    childrenOf(view);
    parent.appendChild(view.element);
    const visit = (node) => {
      if (node.__holder) scheduleSurface(vm, node.__holder);
      for (const child of node.children || []) visit(child);
    };
    visit(view);
  }

  function scheduleSurface(vm, surface) {
    vm.post((function* () {
      yield { ms: 16 };
      const callbacks = (surface.callbacks || []).slice();
      for (const callback of callbacks) {
        if (!callback) continue;
        yield* vm.callMethod(callback, "surfaceCreated", 1, [surface]);
        yield* vm.callMethod(callback, "surfaceChanged", 3, [surface, 3, surface.element.width, surface.element.height]);
      }
    })());
  }

  function dropped(what) {
    log("warn", "Ignored unsupported Android call: " + what);
  }

  /* ------------------------------------------------------------ primitives */

  define({
    name: "java.lang.Object",
    super: null,
    methods: {
      "<init>/0": () => undefined,
      "toString/0": (vm, self) => vm.stringValue(self),
      "equals/1": (_vm, self, args) => (self === args[1] ? 1 : 0),
      "hashCode/0": (vm, self) => vm.hashCode(self),
      "getClass/0": (vm, self) => ({ __classObject: true, name: vm.classNameOf(self) }),
      "clone/0": (vm, self) => (vm && self ? { ...self } : self),
      "notify/0": () => undefined,
      "notifyAll/0": () => undefined,
      "wait/0": function* () { yield { ms: 0 }; },
      "wait/1": function* () { yield { ms: 0 }; },
    },
    staticFields: {},
    staticMethods: {},
  });

  const Constructor = define({
    name: "java.lang.reflect.Constructor",
    super: "java.lang.Object",
    methods: {
      "setAccessible/1": () => undefined,
      "isAccessible/0": () => 1,
      "getModifiers/0": () => 1,
      "getParameterTypes/0": () => ({ __array: true, items: [], descriptor: "[Ljava/lang/Class;" }),
      "getDeclaringClass/0": (vm, self) => ({ __classObject: true, name: self.className }),
      "newInstance/0": (vm, self) => (function* () {
        const instance = yield* vm.instantiate("L" + String(self.className).replace(/\./g, "/") + ";");
        yield* vm.callMethod(instance, "<init>", 0, []);
        return instance;
      })(),
      "newInstance/1": (vm, self, args) => (function* () {
        const params = args[1] && args[1].items ? args[1].items : [];
        const instance = yield* vm.instantiate("L" + String(self.className).replace(/\./g, "/") + ";");
        yield* vm.callMethod(instance, "<init>", params.length, params);
        return instance;
      })(),
    },
  });

  const emptyClassArray = () => ({ __array: true, items: [], descriptor: "[Ljava/lang/Class;" });

  define({
    name: "java.lang.Class",
    super: "java.lang.Object",
    methods: {
      "getName/0": (_vm, self) => self.name || "java.lang.Object",
      "getCanonicalName/0": (_vm, self) => self.name || "java.lang.Object",
      "getSimpleName/0": (_vm, self) => String(self.name || "Object").split(".").pop(),
      "getTypeName/0": (_vm, self) => self.name || "java.lang.Object",
      "toString/0": (_vm, self) => "class " + (self.name || "java.lang.Object"),
      "isInstance/1": (vm, self, args) => {
        const descriptor = self.name ? "L" + String(self.name).replace(/\./g, "/") + ";" : null;
        return descriptor && vm.isInstance(args[1], descriptor) ? 1 : 0;
      },
      "isAssignableFrom/1": () => 1,
      "getSuperclass/0": () => null,
      "getInterfaces/0": () => ({ __array: true, items: [], descriptor: "[Ljava/lang/Class;" }),
      "getEnumConstants/0": () => null,
      "isEnum/0": () => 0,
      "getClassLoader/0": () => null,
      "getPackage/0": () => ({ __fw: classes.get("java.lang.Package") }),
      "getDeclaredConstructor/1": (_vm, self) => ({ __fw: Constructor, className: self.name }),
      "getConstructor/1": (_vm, self) => ({ __fw: Constructor, className: self.name }),
      "getDeclaredConstructors/0": (_vm, self) => ({ __array: true, items: [{ __fw: Constructor, className: self.name }], descriptor: "[Ljava/lang/reflect/Constructor;" }),
      "getDeclaredClasses/0": () => emptyClassArray(),
      "getClasses/0": () => emptyClassArray(),
      "getDeclaredFields/0": () => ({ __array: true, items: [], descriptor: "[Ljava/lang/reflect/Field;" }),
      "getDeclaredMethods/0": () => ({ __array: true, items: [], descriptor: "[Ljava/lang/reflect/Method;" }),
      "getModifiers/0": () => 1,
      "getEnclosingClass/0": () => null,
      "getDeclaringClass/0": () => null,
    },
    staticMethods: {
      "forName/1": (vm, _self, args) => ({ __classObject: true, name: vm.stringValue(args[0]) }),
      "forName/2": (vm, _self, args) => ({ __classObject: true, name: vm.stringValue(args[0]) }),
      "forName/3": (vm, _self, args) => ({ __classObject: true, name: vm.stringValue(args[0]) }),
    },
  });

  define({
    name: "java.lang.Package",
    super: "java.lang.Object",
    methods: {
      "getName/0": () => "",
      "getImplementationVersion/0": () => null,
    },
  });

  define({
    name: "java.lang.String",
    super: "java.lang.Object",
    methods: {
      "length/0": (_vm, self) => self.length,
      "isEmpty/0": (_vm, self) => (self.length === 0 ? 1 : 0),
      "charAt/1": (vm, self, args) => {
        const index = toInt(args[1]);
        if (index < 0 || index >= self.length) vm.throwJava("java.lang.StringIndexOutOfBoundsException", "index " + index);
        return self.charCodeAt(index);
      },
      "substring/1": (_vm, self, args) => self.slice(toInt(args[1])),
      "substring/2": (_vm, self, args) => self.slice(toInt(args[1]), toInt(args[2])),
      "subSequence/2": (_vm, self, args) => self.slice(toInt(args[1]), toInt(args[2])),
      "indexOf/1": (_vm, self, args) => {
        const needle = vmString(args[1]);
        return self.indexOf(needle);
      },
      "indexOf/2": (_vm, self, args) => self.indexOf(vmString(args[1]), toInt(args[2])),
      "lastIndexOf/1": (_vm, self, args) => self.lastIndexOf(vmString(args[1])),
      "contains/1": (_vm, self, args) => (self.includes(vmString(args[1])) ? 1 : 0),
      "startsWith/1": (_vm, self, args) => (self.startsWith(vmString(args[1])) ? 1 : 0),
      "endsWith/1": (_vm, self, args) => (self.endsWith(vmString(args[1])) ? 1 : 0),
      "toUpperCase/0": (_vm, self) => self.toUpperCase(),
      "toLowerCase/0": (_vm, self) => self.toLowerCase(),
      "trim/0": (_vm, self) => self.trim(),
      "concat/1": (_vm, self, args) => self + vmString(args[1]),
      "replace/2": (_vm, self, args) => self.split(vmString(args[1])).join(vmString(args[2])),
      "equals/1": (_vm, self, args) => (self === args[1] ? 1 : 0),
      "equalsIgnoreCase/1": (_vm, self, args) => (self.toLowerCase() === vmString(args[1]).toLowerCase() ? 1 : 0),
      "hashCode/0": (vm, self) => vm.hashCode(self),
      "compareTo/1": (_vm, self, args) => {
        const other = vmString(args[1]);
        return self < other ? -1 : self > other ? 1 : 0;
      },
      "split/1": (_vm, self, args) => {
        const parts = self.split(vmString(args[1]));
        return { __array: true, descriptor: "[Ljava/lang/String;", items: parts };
      },
      "toCharArray/0": (_vm, self) => ({
        __array: true,
        descriptor: "[C",
        items: Array.from(self, (ch) => ch.charCodeAt(0)),
      }),
      "getBytes/0": (_vm, self) => ({
        __array: true,
        descriptor: "[B",
        items: Array.from(self, (ch) => ch.charCodeAt(0) & 0xff),
      }),
      "toString/0": (_vm, self) => self,
      "matches/1": (_vm, self, args) => (new RegExp("^(?:" + vmString(args[1]) + ")$").test(self) ? 1 : 0),
      "intern/0": (_vm, self) => self,
    },
    staticMethods: {
      "valueOf/1": (vm, _self, args) => vm.stringValue(args[0]),
      "format/1": (vm, _self, args) => vm.stringValue(args[0]),
      "join/2": (vm, _self, args) => {
        const separator = vm.stringValue(args[0]);
        const array = args[1];
        return (array && array.items ? array.items : []).map((item) => vm.stringValue(item)).join(separator);
      },
    },
  });

  function vmString(value) {
    if (typeof value === "string") return value;
    if (typeof value === "number") return String.fromCharCode(value);
    return String(value);
  }

  define({
    name: "java.lang.CharSequence",
    super: "java.lang.Object",
    methods: { "length/0": (_vm, self) => String(self).length, "toString/0": (_vm, self) => String(self) },
  });

  define({
    name: "java.lang.StringBuilder",
    super: "java.lang.Object",
    interfaces: ["java.lang.CharSequence", "java.lang.Appendable", "java.io.Serializable"],
    methods: {
      "<init>/0": (_vm, self) => { self.chars = []; },
      "<init>/1": (_vm, self) => { self.chars = []; },
      "append/1": (vm, self, args) => {
        if (!self.chars) self.chars = [];
        self.chars.push(vm.stringValue(args[1]));
        return self;
      },
      "append/2": (vm, self, args) => {
        if (!self.chars) self.chars = [];
        const value = vm.stringValue(args[1]);
        self.chars.push(value.slice(toInt(args[2])));
        return self;
      },
      "append/3": (vm, self, args) => {
        if (!self.chars) self.chars = [];
        self.chars.push(vm.stringValue(args[1]).slice(toInt(args[2]), toInt(args[3])));
        return self;
      },
      "toString/0": (_vm, self) => (self.chars || []).join(""),
      "length/0": (_vm, self) => (self.chars || []).join("").length,
      "reverse/0": (_vm, self) => {
        self.chars = [Array.from((self.chars || []).join("")).reverse().join("")];
        return self;
      },
      "setLength/1": (_vm, self, args) => {
        self.chars = [(self.chars || []).join("").slice(0, toInt(args[1]))];
      },
      "insert/2": (vm, self, args) => {
        const text = (self.chars || []).join("");
        const at = toInt(args[1]);
        self.chars = [text.slice(0, at) + vm.stringValue(args[2]) + text.slice(at)];
        return self;
      },
      "charAt/1": (_vm, self, args) => (self.chars || []).join("").charCodeAt(toInt(args[1])),
      "deleteCharAt/1": (_vm, self, args) => {
        const text = (self.chars || []).join("");
        const at = toInt(args[1]);
        self.chars = [text.slice(0, at) + text.slice(at + 1)];
        return self;
      },
      "delete/2": (_vm, self, args) => {
        const text = (self.chars || []).join("");
        self.chars = [text.slice(0, toInt(args[1])) + text.slice(toInt(args[2]))];
        return self;
      },
    },
  });

  define({
    name: "java.lang.StringBuffer",
    super: "java.lang.StringBuilder",
  });

  define({
    name: "java.lang.Integer",
    super: "java.lang.Number",
    staticFields: { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648, SIZE: 32 },
    staticMethods: {
      "parseInt/1": (vm, _self, args) => {
        const value = parseInt(vm.stringValue(args[0]), 10);
        if (Number.isNaN(value)) vm.throwJava("java.lang.NumberFormatException", vm.stringValue(args[0]));
        return value | 0;
      },
      "parseInt/2": (vm, _self, args) => {
        const value = parseInt(vm.stringValue(args[0]), toInt(args[1]));
        if (Number.isNaN(value)) vm.throwJava("java.lang.NumberFormatException", vm.stringValue(args[0]));
        return value | 0;
      },
      "valueOf/1": (_vm, _self, args) => toInt(args[0]),
      "toString/1": (_vm, _self, args) => String(toInt(args[0])),
      "toHexString/1": (_vm, _self, args) => (toInt(args[0]) >>> 0).toString(16),
      "toBinaryString/1": (_vm, _self, args) => (toInt(args[0]) >>> 0).toString(2),
      "max/2": (_vm, _self, args) => Math.max(toInt(args[0]), toInt(args[1])),
      "min/2": (_vm, _self, args) => Math.min(toInt(args[0]), toInt(args[1])),
      "compare/2": (_vm, _self, args) => {
        const a = toInt(args[0]);
        const b = toInt(args[1]);
        return a < b ? -1 : a > b ? 1 : 0;
      },
    },
    methods: {
      "intValue/0": (_vm, self) => toInt(self),
      "toString/0": (_vm, self) => String(toInt(self)),
    },
  });

  define({
    name: "java.lang.Long",
    super: "java.lang.Number",
    staticFields: { MAX_VALUE: wideFromLong(9223372036854775807n), MIN_VALUE: wideFromLong(-9223372036854775808n) },
    staticMethods: {
      "parseLong/1": (vm, _self, args) => {
        try {
          return wideFromLong(BigInt(vm.stringValue(args[0]).trim()));
        } catch {
          vm.throwJava("java.lang.NumberFormatException", vm.stringValue(args[0]));
        }
      },
      "valueOf/1": (_vm, _self, args) => (isWide(args[0]) ? args[0] : wideFromLong(BigInt(toInt(args[0])))),
      "toString/1": (_vm, _self, args) => String(toLong(args[0])),
    },
  });

  define({
    name: "java.lang.Float",
    super: "java.lang.Number",
    staticFields: { MAX_VALUE: 3.4028235e38, MIN_VALUE: 1.4e-45, NaN: NaN },
    staticMethods: {
      "parseFloat/1": (vm, _self, args) => {
        const value = parseFloat(vm.stringValue(args[0]));
        if (Number.isNaN(value)) vm.throwJava("java.lang.NumberFormatException", vm.stringValue(args[0]));
        return value;
      },
      "valueOf/1": (_vm, _self, args) => toDouble(args[0]),
      "toString/1": (_vm, _self, args) => String(toDouble(args[0])),
      "isNaN/1": (_vm, _self, args) => (Number.isNaN(toDouble(args[0])) ? 1 : 0),
    },
  });

  define({
    name: "java.lang.Double",
    super: "java.lang.Number",
    staticFields: { MAX_VALUE: Number.MAX_VALUE, MIN_VALUE: Number.MIN_VALUE, NaN: NaN, POSITIVE_INFINITY: Infinity },
    staticMethods: {
      "parseDouble/1": (vm, _self, args) => {
        const value = parseFloat(vm.stringValue(args[0]));
        if (Number.isNaN(value)) vm.throwJava("java.lang.NumberFormatException", vm.stringValue(args[0]));
        return value;
      },
      "valueOf/1": (_vm, _self, args) => toDouble(args[0]),
      "toString/1": (_vm, _self, args) => String(toDouble(args[0])),
      "isNaN/1": (_vm, _self, args) => (Number.isNaN(toDouble(args[0])) ? 1 : 0),
    },
  });

  define({
    name: "java.lang.Boolean",
    super: "java.lang.Object",
    staticFields: { TRUE: 1, FALSE: 0 },
    methods: {
      "booleanValue/0": (_vm, self) => (self.value ? 1 : 0),
    },
    staticMethods: {
      "parseBoolean/1": (_vm, _self, args) => (String(args[0]).toLowerCase() === "true" ? 1 : 0),
      "getBoolean/1": () => 0,
      "valueOf/1": (_vm, _self, args) => ({ __fw: classes.get("java.lang.Boolean"), value: !!args[0] }),
      "toString/1": (_vm, _self, args) => (args[0] ? "true" : "false"),
    },
  });

  define({
    name: "java.lang.Number",
    super: "java.lang.Object",
    methods: {
      "intValue/0": (_vm, self) => toInt(self.value),
      "longValue/0": (_vm, self) => wideFromLong(BigInt(Math.trunc(Number(self.value ?? 0)))),
      "floatValue/0": (_vm, self) => Number(self.value ?? 0),
      "doubleValue/0": (_vm, self) => Number(self.value ?? 0),
      "byteValue/0": (_vm, self) => Number(BigInt.asIntN(8, BigInt(Math.trunc(Number(self.value ?? 0))))),
      "shortValue/0": (_vm, self) => Number(BigInt.asIntN(16, BigInt(Math.trunc(Number(self.value ?? 0))))),
    },
  });

  define({
    name: "java.lang.Math",
    super: "java.lang.Object",
    staticFields: { PI: Math.PI, E: Math.E },
    staticMethods: {
      "abs/1": (_vm, _self, args) => (isWide(args[0]) ? wideFromLong(toLong(args[0]) < 0n ? -toLong(args[0]) : toLong(args[0])) : Math.abs(toInt(args[0]))),
      "max/2": (_vm, _self, args) => (isWide(args[0]) || isWide(args[1])
        ? wideFromLong(toLong(args[0]) > toLong(args[1]) ? toLong(args[0]) : toLong(args[1]))
        : Math.max(toDouble(args[0]), toDouble(args[1]))),
      "min/2": (_vm, _self, args) => (isWide(args[0]) || isWide(args[1])
        ? wideFromLong(toLong(args[0]) < toLong(args[1]) ? toLong(args[0]) : toLong(args[1]))
        : Math.min(toDouble(args[0]), toDouble(args[1]))),
      "sqrt/1": (_vm, _self, args) => Math.sqrt(toDouble(args[0])),
      "cbrt/1": (_vm, _self, args) => Math.cbrt(toDouble(args[0])),
      "pow/2": (_vm, _self, args) => Math.pow(toDouble(args[0]), toDouble(args[1])),
      "sin/1": (_vm, _self, args) => Math.sin(toDouble(args[0])),
      "cos/1": (_vm, _self, args) => Math.cos(toDouble(args[0])),
      "tan/1": (_vm, _self, args) => Math.tan(toDouble(args[0])),
      "asin/1": (_vm, _self, args) => Math.asin(toDouble(args[0])),
      "acos/1": (_vm, _self, args) => Math.acos(toDouble(args[0])),
      "atan/1": (_vm, _self, args) => Math.atan(toDouble(args[0])),
      "atan2/2": (_vm, _self, args) => Math.atan2(toDouble(args[0]), toDouble(args[1])),
      "log/1": (_vm, _self, args) => Math.log(toDouble(args[0])),
      "log10/1": (_vm, _self, args) => Math.log10(toDouble(args[0])),
      "exp/1": (_vm, _self, args) => Math.exp(toDouble(args[0])),
      "floor/1": (_vm, _self, args) => Math.floor(toDouble(args[0])),
      "ceil/1": (_vm, _self, args) => Math.ceil(toDouble(args[0])),
      "round/1": (_vm, _self, args) => Math.round(toDouble(args[0])) | 0,
      "random/0": () => Math.random(),
      "hypot/2": (_vm, _self, args) => Math.hypot(toDouble(args[0]), toDouble(args[1])),
      "toRadians/1": (_vm, _self, args) => (toDouble(args[0]) * Math.PI) / 180,
      "toDegrees/1": (_vm, _self, args) => (toDouble(args[0]) * 180) / Math.PI,
      "signum/1": (_vm, _self, args) => Math.sign(toDouble(args[0])),
    },
  });

  define({
    name: "java.lang.System",
    super: "java.lang.Object",
    staticFields: {
      out: {
        __fw: null,
        __methods: {
          "println/1": (vm, _self, args) => { log("info", "[stdout] " + vm.stringValue(args[0])); },
          "println/0": () => { log("info", "[stdout]"); },
          "print/1": (vm, _self, args) => { log("info", "[stdout] " + vm.stringValue(args[0])); },
          "printf/1": (vm, _self, args) => { log("info", "[stdout] " + vm.stringValue(args[0])); },
          "flush/0": () => undefined,
        },
      },
      err: {
        __fw: null,
        __methods: {
          "println/1": (vm, _self, args) => { log("error", "[stderr] " + vm.stringValue(args[0])); },
        },
      },
    },
    staticMethods: {
      "currentTimeMillis/0": () => Date.now(),
      "nanoTime/0": () => (typeof performance !== "undefined" && performance.now ? Math.round(performance.now() * 1e6) : Date.now() * 1e6),
      "arraycopy/5": (vm, _self, args) => {
        const source = args[0];
        const sourcePos = toInt(args[1]);
        const dest = args[2];
        const destPos = toInt(args[3]);
        const length = toInt(args[4]);
        if (!source || !dest || !source.items || !dest.items) {
          vm.throwJava("java.lang.NullPointerException", "arraycopy without arrays");
        }
        const slice = source.items.slice(sourcePos, sourcePos + length);
        for (let i = 0; i < slice.length; i++) dest.items[destPos + i] = slice[i];
      },
      "getProperty/1": (_vm, _self, args) => {
        const key = String(args[0]);
        if (key === "line.separator") return "\n";
        if (key === "file.separator") return "/";
        return "";
      },
      "lineSeparator/0": () => "\n",
      "exit/1": () => undefined,
      "gc/0": () => undefined,
      "identityHashCode/1": (vm, _self, args) => vm.hashCode(args[0]),
    },
  });

  /* --------------------------------------------------------------- android */

  const Log = {
    name: "android.util.Log",
    super: "java.lang.Object",
    staticFields: { VERBOSE: 2, DEBUG: 3, INFO: 4, WARN: 5, ERROR: 6 },
    staticMethods: {},
  };
  ["v", "d", "i", "w", "e", "wtf"].forEach((level) => {
    Log.staticMethods[level + "/2"] = (vm, _self, args) => {
      log(level === "e" || level === "wtf" ? "error" : level === "w" ? "warn" : "info",
        "[" + vm.stringValue(args[0]) + "] " + vm.stringValue(args[1]));
    };
    Log.staticMethods[level + "/3"] = (vm, _self, args) => {
      log(level === "e" || level === "wtf" ? "error" : level === "w" ? "warn" : "info",
        "[" + vm.stringValue(args[0]) + "] " + vm.stringValue(args[1]) + " · " + vm.stringValue(args[2]));
    };
  });
  define(Log);

  define({
    name: "android.os.Bundle",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.values = {}; },
      "putString/2": (vm, self, args) => { self.values[vm.stringValue(args[1])] = vm.stringValue(args[2]); },
      "getString/1": (vm, self, args) => {
        const value = self.values[vm.stringValue(args[1])];
        return value == null ? null : String(value);
      },
      "getString/2": (vm, self, args) => {
        const value = self.values[vm.stringValue(args[1])];
        return value == null ? args[2] : String(value);
      },
      "putInt/2": (_vm, self, args) => { self.values[String(args[1])] = toInt(args[2]); },
      "getInt/1": (_vm, self, args) => toInt(self.values[String(args[1])] || 0),
      "getInt/2": (_vm, self, args) => (self.values[String(args[1])] != null ? toInt(self.values[String(args[1])]) : toInt(args[2])),
      "putLong/2": (_vm, self, args) => { self.values[String(args[1])] = args[2]; },
      "getLong/1": (_vm, self, args) => (self.values[String(args[1])] != null ? self.values[String(args[1])] : wideFromLong(0n)),
      "putBoolean/2": (_vm, self, args) => { self.values[String(args[1])] = args[2] ? 1 : 0; },
      "getBoolean/1": (_vm, self, args) => (self.values[String(args[1])] ? 1 : 0),
      "getBoolean/2": (_vm, self, args) => (self.values[String(args[1])] != null ? (self.values[String(args[1])] ? 1 : 0) : (args[2] ? 1 : 0)),
      "putFloat/2": (_vm, self, args) => { self.values[String(args[1])] = toDouble(args[2]); },
      "getFloat/1": (_vm, self, args) => toDouble(self.values[String(args[1])] || 0),
      "putDouble/2": (_vm, self, args) => { self.values[String(args[1])] = toDouble(args[2]); },
      "getDouble/1": (_vm, self, args) => toDouble(self.values[String(args[1])] || 0),
      "putStringArrayList/2": (_vm, self, args) => { self.values[String(args[1])] = args[2]; },
      "getStringArrayList/1": (_vm, self, args) => self.values[String(args[1])] || null,
      "putSerializable/2": (_vm, self, args) => { self.values[String(args[1])] = args[2]; },
      "getSerializable/1": (_vm, self, args) => self.values[String(args[1])] || null,
      "putParcelable/2": (_vm, self, args) => { self.values[String(args[1])] = args[2]; },
      "getParcelable/1": (_vm, self, args) => self.values[String(args[1])] || null,
      "containsKey/1": (_vm, self, args) => (String(args[1]) in self.values ? 1 : 0),
      "keySet/0": (_vm, self) => ({
        __array: true,
        descriptor: "[Ljava/lang/String;",
        items: Object.keys(self.values || {}),
      }),
      "size/0": (_vm, self) => Object.keys(self.values || {}).length,
      "isEmpty/0": (_vm, self) => (Object.keys(self.values || {}).length ? 0 : 1),
      "remove/1": (_vm, self, args) => { delete self.values[String(args[1])]; },
    },
  });

  define({
    name: "android.content.Intent",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.extras = {}; },
      "<init>/2": (_vm, self) => { self.extras = {}; },
      "putExtra/2": (vm, self, args) => {
        self.extras[vm.stringValue(args[1])] = args[2];
        return self;
      },
      "getStringExtra/1": (vm, self, args) => {
        const value = self.extras[vm.stringValue(args[1])];
        return value == null ? null : vm.stringValue(value);
      },
      "getIntExtra/2": (_vm, self, args) => (self.extras[String(args[1])] != null ? toInt(self.extras[String(args[1])]) : toInt(args[2])),
      "getBooleanExtra/2": (_vm, self, args) => (self.extras[String(args[1])] != null ? toInt(self.extras[String(args[1])]) : toInt(args[2])),
      "getExtras/0": (_vm, self) => ({ __fw: classes.get("android.os.Bundle"), values: { ...self.extras } }),
      "hasExtra/1": (_vm, self, args) => (String(args[1]) in self.extras ? 1 : 0),
      "getAction/0": (_vm, self) => self.action || null,
      "setAction/1": (_vm, self, args) => { self.action = args[1]; return self; },
      "getData/0": () => null,
      "addFlags/1": (_vm, self) => self,
    },
  });

  define({
    name: "android.widget.Toast",
    super: "java.lang.Object",
    staticFields: { LENGTH_SHORT: 0, LENGTH_LONG: 1 },
    staticMethods: {
      "makeText/3": (vm, _self, args) => {
        const message = vm.stringValue(args[1]);
        return {
          __fw: classes.get("android.widget.Toast"),
          __methods: {
            "show/0": () => { toast(message); },
            "cancel/0": () => undefined,
            "setGravity/3": () => undefined,
          },
        };
      },
    },
  });

  /* ------------------------------------------------------------------ views */

  const View = define({
    name: "android.view.View",
    super: "java.lang.Object",
    staticFields: {
      VISIBLE: 0,
      INVISIBLE: 4,
      GONE: 8,
      NO_ID: -1,
      LAYOUT_DIRECTION_LTR: 0,
      MATCH_PARENT: -1,
      WRAP_CONTENT: -2,
    },
    methods: {
      "<init>/1": (_vm, self) => {
        viewElement(self);
        self.children = [];
      },
      "setBackgroundColor/1": (_vm, self, args) => { viewElement(self).style.background = cssColor(args[1]); },
      "setBackground/1": () => undefined,
      "setVisibility/1": (_vm, self, args) => {
        const visibility = toInt(args[1]);
        viewElement(self).style.display = visibility === 8 ? "none" : visibility === 4 ? "hidden" : "";
      },
      "getVisibility/0": (_vm, self) => (self.element && self.element.style.display === "none" ? 8 : 0),
      "setPadding/4": (_vm, self, args) => {
        const node = viewElement(self);
        node.style.padding = [args[2], args[1], args[4], args[3]].map((value) => toInt(value) + "px").join(" ");
      },
      "setPaddingRelative/4": (_vm, self, args) => {
        const node = viewElement(self);
        node.style.padding = [args[2], args[1], args[4], args[3]].map((value) => toInt(value) + "px").join(" ");
      },
      "setOnClickListener/1": (vm, self, args) => {
        self.clickListener = args[1];
        viewElement(self).style.cursor = "pointer";
        if (!self.clickBound) {
          self.clickBound = true;
          viewElement(self).addEventListener("click", () => {
            if (!self.clickListener) return;
            vm.post((function* () { yield* vm.callMethod(self.clickListener, "onClick", 1, [self]); })());
          });
        }
      },
      "setOnLongClickListener/1": (vm, self, args) => { self.longClickListener = args[1]; },
      "callOnClick/0": (vm, self) => {
        if (self.clickListener) {
          vm.post((function* () { yield* vm.callMethod(self.clickListener, "onClick", 1, [self]); })());
        }
        return 1;
      },
      "performClick/0": (vm, self) => {
        if (self.clickListener) {
          vm.post((function* () { yield* vm.callMethod(self.clickListener, "onClick", 1, [self]); })());
        }
        return 1;
      },
      "getWidth/0": (_vm, self) => (self.element && self.element.clientWidth) || 640,
      "getHeight/0": (_vm, self) => (self.element && self.element.clientHeight) || 960,
      "getMeasuredWidth/0": (_vm, self) => (self.element && self.element.clientWidth) || 640,
      "getMeasuredHeight/0": (_vm, self) => (self.element && self.element.clientHeight) || 960,
      "invalidate/0": (vm, self) => maybeDraw(vm, self),
      "postInvalidate/0": (vm, self) => maybeDraw(vm, self),
      "requestLayout/0": (vm, self) => maybeDraw(vm, self),
      "setTag/1": (_vm, self, args) => { self.tag = args[1]; },
      "getTag/0": (_vm, self) => self.tag || null,
      "setId/1": (_vm, self, args) => { self.viewId = toInt(args[1]); self.element.id = "apk-view-" + toInt(args[1]); },
      "getId/0": (_vm, self) => self.viewId || 0,
      "setLayoutParams/1": (_vm, self, args) => { self.layoutParams = args[1]; },
      "getLayoutParams/0": (_vm, self) => self.layoutParams || { width: -1, height: -2 },
      "getContext/0": () => framework.context,
      "setAlpha/1": (_vm, self, args) => { viewElement(self).style.opacity = String(toDouble(args[1])); },
      "setEnabled/1": (_vm, self, args) => { self.element.disabled = !args[1]; },
      "isEnabled/0": (_vm, self) => (self.element && self.element.disabled ? 0 : 1),
      "getParent/0": (_vm, self) => self.parent || null,
      "findViewById/1": (_vm, self, args) => findView(self, toInt(args[1])),
      "setOnTouchListener/1": (vm, self, args) => {
        self.touchListener = args[1];
        bindTouch(vm, self);
      },
      "setOnKeyListener/1": () => undefined,
      "bringToFront/0": () => undefined,
      "setKeepScreenOn/1": () => undefined,
      "animate/0": (_vm, self) => ({
        __fw: null,
        __methods: {
          "alpha/1": () => self.__animation,
          "setDuration/1": () => self.__animation,
          "start/0": () => undefined,
        },
      }),
    },
  });

  function bindTouch(vm, self) {
    if (self.touchBound) return;
    self.touchBound = true;
    const node = viewElement(self);
    const send = (event) => {
      if (!self.touchListener) return;
      const rect = node.getBoundingClientRect();
      const x = (event.clientX - rect.left) / Math.max(rect.width, 1);
      const y = (event.clientY - rect.top) / Math.max(rect.height, 1);
      const width = node.width || 640;
      const height = node.height || 960;
      const motion = {
        __fw: classes.get("android.view.MotionEvent"),
        x: x * width,
        y: y * height,
        action: 0,
      };
      vm.post((function* () { yield* vm.callMethod(self.touchListener, "onTouch", 2, [self, motion]); })());
    };
    node.addEventListener("pointerdown", (event) => { send(event); });
    node.addEventListener("pointermove", (event) => { if (event.buttons) send(event); });
    node.addEventListener("pointerup", (event) => { send(event); });
  }

  function findView(root, id) {
    if (!root) return null;
    if (root.viewId === id) return root;
    for (const child of root.children || []) {
      const found = findView(child, id);
      if (found) return found;
    }
    return null;
  }

  function maybeDraw(vm, self) {
    if (!self || !self.__cls) return;
    const dexClass = vm.findDexClass(self.__cls.name);
    if (!dexClass) return;
    const onDraw = dexClass.methods.get("onDraw(Landroid/graphics/Canvas;)V");
    if (!onDraw) return;
    const node = viewElement(self);
    let surface = node.querySelector("canvas.apk-draw");
    if (!surface) {
      surface = element("canvas", "apk-draw");
      surface.width = 640;
      surface.height = 960;
      node.appendChild(surface);
    }
    const canvas = {
      __fw: classes.get("android.graphics.Canvas"),
      element: surface,
      ctx: surface.getContext("2d"),
      saveDepth: 0,
    };
    const vmRef = vm;
    vm.post((function* () {
      yield* vmRef.callMethod(self, "onDraw", 1, [canvas]);
    })());
  }

  define({
    name: "android.view.ViewGroup",
    super: "android.view.View",
    methods: {
      "addView/1": (_vm, self, args) => {
        attach(self, args[1]);
        args[1].parent = self;
      },
      "addView/2": (_vm, self, args) => {
        attach(self, args[1]);
        args[1].parent = self;
      },
      "removeView/1": (_vm, self, args) => {
        const child = args[1];
        if (child && child.element && child.element.parentNode) child.element.parentNode.removeChild(child.element);
        self.children = (self.children || []).filter((item) => item !== child);
      },
      "removeAllViews/0": (_vm, self) => {
        for (const child of self.children || []) {
          if (child.element && child.element.parentNode) child.element.parentNode.removeChild(child.element);
        }
        self.children = [];
        viewElement(self).replaceChildren();
      },
      "removeViewAt/1": () => undefined,
      "getChildCount/0": (_vm, self) => (self.children || []).length,
      "getChildAt/1": (_vm, self, args) => (self.children || [])[toInt(args[1])] || null,
      "indexOfChild/1": (_vm, self, args) => (self.children || []).indexOf(args[1]),
      "bringChildToFront/1": () => undefined,
      "setClipChildren/1": () => undefined,
    },
  });

  define({
    name: "android.widget.LinearLayout",
    super: "android.view.ViewGroup",
    staticFields: { HORIZONTAL: 0, VERTICAL: 1 },
    methods: {
      "<init>/1": (_vm, self) => {
        viewElement(self).classList.add("apk-linear");
        self.children = [];
        self.orientation = 1;
      },
      "<init>/2": (_vm, self) => {
        viewElement(self).classList.add("apk-linear");
        self.children = [];
      },
      "setOrientation/1": (_vm, self, args) => {
        self.orientation = toInt(args[1]);
        self.element.style.flexDirection = self.orientation === 0 ? "row" : "column";
      },
      "getOrientation/0": (_vm, self) => self.orientation || 0,
      "setGravity/1": (_vm, self, args) => {
        const gravity = toInt(args[1]);
        if (gravity & 1) self.element.style.justifyContent = "center";
        if (gravity & 16) self.element.style.alignItems = "center";
      },
      "setWeightSum/1": () => undefined,
    },
  });

  define({
    name: "android.widget.FrameLayout",
    super: "android.view.ViewGroup",
    methods: {
      "<init>/1": (_vm, self) => { self.children = []; },
      "setForeground/1": () => undefined,
    },
  });

  define({
    name: "android.widget.RelativeLayout",
    super: "android.view.ViewGroup",
    methods: {
      "<init>/1": (_vm, self) => { self.children = []; },
    },
  });

  define({
    name: "android.widget.ScrollView",
    super: "android.widget.FrameLayout",
    methods: {
      "<init>/1": (_vm, self) => {
        self.children = [];
        self.element.classList.add("apk-scroll");
      },
      "setFillViewport/1": () => undefined,
      "scrollTo/2": () => undefined,
    },
  });

  const TextView = define({
    name: "android.widget.TextView",
    super: "android.view.View",
    methods: {
      "<init>/1": (_vm, self) => {
        viewElement(self).classList.add("apk-text");
        self.children = [];
      },
      "setText/1": (vm, self, args) => {
        const text = vm.stringValue(args[1]);
        self.text = text;
        viewElement(self).textContent = text;
      },
      "getText/0": (vm, self) => (self.text == null ? "" : self.text),
      "append/1": (vm, self, args) => {
        self.text = (self.text || "") + vm.stringValue(args[1]);
        viewElement(self).textContent = self.text;
      },
      "setTextSize/1": (_vm, self, args) => { viewElement(self).style.fontSize = toDouble(args[1]) + "px"; },
      "setTextSize/2": (_vm, self, args) => { viewElement(self).style.fontSize = toDouble(args[2]) + "px"; },
      "setTextColor/1": (_vm, self, args) => { viewElement(self).style.color = cssColor(args[1]); },
      "setTextColor/2": () => undefined,
      "setGravity/1": (_vm, self, args) => {
        const gravity = toInt(args[1]);
        self.element.style.textAlign = gravity & 1 ? "center" : gravity & 5 ? "right" : "left";
      },
      "setTypeface/1": (_vm, self, args) => {
        if (args[1] && args[1].bold) self.element.style.fontWeight = "700";
        if (args[1] && args[1].italic) self.element.style.fontStyle = "italic";
      },
      "setTypeface/2": (_vm, self, args) => {
        if (args[1] && args[1].bold) self.element.style.fontWeight = "700";
        if (args[2] && toInt(args[2]) & 1) self.element.style.fontWeight = "700";
      },
      "setSingleLine/0": () => undefined,
      "setSingleLine/1": () => undefined,
      "setMaxLines/1": () => undefined,
      "setLines/1": () => undefined,
      "setLineSpacing/2": () => undefined,
      "setHint/1": () => undefined,
      "setAllCaps/1": () => undefined,
      "setTextIsSelectable/1": () => undefined,
      "setTextAppearance/1": () => undefined,
      "measure/2": () => undefined,
    },
  });

  define({
    name: "android.widget.Button",
    super: "android.widget.TextView",
    methods: {
      "<init>/1": (_vm, self) => {
        viewElement(self, "button", "apk-button");
        self.children = [];
      },
    },
  });

  define({
    name: "android.widget.EditText",
    super: "android.widget.TextView",
    methods: {
      "<init>/1": (_vm, self) => {
        viewElement(self, "input", "apk-input");
        self.element.type = "text";
        self.children = [];
      },
      "getText/0": (_vm, self) => (self.element ? self.element.value : ""),
      "setText/1": (vm, self, args) => {
        const text = vm.stringValue(args[1]);
        if (self.element) self.element.value = text;
      },
      "setHint/1": (vm, self, args) => { self.element.placeholder = vm.stringValue(args[1]); },
      "getText/1": () => "",
    },
  });

  define({
    name: "android.widget.ImageView",
    super: "android.view.View",
    methods: {
      "<init>/1": (_vm, self) => {
        viewElement(self, "div", "apk-image");
        self.children = [];
      },
      "setImageResource/1": () => undefined,
      "setImageBitmap/1": (_vm, self, args) => {
        const bitmap = args[1];
        if (bitmap && bitmap.element) {
          self.element.replaceChildren(bitmap.element);
        }
      },
      "setImageDrawable/1": () => undefined,
      "setScaleType/1": () => undefined,
      "setAdjustViewBounds/1": () => undefined,
    },
  });

  define({
    name: "android.view.SurfaceView",
    super: "android.view.View",
    methods: {
      "<init>/1": (_vm, self) => {
        const node = element("canvas", "apk-surface");
        node.width = 640;
        node.height = 960;
        self.element = node;
        self.children = [];
        self.__holder = {
          __fw: classes.get("android.view.SurfaceHolder"),
          view: self,
          element: node,
          callbacks: [],
        };
      },
      "getHolder/0": (_vm, self) => self.__holder || null,
      "setZOrderOnTop/1": () => undefined,
    },
  });

  define({
    name: "android.view.SurfaceHolder",
    super: "java.lang.Object",
    methods: {
      "addCallback/1": (_vm, self, args) => { self.callbacks.push(args[1]); },
      "removeCallback/1": () => undefined,
      "lockCanvas/0": (_vm, self) => ({
        __fw: classes.get("android.graphics.Canvas"),
        element: self.element,
        ctx: self.element.getContext("2d"),
        surface: self,
      }),
      "lockCanvas/1": (_vm, self) => ({
        __fw: classes.get("android.graphics.Canvas"),
        element: self.element,
        ctx: self.element.getContext("2d"),
        surface: self,
      }),
      "unlockCanvasAndPost/1": () => undefined,
      "getSurfaceFrame/0": (_vm, self) => ({
        __fw: classes.get("android.graphics.Rect"),
        left: 0,
        top: 0,
        right: self.element.width,
        bottom: self.element.height,
      }),
      "isValid/0": () => 1,
    },
  });

  /* ----------------------------------------------------------------- canvas */

  define({
    name: "android.graphics.Color",
    super: "java.lang.Object",
    staticFields: {
      BLACK: -16777216, WHITE: -1, RED: -65536, GREEN: -16711936, BLUE: -16776961,
      YELLOW: -256, CYAN: -16711681, MAGENTA: -16711935, GRAY: -7829368,
      LTGRAY: -3355444, DKGRAY: -12303292, TRANSPARENT: 0,
    },
    staticMethods: {
      "rgb/3": (_vm, _self, args) => (((255 << 24) | (toInt(args[0]) << 16) | (toInt(args[1]) << 8) | toInt(args[2])) >>> 0) - 4294967296,
      "argb/4": (_vm, _self, args) => (((toInt(args[0]) << 24) | (toInt(args[1]) << 16) | (toInt(args[2]) << 8) | toInt(args[3])) | 0),
      "parseColor/1": (vm, _self, args) => {
        const value = vm.stringValue(args[0]);
        const match = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);
        if (!match) return -16777216;
        return parseInt(match[1].length === 6 ? "ff" + match[1] : match[1], 16) | 0;
      },
      "red/1": (_vm, _self, args) => (toInt(args[0]) >> 16) & 0xff,
      "green/1": (_vm, _self, args) => (toInt(args[0]) >> 8) & 0xff,
      "blue/1": (_vm, _self, args) => toInt(args[0]) & 0xff,
      "alpha/1": (_vm, _self, args) => (toInt(args[0]) >>> 24) & 0xff,
    },
  });

  define({
    name: "android.graphics.Paint",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => {
        self.color = -16777216;
        self.textSize = 16;
        self.strokeWidth = 1;
        self.antiAlias = true;
        self.style = "fill";
      },
      "setColor/1": (_vm, self, args) => { self.color = toInt(args[1]); },
      "getColor/0": (_vm, self) => self.color,
      "setTextSize/1": (_vm, self, args) => { self.textSize = toDouble(args[1]); },
      "getTextSize/0": (_vm, self) => self.textSize,
      "setStrokeWidth/1": (_vm, self, args) => { self.strokeWidth = toDouble(args[1]); },
      "setStyle/1": (_vm, self, args) => { self.style = toInt(args[1]) === 1 ? "stroke" : "fill"; },
      "setAntiAlias/1": (_vm, self, args) => { self.antiAlias = Boolean(args[1]); },
      "setDither/1": () => undefined,
      "setFilterBitmap/1": () => undefined,
      "setTypeface/1": (_vm, self, args) => { self.typeface = args[1]; },
      "setTextAlign/1": (_vm, self, args) => { self.textAlign = args[1]; },
      "setShadowLayer/4": () => undefined,
      "setFakeBoldText/1": (_vm, self, args) => { self.bold = Boolean(args[1]); },
    },
    staticFields: { Style: { FILL: 0, STROKE: 1, FILL_AND_STROKE: 2 }, Align: { LEFT: 0, CENTER: 1, RIGHT: 2 } },
  });

  function paintStyle(ctx, paint) {
    const color = paint && paint.color != null ? paint.color : -16777216;
    ctx.fillStyle = cssColor(color);
    ctx.strokeStyle = cssColor(color);
    ctx.lineWidth = paint && paint.strokeWidth ? paint.strokeWidth : 1;
    if (paint && paint.style === "stroke") {
      ctx.fillStyle = "rgba(0,0,0,0)";
    }
  }

  define({
    name: "android.graphics.Canvas",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => {
        if (!self.element) {
          self.element = element("canvas", "apk-surface");
          self.element.width = 640;
          self.element.height = 960;
        }
        self.ctx = self.element.getContext("2d");
      },
      "<init>/1": (_vm, self, args) => {
        const bitmap = args[1];
        if (bitmap && bitmap.element) {
          self.element = bitmap.element;
          self.ctx = self.element.getContext("2d");
        }
      },
      "drawColor/1": (_vm, self, args) => {
        const ctx = self.ctx;
        ctx.save();
        ctx.fillStyle = cssColor(args[1]);
        ctx.fillRect(0, 0, self.element.width, self.element.height);
        ctx.restore();
      },
      "drawARGB/4": (_vm, self, args) => {
        const value = ((toInt(args[1]) << 24) | (toInt(args[2]) << 16) | (toInt(args[3]) << 8) | toInt(args[4])) | 0;
        self.ctx.fillStyle = cssColor(value);
        self.ctx.fillRect(0, 0, self.element.width, self.element.height);
      },
      "drawRect/5": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[5]);
        const left = toDouble(args[1]);
        const top = toDouble(args[2]);
        const right = toDouble(args[3]);
        const bottom = toDouble(args[4]);
        if (args[5] && args[5].style === "stroke") ctx.strokeRect(left, top, right - left, bottom - top);
        else ctx.fillRect(left, top, right - left, bottom - top);
      },
      "drawRect/2": (_vm, self, args) => {
        const rect = args[1];
        if (!rect) return;
        const ctx = self.ctx;
        paintStyle(ctx, args[2]);
        ctx.fillRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
      },
      "drawCircle/4": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[4]);
        ctx.beginPath();
        ctx.arc(toDouble(args[1]), toDouble(args[2]), toDouble(args[3]), 0, Math.PI * 2);
        if (args[4] && args[4].style === "stroke") ctx.stroke();
        else ctx.fill();
      },
      "drawLine/5": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[5]);
        ctx.beginPath();
        ctx.moveTo(toDouble(args[1]), toDouble(args[2]));
        ctx.lineTo(toDouble(args[3]), toDouble(args[4]));
        ctx.stroke();
      },
      "drawPoint/3": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[3]);
        ctx.fillRect(toDouble(args[1]), toDouble(args[2]), 2, 2);
      },
      "drawText/4": (vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[4]);
        ctx.font = "700 " + (args[4] && args[4].textSize ? args[4].textSize : 16) + "px sans-serif";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(vm.stringValue(args[1]), toDouble(args[2]), toDouble(args[3]));
      },
      "drawText/5": (vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[5]);
        ctx.font = (args[5] && args[5].textSize ? args[5].textSize : 16) + "px sans-serif";
        ctx.fillText(vm.stringValue(args[1]), toDouble(args[2]), toDouble(args[3]));
      },
      "drawText/6": (vm, self, args) => {
        const text = vm.stringValue(args[1]).slice(toInt(args[2]), toInt(args[3]));
        const ctx = self.ctx;
        paintStyle(ctx, args[6]);
        ctx.font = (args[6] && args[6].textSize ? args[6].textSize : 16) + "px sans-serif";
        ctx.fillText(text, toDouble(args[4]), toDouble(args[5]));
      },
      "drawOval/5": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[5]);
        const left = toDouble(args[1]);
        const top = toDouble(args[2]);
        const right = toDouble(args[3]);
        const bottom = toDouble(args[4]);
        ctx.beginPath();
        ctx.ellipse((left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      },
      "drawRoundRect/5": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[5] || args[4]);
        const left = toDouble(args[1]);
        const top = toDouble(args[2]);
        const right = toDouble(args[3]);
        const bottom = toDouble(args[4]);
        ctx.fillRect(left, top, right - left, bottom - top);
      },
      "drawArc/6": (_vm, self, args) => {
        const ctx = self.ctx;
        paintStyle(ctx, args[6]);
        ctx.beginPath();
        ctx.arc(toDouble(args[1]), toDouble(args[2]), toDouble(args[3]), toDouble(args[4]), toDouble(args[5]));
        ctx.stroke();
      },
      "drawBitmap/3": (_vm, self, args) => {
        const bitmap = args[1];
        if (bitmap && bitmap.element) {
          self.ctx.drawImage(bitmap.element, toDouble(args[2]), toDouble(args[3]));
        }
      },
      "drawBitmap/4": (_vm, self, args) => {
        const bitmap = args[1];
        if (bitmap && bitmap.element) {
          self.ctx.drawImage(bitmap.element, toDouble(args[2]), toDouble(args[3]), args[4] || null);
        }
      },
      "drawBitmap/5": (_vm, self, args) => {
        const bitmap = args[1];
        if (bitmap && bitmap.element) {
          const src = args[2];
          const dst = args[3];
          if (src && dst) {
            self.ctx.drawImage(bitmap.element, src.left, src.top, src.right - src.left, src.bottom - src.top,
              dst.left, dst.top, dst.right - dst.left, dst.bottom - dst.top);
          }
        }
      },
      "save/0": (_vm, self) => {
        self.ctx.save();
        return 1;
      },
      "restore/0": (_vm, self) => { self.ctx.restore(); },
      "restoreToCount/1": (_vm, self) => { self.ctx.restore(); },
      "translate/2": (_vm, self, args) => { self.ctx.translate(toDouble(args[1]), toDouble(args[2])); },
      "scale/2": (_vm, self, args) => { self.ctx.scale(toDouble(args[1]), toDouble(args[2])); },
      "rotate/1": (_vm, self, args) => { self.ctx.rotate(toDouble(args[1])); },
      "rotate/3": (_vm, self, args) => {
        self.ctx.translate(toDouble(args[2]), toDouble(args[3]));
        self.ctx.rotate(toDouble(args[1]));
        self.ctx.translate(-toDouble(args[2]), -toDouble(args[3]));
      },
      "clipRect/4": () => undefined,
      "getWidth/0": (_vm, self) => self.element.width,
      "getHeight/0": (_vm, self) => self.element.height,
      "drawPath/2": () => undefined,
      "setDrawFilter/1": () => undefined,
    },
  });

  define({
    name: "android.graphics.Rect",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.left = 0; self.top = 0; self.right = 0; self.bottom = 0; },
      "<init>/4": (_vm, self, args) => {
        self.left = toInt(args[1]);
        self.top = toInt(args[2]);
        self.right = toInt(args[3]);
        self.bottom = toInt(args[4]);
      },
      "set/4": (_vm, self, args) => {
        self.left = toInt(args[1]);
        self.top = toInt(args[2]);
        self.right = toInt(args[3]);
        self.bottom = toInt(args[4]);
      },
      "width/0": (_vm, self) => toInt(self.right) - toInt(self.left),
      "height/0": (_vm, self) => toInt(self.bottom) - toInt(self.top),
      "centerX/0": (_vm, self) => ((toInt(self.left) + toInt(self.right)) / 2) | 0,
      "centerY/0": (_vm, self) => ((toInt(self.top) + toInt(self.bottom)) / 2) | 0,
      "contains/4": (_vm, self, args) => (
        toInt(args[2]) >= toInt(self.left) && toInt(args[2]) < toInt(self.right) &&
        toInt(args[3]) >= toInt(self.top) && toInt(args[3]) < toInt(self.bottom) ? 1 : 0
      ),
      "isEmpty/0": (_vm, self) => (self.left >= self.right || self.top >= self.bottom ? 1 : 0),
      "setEmpty/0": (_vm, self) => { self.left = 0; self.top = 0; self.right = 0; self.bottom = 0; },
      "offset/2": (_vm, self, args) => {
        self.left = toInt(self.left) + toInt(args[1]);
        self.right = toInt(self.right) + toInt(args[1]);
        self.top = toInt(self.top) + toInt(args[2]);
        self.bottom = toInt(self.bottom) + toInt(args[2]);
      },
    },
  });

  define({
    name: "android.graphics.Bitmap",
    super: "java.lang.Object",
    staticFields: { Config: { ARGB_8888: 1, RGB_565: 2, ALPHA_8: 3 } },
    staticMethods: {
      "createBitmap/2": (_vm, _self, args) => {
        const node = element("canvas", "apk-bitmap");
        node.width = Math.max(1, toInt(args[0]));
        node.height = Math.max(1, toInt(args[1]));
        return { __fw: classes.get("android.graphics.Bitmap"), element: node, ctx: node.getContext("2d") };
      },
      "createBitmap/3": (_vm, _self, args) => {
        const node = element("canvas", "apk-bitmap");
        node.width = Math.max(1, toInt(args[0]));
        node.height = Math.max(1, toInt(args[1]));
        return { __fw: classes.get("android.graphics.Bitmap"), element: node, ctx: node.getContext("2d") };
      },
      "createScaledBitmap/3": (_vm, _self, args) => args[0],
    },
    methods: {
      "getWidth/0": (_vm, self) => (self.element ? self.element.width : 0),
      "getHeight/0": (_vm, self) => (self.element ? self.element.height : 0),
      "getPixel/2": (_vm, self, args) => {
        const data = self.ctx.getImageData(toInt(args[1]), toInt(args[2]), 1, 1).data;
        return ((data[3] << 24) | (data[0] << 16) | (data[1] << 8) | data[2]) | 0;
      },
      "setPixel/3": (_vm, self, args) => {
        self.ctx.fillStyle = cssColor(args[3]);
        self.ctx.fillRect(toInt(args[1]), toInt(args[2]), 1, 1);
      },
      "recycle/0": () => undefined,
      "eraseColor/1": (_vm, self, args) => {
        self.ctx.fillStyle = cssColor(args[1]);
        self.ctx.fillRect(0, 0, self.element.width, self.element.height);
      },
    },
  });

  define({
    name: "android.graphics.Typeface",
    super: "java.lang.Object",
    staticFields: {
      DEFAULT: { bold: false, italic: false },
      DEFAULT_BOLD: { bold: true, italic: false },
      MONOSPACE: { bold: false, italic: false, mono: true },
      SERIF: { bold: false, italic: false },
      SANS_SERIF: { bold: false, italic: false },
    },
    staticMethods: {
      "create/2": (_vm, _self, args) => ({ bold: Boolean(toInt(args[0]) & 1), italic: Boolean(toInt(args[0]) & 2) }),
      "createFromAsset/2": () => ({ bold: false, italic: false }),
    },
  });

  define({
    name: "android.view.MotionEvent",
    super: "java.lang.Object",
    staticFields: { ACTION_DOWN: 0, ACTION_UP: 1, ACTION_MOVE: 2, ACTION_CANCEL: 3, ACTION_OUTSIDE: 4 },
    methods: {
      "getX/0": (_vm, self) => self.x || 0,
      "getY/0": (_vm, self) => self.y || 0,
      "getAction/0": (_vm, self) => self.action || 0,
      "getActionMasked/0": (_vm, self) => self.action || 0,
      "getPointerCount/0": () => 1,
      "getEventTime/0": () => Date.now(),
    },
  });

  define({
    name: "android.view.KeyEvent",
    super: "java.lang.Object",
    staticFields: { KEYCODE_BACK: 4, KEYCODE_HOME: 3, KEYCODE_ENTER: 66 },
    methods: {
      "getAction/0": (_vm, self) => self.action || 0,
      "getKeyCode/0": (_vm, self) => self.keyCode || 0,
    },
  });

  /* --------------------------------------------------------------- activity */

  const Context = define({
    name: "android.content.Context",
    super: "java.lang.Object",
    staticFields: {
      MODE_PRIVATE: 0,
      MODE_APPEND: 32768,
      MODE_WORLD_READABLE: 1,
      VIBRATOR_SERVICE: "vibrator",
      CLIPBOARD_SERVICE: "clipboard",
      LAYOUT_INFLATER_SERVICE: "layout_inflater",
      WINDOW_SERVICE: "window",
      CONNECTIVITY_SERVICE: "connectivity",
      ALARM_SERVICE: "alarm",
    },
    methods: {
      "getPackageName/0": () => packageName,
      "getString/1": (_vm, _self, args) => "#" + toInt(args[1]),
      "getString/2": (vm, _self, args) => vm.stringValue(args[1]),
      "getApplicationContext/0": () => framework.context,
      "getSharedPreferences/2": () => makePreferences(),
      "getResources/0": () => makeResources(),
      "getAssets/0": () => ({ __fw: null, __methods: { "open/1": (vm) => vm.throwJava(ANDROID_NOT_IMPL, "Asset streams are not available") } }),
      "getSystemService/1": (_vm, _self, args) => String(args[1]) === "layout_inflater" ? null : null,
      "startActivity/1": () => { dropped("Context.startActivity"); },
      "getMainLooper/0": () => ({ __fw: classes.get("android.os.Looper") }),
      "getPackageManager/0": () => null,
      "getContentResolver/0": () => null,
      "getClassLoader/0": () => null,
      "getCacheDir/0": () => null,
      "getFilesDir/0": () => null,
      "getExternalFilesDir/1": () => null,
      "getTheme/0": () => ({}),
      "setTheme/1": () => undefined,
      "getWindowManager/0": () => null,
    },
  });

  define({
    name: "android.content.ContextWrapper",
    super: "android.content.Context",
  });
  define({
    name: "android.view.ContextThemeWrapper",
    super: "android.content.ContextWrapper",
  });

  const Activity = define({
    name: "android.app.Activity",
    super: "android.view.ContextThemeWrapper",
    methods: {
      "<init>/0": () => undefined,
      "onCreate/1": () => undefined,
      "onStart/0": () => undefined,
      "onResume/0": () => undefined,
      "onPause/0": () => undefined,
      "onStop/0": () => undefined,
      "onDestroy/0": () => undefined,
      "onRestart/0": () => undefined,
      "onBackPressed/0": () => undefined,
      "onWindowFocusChanged/1": () => undefined,
      "setContentView/1": (vm, self, args) => {
        const content = args[1];
        if (typeof content === "number") {
          dropped("setContentView(R.layout." + toInt(content) + ") — compiled layouts are not inflated");
          return;
        }
        if (typeof content === "string") return;
        if (!content || !content.element) return;
        host.replaceChildren();
        mountInto(vm, host, content);
        self.contentView = content;
      },
      "getContentView/0": (_vm, self) => self.contentView || null,
      "findViewById/1": (_vm, self, args) => findView(self.contentView, toInt(args[1])),
      "runOnUiThread/1": (vm, _self, args) => {
        const runnable = args[1];
        vm.post((function* () { yield* vm.callMethod(runnable, "run", 0, []); })());
      },
      "finish/0": () => { framework.onFinish && framework.onFinish(); },
      "isFinishing/0": () => 0,
      "getWindow/0": () => makeWindow(),
      "setTitle/1": (vm, _self, args) => { framework.onTitle && framework.onTitle(vm.stringValue(args[1])); },
      "getTitle/0": () => framework.title || packageName,
      "setRequestedOrientation/1": () => undefined,
      "getIntent/0": () => ({ __fw: classes.get("android.content.Intent"), extras: {}, action: null }),
      "overridePendingTransition/2": () => undefined,
      "onSaveInstanceState/1": () => undefined,
      "onRestoreInstanceState/1": () => undefined,
      "onConfigurationChanged/1": () => undefined,
      "setResult/1": () => undefined,
      "getApplication/0": () => framework.context,
      "getSupportFragmentManager/0": () => ({ __fw: null, __methods: { "beginTransaction/0": () => null } }),
      "requestPermissions/2": () => undefined,
      "checkSelfPermission/1": () => 0,
    },
  });

  function makeWindow() {
    return {
      __fw: classes.get("android.view.Window"),
      __methods: {
        "setTitle/1": (vm, _self, args) => { framework.onTitle && framework.onTitle(vm.stringValue(args[0])); },
        "setBackgroundDrawable/1": () => undefined,
        "setStatusBarColor/1": () => undefined,
        "setNavigationBarColor/1": () => undefined,
        "setFlags/2": () => undefined,
        "addFlags/1": () => undefined,
        "requestFeature/1": () => undefined,
        "setSoftInputMode/1": () => undefined,
        "getDecorView/0": () => ({ __fw: classes.get("android.view.View"), element: host }),
      },
    };
  }

  define({
    name: "android.view.Window",
    super: "java.lang.Object",
    staticFields: { FEATURE_NO_TITLE: 1, FLAG_FULLSCREEN: 1024, FLAG_KEEP_SCREEN_ON: 128 },
  });

  /* ------------------------------------------------------------------- misc */

  function makePreferences() {
    return {
      __fw: classes.get("android.content.SharedPreferences"),
      __methods: {
        "getString/2": (vm, _self, args) => {
          try {
            const value = localStorage.getItem(storagePrefix + vm.stringValue(args[0]));
            return value == null ? args[1] : value;
          } catch {
            return args[1];
          }
        },
        "getInt/2": (vm, _self, args) => {
          try {
            const value = localStorage.getItem(storagePrefix + vm.stringValue(args[0]));
            return value == null ? toInt(args[1]) : parseInt(value, 10) | 0;
          } catch {
            return toInt(args[1]);
          }
        },
        "getBoolean/2": (vm, _self, args) => {
          try {
            const value = localStorage.getItem(storagePrefix + vm.stringValue(args[0]));
            return value == null ? toInt(args[1]) : value === "true" ? 1 : 0;
          } catch {
            return toInt(args[1]);
          }
        },
        "getFloat/2": () => toDouble(0),
        "getLong/2": () => wideFromLong(0n),
        "contains/1": (vm, _self, args) => {
          try {
            return localStorage.getItem(storagePrefix + vm.stringValue(args[0])) == null ? 0 : 1;
          } catch {
            return 0;
          }
        },
        "edit/0": () => {
          const writes = [];
          const editor = {
            __fw: classes.get("android.content.SharedPreferences$Editor"),
            __methods: {
              "putString/2": (vm, _self, args) => { writes.push([vm.stringValue(args[0]), vm.stringValue(args[1])]); return editor; },
              "putInt/2": (vm, _self, args) => { writes.push([vm.stringValue(args[0]), String(toInt(args[1]))]); return editor; },
              "putBoolean/2": (vm, _self, args) => { writes.push([vm.stringValue(args[0]), args[1] ? "true" : "false"]); return editor; },
              "putLong/2": (vm, _self, args) => { writes.push([vm.stringValue(args[0]), String(toLong(args[1]))]); return editor; },
              "putFloat/2": (vm, _self, args) => { writes.push([vm.stringValue(args[0]), String(toDouble(args[1]))]); return editor; },
              "remove/1": (vm, _self, args) => { writes.push([vm.stringValue(args[0]), null]); return editor; },
              "clear/0": () => { writes.push([null, null]); return editor; },
              "commit/0": () => { applyWrites(writes); return 1; },
              "apply/0": () => { applyWrites(writes); },
            },
          };
          return editor;
        },
      },
    };
  }

  function applyWrites(writes) {
    try {
      for (const [key, value] of writes) {
        if (key == null) continue;
        if (value == null) localStorage.removeItem(storagePrefix + key);
        else localStorage.setItem(storagePrefix + key, value);
      }
    } catch {
      log("warn", "SharedPreferences write failed");
    }
  }

  function makeResources() {
    return {
      __fw: classes.get("android.content.res.Resources"),
      __methods: {
        "getString/1": (_vm, _self, args) => "#" + toInt(args[0]),
        "getColor/1": () => -16777216,
        "getDimension/1": () => 16,
        "getDimensionPixelSize/1": () => 16,
        "getDisplayMetrics/0": () => ({
          __fw: classes.get("android.util.DisplayMetrics"),
          widthPixels: 640,
          heightPixels: 960,
          density: 2,
          scaledDensity: 2,
          densityDpi: 320,
        }),
        "getConfiguration/0": () => ({ __fw: null, orientation: 1 }),
        "getIdentifier/4": () => 0,
      },
    };
  }

  define({
    name: "android.content.SharedPreferences",
    super: "java.lang.Object",
  });
  define({
    name: "android.content.SharedPreferences$Editor",
    super: "java.lang.Object",
  });
  define({
    name: "android.content.res.Resources",
    super: "java.lang.Object",
  });
  define({
    name: "android.util.DisplayMetrics",
    super: "java.lang.Object",
  });

  define({
    name: "android.os.Handler",
    super: "java.lang.Object",
    methods: {
      "<init>/0": () => undefined,
      "<init>/1": () => undefined,
      "post/1": (vm, _self, args) => {
        const runnable = args[1];
        vm.post((function* () { yield* vm.callMethod(runnable, "run", 0, []); })());
        return 1;
      },
      "postDelayed/2": (vm, _self, args) => {
        const runnable = args[1];
        const delay = toInt(args[2]);
        vm.post((function* () {
          yield { ms: delay };
          yield* vm.callMethod(runnable, "run", 0, []);
        })());
        return 1;
      },
      "removeCallbacks/1": () => undefined,
      "removeCallbacksAndMessages/1": () => undefined,
      "sendEmptyMessage/1": () => 1,
      "sendEmptyMessageDelayed/2": () => 1,
      "sendMessage/1": () => 1,
      "sendMessageDelayed/2": () => 1,
      "obtainMessage/0": () => ({ __fw: classes.get("android.os.Message"), what: 0, obj: null }),
      "obtainMessage/1": (_vm, _self, args) => ({ __fw: classes.get("android.os.Message"), what: toInt(args[1]), obj: null }),
      "hasMessages/1": () => 0,
    },
  });

  define({
    name: "android.os.Looper",
    super: "java.lang.Object",
    staticMethods: {
      "getMainLooper/0": () => ({ __fw: classes.get("android.os.Looper") }),
      "myLooper/0": () => ({ __fw: classes.get("android.os.Looper") }),
      "prepare/0": () => undefined,
      "loop/0": function* () { yield { ms: 0 }; },
    },
    methods: {
      "getThread/0": () => mainThread,
      "isCurrentThread/0": () => 1,
      "getQueue/0": () => null,
      "quit/0": () => undefined,
      "quitSafely/0": () => undefined,
    },
  });

  define({
    name: "android.os.Message",
    super: "java.lang.Object",
    staticMethods: {
      "obtain/0": () => ({ __fw: classes.get("android.os.Message"), what: 0, obj: null }),
    },
    methods: {
      "sendToTarget/0": () => undefined,
    },
  });

  define({
    name: "android.os.SystemClock",
    super: "java.lang.Object",
    staticMethods: {
      "sleep/1": function* (_vm, _self, args) {
        yield { ms: toInt(args[0]) };
      },
      "uptimeMillis/0": () => (typeof performance !== "undefined" ? Math.round(performance.now()) : Date.now()),
      "elapsedRealtime/0": () => (typeof performance !== "undefined" ? Math.round(performance.now()) : Date.now()),
    },
  });

  define({
    name: "android.os.Build",
    super: "java.lang.Object",
    staticFields: {
      MANUFACTURER: "Abyss",
      MODEL: "APK runtime",
      BRAND: "Abyss",
      DEVICE: "browser",
    },
  });

  define({
    name: "android.os.Build$VERSION",
    super: "java.lang.Object",
    staticFields: { SDK_INT: 33, RELEASE: "13", CODENAME: "REL" },
  });

  define({
    name: "android.os.Environment",
    super: "java.lang.Object",
    staticMethods: {
      "getExternalStorageDirectory/0": () => null,
      "getDataDirectory/0": () => null,
    },
  });

  define({
    name: "android.os.Vibrator",
    super: "java.lang.Object",
    methods: {
      "vibrate/1": () => undefined,
      "cancel/0": () => undefined,
    },
  });

  /* ------------------------------------------------------------------ thread */

  /* One instance stands for the UI thread, so identity checks such as
     Looper.getMainLooper().getThread() == Thread.currentThread() hold. */
  const mainThread = { __fw: null, __name: "main", __started: true };

  const Thread = define({
    name: "java.lang.Thread",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.__target = null; },
      "<init>/1": (_vm, self, args) => { self.__target = args[1]; },
      "<init>/2": (_vm, self, args) => { self.__target = args[1]; self.__name = args[2]; },
      "start/0": function* (vm, self) {
        if (self.__started) return;
        self.__started = true;
        yield { ms: 0 };
        if (self.__target) {
          yield* vm.callMethod(self.__target, "run", 0, []);
        } else {
          yield* vm.callMethod(self, "run", 0, []);
        }
      },
      "run/0": function* (vm, self) {
        if (self.__target) yield* vm.callMethod(self.__target, "run", 0, []);
      },
      "join/0": function* () { yield { ms: 0 }; },
      "join/1": function* () { yield { ms: 0 }; },
      "interrupt/0": () => undefined,
      "isAlive/0": (_vm, self) => (self.__started ? 1 : 0),
      "setName/1": (_vm, self, args) => { self.__name = args[1]; },
      "getName/0": (_vm, self) => self.__name || "Thread",
      "setDaemon/1": () => undefined,
      "setPriority/1": () => undefined,
      "getId/0": () => 1,
    },
    staticMethods: {
      "sleep/1": function* (_vm, _self, args) {
        yield { ms: toInt(args[0]) };
      },
      "yield/0": function* () { yield { ms: 0 }; },
      "currentThread/0": () => mainThread,
      "interrupted/0": () => 0,
    },
  });

  mainThread.__fw = Thread;

  define({
    name: "java.lang.ThreadLocal",
    super: "java.lang.Object",
    methods: {
      "get/0": (vm, self) => (function* () {
        if (self.value === undefined) self.value = yield* vm.callMethod(self, "initialValue", 0, []);
        return self.value === undefined ? null : self.value;
      })(),
      "set/1": (_vm, self, args) => { self.value = args[1]; },
      "remove/0": (_vm, self) => { self.value = null; },
      "initialValue/0": () => null,
    },
    staticMethods: {
      "withInitial/1": (_vm, _self, args) => ({
        __fw: classes.get("java.lang.ThreadLocal"),
        supplier: args[0],
        __methods: {
          "get/0": (vm, self) => (function* () {
            if (self.value === undefined) {
              self.value = self.supplier ? yield* vm.callMethod(self.supplier, "get", 0, []) : null;
            }
            return self.value;
          })(),
        },
      }),
    },
  });

  define({ name: "java.lang.Runnable", super: "java.lang.Object" });
  define({ name: "java.lang.Comparable", super: "java.lang.Object" });

  /* -------------------------------------------------------------- java.security */

  define({ name: "java.security.PrivilegedAction", super: "java.lang.Object" });
  define({ name: "java.security.PrivilegedExceptionAction", super: "java.lang.Object" });

  define({
    name: "java.security.AccessController",
    super: "java.lang.Object",
    staticMethods: {
      "doPrivileged/1": (vm, _self, args) => (function* () {
        const action = args[0];
        if (!action) return null;
        return yield* vm.callMethod(action, "run", 0, []);
      })(),
    },
  });

  /* ------------------------------------------------------------------ java.io */

  define({ name: "java.io.Serializable", super: "java.lang.Object" });
  define({ name: "java.io.Closeable", super: "java.lang.Object" });
  define({ name: "java.io.Flushable", super: "java.lang.Object" });

  define({
    name: "java.io.ObjectStreamField",
    super: "java.lang.Object",
    methods: {
      "<init>/2": (vm, self, args) => { self.fieldName = vm.stringValue(args[1]); self.fieldType = args[2]; },
      "getName/0": (_vm, self) => self.fieldName || "",
      "getType/0": (_vm, self) => self.fieldType || ({ __classObject: true, name: "java.lang.Object" }),
      "getTypeString/0": (_vm, self) => (self.fieldType && self.fieldType.name) || "",
      "isPrimitive/0": () => 0,
      "toString/0": (_vm, self) => self.fieldName || "",
    },
  });

  define({
    name: "java.io.ObjectStreamClass",
    super: "java.lang.Object",
    methods: {
      "getName/0": (_vm, self) => self.className || "",
      "getSerialVersionUID/0": () => wideFromLong(0),
      "getFields/0": () => ({ __array: true, items: [], descriptor: "[Ljava/io/ObjectStreamField;" }),
    },
    staticMethods: {
      "lookup/1": (vm, _self, args) => ({ __fw: classes.get("java.io.ObjectStreamClass"), className: vm.classNameOf(args[0]) }),
      "lookupAny/1": (vm, _self, args) => ({ __fw: classes.get("java.io.ObjectStreamClass"), className: vm.classNameOf(args[0]) }),
    },
  });

  function fileParts(self) {
    const text = String(self.path == null ? "" : self.path);
    return { text, parts: text.split("/") };
  }

  define({
    name: "java.io.File",
    super: "java.lang.Object",
    interfaces: ["java.io.Serializable"],
    methods: {
      "<init>/1": (vm, self, args) => { self.path = vm.stringValue(args[1]); },
      "<init>/2": (vm, self, args) => { self.path = vm.stringValue(args[1]) + "/" + vm.stringValue(args[2]); },
      "getPath/0": (_vm, self) => fileParts(self).text,
      "getAbsolutePath/0": (_vm, self) => fileParts(self).text,
      "getCanonicalPath/0": (_vm, self) => fileParts(self).text,
      "getName/0": (_vm, self) => {
        const { text, parts } = fileParts(self);
        return parts[parts.length - 1] || text;
      },
      "getParent/0": (_vm, self) => {
        const { parts } = fileParts(self);
        return parts.length > 1 ? parts.slice(0, -1).join("/") : null;
      },
      "getParentFile/0": (vm, self) => {
        const { parts } = fileParts(self);
        return parts.length > 1 ? { __fw: classes.get("java.io.File"), path: parts.slice(0, -1).join("/") } : null;
      },
      "exists/0": () => 1,
      "isFile/0": () => 1,
      "isDirectory/0": () => 0,
      "canRead/0": () => 1,
      "canWrite/0": () => 1,
      "length/0": () => wideFromLong(0),
      "delete/0": () => 1,
      "mkdir/0": () => 1,
      "mkdirs/0": () => 1,
      "toString/0": (_vm, self) => fileParts(self).text,
    },
    staticMethods: {
      "createTempFile/2": (vm, _self, args) => ({ __fw: classes.get("java.io.File"), path: "/tmp/" + vm.stringValue(args[0]) }),
      "createTempFile/3": (vm, _self, args) => ({ __fw: classes.get("java.io.File"), path: "/tmp/" + vm.stringValue(args[0]) }),
    },
  });

  /* -------------------------------------------------------------- exceptions */

  const exceptions = [
    ["java.lang.Throwable", "java.lang.Object"],
    ["java.lang.Exception", "java.lang.Throwable"],
    ["java.lang.RuntimeException", "java.lang.Exception"],
    ["java.lang.Error", "java.lang.Throwable"],
    ["java.lang.NullPointerException", "java.lang.RuntimeException"],
    ["java.lang.ArithmeticException", "java.lang.RuntimeException"],
    ["java.lang.IllegalArgumentException", "java.lang.RuntimeException"],
    ["java.lang.NumberFormatException", "java.lang.IllegalArgumentException"],
    ["java.lang.IllegalStateException", "java.lang.RuntimeException"],
    ["java.lang.IndexOutOfBoundsException", "java.lang.RuntimeException"],
    ["java.lang.ArrayIndexOutOfBoundsException", "java.lang.IndexOutOfBoundsException"],
    ["java.lang.StringIndexOutOfBoundsException", "java.lang.IndexOutOfBoundsException"],
    ["java.lang.ClassCastException", "java.lang.RuntimeException"],
    ["java.lang.ClassNotFoundException", "java.lang.Exception"],
    ["java.lang.InterruptedException", "java.lang.Exception"],
    ["java.lang.UnsupportedOperationException", "java.lang.RuntimeException"],
    ["java.lang.NegativeArraySizeException", "java.lang.RuntimeException"],
    ["java.lang.OutOfMemoryError", "java.lang.Error"],
    ["java.lang.StackOverflowError", "java.lang.Error"],
    ["java.lang.NoClassDefFoundError", "java.lang.Error"],
    ["java.lang.NoSuchMethodError", "java.lang.Error"],
    ["java.io.IOException", "java.lang.Exception"],
    ["java.util.NoSuchElementException", "java.lang.RuntimeException"],
  ];
  for (const [name, superName] of exceptions) {
    define({
      name,
      super: superName,
      methods: {
        "<init>/0": (_vm, self) => { if (!self.message) self.message = ""; },
        "<init>/1": (vm, self, args) => { self.message = vm.stringValue(args[1]); },
        "getMessage/0": (_vm, self) => self.message || "",
        "getLocalizedMessage/0": (_vm, self) => self.message || "",
        "toString/0": (vm, self) => self.__javaName || vm.classNameOf(self),
        "printStackTrace/0": (vm, self) => { log("error", (self.__javaName || "Exception") + ": " + (self.message || "")); },
        "getStackTrace/0": () => ({ __array: true, descriptor: "[Ljava/lang/StackTraceElement;", items: [] }),
      },
    });
  }

  /* ------------------------------------------------------------- collections */

  define({
    name: "java.util.ArrayList",
    super: "java.lang.Object",
    interfaces: ["java.util.List", "java.util.Collection", "java.lang.Iterable", "java.io.Serializable", "java.lang.Cloneable"],
    methods: {
      "<init>/0": (_vm, self) => { self.items = []; },
      "<init>/1": (_vm, self) => { self.items = []; },
      "add/1": (_vm, self, args) => { self.items.push(args[1]); return 1; },
      "add/2": (_vm, self, args) => { self.items.splice(toInt(args[1]), 0, args[2]); },
      "addAll/1": (_vm, self, args) => {
        const other = args[1];
        if (other && other.items) self.items.push(...other.items);
        return 1;
      },
      "get/1": (vm, self, args) => {
        const index = toInt(args[1]);
        if (index < 0 || index >= self.items.length) {
          vm.throwJava("java.lang.ArrayIndexOutOfBoundsException", "Index " + index + " out of bounds for length " + self.items.length);
        }
        return self.items[index];
      },
      "set/2": (_vm, self, args) => {
        const previous = self.items[toInt(args[1])];
        self.items[toInt(args[1])] = args[2];
        return previous;
      },
      "size/0": (_vm, self) => self.items.length,
      "clear/0": (_vm, self) => { self.items = []; },
      "remove/1": (vm, self, args) => {
        const index = toInt(args[1]);
        if (typeof args[1] === "number" && index >= 0 && index < self.items.length) {
          return self.items.splice(index, 1)[0];
        }
        const at = self.items.indexOf(args[1]);
        if (at >= 0) {
          self.items.splice(at, 1);
          return 1;
        }
        return 0;
      },
      "contains/1": (_vm, self, args) => (self.items.includes(args[1]) ? 1 : 0),
      "indexOf/1": (_vm, self, args) => self.items.indexOf(args[1]),
      "isEmpty/0": (_vm, self) => (self.items.length ? 0 : 1),
      "iterator/0": (_vm, self) => makeIterator(self.items),
      "toArray/0": (_vm, self) => ({ __array: true, descriptor: "[Ljava/lang/Object;", items: self.items.slice() }),
      "sort/1": () => undefined,
      "toString/0": (vm, self) => "[" + self.items.map((item) => vm.stringValue(item)).join(", ") + "]",
    },
  });

  define({ name: "java.util.List", super: "java.lang.Object" });
  define({ name: "java.util.Collection", super: "java.lang.Object" });

  function makeIterator(items) {
    let index = 0;
    return {
      __fw: classes.get("java.util.Iterator"),
      __methods: {
        "hasNext/0": () => (index < items.length ? 1 : 0),
        "next/0": (vm) => {
          if (index >= items.length) vm.throwJava("java.util.NoSuchElementException", "iterator exhausted");
          return items[index++];
        },
        "remove/0": () => undefined,
      },
    };
  }

  define({ name: "java.util.Iterator", super: "java.lang.Object" });
  define({ name: "java.lang.Iterable", super: "java.lang.Object" });
  define({
    name: "java.util.ArrayDeque",
    super: "java.lang.Object",
    interfaces: ["java.util.Deque", "java.util.Collection", "java.lang.Iterable", "java.io.Serializable", "java.lang.Cloneable"],
    methods: {
      "<init>/0": (_vm, self) => { self.items = []; },
      "<init>/1": (_vm, self) => { self.items = []; },
      "add/1": (_vm, self, args) => { self.items.push(args[1]); return 1; },
      "offer/1": (_vm, self, args) => { self.items.push(args[1]); return 1; },
      "addLast/1": (_vm, self, args) => { self.items.push(args[1]); },
      "offerLast/1": (_vm, self, args) => { self.items.push(args[1]); return 1; },
      "push/1": (_vm, self, args) => { self.items.unshift(args[1]); },
      "addFirst/1": (_vm, self, args) => { self.items.unshift(args[1]); },
      "offerFirst/1": (_vm, self, args) => { self.items.unshift(args[1]); return 1; },
      "poll/0": (_vm, self) => (self.items.length ? self.items.shift() : null),
      "pollFirst/0": (_vm, self) => (self.items.length ? self.items.shift() : null),
      "pollLast/0": (_vm, self) => (self.items.length ? self.items.pop() : null),
      "pop/0": (vm, self) => {
        if (!self.items.length) vm.throwJava("java.util.NoSuchElementException", "deque is empty");
        return self.items.shift();
      },
      "peek/0": (_vm, self) => (self.items.length ? self.items[0] : null),
      "peekFirst/0": (_vm, self) => (self.items.length ? self.items[0] : null),
      "peekLast/0": (_vm, self) => (self.items.length ? self.items[self.items.length - 1] : null),
      "remove/0": (vm, self) => {
        if (!self.items.length) vm.throwJava("java.util.NoSuchElementException", "deque is empty");
        return self.items.shift();
      },
      "removeFirst/0": (vm, self) => {
        if (!self.items.length) vm.throwJava("java.util.NoSuchElementException", "deque is empty");
        return self.items.shift();
      },
      "removeLast/0": (vm, self) => {
        if (!self.items.length) vm.throwJava("java.util.NoSuchElementException", "deque is empty");
        return self.items.pop();
      },
      "size/0": (_vm, self) => self.items.length,
      "isEmpty/0": (_vm, self) => (self.items.length ? 0 : 1),
      "contains/1": (_vm, self, args) => (self.items.includes(args[1]) ? 1 : 0),
      "clear/0": (_vm, self) => { self.items = []; },
      "iterator/0": (_vm, self) => makeIterator(self.items),
      "toArray/0": (_vm, self) => ({ __array: true, items: self.items.slice(), descriptor: "[Ljava/lang/Object;" }),
    },
  });
  define({ name: "java.util.LinkedHashSet", super: "java.util.HashSet", methods: { "<init>/0": (_vm, self) => { self.items = []; } } });

  define({
    name: "java.util.HashMap",
    super: "java.lang.Object",
    interfaces: ["java.util.Map", "java.io.Serializable", "java.lang.Cloneable"],
    methods: {
      "<init>/0": (_vm, self) => { self.map = new Map(); },
      "<init>/1": (_vm, self) => { self.map = new Map(); },
      "put/2": (_vm, self, args) => {
        const key = typeof args[1] === "object" ? args[1] : String(args[1]);
        const previous = self.map.get(key);
        self.map.set(key, args[2]);
        return previous === undefined ? null : previous;
      },
      "get/1": (_vm, self, args) => {
        const key = typeof args[1] === "object" ? args[1] : String(args[1]);
        const value = self.map.get(key);
        return value === undefined ? null : value;
      },
      "containsKey/1": (_vm, self, args) => {
        const key = typeof args[1] === "object" ? args[1] : String(args[1]);
        return self.map.has(key) ? 1 : 0;
      },
      "remove/1": (_vm, self, args) => {
        const key = typeof args[1] === "object" ? args[1] : String(args[1]);
        const value = self.map.get(key);
        self.map.delete(key);
        return value === undefined ? null : value;
      },
      "size/0": (_vm, self) => self.map.size,
      "isEmpty/0": (_vm, self) => (self.map.size ? 0 : 1),
      "clear/0": (_vm, self) => { self.map.clear(); },
      /* Map views are collection objects, not raw arrays: callers chain
         .iterator(), .size() and .toArray() on them (SavedStateRegistry did). */
      "keySet/0": (_vm, self) => ({ __fw: classes.get("java.util.HashSet"), items: [...self.map.keys()] }),
      "values/0": (_vm, self) => ({ __fw: classes.get("java.util.ArrayList"), items: [...self.map.values()] }),
      "entrySet/0": (_vm, self) => ({
        __fw: classes.get("java.util.HashSet"),
        items: [...self.map.entries()].map(([key, value]) => ({
          __fw: null,
          __methods: { "getKey/0": () => key, "getValue/0": () => value },
        })),
      }),
    },
  });

  define({
    name: "java.util.HashSet",
    super: "java.lang.Object",
    interfaces: ["java.util.Set", "java.util.Collection", "java.lang.Iterable", "java.io.Serializable", "java.lang.Cloneable"],
    methods: {
      "<init>/0": (_vm, self) => { self.items = []; },
      "add/1": (_vm, self, args) => {
        if (!self.items.includes(args[1])) self.items.push(args[1]);
        return 1;
      },
      "contains/1": (_vm, self, args) => (self.items.includes(args[1]) ? 1 : 0),
      "size/0": (_vm, self) => self.items.length,
      "isEmpty/0": (_vm, self) => (self.items.length ? 0 : 1),
      "iterator/0": (_vm, self) => makeIterator(self.items || []),
      "toArray/0": (_vm, self) => ({ __array: true, items: (self.items || []).slice(), descriptor: "[Ljava/lang/Object;" }),
      "remove/1": (_vm, self, args) => {
        const at = self.items.indexOf(args[1]);
        if (at >= 0) self.items.splice(at, 1);
      },
      "iterator/0": (_vm, self) => makeIterator(self.items),
      "clear/0": (_vm, self) => { self.items = []; },
    },
  });

  define({ name: "java.util.Map", super: "java.lang.Object" });
  define({ name: "java.util.Set", super: "java.lang.Object" });

  define({
    name: "java.util.Arrays",
    super: "java.lang.Object",
    staticMethods: {
      "fill/2": (_vm, _self, args) => {
        const array = args[0];
        if (array && array.items) array.items.fill(args[1]);
      },
      "fill/3": (_vm, _self, args) => {
        const array = args[0];
        const from = toInt(args[1]);
        const to = toInt(args[2]);
        if (array && array.items) for (let i = from; i < to; i++) array.items[i] = args[1];
      },
      "sort/1": (_vm, _self, args) => {
        const array = args[0];
        if (array && array.items) array.items.sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
      },
      "toString/1": (vm, _self, args) => {
        const array = args[0];
        return array && array.items ? "[" + array.items.map((item) => vm.stringValue(item)).join(", ") + "]" : "null";
      },
      "copyOf/2": (_vm, _self, args) => {
        const array = args[0];
        const length = toInt(args[1]);
        const items = new Array(length).fill(0);
        if (array && array.items) for (let i = 0; i < Math.min(length, array.items.length); i++) items[i] = array.items[i];
        return { __array: true, descriptor: array ? array.descriptor : "[I", items };
      },
    },
  });

  define({
    name: "java.util.Random",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.seed = Math.random(); },
      "<init>/1": (_vm, self, args) => { self.seed = toInt(args[1]); },
      "nextInt/1": (_vm, self, args) => {
        const bound = Math.max(1, toInt(args[1]));
        return Math.floor(Math.random() * bound) | 0;
      },
      "nextInt/0": () => (Math.random() * 2147483647) | 0,
      "nextFloat/0": () => Math.random(),
      "nextDouble/0": () => Math.random(),
      "nextBoolean/0": () => (Math.random() < 0.5 ? 1 : 0),
      "nextLong/0": () => wideFromLong(BigInt(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER))),
      "setSeed/1": (_vm, self, args) => { self.seed = toInt(args[1]); },
    },
  });

  define({
    name: "java.util.Date",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.time = Date.now(); },
      "<init>/1": (_vm, self, args) => { self.time = Number(toLong(args[1])); },
      "getTime/0": (_vm, self) => wideFromLong(BigInt(self.time)),
      "toString/0": (_vm, self) => new Date(self.time).toString(),
    },
  });

  /* ---------------------------------------------------- jdk odds and ends */

  define({
    name: "java.util.concurrent.atomic.AtomicReference",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.value = null; },
      "<init>/1": (_vm, self, args) => { self.value = args[1]; },
      "get/0": (_vm, self) => self.value,
      "set/1": (_vm, self, args) => { self.value = args[1]; },
      "getAndSet/1": (_vm, self, args) => { const previous = self.value; self.value = args[1]; return previous; },
      "compareAndSet/2": (_vm, self, args) => {
        if (self.value === args[1]) { self.value = args[2]; return 1; }
        return 0;
      },
      "lazySet/1": (_vm, self, args) => { self.value = args[1]; },
    },
  });

  define({
    name: "java.util.concurrent.atomic.AtomicInteger",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.value = 0; },
      "<init>/1": (_vm, self, args) => { self.value = toInt(args[1]); },
      "get/0": (_vm, self) => self.value | 0,
      "set/1": (_vm, self, args) => { self.value = toInt(args[1]); },
      "getAndSet/1": (_vm, self, args) => { const previous = self.value; self.value = toInt(args[1]); return previous; },
      "incrementAndGet/0": (_vm, self) => (self.value = (self.value + 1) | 0),
      "getAndIncrement/0": (_vm, self) => { const previous = self.value; self.value = (self.value + 1) | 0; return previous; },
      "decrementAndGet/0": (_vm, self) => (self.value = (self.value - 1) | 0),
      "addAndGet/1": (_vm, self, args) => (self.value = (self.value + toInt(args[1])) | 0),
      "compareAndSet/2": (_vm, self, args) => {
        if (self.value === toInt(args[1])) { self.value = toInt(args[2]); return 1; }
        return 0;
      },
    },
  });

  define({
    name: "java.util.concurrent.atomic.AtomicBoolean",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.value = 0; },
      "<init>/1": (_vm, self, args) => { self.value = args[1] ? 1 : 0; },
      "get/0": (_vm, self) => self.value | 0,
      "set/1": (_vm, self, args) => { self.value = args[1] ? 1 : 0; },
      "getAndSet/1": (_vm, self, args) => { const previous = self.value; self.value = args[1] ? 1 : 0; return previous; },
      "compareAndSet/2": (_vm, self, args) => {
        if ((self.value ? 1 : 0) === (args[1] ? 1 : 0)) { self.value = args[2] ? 1 : 0; return 1; }
        return 0;
      },
    },
  });

  define({
    name: "java.util.concurrent.atomic.AtomicLong",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.value = 0n; },
      "<init>/1": (_vm, self, args) => { self.value = toLong(args[1]); },
      "get/0": (_vm, self) => wideFromLong(self.value),
      "set/1": (_vm, self, args) => { self.value = toLong(args[1]); },
      "incrementAndGet/0": (_vm, self) => wideFromLong((self.value = self.value + 1n)),
      "decrementAndGet/0": (_vm, self) => wideFromLong((self.value = self.value - 1n)),
      "getAndIncrement/0": (_vm, self) => wideFromLong(self.value++),
      "getAndDecrement/0": (_vm, self) => wideFromLong(self.value--),
      "addAndGet/1": (_vm, self, args) => wideFromLong((self.value = self.value + toLong(args[1]))),
      "getAndAdd/1": (_vm, self, args) => {
        const previous = self.value;
        self.value = previous + toLong(args[1]);
        return wideFromLong(previous);
      },
      "getAndSet/1": (_vm, self, args) => {
        const previous = self.value;
        self.value = toLong(args[1]);
        return wideFromLong(previous);
      },
      "compareAndSet/2": (_vm, self, args) => {
        if (self.value !== toLong(args[1])) return 0;
        self.value = toLong(args[2]);
        return 1;
      },
      "lazySet/1": (_vm, self, args) => { self.value = toLong(args[1]); },
      "intValue/0": (_vm, self) => Number(BigInt.asIntN(32, self.value)),
      "longValue/0": (_vm, self) => wideFromLong(self.value),
      "toString/0": (_vm, self) => self.value.toString(),
    },
  });

  /* Kotlin coroutines (and most modern libraries) flip state through field
     updaters rather than an AtomicReference, so their absence aborted every
     real app with NoClassDefFoundError before its first screen. The VM keeps
     instance fields in __fields keyed by "name:descriptor", so the updater
     resolves its field once from the declared name. */
  const updaterFieldName = (vm, value) => {
    if (typeof value === "string") return value;
    try {
      const text = vm && typeof vm.stringValue === "function" ? vm.stringValue(value) : null;
      if (typeof text === "string") return text;
    } catch {}
    return String(value == null ? "" : value);
  };
  const updaterFieldKey = (instance, name) => {
    if (!instance || !instance.__fields) return null;
    if (instance.__fields.has(name)) return name;
    for (const key of instance.__fields.keys())
      if (key === name || key.startsWith(name + ":")) return key;
    return null;
  };
  const readUpdaterField = (instance, name) => {
    const key = updaterFieldKey(instance, name);
    if (key) return instance.__fields.get(key);
    return Object.prototype.hasOwnProperty.call(instance || {}, name) ? instance[name] : null;
  };
  const writeUpdaterField = (instance, name, value) => {
    const key = updaterFieldKey(instance, name);
    if (key) instance.__fields.set(key, value);
    else if (instance) instance[name] = value;
  };

  define({
    name: "java.util.concurrent.atomic.AtomicReferenceFieldUpdater",
    super: "java.lang.Object",
    staticMethods: {
      "newUpdater/3": (vm, _self, args) => ({ field: updaterFieldName(vm, args[2]) }),
    },
    methods: {
      "get/1": (_vm, self, args) => readUpdaterField(args[1], self.field),
      "set/2": (_vm, self, args) => writeUpdaterField(args[1], self.field, args[2]),
      "lazySet/2": (_vm, self, args) => writeUpdaterField(args[1], self.field, args[2]),
      "getAndSet/2": (_vm, self, args) => {
        const previous = readUpdaterField(args[1], self.field);
        writeUpdaterField(args[1], self.field, args[2]);
        return previous;
      },
      "compareAndSet/3": (_vm, self, args) => {
        if (readUpdaterField(args[1], self.field) !== args[2]) return 0;
        writeUpdaterField(args[1], self.field, args[3]);
        return 1;
      },
      "weakCompareAndSet/3": (_vm, self, args) => {
        if (readUpdaterField(args[1], self.field) !== args[2]) return 0;
        writeUpdaterField(args[1], self.field, args[3]);
        return 1;
      },
    },
  });

  define({
    name: "java.util.concurrent.atomic.AtomicIntegerFieldUpdater",
    super: "java.lang.Object",
    staticMethods: {
      "newUpdater/3": (vm, _self, args) => ({ field: updaterFieldName(vm, args[2]) }),
    },
    methods: {
      "get/1": (_vm, self, args) => toInt(readUpdaterField(args[1], self.field)),
      "set/2": (_vm, self, args) => writeUpdaterField(args[1], self.field, toInt(args[2])),
      "getAndSet/2": (_vm, self, args) => {
        const previous = toInt(readUpdaterField(args[1], self.field));
        writeUpdaterField(args[1], self.field, toInt(args[2]));
        return previous;
      },
      "compareAndSet/3": (_vm, self, args) => {
        if (toInt(readUpdaterField(args[1], self.field)) !== toInt(args[2])) return 0;
        writeUpdaterField(args[1], self.field, toInt(args[3]));
        return 1;
      },
      "incrementAndGet/1": (_vm, self, args) => {
        const next = (toInt(readUpdaterField(args[1], self.field)) + 1) | 0;
        writeUpdaterField(args[1], self.field, next);
        return next;
      },
    },
  });

  define({
    name: "java.util.concurrent.atomic.AtomicLongFieldUpdater",
    super: "java.lang.Object",
    staticMethods: {
      "newUpdater/3": (vm, _self, args) => ({ field: updaterFieldName(vm, args[2]) }),
    },
    methods: {
      "get/1": (_vm, self, args) => wideFromLong(toLong(readUpdaterField(args[1], self.field))),
      "set/2": (_vm, self, args) => writeUpdaterField(args[1], self.field, toLong(args[2])),
      "getAndSet/2": (_vm, self, args) => {
        const previous = toLong(readUpdaterField(args[1], self.field));
        writeUpdaterField(args[1], self.field, toLong(args[2]));
        return wideFromLong(previous);
      },
      "compareAndSet/3": (_vm, self, args) => {
        if (toLong(readUpdaterField(args[1], self.field)) !== toLong(args[2])) return 0;
        writeUpdaterField(args[1], self.field, toLong(args[3]));
        return 1;
      },
    },
  });

  define({
    name: "java.util.concurrent.CountDownLatch",
    super: "java.lang.Object",
    methods: {
      "<init>/1": (_vm, self, args) => { self.count = toInt(args[1]); },
      "countDown/0": (_vm, self) => { self.count = Math.max(0, self.count - 1); },
      "getCount/0": (_vm, self) => self.count,
      "await/0": function* () { yield { ms: 0 }; },
      "await/2": function* () { yield { ms: 0 }; },
    },
  });

  /* ----------------------------------------------------------- executors
   * AndroidX schedules lifecycle and result callbacks through Executors even
   * on the UI thread, so a package fails immediately without these classes.
   * The interpreter is single-threaded: a task runs in its own turn of the
   * existing task pump, which keeps ordering deterministic. */

  const Future = define({
    name: "java.util.concurrent.Future",
    super: "java.lang.Object",
    methods: {
      "get/0": (_vm, self) => self.value,
      "get/2": (_vm, self) => self.value,
      "isDone/0": () => 1,
      "isCancelled/0": (_vm, self) => (self.cancelled ? 1 : 0),
      "cancel/1": (_vm, self) => { self.cancelled = true; return 0; },
    },
  });

  function makeFuture(value) {
    return { __fw: Future, value, cancelled: false };
  }

  function implementsCallable(task) {
    let cls = task && task.__cls;
    let guard = 0;
    while (cls && guard++ < 32) {
      const interfaces = cls.interfaceDescriptors || [];
      if (interfaces.some((name) => /Callable;$/.test(String(name)))) return true;
      cls = cls.superName && cls.file ? cls.file.loadClass(cls.superName) : null;
    }
    return false;
  }

  function runTask(vm, task) {
    return (function* () {
      if (!task) return undefined;
      /* submit() accepts a Callable as well as a Runnable. */
      return yield* vm.callMethod(task, implementsCallable(task) ? "call" : "run", 0, []);
    })();
  }

  define({
    name: "java.util.concurrent.Executor",
    super: "java.lang.Object",
    methods: {
      "execute/1": (vm, _self, args) => runTask(vm, args[1], _self),
    },
  });

  const ExecutorService = define({
    name: "java.util.concurrent.ExecutorService",
    super: "java.util.concurrent.Executor",
    methods: {
      "submit/1": (vm, _self, args) => (function* () {
        const value = yield* runTask(vm, args[1], _self);
        return makeFuture(value);
      })(),
      "shutdown/0": () => undefined,
      "shutdownNow/0": () => ({ __array: true, items: [], descriptor: "[Ljava/lang/Runnable;" }),
      "isShutdown/0": () => 1,
      "isTerminated/0": () => 1,
      "awaitTermination/2": () => 1,
      "invokeAll/1": (vm, _self, args) => {
        const tasks = args[1] && args[1].items ? args[1].items : [];
        return { __fw: classes.get("java.util.ArrayList"), items: tasks.map(() => makeFuture(undefined)) };
      },
    },
  });

  define({
    name: "java.util.concurrent.ScheduledExecutorService",
    super: "java.util.concurrent.ExecutorService",
    methods: {
      "schedule/2": (vm, _self, args) => (function* () {
        const value = yield* runTask(vm, args[1], _self);
        return makeFuture(value);
      })(),
      "schedule/3": (vm, _self, args) => (function* () {
        const value = yield* runTask(vm, args[1], _self);
        return makeFuture(value);
      })(),
      "scheduleAtFixedRate/4": (vm, _self, args) => (function* () {
        yield* runTask(vm, args[1], _self);
        return makeFuture(undefined);
      })(),
      "scheduleWithFixedDelay/4": (vm, _self, args) => (function* () {
        yield* runTask(vm, args[1], _self);
        return makeFuture(undefined);
      })(),
    },
  });

  define({
    name: "java.util.concurrent.Callable",
    super: "java.lang.Object",
  });

  const TimeUnit = define({
    name: "java.util.concurrent.TimeUnit",
    super: "java.lang.Object",
    staticFields: {},
    methods: {
      "toMillis/1": (_vm, self, args) => Math.round(Number(args[1]) * self.ms),
      "toSeconds/1": (_vm, self, args) => Math.floor((Number(args[1]) * self.ms) / 1000),
      "toNanos/1": (_vm, self, args) => Math.round(Number(args[1]) * self.ms * 1e6),
      "convert/2": (_vm, self, args) => Math.floor((Number(args[1]) * self.ms) / self.ms),
      "sleep/1": function* (_vm, self, args) { yield { ms: Math.max(0, Number(args[1]) * self.ms) }; },
    },
  });
  const timeUnits = [
    ["NANOSECONDS", 1e-6], ["MICROSECONDS", 1e-3], ["MILLISECONDS", 1],
    ["SECONDS", 1000], ["MINUTES", 60000], ["HOURS", 3600000], ["DAYS", 86400000],
  ];
  for (const [name, ms] of timeUnits) {
    TimeUnit.staticFields[name] = { __fw: TimeUnit, ms, name };
  }

  define({
    name: "java.util.concurrent.ThreadFactory",
    super: "java.lang.Object",
    methods: {
      "newThread/1": (_vm, self, args) => {
        const desc = classes.get("java.lang.Thread");
        return { __fw: desc || { name: "java.lang.Thread" }, __target: args[1], __name: self.name };
      },
    },
  });

  define({
    name: "java.util.concurrent.Executors",
    super: "java.lang.Object",
    staticMethods: {
      "newFixedThreadPool/1": () => ({ __fw: ExecutorService }),
      "newFixedThreadPool/2": () => ({ __fw: ExecutorService }),
      "newSingleThreadExecutor/0": () => ({ __fw: ExecutorService }),
      "newSingleThreadExecutor/1": () => ({ __fw: ExecutorService }),
      "newCachedThreadPool/0": () => ({ __fw: ExecutorService }),
      "newCachedThreadPool/1": () => ({ __fw: ExecutorService }),
      "newSingleThreadScheduledExecutor/0": () => ({ __fw: classes.get("java.util.concurrent.ScheduledExecutorService") }),
      "newSingleThreadScheduledExecutor/1": () => ({ __fw: classes.get("java.util.concurrent.ScheduledExecutorService") }),
      "newScheduledThreadPool/1": () => ({ __fw: classes.get("java.util.concurrent.ScheduledExecutorService") }),
      "newScheduledThreadPool/2": () => ({ __fw: classes.get("java.util.concurrent.ScheduledExecutorService") }),
      "unconfigurableExecutorService/1": (_vm, _self, args) => args[0],
      "defaultThreadFactory/0": () => ({ __fw: classes.get("java.util.concurrent.ThreadFactory"), name: "abyss-worker" }),
      "privilegedThreadFactory/0": () => ({ __fw: classes.get("java.util.concurrent.ThreadFactory"), name: "abyss-worker" }),
    },
  });

  define({
    name: "java.lang.Character",
    super: "java.lang.Object",
    staticMethods: {
      "isDigit/1": (_vm, _self, args) => (/[0-9]/.test(String.fromCharCode(toInt(args[0]))) ? 1 : 0),
      "isLetter/1": (_vm, _self, args) => (/[a-zA-Z]/.test(String.fromCharCode(toInt(args[0]))) ? 1 : 0),
      "isWhitespace/1": (_vm, _self, args) => (/\s/.test(String.fromCharCode(toInt(args[0]))) ? 1 : 0),
      "toUpperCase/1": (_vm, _self, args) => String.fromCharCode(toInt(args[0])).toUpperCase().charCodeAt(0),
      "toLowerCase/1": (_vm, _self, args) => String.fromCharCode(toInt(args[0])).toLowerCase().charCodeAt(0),
      "toString/1": (_vm, _self, args) => String.fromCharCode(toInt(args[0])),
      "digit/2": (_vm, _self, args) => parseInt(String.fromCharCode(toInt(args[0])), toInt(args[1])) || 0,
    },
  });

  define({
    name: "java.util.Objects",
    super: "java.lang.Object",
    staticMethods: {
      "requireNonNull/1": (vm, _self, args) => {
        if (args[0] == null) vm.throwJava("java.lang.NullPointerException", "required value was null");
        return args[0];
      },
      "requireNonNull/2": (vm, _self, args) => {
        if (args[0] == null) vm.throwJava("java.lang.NullPointerException", vm.stringValue(args[1]));
        return args[0];
      },
      "equals/2": (_vm, _self, args) => (args[0] === args[1] ? 1 : 0),
      "hashCode/1": (vm, _self, args) => vm.hashCode(args[0]),
      "toString/1": (vm, _self, args) => vm.stringValue(args[0]),
      "isNull/1": (_vm, _self, args) => (args[0] == null ? 1 : 0),
      "nonNull/1": (_vm, _self, args) => (args[0] == null ? 0 : 1),
    },
  });

  define({
    name: "java.util.Collections",
    super: "java.lang.Object",
    staticMethods: {
      "emptyList/0": () => ({ __fw: classes.get("java.util.ArrayList"), items: [] }),
      "emptyMap/0": () => ({ __fw: classes.get("java.util.HashMap"), map: new Map() }),
      "emptySet/0": () => ({ __fw: classes.get("java.util.HashSet"), items: [] }),
      "singletonList/1": (_vm, _self, args) => ({ __fw: classes.get("java.util.ArrayList"), items: [args[0]] }),
      "unmodifiableList/1": (_vm, _self, args) => args[0],
      "unmodifiableMap/1": (_vm, _self, args) => args[0],
      "reverse/1": (_vm, _self, args) => { if (args[0] && args[0].items) args[0].items.reverse(); },
      "sort/1": (_vm, _self, args) => {
        if (args[0] && args[0].items) args[0].items.sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
      },
      "shuffle/1": (_vm, _self, args) => {
        if (args[0] && args[0].items) args[0].items.sort(() => Math.random() - 0.5);
      },
    },
  });

  define({
    name: "java.util.LinkedList",
    super: "java.util.ArrayList",
    methods: { "<init>/0": (_vm, self) => { self.items = []; } },
  });
  define({ name: "java.util.List", super: "java.lang.Object" });
  define({
    name: "java.util.LinkedHashMap",
    super: "java.util.HashMap",
    methods: { "<init>/0": (_vm, self) => { self.map = new Map(); } },
  });

  define({
    name: "java.util.Locale",
    super: "java.lang.Object",
    staticFields: {
      US: { code: "en-US" },
      UK: { code: "en-GB" },
      ENGLISH: { code: "en" },
      ROOT: { code: "" },
      GERMAN: { code: "de" },
      FRENCH: { code: "fr" },
    },
    staticMethods: {
      "getDefault/0": () => ({ code: "en-US" }),
      "getDefault/1": () => ({ code: "en-US" }),
    },
    methods: {
      "getLanguage/0": (_vm, self) => (self.code || "en").split("-")[0],
      "getCountry/0": (_vm, self) => (self.code || "en-US").split("-")[1] || "",
      "toString/0": (_vm, self) => self.code || "en-US",
    },
  });

  define({
    name: "java.lang.Enum",
    super: "java.lang.Object",
    methods: {
      "<init>/2": (_vm, self, args) => {
        self.enumName = args[1] == null ? null : String(args[1]);
        self.ordinal = toInt(args[2]);
      },
      "<init>/1": (_vm, self, args) => {
        self.enumName = args[1] == null ? null : String(args[1]);
        self.ordinal = 0;
      },
      "name/0": (vm, self) => self.enumName || enumField(self, "name") || vm.classNameOf(self).split(".").pop(),
      "ordinal/0": (_vm, self) => toInt(enumField(self, "ordinal")),
      "compareTo/1": (_vm, self, args) => {
        const other = args[1];
        const mine = toInt(enumField(self, "ordinal"));
        const theirs = other && other.__cls ? toInt(enumField(other, "ordinal")) : toInt(other && other.ordinal);
        return mine - theirs;
      },
      "toString/0": (vm, self) => self.enumName || enumField(self, "name") || vm.classNameOf(self).split(".").pop(),
      "equals/1": (_vm, self, args) => (self === args[1] ? 1 : 0),
      "hashCode/0": (_vm, self) => (self.__hash || (self.__hash = (Math.random() * 0x7fffffff) | 0)),
    },
  });

  function enumField(self, name) {
    if (!self) return undefined;
    if (self[name] != null) return self[name];
    if (self.__fields) {
      for (const [key, value] of self.__fields) if (key.split(":")[0] === name) return value;
    }
    return undefined;
  }

  define({
    name: "kotlin.jvm.internal.Intrinsics",
    super: "java.lang.Object",
    staticMethods: {
      "checkNotNullParameter/2": (vm, _self, args) => {
        if (args[0] == null) vm.throwJava("java.lang.NullPointerException", vm.stringValue(args[1]));
      },
      "checkNotNullExpressionValue/2": () => undefined,
      "checkParameterIsNotNull/2": () => undefined,
      "areEqual/2": (_vm, _self, args) => (args[0] === args[1] ? 1 : 0),
      "stringPlus/2": (vm, _self, args) => vm.stringValue(args[0]) + vm.stringValue(args[1]),
      "checkNotNull/1": (vm, _self, args) => {
        if (args[0] == null) vm.throwJava("java.lang.NullPointerException", "null");
        return args[0];
      },
    },
  });

  define({
    name: "android.text.TextUtils",
    super: "java.lang.Object",
    staticMethods: {
      "isEmpty/1": (vm, _self, args) => (args[0] == null || vm.stringValue(args[0]).length === 0 ? 1 : 0),
      "join/2": (vm, _self, args) => {
        const separator = vm.stringValue(args[0]);
        const list = args[1] && args[1].items ? args[1].items : [];
        return list.map((item) => vm.stringValue(item)).join(separator);
      },
      "equals/2": (_vm, _self, args) => (args[0] === args[1] ? 1 : 0),
    },
  });

  define({
    name: "android.view.Gravity",
    super: "java.lang.Object",
    staticFields: {
      NO_GRAVITY: 0, CENTER: 17, CENTER_HORIZONTAL: 1, CENTER_VERTICAL: 16,
      LEFT: 3, RIGHT: 5, TOP: 48, BOTTOM: 80, START: 8388611, END: 8388613,
    },
  });

  define({
    name: "android.content.res.Configuration",
    super: "java.lang.Object",
    staticFields: {
      ORIENTATION_PORTRAIT: 1, ORIENTATION_LANDSCAPE: 2,
      UI_MODE_NIGHT_NO: 16, UI_MODE_NIGHT_YES: 32,
    },
  });

  define({
    name: "java.util.WeakHashMap",
    super: "java.util.HashMap",
    methods: { "<init>/0": (_vm, self) => { self.map = new Map(); } },
  });
  define({
    name: "java.util.concurrent.ConcurrentHashMap",
    super: "java.util.HashMap",
    methods: { "<init>/0": (_vm, self) => { self.map = new Map(); } },
  });
  define({
    name: "java.util.concurrent.CopyOnWriteArrayList",
    super: "java.util.ArrayList",
    methods: { "<init>/0": (_vm, self) => { self.items = []; } },
  });
  define({
    name: "java.util.concurrent.CopyOnWriteArraySet",
    super: "java.lang.Object",
    methods: {
      "<init>/0": (_vm, self) => { self.items = []; },
      "<init>/1": (_vm, self, args) => {
        self.items = args[1] && args[1].items ? args[1].items.slice() : [];
      },
      "add/1": (_vm, self, args) => {
        if (self.items.includes(args[1])) return 0;
        self.items.push(args[1]);
        return 1;
      },
      "addAll/1": (_vm, self, args) => {
        const incoming = args[1] && args[1].items ? args[1].items : [];
        let changed = 0;
        for (const item of incoming) if (!self.items.includes(item)) { self.items.push(item); changed = 1; }
        return changed;
      },
      "contains/1": (_vm, self, args) => (self.items.includes(args[1]) ? 1 : 0),
      "size/0": (_vm, self) => self.items.length,
      "isEmpty/0": (_vm, self) => (self.items.length ? 0 : 1),
      "iterator/0": (_vm, self) => makeIterator(self.items || []),
      "toArray/0": (_vm, self) => ({ __array: true, items: (self.items || []).slice(), descriptor: "[Ljava/lang/Object;" }),
      "isEmpty/0": (_vm, self) => (self.items.length ? 0 : 1),
      "remove/1": (_vm, self, args) => {
        const at = self.items.indexOf(args[1]);
        if (at < 0) return 0;
        self.items.splice(at, 1);
        return 1;
      },
      "clear/0": (_vm, self) => { self.items = []; },
      "iterator/0": (_vm, self) => makeIterator(self.items.slice()),
      "toArray/0": (_vm, self) => ({
        __array: true,
        descriptor: "[Ljava/lang/Object;",
        items: self.items.slice(),
      }),
    },
  });
  define({ name: "java.util.Comparator", super: "java.lang.Object" });

  define({
    name: "java.lang.ref.WeakReference",
    super: "java.lang.Object",
    methods: {
      "<init>/1": (_vm, self, args) => { self.value = args[1]; },
      "get/0": (_vm, self) => self.value,
      "clear/0": (_vm, self) => { self.value = null; },
    },
  });
  define({
    name: "java.lang.ref.SoftReference",
    super: "java.lang.ref.WeakReference",
  });

  define({
    name: "java.util.UUID",
    super: "java.lang.Object",
    staticMethods: {
      "randomUUID/0": () => ({
        __fw: classes.get("java.util.UUID"),
        value: "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
          const random = (Math.random() * 16) | 0;
          return (c === "x" ? random : (random & 0x3) | 0x8).toString(16);
        }),
      }),
    },
    methods: {
      "<init>/1": (vm, self, args) => { self.value = vm.stringValue(args[1]); },
      "toString/0": (_vm, self) => self.value || "",
    },
  });

  /* ---------------------------------------------------------------- assembly */

  framework.context = { __fw: Context };
  framework.onTitle = null;
  framework.onFinish = null;

  return framework;
}
