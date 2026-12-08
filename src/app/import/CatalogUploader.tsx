"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

interface ImportResult {
  vendorName: string;
  parsed: number;
  upserted: number;
  skipped: number;
  debug?: {
    detectedDelimiter: string;
    columnCount: number;
    resolvedColumns: Record<string, string>;
    missingPriceColumn: boolean;
  };
}

async function readJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Unexpected response (${res.status}). Import may still be running on the server.`);
  }
}

export function CatalogUploader({ vendors }: { vendors: { value: string; label: string }[] }) {
  const router = useRouter();
  const [vendor, setVendor] = useState(vendors[0]?.value ?? "lipseys");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function poll(jobId: string): Promise<ImportResult> {
    for (let i = 0; i < 900; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const res = await fetch(`/api/catalogs/import/status?jobId=${encodeURIComponent(jobId)}`);
      const payload = await readJsonSafe(res);
      if (!res.ok) throw new Error(String(payload.error ?? `HTTP ${res.status}`));
      if (payload.status === "error") throw new Error(String(payload.error ?? "Import failed"));
      if (payload.status === "done") return payload.result as ImportResult;
      setStatusLine(`Importing… (${String(payload.status)})`);
    }
    throw new Error("Import still running — check back shortly.");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Choose a CSV file first.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    setStatusLine("Uploading…");
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("vendor", vendor);
      const res = await fetch("/api/catalogs/import", { method: "POST", body: fd });
      const payload = await readJsonSafe(res);
      if (!res.ok) throw new Error(String(payload.error ?? `HTTP ${res.status}`));
      const jobId = String(payload.jobId ?? "");
      const final = jobId ? await poll(jobId) : (payload as unknown as ImportResult);
      setResult(final);
      setStatusLine(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatusLine(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="field-label">Distributor</label>
          <select className="field-input" value={vendor} onChange={(e) => setVendor(e.target.value)}>
            {vendors.length === 0 && <option value="">Seed presets first</option>}
            {vendors.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label">CSV file</label>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="field-input file:mr-3 file:rounded file:border-0 file:bg-desk-border file:px-2 file:py-1 file:text-desk-text"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={busy || vendors.length === 0}
        className="rounded-md bg-desk-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Streaming & upserting..." : "Import catalog"}
      </button>

      {statusLine && <p className="text-sm text-desk-muted">{statusLine}</p>}
      {error && <p className="text-sm text-desk-nogo">{error}</p>}
      {result && (
        <div
          className={`rounded-md border p-3 text-sm ${
            result.upserted > 0
              ? "border-desk-go/40 bg-desk-go/10"
              : "border-desk-nogo/40 bg-desk-nogo/10"
          }`}
        >
          <span
            className={`font-semibold capitalize ${result.upserted > 0 ? "text-desk-go" : "text-desk-nogo"}`}
          >
            {result.vendorName}
          </span>
          : <span className="num">{result.upserted}</span> upserted,{" "}
          <span className="num">{result.parsed}</span> parsed,{" "}
          <span className="num">{result.skipped}</span> skipped.
          {result.debug && (
            <p className="mt-2 text-xs text-desk-muted">
              Detected <span className="font-mono">{result.debug.detectedDelimiter}</span> delimiter,{" "}
              <span className="num">{result.debug.columnCount}</span> columns.
              {result.debug.missingPriceColumn
                ? " No price column matched."
                : ""}
              {Object.keys(result.debug.resolvedColumns || {}).length > 0 && (
                <>
                  {" "}
                  Mapped:{" "}
                  {Object.entries(result.debug.resolvedColumns)
                    .map(([k, v]) => `${k}→${v}`)
                    .join(", ")}
                </>
              )}
            </p>
          )}
        </div>
      )}
      <p className="text-[11px] text-desk-muted">
        Large files import in the background so the browser is not cut off by proxy timeouts.
      </p>
    </form>
  );
}
