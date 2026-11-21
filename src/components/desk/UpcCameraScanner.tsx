
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { BrowserMultiFormatReader } from "@zxing/browser";

import { BarcodeFormat, DecodeHintType } from "@zxing/library";



const HINTS = new Map([[DecodeHintType.POSSIBLE_FORMATS, [

  BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128,

]]]);



export function UpcCameraScanner({ onDetected }: { onDetected: (upc: string) => void }) {

  const [open, setOpen] = useState(false);

  const [status, setStatus] = useState("Starting camera...");

  const [torch, setTorch] = useState(false);

  const [hasTorch, setHasTorch] = useState(false);

  const [camKey, setCamKey] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);

  const trackRef = useRef<MediaStreamTrack | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);



  const stopStream = useCallback(() => {

    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }

    streamRef.current?.getTracks().forEach((t) => t.stop());

    streamRef.current = null;

    trackRef.current = null;

    if (videoRef.current) videoRef.current.srcObject = null;

    setTorch(false);

  }, []);


  const accept = useCallback((raw: string) => {

    const digits = raw.replace(/\D/g, "");

    if (digits.length < 8) return false;

    navigator.vibrate?.(80);

    stopStream();

    setOpen(false);

    onDetected(digits);

    return true;

  }, [onDetected, stopStream]);



  useEffect(() => {

    if (!open) { stopStream(); return; }

    let dead = false;

    (async () => {

      setStatus("Requesting rear camera...");

      setHasTorch(false);

      try {

        const stream = await navigator.mediaDevices.getUserMedia({

          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },

          audio: false,

        });

        if (dead || !videoRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }

        streamRef.current = stream;

        const track = stream.getVideoTracks()[0] ?? null;

        trackRef.current = track;

        const caps = (track?.getCapabilities?.() ?? {}) as Record<string, unknown>;

        if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {

          await track?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});

        }

        if (caps.torch) setHasTorch(true);

        const video = videoRef.current;

        video.srcObject = stream;

        await video.play();

        setStatus("Hold UPC 6–10 in away (or tap Snap Photo)");

        const canvas = document.createElement("canvas");

        const ctx = canvas.getContext("2d");

        const reader = new BrowserMultiFormatReader(HINTS);

        const BD = (window as unknown as { BarcodeDetector?: new (o?: { formats?: string[] }) => { detect: (s: HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;

        const det = BD ? new BD({ formats: ["upc_a", "upc_e", "ean_13", "ean_8", "code_128"] }) : null;

        timerRef.current = setInterval(async () => {

          if (dead || !video.videoWidth || !ctx) return;

          canvas.width = video.videoWidth;

          canvas.height = video.videoHeight;

          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          try {

            if (det) {

              for (const f of await det.detect(canvas)) {

                if (f.rawValue && accept(f.rawValue)) { dead = true; return; }

              }

            }

            const res = reader.decodeFromCanvas(canvas);

            if (res && accept(res.getText())) { dead = true; return; }

          } catch {}

        }, 250);

      } catch (e) {

        if (!dead) setStatus(e instanceof Error ? e.message : "Camera error — use Snap Photo");

      }

    })();

    return () => { dead = true; stopStream(); };

  }, [open, camKey, accept, stopStream]);


  async function onPhotoFile(e: React.ChangeEvent<HTMLInputElement>) {

    const file = e.target.files?.[0];

    e.target.value = "";

    if (!file) { setCamKey((k) => k + 1); return; }

    setStatus("Reading barcode from photo...");

    try {

      const bmp = await createImageBitmap(file, { resizeWidth: 1280, resizeQuality: "high" });

      const canvas = document.createElement("canvas");

      canvas.width = bmp.width;

      canvas.height = bmp.height;

      const ctx = canvas.getContext("2d");

      ctx?.drawImage(bmp, 0, 0);

      bmp.close();

      const BD = (window as unknown as { BarcodeDetector?: new (o?: { formats?: string[] }) => { detect: (s: HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;

      if (BD) {

        for (const f of await new BD({ formats: ["upc_a", "upc_e", "ean_13", "ean_8", "code_128"] }).detect(canvas)) {

          if (f.rawValue && accept(f.rawValue)) return;

        }

      }

      const res = new BrowserMultiFormatReader(HINTS).decodeFromCanvas(canvas);

      if (res && accept(res.getText())) return;

      setStatus("No barcode found — get closer and try again.");

      setCamKey((k) => k + 1);

    } catch {

      setStatus("Could not read barcode — get closer and keep lines sharp.");

      setCamKey((k) => k + 1);

    }

  }



  async function toggleTorch() {

    const t = trackRef.current;

    if (!t) return;

    const next = !torch;

    await t.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).catch(() => {});

    setTorch(next);

  }


  return (

    <>

      <button type="button" onClick={() => setOpen(true)}

        className="shrink-0 rounded-md border border-desk-accent/50 bg-desk-accent/10 px-2.5 py-2 text-xs font-medium text-desk-accent hover:bg-desk-accent/20">

        Scan UPC

      </button>

      {open && (

        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">

          <div className="w-full max-w-md space-y-3 rounded-lg border border-desk-border bg-desk-panel p-4">

            <div className="flex items-center justify-between gap-2">

              <h3 className="text-sm font-semibold text-desk-text">Scan Firearm Box UPC</h3>

              <div className="flex items-center gap-2">

                {hasTorch && (

                  <button type="button" onClick={() => void toggleTorch()}

                    className={`rounded border px-2 py-1 text-xs ${torch ? "border-desk-accent bg-desk-accent/20 text-desk-accent" : "border-desk-border text-desk-muted"}`}>

                    {torch ? "Light On" : "Light"}

                  </button>

                )}

                <button type="button" onClick={() => setOpen(false)} className="rounded border border-desk-border px-2 py-1 text-xs text-desk-muted">Close</button>

              </div>

            </div>

            <div className="relative aspect-[4/3] w-full overflow-hidden rounded bg-black">

              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />

              <div className="pointer-events-none absolute inset-x-4 top-1/2 h-20 -translate-y-1/2 rounded border-2 border-desk-accent" />

            </div>

            <div className="flex items-center justify-between gap-2">

              <p className="text-xs text-desk-muted">{status}</p>

              <label onClick={() => stopStream()} className="shrink-0 cursor-pointer rounded-md border border-desk-accent/50 bg-desk-accent/15 px-3 py-1.5 text-xs font-medium text-desk-accent hover:bg-desk-accent/25">

                Snap Photo

                <input type="file" accept="image/*" capture="environment" onChange={(e) => void onPhotoFile(e)} className="hidden" />

              </label>

            </div>

          </div>

        </div>

      )}

    </>

  );

}

