/* Binary AndroidManifest.xml (AXML) parser.
 *
 * AndroidManifest.xml inside an APK is not text: it is a chunked binary format
 * (string pool, resource map, elements, attributes). This reads just enough of
 * it to describe an app: package, versions, label, icon, launcher activity,
 * permissions and the minimum SDK.
 *
 * Values that are resource references (e.g. "@0x7f0f0001") are returned as-is;
 * callers fall back to the file name or package, because resolving them needs
 * the resources.arsc table.
 */

const CHUNK_XML = 0x0003;
const CHUNK_STRING_POOL = 0x0001;
const CHUNK_RESOURCE_MAP = 0x0180;
const CHUNK_START_ELEMENT = 0x0102;
const CHUNK_END_ELEMENT = 0x0103;

const TYPE_REFERENCE = 0x01;
const TYPE_STRING = 0x03;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_BOOLEAN = 0x12;

const ANDROID_NS = "http://schemas.android.com/apk/res/android";

function u16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes, offset) {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
  );
}

function readStringPool(bytes, offset) {
  const headerSize = u16(bytes, offset + 2);
  const chunkSize = u32(bytes, offset + 4);
  const stringCount = u32(bytes, offset + 8);
  const flags = u32(bytes, offset + 16);
  const stringsStart = u32(bytes, offset + 20);
  const utf8 = (flags & 0x100) !== 0;
  const offsetsBase = offset + headerSize;
  const dataBase = offset + stringsStart;
  const end = offset + chunkSize;
  const decoder = new TextDecoder("utf-8");
  const strings = new Array(stringCount);

  for (let i = 0; i < stringCount; i++) {
    let cursor = dataBase + u32(bytes, offsetsBase + i * 4);
    if (cursor >= end) {
      strings[i] = "";
      continue;
    }
    if (utf8) {
      // utf16 length (1-2 bytes), byte length (1-2 bytes), bytes, NUL
      if (bytes[cursor] & 0x80) cursor += 2;
      else cursor += 1;
      let length = bytes[cursor];
      if (length & 0x80) {
        length = ((length & 0x7f) << 8) | bytes[cursor + 1];
        cursor += 2;
      } else {
        cursor += 1;
      }
      strings[i] = decoder.decode(bytes.subarray(cursor, cursor + length));
    } else {
      let length = u16(bytes, cursor);
      cursor += 2;
      if (length & 0x8000) {
        length = ((length & 0x7fff) << 16) | u16(bytes, cursor);
        cursor += 2;
      }
      let value = "";
      for (let c = 0; c < length; c++) value += String.fromCharCode(u16(bytes, cursor + c * 2));
      strings[i] = value;
    }
  }
  return strings;
}

function readAttribute(bytes, base, pool) {
  const namespace = u32(bytes, base);
  const nameIndex = u32(bytes, base + 4);
  const rawIndex = u32(bytes, base + 8);
  const dataType = bytes[base + 15];
  const data = u32(bytes, base + 16);
  const name = pool[nameIndex] || "";
  const namespaceUri = namespace === 0xffffffff ? "" : pool[namespace] || "";
  let value;

  switch (dataType) {
    case TYPE_STRING:
      value = pool[data] != null ? pool[data] : "";
      break;
    case TYPE_REFERENCE:
      value = "@0x" + data.toString(16);
      break;
    case TYPE_INT_BOOLEAN:
      value = data !== 0;
      break;
    case TYPE_INT_DEC:
      value = data | 0;
      break;
    default:
      value = rawIndex !== 0xffffffff && pool[rawIndex] != null ? pool[rawIndex] : data;
  }

  return { name, namespace: namespaceUri, value };
}

export function parseXmlChunks(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 8 || u16(bytes, 0) !== CHUNK_XML) {
    throw new Error("Not a binary AndroidManifest.xml");
  }

  const root = { name: "#document", attributes: [], children: [] };
  const stack = [root];
  let pool = [];
  let offset = u16(bytes, 2);
  const end = bytes.length;

  while (offset + 8 <= end) {
    const type = u16(bytes, offset);
    const size = u32(bytes, offset + 4);
    if (size < 8) break;

    if (type === CHUNK_STRING_POOL) {
      pool = readStringPool(bytes, offset);
    } else if (type === CHUNK_RESOURCE_MAP) {
      // Not needed: attribute names are read from the string pool.
    } else if (type === CHUNK_START_ELEMENT) {
      const headerSize = u16(bytes, offset + 2);
      const ext = offset + headerSize;
      const name = pool[u32(bytes, ext + 4)] || "";
      const attributeStart = u16(bytes, ext + 8);
      const attributeSize = u16(bytes, ext + 10) || 20;
      const attributeCount = u16(bytes, ext + 12);
      const element = { name, attributes: [], children: [] };
      for (let i = 0; i < attributeCount; i++) {
        element.attributes.push(readAttribute(bytes, ext + attributeStart + i * attributeSize, pool));
      }
      stack[stack.length - 1].children.push(element);
      stack.push(element);
    } else if (type === CHUNK_END_ELEMENT) {
      if (stack.length > 1) stack.pop();
    }

    offset += size;
  }

  return root;
}

function attribute(element, name, namespace) {
  if (!element) return undefined;
  const match = element.attributes.find(
    (attr) => attr.name === name && (!namespace || attr.namespace === namespace || !attr.namespace),
  );
  return match ? match.value : undefined;
}

function child(element, name) {
  return element ? element.children.find((c) => c.name === name) : undefined;
}

function isLauncherActivity(activity) {
  const filters = activity.children.filter((c) => c.name === "intent-filter");
  return filters.some((filter) => {
    const actions = filter.children.filter((c) => c.name === "action");
    const categories = filter.children.filter((c) => c.name === "category");
    const hasMain = actions.some((a) => attribute(a, "name", ANDROID_NS) === "android.intent.action.MAIN");
    const hasLauncher = categories.some(
      (c) => attribute(c, "name", ANDROID_NS) === "android.intent.category.LAUNCHER",
    );
    return hasMain && hasLauncher;
  });
}

export function summarizeManifest(root) {
  const manifest = root.children.find((c) => c.name === "manifest");
  if (!manifest) throw new Error("AndroidManifest.xml has no <manifest> element");

  const application = child(manifest, "application");
  const activities = application ? application.children.filter((c) => c.name === "activity") : [];
  const launcher = activities.find(isLauncherActivity) || activities[0];

  const usesSdk = child(manifest, "uses-sdk");
  const permissions = manifest.children
    .filter((c) => c.name === "uses-permission" || c.name === "uses-permission-sdk-23")
    .map((c) => attribute(c, "name", ANDROID_NS))
    .filter(Boolean);

  return {
    packageName: attribute(manifest, "package"),
    versionName: attribute(manifest, "versionName", ANDROID_NS),
    versionCode: attribute(manifest, "versionCode", ANDROID_NS),
    label: attribute(application, "label", ANDROID_NS),
    icon: attribute(application, "icon", ANDROID_NS),
    launcherActivity: launcher ? attribute(launcher, "name", ANDROID_NS) : undefined,
    activities: activities.map((a) => attribute(a, "name", ANDROID_NS)).filter(Boolean),
    permissions,
    minSdk: usesSdk ? attribute(usesSdk, "minSdkVersion", ANDROID_NS) : undefined,
    targetSdk: usesSdk ? attribute(usesSdk, "targetSdkVersion", ANDROID_NS) : undefined,
  };
}

export function parseAndroidManifest(buffer) {
  return summarizeManifest(parseXmlChunks(buffer));
}
