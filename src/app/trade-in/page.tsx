"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type EstimateResponse = { ok: boolean; estimateP25: number | null; fmvLow?: number | null; fmvMedian?: number | null; fmvHigh?: number | null; fmvLabel?: string; soldCount: number; compSources?: string[]; label: string; message: string; };

const SITE_KEY =
  typeof process !== "undefined"
    ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || ""
    : "";

const MIN_PHOTOS = 2;
const MAX_PHOTOS = 6;

const SLOT_LABELS = [
  "Photo 1 - left / overall *",
  "Photo 2 - right / serial *",
  "Photo 3 - optional",
  "Photo 4 - optional",
  "Photo 5 - optional",
  "Photo 6 - optional",
];

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: { sitekey: string; callback: (token: string) => void; "expired-callback"?: () => void },
      ) => string;
      reset: (id?: string) => void;
    };
    heic2any?: (opts: {
      blob: Blob;
      toType?: string;
      quality?: number;
    }) => Promise<Blob | Blob[]>;
  }
}

function isHeicLike(file: File): boolean {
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

/** Always upload JPEG - convert HEIC/HEIF (and other formats) in-browser before submit. */
async function fileToUploadJpeg(file: File): Promise<File> {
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


async function fileToVisionBase64(file: File): Promise<{ mimeType: string; dataBase64: string }> {

  const bmp = await createImageBitmap(file);

  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));

  const w = Math.max(1, Math.round(bmp.width * scale));

  const h = Math.max(1, Math.round(bmp.height * scale));

  const c = document.createElement("canvas");

  c.width = w;

  c.height = h;

  const ctx = c.getContext("2d");

  if (!ctx) { bmp.close(); throw new Error("Canvas unavailable"); }

  ctx.drawImage(bmp, 0, 0, w, h);

  bmp.close();

  const dataUrl = c.toDataURL("image/jpeg", 0.75);

  return { mimeType: "image/jpeg", dataBase64: dataUrl.split(",")[1] || "" };

}




export default function TradeInPage() {

  const [manufacturer, setManufacturer] = useState("");

  const [model, setModel] = useState("");

  const [caliber, setCaliber] = useState("");

  const [serialNumber, setSerialNumber] = useState("");

  const [customerName, setCustomerName] = useState("");

  const [customerEmail, setCustomerEmail] = useState("");

  const [customerPhone, setCustomerPhone] = useState("");

  const [notes, setNotes] = useState("");

  const [photoSlots, setPhotoSlots] = useState<(File | null)[]>([null, null]);

  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);

  const [estimating, setEstimating] = useState(false);

  const [identifying, setIdentifying] = useState(false);

  const [aiStatus, setAiStatus] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [doneId, setDoneId] = useState<string | null>(null);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const [convertingSlot, setConvertingSlot] = useState<number | null>(null);
  const [previewUrls, setPreviewUrls] = useState<(string | null)[]>([null, null]);




  const selectedPhotos = useMemo(() => photoSlots.filter((f): f is File => f != null), [photoSlots]);

  const photoCount = selectedPhotos.length;

  const photosOk = photoCount >= MIN_PHOTOS;



  const identifyFromPhotos = useCallback(async (files: File[]) => {

    const scanFiles = files.slice(0, 2);

    if (!scanFiles.length) return;

    setIdentifying(true);

    setAiStatus("Scanning firearm photo with AI…");

    try {

      const images = await Promise.all(scanFiles.map(fileToVisionBase64));

      const res = await fetch("/api/trade-in/identify", {

        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify({ images }),

        signal: AbortSignal.timeout(90_000),

      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok || !data?.identity) {
        setAiStatus((data && data.error) || "Could not auto-detect. Enter details below.");
        return;
      }

      const id = data.identity;

      const fullModel = [id.model, id.variant].filter(Boolean).join(" ").trim();

      if (id.manufacturer) setManufacturer((prev) => prev.trim() || id.manufacturer);

      if (fullModel) setModel((prev) => prev.trim() || fullModel);

      if (id.caliber) setCaliber((prev) => prev.trim() || id.caliber);

      if (id.serial) setSerialNumber((prev) => prev.trim() || id.serial);

      const extras = [...(Array.isArray(id.accessories) ? id.accessories : []), id.conditionNotes].filter(Boolean).join("; ");

      if (extras) setNotes((prev) => prev.trim() || extras);

      setAiStatus(`AI detected: ${[id.manufacturer, fullModel, id.caliber].filter(Boolean).join(" ")}. Verify below.`);

    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/abort|timeout/i.test(msg) || (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError"))) {
        setAiStatus("Photo scan timed out. Enter details below, or try again with smaller photos.");
      } else {
        setAiStatus("Photo scan unavailable. Enter details below.");
      }
    } finally { setIdentifying(false); }

  }, []);




  const setSlotFile = useCallback((index: number, file: File | null) => {

    setPhotoSlots((prev) => { const next = [...prev]; next[index] = file; return next; });

  }, []);



  const onPickPhoto = useCallback(async (index: number, file: File | null) => {

    setError(null);

    if (!file) { setSlotFile(index, null); return; }

    setConvertingSlot(index);

    try {

      const jpeg = await fileToUploadJpeg(file);

      const nextSlots = [...photoSlots];

      nextSlots[index] = jpeg;

      setPhotoSlots(nextSlots);
      setPreviewUrls((prev) => { const u = [...prev]; if (u[index]) URL.revokeObjectURL(u[index]!); u[index] = URL.createObjectURL(jpeg); return u; });

      if (index === 0 || (index === 1 && !manufacturer.trim())) {

        void identifyFromPhotos(nextSlots.filter((f): f is File => f != null));

      }

    } catch (err) {

      setSlotFile(index, null);

      setError(err instanceof Error ? err.message : "Could not prepare that photo.");

    } finally { setConvertingSlot(null); }

  }, [photoSlots, manufacturer, setSlotFile, identifyFromPhotos]);




  const addOptionalSlot = useCallback(() => {

    setPhotoSlots((prev) => (prev.length >= MAX_PHOTOS ? prev : [...prev, null]));

  }, []);



  const removeOptionalSlot = useCallback((index: number) => {

    setPhotoSlots((prev) => {

      if (index < MIN_PHOTOS) { const next = [...prev]; next[index] = null; setPreviewUrls((u) => { const c = [...u]; if (c[index]) URL.revokeObjectURL(c[index]!); c[index] = null; return c; }); return next; }

      setPreviewUrls((u) => { if (u[index]) URL.revokeObjectURL(u[index]!); return u.filter((_, i) => i !== index); });
      return prev.filter((_, i) => i !== index);

    });

  }, []);



  useEffect(() => {

    if (!SITE_KEY || document.querySelector('script[src*="turnstile"]')) return;

    const s = document.createElement("script");

    s.src = "https://cloudflare.com";

    s.async = true;

    document.head.appendChild(s);

  }, []);

  useEffect(() => {

    if (!SITE_KEY) return;

    const render = () => {

      const el = document.getElementById("cf-turnstile");

      if (!el || !window.turnstile) return false;

      window.turnstile.render(el, { sitekey: SITE_KEY, callback: (t) => setTurnstileToken(t), "expired-callback": () => setTurnstileToken(null) });

      return true;

    };

    if (render()) return;

    const id = window.setInterval(() => { if (render()) window.clearInterval(id); }, 200);

    return () => window.clearInterval(id);

  }, []);




  const runEstimate = useCallback(async (signal?: AbortSignal) => {

    const make = manufacturer.trim(); const mdl = model.trim();

    if (make.length < 2 || mdl.length < 1) { setEstimate(null); return; }

    setEstimating(true);

    try {

      const res = await fetch("/api/trade-in/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manufacturer: make, model: mdl, caliber: caliber.trim() || undefined }), signal });

      if (!signal?.aborted) setEstimate((await res.json()) as EstimateResponse);

    } catch (err) {

      if (!signal?.aborted && !(err instanceof DOMException && err.name === "AbortError")) setEstimate({ ok: false, estimateP25: null, soldCount: 0, label: "", message: "Could not reach estimate. You can still submit." });

    } finally { if (!signal?.aborted) setEstimating(false); }

  }, [manufacturer, model, caliber]);




  useEffect(() => { const ac = new AbortController(); const t = window.setTimeout(() => void runEstimate(ac.signal), 450); return () => { window.clearTimeout(t); ac.abort(); }; }, [runEstimate]);



  async function onSubmit(e: FormEvent) {

    e.preventDefault(); setError(null);

    if (selectedPhotos.length < MIN_PHOTOS) { setError(`Add at least ${MIN_PHOTOS} photos.`); return; }

    setSubmitting(true);

    try {

      const fd = new FormData();

      fd.set("manufacturer", manufacturer); fd.set("model", model); fd.set("caliber", caliber); fd.set("serialNumber", serialNumber);

      fd.set("customerName", customerName); fd.set("customerEmail", customerEmail); fd.set("customerPhone", customerPhone); fd.set("notes", notes);

      if (turnstileToken) fd.set("turnstileToken", turnstileToken);

      for (const f of selectedPhotos.slice(0, MAX_PHOTOS)) { const jpeg = await fileToUploadJpeg(f); if (isHeicLike(jpeg)) throw new Error(`Photo "${f.name}" is still HEIC.`); fd.append("photos", jpeg); }

      const res = await fetch("/api/trade-in/submit", { method: "POST", body: fd });

      const data = await res.json();

      if (!res.ok || !data.ok) { setError(data.error || "Submit failed"); return; }

      setDoneId(data.id ?? "ok");

    } catch (err) { setError(err instanceof Error ? err.message : "Submit failed"); } finally { setSubmitting(false); }

  }



  if (doneId) {

    return (

      <main className="mx-auto max-w-lg px-4 py-12">

        <h1 className="text-2xl font-semibold tracking-tight text-desk-text">Request received</h1>

        <p className="mt-3 text-sm text-desk-muted">

          Thanks - Modular Gunworks received your trade-in request{doneId !== "ok" ? <> (<span className="font-mono text-desk-text">{doneId.slice(0, 8)}</span>…)</> : null}. We will contact you after reviewing the photos. Any number shown was a soft estimate only, not a binding offer.

        </p>

        <a href="https://modulargunworks.com" className="mt-8 inline-block rounded-md bg-desk-accent px-4 py-2 text-sm font-medium text-white">Back to Modular Gunworks</a>

      </main>

    );

  }




  return (

    <main className="mx-auto max-w-2xl px-4 py-8">

      <h1 className="text-2xl font-semibold tracking-tight text-desk-text">Sell or Trade Your Firearm</h1>

      <p className="mt-1 text-sm text-desk-muted">Upload at least 2 photos first - our AI auto-fills your firearm details and shows an instant market & trade-in estimate.</p>

      <form onSubmit={onSubmit} className="mt-6 space-y-6">

        <section className="rounded-lg border border-desk-border bg-desk-surface p-4">

          <div className="flex items-center justify-between">

            <h2 className="text-sm font-medium text-desk-text">1. Firearm Photos ({photoCount}/{MAX_PHOTOS})</h2>


            {photoSlots.length < MAX_PHOTOS && (

              <button type="button" onClick={addOptionalSlot} className="text-xs text-desk-accent hover:underline">+ Add photo slot</button>

            )}

          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">

            {photoSlots.map((file, idx) => (

              <div key={idx} className="rounded border border-desk-border bg-desk-bg p-2.5 text-xs">

                <div className="flex items-center justify-between text-desk-muted">

                  <span>{SLOT_LABELS[idx] ?? `Photo ${idx + 1}`}</span>

                  {(file || idx >= MIN_PHOTOS) && (

                    <button type="button" onClick={() => removeOptionalSlot(idx)} className="text-red-400 hover:underline">Remove</button>

                  )}

                </div>

                <input type="file" accept="image/*" onChange={(e) => void onPickPhoto(idx, e.target.files?.[0] ?? null)} className="mt-1.5 block w-full text-xs text-desk-text" />

                {convertingSlot === idx && <p className="mt-1 text-amber-400">Converting photo…</p>}

                {file && convertingSlot !== idx && (<div className="mt-1.5 flex items-center gap-2">{previewUrls[idx] && <img src={previewUrls[idx]!} alt={file.name} className="h-12 w-12 rounded border border-desk-border object-cover" />}<p className="truncate text-emerald-400">Ready: {file.name}</p></div>)}

              </div>

            ))}

          </div>

          {(identifying || aiStatus) && (

            <div className="mt-3 rounded border border-desk-accent/40 bg-desk-accent/10 px-3 py-2 text-xs text-desk-text">

              {identifying ? "Scanning firearm photos with Vision AI…" : aiStatus}

            </div>

          )}

        </section>




        <section className="rounded-lg border border-desk-border bg-desk-surface p-4 space-y-3">

          <h2 className="text-sm font-medium text-desk-text">2. Firearm Details</h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

            <input required value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer (e.g. Glock, Sig Sauer) *" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

            <input required value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model / Variant (e.g. G19 Gen 5 MOS) *" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

            <input value={caliber} onChange={(e) => setCaliber(e.target.value)} placeholder="Caliber (e.g. 9mm, .308 Win)" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

            <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Serial number (optional)" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

          </div>

          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Condition, box/magazines, optics, upgrades…" className="w-full rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

          {(estimating || estimate) && (

            <div className="rounded border border-desk-border bg-desk-bg p-3 text-xs">

              {estimating ? <p className="text-desk-muted">Checking recent market comps…</p> : estimate && (

                <div className="space-y-2">

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">

                    <div className="rounded border border-desk-border/70 bg-desk-surface p-2.5">

                      <div className="text-[11px] uppercase tracking-wide text-desk-muted">Est. Fair Market Value</div>

                      <div className="mt-0.5 text-base font-semibold text-desk-text">

                        {estimate.fmvMedian != null ? `$${estimate.fmvMedian.toFixed(0)}` : "Pending review"}

                        {estimate.fmvLow != null && estimate.fmvHigh != null && (

                          <span className="ml-1.5 text-xs font-normal text-desk-muted">(${estimate.fmvLow.toFixed(0)}–${estimate.fmvHigh.toFixed(0)})</span>

                        )}

                      </div>

                    </div>

                    <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-2.5">

                      <div className="text-[11px] uppercase tracking-wide text-emerald-300">Est. Modular Gunworks Offer</div>

                      <div className="mt-0.5 text-base font-semibold text-emerald-300">

                        {estimate.estimateP25 != null ? `$${estimate.estimateP25.toFixed(0)}` : "Manual quote"}

                      </div>

                    </div>

                  </div>

                  <p className="text-desk-muted">{estimate.message}</p>

                </div>

              )}

            </div>

          )}

        </section>




        <section className="rounded-lg border border-desk-border bg-desk-surface p-4 space-y-3">

          <h2 className="text-sm font-medium text-desk-text">3. Contact Information</h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

            <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Your name *" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

            <input required type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="Email *" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

            <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Phone (optional)" className="rounded border border-desk-border bg-desk-bg px-3 py-2 text-sm text-desk-text" />

          </div>

          {SITE_KEY && <div id="cf-turnstile" className="pt-1" />}

          {error && <p className="text-xs text-red-400">{error}</p>}

          <button type="submit" disabled={submitting || !photosOk} className="w-full rounded-md bg-desk-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">

            {submitting ? "Submitting…" : photosOk ? "Submit Trade-In Request" : `Add at least ${MIN_PHOTOS} photos to submit`}

          </button>

        </section>

      </form>

    </main>

  );

}

