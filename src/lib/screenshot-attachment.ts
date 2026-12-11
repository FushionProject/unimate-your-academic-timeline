const SCREENSHOT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 2_400_000;
const MAX_SCREENSHOT_EDGE = 1920;

export async function prepareScreenshot(file: File, signal: AbortSignal): Promise<string> {
  if (!SCREENSHOT_TYPES.has(file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP screenshot.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Choose a screenshot smaller than 20 MB.");
  }
  signal.throwIfAborted();

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That screenshot could not be opened. Try a new capture.");
  }

  try {
    signal.throwIfAborted();
    const scale = Math.min(1, MAX_SCREENSHOT_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the screenshot.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    const dataUrl = png.length <= MAX_DATA_URL_LENGTH ? png : canvas.toDataURL("image/jpeg", 0.9);
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      throw new Error("That screenshot is too large. Capture a smaller area.");
    }
    return dataUrl;
  } finally {
    bitmap.close();
  }
}
