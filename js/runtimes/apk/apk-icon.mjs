/* Launcher icon selection.
 *
 * Resolving `android:icon` properly needs resources.arsc. Rather than ship a
 * half-correct table parser, this picks the best launcher-looking bitmap that
 * is actually in the archive and reports the reference it could not resolve.
 */

const BITMAP = /\.(png|webp|jpe?g)$/i;
const LAUNCHER_NAME = /(ic_launcher|ic_app|app_icon|icon|logo)/i;

function densityScore(path) {
  const match = /(?:^|[-/])(\w*dpi)(?=[-/]|$)/i.exec(path);
  if (!match) return 0;
  const scale = {
    ldpi: 1,
    mdpi: 2,
    hdpi: 3,
    xhdpi: 4,
    xxhdpi: 5,
    xxxhdpi: 6,
    nodpi: 1,
    anydpi: 6,
    tvdpi: 3,
  };
  return scale[match[1].toLowerCase()] || 0;
}

function score(name) {
  let value = densityScore(name);
  if (/^res\/mipmap/i.test(name)) value += 40;
  else if (/^res\/drawable/i.test(name)) value += 20;
  if (LAUNCHER_NAME.test(name)) value += 10;
  if (/_round/i.test(name)) value -= 2;
  return value;
}

export function pickIconEntry(names, iconReference) {
  const bitmaps = names.filter((name) => name.startsWith("res/") && BITMAP.test(name));
  if (!bitmaps.length) return null;

  if (typeof iconReference === "string" && !iconReference.startsWith("@")) {
    const normalized = iconReference.replace(/^\/+/, "").replace(/^res\//, "res/");
    const exact = bitmaps.find((name) => name === normalized || name.startsWith(normalized + "."));
    if (exact) return exact;
  }

  return bitmaps.sort((a, b) => score(b) - score(a) || a.localeCompare(b))[0];
}

export function iconContentType(name) {
  const extension = (/\.([a-z0-9]+)$/i.exec(name) || [])[1] || "png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";
  return "image/png";
}

export async function readIcon(archive, iconReference) {
  const name = pickIconEntry(archive.names(), iconReference);
  if (!name) return null;
  return { name, blob: await archive.blob(name, iconContentType(name)) };
}
