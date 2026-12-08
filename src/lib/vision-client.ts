export function isHeicLike(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  const name = file.name || "";
  return (
    type.includes("heic") ||
    type.includes("heif") ||
    /\.heic$/i.test(name) ||
    /\.heif$/i.test(name)
  );
}

let heic2anyLoader: Promise<NonNullable<Window["heic2any"]>> | null = null;

function loadHeic2Any(): Promise<NonNullable<Window["heic2any"]>> {
  if (typeof window !== "undefined" && window.heic2any) {
    return Promise.resolve(window.heic2any);
  }
  if (!heic2anyLoader) {
    heic2anyLoader = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-heic2any="1"]');
      if (existing && window.heic2any) {
        resolve(window.heic2any);
        return;
      }
      const s = document.createElement("script");
      s.src = "/vendor/heic2any.min.js";
      s.async = true;
      s.dataset.heic2any = "1";
      s.onload = () => {
        if (window.heic2any) resolve(window.heic2any);
        else reject(new Error("HEIC converter loaded but unavailable"));
      };
      s.onerror = () => reject(new Error("Could not load HEIC converter"));
      document.head.appendChild(s);
    });
  }
  return heic2anyLoader;
}

async function bitmapToJpegFile(file: File, bitmap: ImageBitmap): Promise<File> {
  const maxEdge = 2400;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not prepare photo canvas");
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.88),
  );
  if (!blob) throw new Error("Could not encode JPEG");
  const base = file.name.replace(/\.[^.]+$/i, "") || "photo";
  return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

/** Always upload JPEG — convert HEIC/HEIF (and other formats) in-browser before submit. */
export async function fileToUploadJpeg(file: File): Promise<File> {
  const type = (file.type || "").toLowerCase();
  if (type === "image/jpeg" || type === "image/jpg") return file;

  // 1) Native decode (Safari often can draw HEIC; Chrome usually cannot)
  try {
    const bitmap = await createImageBitmap(file);
    return await bitmapToJpegFile(file, bitmap);
  } catch {
    // fall through
  }

  // 2) Dedicated HEIC decoder (works in Chrome / Android / many desktops)
  if (isHeicLike(file)) {
    try {
      const heic2any = await loadHeic2Any();
      const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.88 });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      if (!blob) throw new Error("empty conversion");
      const base = file.name.replace(/\.[^.]+$/i, "") || "photo";
      return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "conversion failed";
      throw new Error(
        `Could not convert HEIC photo "${file.name}" (${detail}). Try a JPEG/PNG, or on iPhone use Camera → Formats → Most Compatible.`,
      );
    }
  }

  // 3) <img> + object URL fallback for other formats
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image load failed"));
      el.src = url;
    });
    URL.revokeObjectURL(url);
    const bitmap = await createImageBitmap(img);
    return await bitmapToJpegFile(file, bitmap);
  } catch {
    throw new Error(
      `Could not prepare photo "${file.name}". Please upload a JPEG or PNG instead.`,
    );
  }
}


export async function fileToVisionBase64(file: File): Promise<{ mimeType: string; dataBase64: string }> {
  const ready = await fileToUploadJpeg(file);
  const bmp = await createImageBitmap(ready);
  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) { bmp.close(); throw new Error("Canvas unavailable"); }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const dataUrl = c.toDataURL("image/jpeg", 0.8);
  return { mimeType: "image/jpeg", dataBase64: dataUrl.split(",")[1] || "" };
}
