const STARTER_COSMETICS = [
  "avatar-orbit",
  "background-midnight",
  "frame-none",
  "accessory-none",
];

export const avatarCosmetics = [
  {
    id: "avatar-orbit",
    category: "avatar",
    label: "Orbit",
    description: "A classic explorer with a midnight fringe.",
    price: 0,
    default: true,
    skin: "#edbd9e",
    hair: "#382b50",
  },
  {
    id: "avatar-fox",
    category: "avatar",
    label: "Fox",
    description: "Warm russet colors and sharp ears.",
    price: 120,
    skin: "#f0b879",
    hair: "#a84d31",
  },
  {
    id: "avatar-moss",
    category: "avatar",
    label: "Moss",
    description: "A leafy look for a quiet explorer.",
    price: 100,
    skin: "#b4d09a",
    hair: "#42634a",
  },
  {
    id: "avatar-robot",
    category: "avatar",
    label: "Robot",
    description: "A friendly metal face with bright eyes.",
    price: 150,
    skin: "#bbcce2",
    hair: "#566881",
  },
  {
    id: "avatar-lilac",
    category: "avatar",
    label: "Lilac",
    description: "Soft lavender tones and a sweeping fringe.",
    price: 100,
    skin: "#f0c4bd",
    hair: "#805487",
  },
  {
    id: "background-midnight",
    category: "background",
    label: "Midnight",
    description: "Deep blue with a quiet star field.",
    price: 0,
    default: true,
    colors: ["#17234c", "#45306a"],
  },
  {
    id: "background-aurora",
    category: "background",
    label: "Aurora",
    description: "Cool green and blue light.",
    price: 55,
    colors: ["#167c78", "#263a78"],
  },
  {
    id: "background-sunset",
    category: "background",
    label: "Afterglow",
    description: "A warm dusk gradient.",
    price: 55,
    colors: ["#b44b64", "#6e347f"],
  },
  {
    id: "background-citrus",
    category: "background",
    label: "Citrus",
    description: "Bright green against deep teal.",
    price: 70,
    colors: ["#a3bb43", "#176d75"],
  },
  {
    id: "frame-none",
    category: "frame",
    label: "No frame",
    description: "Keep the portrait clean and simple.",
    price: 0,
    default: true,
  },
  {
    id: "frame-silver",
    category: "frame",
    label: "Silver",
    description: "A polished, cool-toned border.",
    price: 45,
    color: "#d6e5f4",
  },
  {
    id: "frame-neon",
    category: "frame",
    label: "Neon",
    description: "A bright electric outline.",
    price: 80,
    color: "#74f4d0",
  },
  {
    id: "frame-gold",
    category: "frame",
    label: "Gilded",
    description: "A warm metallic ring.",
    price: 110,
    color: "#f7cb62",
  },
  {
    id: "accessory-none",
    category: "accessory",
    label: "No accessory",
    description: "Let the portrait speak for itself.",
    price: 0,
    default: true,
  },
  {
    id: "accessory-star",
    category: "accessory",
    label: "Star pin",
    description: "A small star tucked in the corner.",
    price: 35,
    color: "#ffe27a",
  },
  {
    id: "accessory-leaf",
    category: "accessory",
    label: "Leaf",
    description: "A little green sprout.",
    price: 40,
    color: "#a6e68a",
  },
  {
    id: "accessory-crown",
    category: "accessory",
    label: "Crown",
    description: "A tiny crown for your profile.",
    price: 90,
    color: "#ffd568",
  },
  {
    id: "frame-nitro-gold",
    category: "frame",
    label: "Nitro Sparkle Frame",
    description: "An animated gold gradient ring for premium members.",
    price: 200,
    color: "#ffc837",
  },
  {
    id: "frame-cyber-neon",
    category: "frame",
    label: "Cyber Neon Glow",
    description: "Pulsing cyan and magenta electric border.",
    price: 250,
    color: "#00f2fe",
  },
  {
    id: "badge-nitro",
    category: "accessory",
    label: "Discord Nitro Badge",
    description: "Show off your elite status with the Nitro booster badge.",
    price: 300,
    color: "#ff73fa",
  },
];

const cosmeticById = new Map(avatarCosmetics.map((item) => [item.id, item]));
const dataImagePattern =
  /^data:image\/(?:webp|png|jpeg);base64,[a-z0-9+/]+={0,2}$/i;

function isProfileImage(value) {
  return (
    typeof value === "string" &&
    value.length <= 700_000 &&
    dataImagePattern.test(value)
  );
}

export function createAvatarSettings(profile = {}) {
  const saved =
    profile.avatarSettings && typeof profile.avatarSettings === "object"
      ? profile.avatarSettings
      : {};
  const owned = new Set(STARTER_COSMETICS);
  if (Array.isArray(saved.owned)) {
    saved.owned.forEach((id) => {
      if (cosmeticById.has(id)) owned.add(id);
    });
  }
  const legacyImage = isProfileImage(profile.avatarUrl)
    ? profile.avatarUrl
    : "";
  const upload = isProfileImage(saved.upload) ? saved.upload : legacyImage;
  const settings = {
    source:
      (saved.source === "upload" ||
        (saved.source === undefined && Boolean(upload))) &&
      upload
        ? "upload"
        : "built-in",
    template: "avatar-orbit",
    background: "background-midnight",
    frame: "frame-none",
    accessory: "accessory-none",
    upload,
    owned: Array.from(owned),
  };
  for (const [key, category] of [
    ["template", "avatar"],
    ["background", "background"],
    ["frame", "frame"],
    ["accessory", "accessory"],
  ]) {
    const item = cosmeticById.get(saved[key]);
    if (item?.category === category && owned.has(item.id))
      settings[key] = item.id;
  }
  return settings;
}

export function purchaseCosmetic(profile, id) {
  const item = cosmeticById.get(id);
  if (!item) return { ok: false, reason: "unknown" };
  const settings = createAvatarSettings(profile);
  if (settings.owned.includes(id)) return { ok: false, reason: "owned", item };
  const rawBalance = Number(profile.coins);
  const balance = Number.isFinite(rawBalance)
    ? Math.max(0, Math.floor(rawBalance))
    : 0;
  if (balance < item.price)
    return { ok: false, reason: "insufficient", item, balance };
  profile.coins = balance - item.price;
  settings.owned.push(id);
  profile.avatarSettings = settings;
  return { ok: true, item, balance: profile.coins };
}

export function equipCosmetic(settings, id) {
  const item = cosmeticById.get(id);
  if (!item) throw new Error("That cosmetic is not available.");
  if (!settings.owned.includes(id))
    throw new Error("Unlock this cosmetic in the shop first.");
  if (item.category === "avatar") {
    settings.template = id;
    settings.source = "built-in";
  } else {
    settings[item.category] = id;
  }
  return settings;
}

function drawBackground(context, item) {
  const colors = item?.colors || ["#17234c", "#45306a"];
  const gradient = context.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, colors[0]);
  gradient.addColorStop(1, colors[1]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  context.fillStyle = "#ffffff";
  for (let index = 0; index < 8; index++) {
    context.globalAlpha = 0.18 + (index % 3) * 0.08;
    context.beginPath();
    context.arc(28 + ((index * 67) % 205), 22 + ((index * 43) % 206), 2 + (index % 2), 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

function drawBuiltin(context, template) {
  const item = cosmeticById.get(template) || cosmeticById.get("avatar-orbit");
  const robot = item.id === "avatar-robot";
  const fox = item.id === "avatar-fox";
  const moss = item.id === "avatar-moss";
  context.save();
  context.translate(0, 7);
  if (fox || moss) {
    context.fillStyle = item.hair;
    context.beginPath();
    context.moveTo(76, 100);
    context.lineTo(61, 43);
    context.lineTo(111, 73);
    context.lineTo(145, 73);
    context.lineTo(195, 43);
    context.lineTo(180, 103);
    context.closePath();
    context.fill();
  }
  if (robot) {
    context.fillStyle = item.hair;
    context.fillRect(48, 77, 160, 126);
    context.fillStyle = item.skin;
    context.fillRect(61, 88, 134, 101);
    context.fillStyle = "#87f0df";
    context.beginPath();
    context.arc(94, 132, 9, 0, Math.PI * 2);
    context.arc(162, 132, 9, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = item.hair;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(104, 166);
    context.lineTo(152, 166);
    context.stroke();
    context.fillStyle = item.hair;
    context.fillRect(42, 119, 8, 34);
    context.fillRect(206, 119, 8, 34);
  } else {
    context.fillStyle = item.hair;
    context.beginPath();
    context.ellipse(128, 132, 76, 84, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = item.skin;
    context.beginPath();
    context.ellipse(128, 151, 59, 70, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = item.hair;
    context.beginPath();
    context.moveTo(69, 119);
    context.quadraticCurveTo(66, 56, 128, 55);
    context.quadraticCurveTo(190, 57, 187, 120);
    context.quadraticCurveTo(157, 91, 128, 102);
    context.quadraticCurveTo(95, 91, 69, 119);
    context.fill();
    context.fillStyle = "#322b39";
    context.beginPath();
    context.arc(105, 145, 5, 0, Math.PI * 2);
    context.arc(151, 145, 5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#875a62";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(116, 178);
    context.quadraticCurveTo(128, 187, 140, 178);
    context.stroke();
    if (moss) {
      context.fillStyle = "#a9df76";
      context.beginPath();
      context.ellipse(128, 62, 10, 28, 0, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();
}

function drawStar(context, x, y, radius, color) {
  context.fillStyle = color;
  context.beginPath();
  for (let point = 0; point < 10; point++) {
    const angle = -Math.PI / 2 + (point * Math.PI) / 5;
    const distance = point % 2 === 0 ? radius : radius * 0.45;
    const px = x + Math.cos(angle) * distance;
    const py = y + Math.sin(angle) * distance;
    if (point === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
  context.fill();
}

function drawAccessory(context, item) {
  if (!item || item.id === "accessory-none") return;
  const color = item.color;
  context.save();
  context.fillStyle = color;
  context.strokeStyle = "#342c40";
  context.lineWidth = 3;
  if (item.id === "accessory-crown") {
    context.beginPath();
    context.moveTo(83, 53);
    context.lineTo(90, 27);
    context.lineTo(112, 43);
    context.lineTo(128, 19);
    context.lineTo(145, 43);
    context.lineTo(167, 27);
    context.lineTo(174, 53);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillRect(88, 54, 80, 9);
  } else if (item.id === "accessory-leaf") {
    context.beginPath();
    context.ellipse(184, 70, 13, 23, Math.PI / 4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(169, 87);
    context.lineTo(196, 53);
    context.stroke();
  } else {
    drawStar(context, 184, 75, 22, color);
    context.stroke();
  }
  context.restore();
}

export async function renderAvatarImage(avatarSettings) {
  const settings = createAvatarSettings({ avatarSettings });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Avatar editing is unavailable in this browser.");
  context.clearRect(0, 0, 256, 256);
  context.save();
  context.beginPath();
  context.arc(128, 128, 126, 0, Math.PI * 2);
  context.clip();
  drawBackground(context, cosmeticById.get(settings.background));
  if (settings.source === "upload" && isProfileImage(settings.upload)) {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Could not load this profile picture."));
      image.src = settings.upload;
    });
    context.drawImage(image, 0, 0, 256, 256);
  } else {
    drawBuiltin(context, settings.template);
  }
  context.restore();

  const frame = cosmeticById.get(settings.frame);
  if (frame && frame.id !== "frame-none") {
    context.save();
    context.beginPath();
    context.arc(128, 128, 119, 0, Math.PI * 2);
    context.strokeStyle = frame.color;
    context.lineWidth = 8;
    if (frame.id === "frame-neon") {
      context.shadowColor = frame.color;
      context.shadowBlur = 12;
    }
    context.stroke();
    context.restore();
  }
  drawAccessory(context, cosmeticById.get(settings.accessory));
  return canvas.toDataURL("image/webp", 0.9);
}

export function validateProfilePicture(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a JPG, PNG or WebP picture.");
  if (file.size > 8 * 1024 * 1024)
    throw new Error("Choose a picture under 8 MB.");
}

export async function prepareProfilePicture(file) {
  validateProfilePicture(file);
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const side = Math.min(image.width, image.height);
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("Picture editing is unavailable in this browser.");
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/webp", 0.82);
  } finally {
    image.close();
  }
}
