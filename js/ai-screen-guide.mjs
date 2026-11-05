const TARGET_PATTERN =
  /\[\[TARGET:([1-3]):([^\]:\r\n]{1,60}):(\d{1,3}):(\d{1,3})\]\]/g;

export function parseScreenGuidance(content) {
  const targets = [];
  const text = String(content || "").replace(
    TARGET_PATTERN,
    (_marker, number, label, x, y) => {
      const horizontal = Number(x);
      const vertical = Number(y);
      if (horizontal <= 100 && vertical <= 100)
        targets.push({
          number: Number(number),
          label: label.trim(),
          x: horizontal,
          y: vertical,
        });
      return "";
    },
  );
  return {
    text: text.replace(/\n{3,}/g, "\n\n").trim(),
    targets: targets.slice(0, 3),
  };
}

export function createScreenFrame(video, maxWidth = 1024) {
  if (!video.videoWidth || !video.videoHeight)
    throw new Error("The shared screen is not ready yet. Wait a moment and retry.");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Could not prepare a screen snapshot.");
  for (let attempt = 0; attempt < 4; attempt++) {
    const scale = Math.min(1, maxWidth / video.videoWidth);
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const frame = canvas.toDataURL("image/jpeg", 0.65 - attempt * 0.1);
    const base64 = frame.slice(frame.indexOf(",") + 1);
    const bytes = Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
    if (bytes <= 512 * 1024) return frame;
    maxWidth = Math.floor(maxWidth * 0.75);
  }
  throw new Error("Could not compress the screen snapshot below the 512 KB image limit.");
}
