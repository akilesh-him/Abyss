/* Android framework shim.
 *
 * A Dalvik/ART engine is not bundled (see docs/APK_RUNTIME.md), so nothing
 * calls these classes yet. They define the surface an engine would drive and
 * map it to real DOM/canvas nodes inside the APK window, so the shim is the
 * only piece that has to know about the browser.
 *
 * Everything here is defensive: an unknown API returns a chainable stub and
 * logs once, instead of throwing into the host page.
 */

function px(value) {
  return typeof value === "number" ? value + "px" : String(value);
}

export function createAndroidShim({ host, packageName, log }) {
  const logLine = typeof log === "function" ? log : () => {};
  const logged = new Set();
  const storagePrefix = "abyss.apk." + (packageName || "unknown") + ".";

  function warnOnce(api) {
    if (logged.has(api)) return;
    logged.add(api);
    logLine("warn", "Unsupported Android API: " + api);
  }

  function stub(name) {
    warnOnce(name);
    return new Proxy(
      function () {},
      {
        get(_target, prop) {
          if (prop === "toString") return () => "[stub " + name + "]";
          return stub(name + "." + String(prop));
        },
        apply() {
          return stub(name + "()");
        },
      },
    );
  }

  class View {
    constructor(context) {
      this.context = context || null;
      this.element = document.createElement("div");
      this.element.className = "apk-view";
      this.children = [];
      this._click = null;
      this.element.addEventListener("click", () => {
        if (this._click) this._click({ view: this });
      });
    }

    setPadding(left, top, right, bottom) {
      this.element.style.padding = [top, right, bottom, left].map(px).join(" ");
    }

    setBackgroundColor(color) {
      this.element.style.background = typeof color === "number" ? "#" + (color >>> 0).toString(16).padStart(8, "0").slice(2) : color;
    }

    setVisibility(visibility) {
      this.element.style.display = visibility === 8 ? "none" : "";
    }

    setOnClickListener(listener) {
      this._click = typeof listener === "function" ? listener : null;
    }

    addView(view) {
      this.children.push(view);
      this.element.appendChild(view.element || view);
    }

    removeAllViews() {
      this.children = [];
      this.element.replaceChildren();
    }

    getLayoutParams() {
      return { width: -1, height: -2, setMargins() {} };
    }

    requestLayout() {}

    invalidate() {}

    mount(parent) {
      (parent || host).appendChild(this.element);
    }
  }

  class TextView extends View {
    constructor(context) {
      super(context);
      this.element.classList.add("apk-text");
      this.element.style.fontSize = "15px";
    }

    setText(value) {
      this.element.textContent = value == null ? "" : String(value);
    }

    getText() {
      return this.element.textContent;
    }

    setTextSize(size) {
      this.element.style.fontSize = px(size);
    }

    setTextColor(color) {
      this.element.style.color = typeof color === "number" ? "#" + (color >>> 0).toString(16).padStart(8, "0").slice(2) : color;
    }

    setGravity(gravity) {
      this.element.style.textAlign = gravity === 17 ? "center" : gravity === 5 ? "right" : "left";
    }
  }

  class Button extends TextView {
    constructor(context) {
      super(context);
      this.element.classList.add("apk-button");
      this.element.setAttribute("role", "button");
      this.element.tabIndex = 0;
    }

    setEnabled(enabled) {
      this.element.disabled = !enabled;
      this.element.setAttribute("aria-disabled", String(!enabled));
    }
  }

  class LinearLayout extends View {
    constructor(context) {
      super(context);
      this.element.classList.add("apk-linear");
      this.element.style.display = "flex";
      this.element.style.flexDirection = "column";
      this.orientation = 1;
    }

    setOrientation(orientation) {
      this.orientation = orientation;
      this.element.style.flexDirection = orientation === 0 ? "row" : "column";
    }

    setGravity(gravity) {
      if (gravity === 17) {
        this.element.style.justifyContent = "center";
        this.element.style.alignItems = "center";
      }
    }
  }

  class Activity {
    constructor() {
      this.contentView = null;
      this.window = { decorView: new View(null) };
    }

    onCreate() {}
    onStart() {}
    onResume() {}
    onPause() {}
    onStop() {}
    onDestroy() {}

    setContentView(view) {
      this.contentView = view;
      host.replaceChildren();
      if (view && view.mount) view.mount(host);
    }

    findViewById() {
      return null;
    }

    getApplicationContext() {
      return this;
    }

    runOnUiThread(fn) {
      if (typeof fn === "function") fn();
    }

    finish() {
      logLine("info", "Activity.finish() requested");
    }

    getSystemService(name) {
      return stub("Context.getSystemService(" + name + ")");
    }
  }

  class Canvas {
    constructor(canvas) {
      this.canvas = canvas || document.createElement("canvas");
      this.ctx = this.canvas.getContext("2d");
    }

    drawColor(color) {
      this.ctx.fillStyle = typeof color === "number" ? "#" + (color >>> 0).toString(16).padStart(8, "0").slice(2) : color;
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    drawRect(left, top, right, bottom, paint) {
      this.ctx.fillStyle = (paint && paint.color) || "#ffffff";
      this.ctx.fillRect(left, top, right - left, bottom - top);
    }

    drawCircle(cx, cy, radius, paint) {
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      this.ctx.fillStyle = (paint && paint.color) || "#ffffff";
      this.ctx.fill();
    }

    drawText(text, x, y, paint) {
      this.ctx.fillStyle = (paint && paint.color) || "#ffffff";
      this.ctx.font = (paint && paint.textSize ? paint.textSize + "px" : "16px") + " sans-serif";
      this.ctx.fillText(String(text), x, y);
    }
  }

  const Log = {
    d: (tag, message) => logLine("debug", "[" + tag + "] " + message),
    i: (tag, message) => logLine("info", "[" + tag + "] " + message),
    w: (tag, message) => logLine("warn", "[" + tag + "] " + message),
    e: (tag, message) => logLine("error", "[" + tag + "] " + message),
  };

  const Toast = {
    LENGTH_SHORT: 0,
    LENGTH_LONG: 1,
    makeText(_context, message, duration) {
      return {
        show() {
          if (window.UBGUI && typeof window.UBGUI.toast === "function") window.UBGUI.toast(String(message));
          else logLine("info", String(message));
          if (duration === 1) logLine("debug", "Toast shown (long)");
        },
      };
    },
  };

  const sharedPreferences = {
    getString(key, fallback) {
      try {
        const value = localStorage.getItem(storagePrefix + key);
        return value == null ? fallback : value;
      } catch {
        return fallback;
      }
    },
    getInt(key, fallback) {
      const value = sharedPreferences.getString(key, null);
      return value == null ? fallback : parseInt(value, 10) || 0;
    },
    getBoolean(key, fallback) {
      const value = sharedPreferences.getString(key, null);
      return value == null ? fallback : value === "true";
    },
    edit() {
      const writes = [];
      const editor = {
        putString(key, value) {
          writes.push([key, String(value)]);
          return editor;
        },
        putInt(key, value) {
          writes.push([key, String(value)]);
          return editor;
        },
        putBoolean(key, value) {
          writes.push([key, String(value)]);
          return editor;
        },
        remove(key) {
          writes.push([key, null]);
          return editor;
        },
        apply() {
          try {
            writes.forEach(([key, value]) => {
              if (value == null) localStorage.removeItem(storagePrefix + key);
              else localStorage.setItem(storagePrefix + key, value);
            });
          } catch {
            logLine("warn", "SharedPreferences write failed");
          }
        },
      };
      return editor;
    },
  };

  return {
    framework: {
      Activity,
      View,
      TextView,
      Button,
      LinearLayout,
      Canvas,
      Log,
      Toast,
      Context: { getSharedPreferences: () => sharedPreferences },
      stub,
    },
    sharedPreferences,
    warnOnce,
  };
}
