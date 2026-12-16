import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../static/${path}`, import.meta.url), "utf8");

test("the Ubuntu desktop keeps the reference right-column shortcuts", async () => {
  const shell = await read("os/abyss-shell.mjs");
  const icons = shell.match(/var DESKTOP_ICONS = \[([\s\S]*?)\];/)?.[1];
  assert.ok(icons, "the shell declares DESKTOP_ICONS");
  for (const id of ["chrome", "home", "trash", "editor", "github", "ai"]) {
    assert.match(icons, new RegExp(`id: "${id}"`), `desktop shortcut ${id} exists`);
  }
  assert.match(icons, /trash: true/);
  assert.match(icons, /icon: "os\/icons\/chrome\.png"/);
  assert.match(icons, /icon: "os\/icons\/user-home\.png"/);
  assert.match(icons, /href: "https:\/\/github\.com\/akilesh-him\/Tardigrade-FR"/);
  // Built with the rest of the shell, not left as dead data.
  assert.match(shell, /function buildDesktopIcons\(/);
  assert.match(shell, /buildTopBar\(\);\s*buildDesktopIcons\(\);/);
});

test("desktop shortcuts are drawn only over the bare desktop", async () => {
  const css = await read("os/abyss-shell.css");
  assert.match(css, /#abyss-desktop-icons \{/);
  assert.match(css, /body\.abyss-r6\.abyss-home #abyss-desktop-icons \{\s*display: flex;/);
});

test("the Control Center previews the default Yaru wallpaper", async () => {
  const [css, core] = await Promise.all([read("os/abyss-shell.css"), read("shared/core.js")]);
  assert.match(core, /'ubuntu-yaru': \{ name: 'Ubuntu', image: 'os\/icons\/ubuntu-wall\.webp' \}/);
  assert.match(css, /\.abyss-cc-swatch\[data-wallpaper="ubuntu-yaru"\] \{[^}]*icons\/ubuntu-wall\.webp/);
});

test("windows open clear of the shell bar, even with saved geometry", async () => {
  const [css, windows] = await Promise.all([read("os/abyss-shell.css"), read("os/os-windows.mjs")]);
  const bar = Number(css.match(/--abyss-bar-h: (\d+)px;/)?.[1]);
  const top = Number(css.match(/--os-window-top: (\d+)px;/)?.[1]);
  assert.ok(bar > 0 && top > bar, `a window opens below the ${bar}px bar (got ${top}px)`);
  assert.match(windows, /el\.style\.top = Math\.max\(topInset\(\), saved\.top\)/);
});
