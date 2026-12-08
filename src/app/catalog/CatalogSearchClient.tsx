"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { CatalogProductGroup } from "@/lib/catalog-search";
import { PARTS_KEYWORD_FACETS } from "@/lib/catalog-search";
import { usd } from "@/lib/format";
import { vendorLabel } from "@/lib/tracked-vendors";

type SearchResponse = {
  ok: boolean;
  error?: string;
  q: string;
  groups: CatalogProductGroup[];
  rowCount: number;
  groupCount: number;
  categories: string[];
  vendors: string[];
  partsFacets?: typeof PARTS_KEYWORD_FACETS;
};

type ImportStatusPayload = {
  ok?: boolean;
  status?: string;
  error?: string;
  vendorName?: string;
  result?: {
    vendorName?: string;
    parsed?: number;
    upserted?: number;
    skipped?: number;
    debug?: {
      detectedDelimiter?: string;
      columnCount?: number;
      resolvedColumns?: Record<string, string>;
      missingPriceColumn?: boolean;
    };
  } | null;
};

function moneyOrDash(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return "—";
  return usd(n);
}

function evaluateHref(g: CatalogProductGroup): string {
  const params = new URLSearchParams();
  if (g.upc) params.set("upc", g.upc);
  if (g.manufacturer) params.set("manufacturer", g.manufacturer);
  if (g.model) params.set("model", g.model);
  if (g.caliber) params.set("caliber", g.caliber);
  const price = g.bestOffer.effectivePrice;
  if (price > 0) params.set("targetAcquisitionCost", String(price));
  params.set("workflow", "vendor");
  return `/evaluate?${params.toString()}`;
}

async function readJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const snip = text.replace(/\s+/g, " ").slice(0, 120);
    throw new Error(
      res.status >= 500
        ? `Server error (${res.status}). Large imports should stay on “Importing…” — wait and search, or try again when the box is quiet.`
        : `Unexpected response (${res.status}): ${snip || "empty body"}`,
    );
  }
}

type Props = {
  mode?: "platform" | "store";
  canUpload?: boolean;
};

export function CatalogSearchClient({ mode = "platform", canUpload = false }: Props) {
  const isStore = mode === "store";
  const [isCustomer, setIsCustomer] = useState(false);
  useEffect(() => {
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((d) => {
        if (d?.role === "user") setIsCustomer(true);
      })
      .catch(() => {});
  }, []);

  const [q, setQ] = useState("");
  const [vendor, setVendor] = useState("");
  const [category, setCategory] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [searched, setSearched] = useState(false);

  const [uploadVendor, setUploadVendor] = useState("");
  const [replaceVendor, setReplaceVendor] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadFacets = useCallback(async () => {
    try {
      const res = await fetch("/api/catalogs/search?limit=1");
      const body = (await res.json()) as SearchResponse;
      if (res.ok && body.ok !== false) {
        setData((prev) => ({
          ok: true,
          q: "",
          groups: prev?.groups ?? [],
          rowCount: prev?.rowCount ?? 0,
          groupCount: prev?.groupCount ?? 0,
          categories: body.categories ?? [],
          vendors: body.vendors ?? [],
        }));
      }
    } catch {
      /* facets optional */
    }
  }, []);

  useEffect(() => {
    void loadFacets();
  }, [loadFacets]);

  const runSearch = useCallback(async () => {
    const nextQ = q.trim();
    const nextVendor = vendor;
    const nextCategory = category;
    const nextStock = inStockOnly;

    if (!nextQ && !nextVendor && !nextCategory && !nextStock) {
      setError("Enter a UPC / make-model, or pick a vendor or category, then click Search.");
      setSearched(false);
      setData((prev) =>
        prev
          ? { ...prev, groups: [], rowCount: 0, groupCount: 0, q: "" }
          : null,
      );
      return;
    }

    setPending(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nextQ) params.set("q", nextQ);
      if (nextVendor) params.set("vendor", nextVendor);
      if (nextCategory) params.set("category", nextCategory);
      if (nextStock) params.set("inStockOnly", "1");
      params.set("limit", "40");

      const res = await fetch(`/api/catalogs/search?${params.toString()}`);
      const body = (await res.json()) as SearchResponse;
      if (!res.ok || body.ok === false) {
        setError(body.error ?? `HTTP ${res.status}`);
        setData((prev) =>
          prev
            ? { ...prev, groups: [], rowCount: 0, groupCount: 0 }
            : null,
        );
        return;
      }
      setData(body);
      setSearched(true);
    } catch (err) {
      setError((err as Error).message || "Search failed");
    } finally {
      setPending(false);
    }
  }, [q, vendor, category, inStockOnly]);

  async function pollImport(jobId: string): Promise<ImportStatusPayload> {
    for (let i = 0; i < 900; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const res = await fetch(`/api/catalogs/import/status?jobId=${encodeURIComponent(jobId)}`);
      const payload = (await readJsonSafe(res)) as ImportStatusPayload;
      if (!res.ok) throw new Error(String(payload.error ?? `HTTP ${res.status}`));
      if (payload.status === "done" || payload.status === "error") return payload;
      setUploadResult(`Importing… (${payload.status ?? "running"})`);
    }
    throw new Error("Import is still running. Check Catalog search in a few minutes.");
  }

  async function onUpload(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setUploadError("Choose a CSV file first.");
      return;
    }
    if (!uploadVendor.trim()) {
      setUploadError("Type the vendor / distributor name for this CSV.");
      return;
    }
    setUploadBusy(true);
    setUploadError(null);
    setUploadResult("Uploading file…");
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("vendor", uploadVendor.trim());
      if (replaceVendor) fd.set("replace", "1");
      const res = await fetch("/api/catalogs/import", { method: "POST", body: fd });
      const payload = await readJsonSafe(res);
      if (!res.ok) throw new Error(String(payload.error ?? `HTTP ${res.status}`));

      const jobId = String(payload.jobId ?? "");
      if (!jobId) {
        // Legacy sync response fallback
        setUploadResult(
          `${vendorLabel(String(payload.vendorName ?? uploadVendor))}: ${payload.upserted ?? 0} upserted, ${payload.parsed ?? 0} parsed, ${payload.skipped ?? 0} skipped.`,
        );
      } else {
        setUploadResult("Import accepted — processing in background…");
        const done = await pollImport(jobId);
        if (done.status === "error") throw new Error(done.error || "Import failed");
        const r = done.result;
        const mapped = r?.debug?.resolvedColumns
          ? Object.entries(r.debug.resolvedColumns)
              .map(([k, v]) => `${k}→${v}`)
              .join(", ")
          : "";
        setUploadResult(
          [
            `${vendorLabel(String(r?.vendorName ?? done.vendorName ?? uploadVendor))}: ${r?.upserted ?? 0} upserted, ${r?.parsed ?? 0} parsed, ${r?.skipped ?? 0} skipped.`,
            replaceVendor ? "Replaced previous rows for this vendor." : "",
            mapped ? `Mapped: ${mapped}` : "",
            r?.debug?.missingPriceColumn ? "Warning: no price column matched." : "",
          ]
            .filter(Boolean)
            .join(" "),
        );
      }
      if (fileRef.current) fileRef.current.value = "";
      await loadFacets();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
      setUploadResult(null);
    } finally {
      setUploadBusy(false);
    }
  }

  async function onDeleteVendor() {
    if (!vendor) {
      setUploadError("Select a vendor in the filter, then remove that vendor’s catalog.");
      return;
    }
    if (!window.confirm(`Delete all catalog rows for “${vendorLabel(vendor)}” from this store?`)) {
      return;
    }
    setDeleteBusy(true);
    setUploadError(null);
    try {
      const res = await fetch(`/api/catalogs/vendor?vendor=${encodeURIComponent(vendor)}`, {
        method: "DELETE",
      });
      const payload = await readJsonSafe(res);
      if (!res.ok) throw new Error(String(payload.error ?? `HTTP ${res.status}`));
      setUploadResult(`Removed ${payload.deleted ?? 0} rows for ${vendorLabel(String(payload.vendorName ?? vendor))}.`);
      setVendor("");
      setSearched(false);
      setData((prev) =>
        prev ? { ...prev, groups: [], rowCount: 0, groupCount: 0 } : prev,
      );
      await loadFacets();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleteBusy(false);
    }
  }

  const categories = data?.categories ?? [];
  const vendors = data?.vendors ?? [];
  const groups = searched ? data?.groups ?? [] : [];
  const hasActiveSearch = searched;

  return (
    <div className="space-y-4">
      {canUpload && (
        <form className="panel space-y-3" onSubmit={onUpload}>
          <div>
            <h2 className="text-sm font-semibold text-desk-text">Upload vendor CSV</h2>
            <p className="text-xs text-desk-muted">
              Type the vendor name that should label this file (e.g. lipseys, chattanooga). Same UPC from
              two vendors shows as two priced offers. Large files import in the background.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="w-full sm:w-56">
              <span className="field-label">Vendor / distributor name</span>
              <input
                className="field-input"
                value={uploadVendor}
                onChange={(e) => setUploadVendor(e.target.value)}
                placeholder="Type vendor name for this CSV"
                required
                autoComplete="off"
              />
            </label>
            <label className="min-w-0 flex-1">
              <span className="field-label">CSV file</span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="field-input file:mr-3 file:rounded file:border-0 file:bg-desk-border file:px-2 file:py-1 file:text-desk-text"
              />
            </label>
            <button
              type="submit"
              disabled={uploadBusy}
              className="shrink-0 rounded-md bg-desk-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {uploadBusy ? "Importing…" : "Upload catalog"}
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-desk-muted">
            <input
              type="checkbox"
              checked={replaceVendor}
              onChange={(e) => setReplaceVendor(e.target.checked)}
            />
            Replace this vendor&apos;s catalog (delete existing rows for that name, then import)
          </label>
          {uploadError && <p className="text-sm text-desk-nogo">{uploadError}</p>}
          {uploadResult && <p className="text-sm text-desk-go">{uploadResult}</p>}
        </form>
      )}

      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <label className="min-w-0 flex-1">
            <span className="field-label">{isStore ? "Search store catalog" : "Search master catalog"}</span>
            <input
              className="field-input font-mono text-sm"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={isStore ? "UPC, SKU, make, model…" : "UPC, SKU, make, model, BCG, barrel…"}
              autoFocus
            />
          </label>
          <label className="w-full lg:w-44">
            <span className="field-label">Vendor</span>
            <select
              className="field-input"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
            >
              <option value="">All vendors</option>
              {vendors.map((v) => (
                <option key={v} value={v}>
                  {vendorLabel(v)}
                </option>
              ))}
            </select>
          </label>
          <label className="w-full lg:w-52">
            <span className="field-label">Category</span>
            <select
              className="field-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-xs text-desk-muted">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
            />
            In stock only
          </label>
          <button
            type="submit"
            className="shrink-0 rounded-md bg-desk-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            disabled={pending}
          >
            {pending ? "Searching…" : "Search"}
          </button>
        </div>

        {canUpload && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={deleteBusy || !vendor}
              onClick={() => void onDeleteVendor()}
              className="rounded-md border border-desk-border px-3 py-1.5 text-xs font-semibold text-desk-muted hover:border-desk-nogo hover:text-desk-nogo disabled:opacity-40"
            >
              {deleteBusy ? "Removing…" : "Remove selected vendor catalog"}
            </button>
            <span className="text-[11px] text-desk-muted">
              Pick a vendor above first (e.g. Store catalog), then remove.
            </span>
          </div>
        )}

        {!isStore && (
          <div className="flex flex-wrap gap-1.5">
            <span className="mr-1 self-center text-[10px] uppercase tracking-wide text-desk-muted">
              Parts
            </span>
            {PARTS_KEYWORD_FACETS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`rounded-md border px-2 py-1 text-xs transition ${
                  q.trim().toLowerCase() === f.q.toLowerCase()
                    ? "border-desk-accent bg-desk-accent/20 text-desk-text"
                    : "border-desk-border text-desk-muted hover:border-desk-accent/50 hover:text-desk-text"
                }`}
                onClick={() => setQ(f.q)}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div className="panel border-desk-nogo text-sm text-desk-nogo">{error}</div>
      )}

      {data && hasActiveSearch && (
        <p className="text-xs text-desk-muted">
          {data.groupCount} product{data.groupCount === 1 ? "" : "s"} · {data.rowCount} catalog row
          {data.rowCount === 1 ? "" : "s"}
          {pending ? " · updating…" : ""}
        </p>
      )}

      {!hasActiveSearch && !pending && (
        <p className="text-sm text-desk-muted">
          {isStore
            ? "Search by UPC or make/model to compare Dealer / MAP / MSRP across vendors. Filters apply when you click Search."
            : "Type a UPC or keyword, set filters, then click Search."}
        </p>
      )}

      <div className="space-y-3">
        {groups.map((g) => (
          <article key={g.groupKey} className="panel overflow-hidden p-0">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-desk-border bg-desk-panel2/40 px-3 py-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-desk-text">{g.label}</h2>
                <p className="mt-0.5 font-mono text-xs text-desk-muted">
                  {[g.manufacturer, g.model, g.caliber].filter(Boolean).join(" · ")}
                  {g.upc ? ` · UPC ${g.upc}` : ""}
                  {g.category ? ` · ${g.category}` : ""}
                </p>
              </div>
              <div className="text-right">
                <div className="font-mono text-base font-semibold text-desk-go">
                  {isCustomer ? "Specs only" : usd(g.bestOffer.effectivePrice)}
                </div>
                <div className="text-[10px] uppercase tracking-wide text-desk-muted">
                  best dealer @ {vendorLabel(g.bestOffer.vendorName)}
                  {g.bestOffer.inStock ? "" : " (OOS)"}
                </div>
                {!isCustomer && (
                  <div className="mt-0.5 font-mono text-[10px] text-desk-muted">
                    MAP {moneyOrDash(g.bestOffer.mapPrice)} · MSRP {moneyOrDash(g.bestOffer.msrp)}
                  </div>
                )}
                {g.priceSpread != null && g.priceSpread > 0 && (
                  <div className="font-mono text-[10px] text-desk-muted">
                    dealer spread {usd(g.priceSpread)} · {g.vendorCount} vendors
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-[10px] uppercase text-desk-muted">
                  <tr>
                    <th className="px-3 py-1.5">Vendor</th>
                    <th>SKU</th>
                    <th>Dealer</th>
                    <th>MAP</th>
                    <th>MSRP</th>
                    <th>Stock</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {g.offers.map((o) => {
                    const isBest =
                      o.vendorName === g.bestOffer.vendorName
                      && o.effectivePrice === g.bestOffer.effectivePrice;
                    return (
                      <tr
                        key={`${o.vendorName}-${o.id}`}
                        className={`border-t border-desk-border ${isBest ? "bg-desk-go/5" : ""}`}
                      >
                        <td className="px-3 py-1.5 font-sans text-desk-text">
                          {vendorLabel(o.vendorName)}
                          {isBest && (
                            <span className="ml-1.5 text-[10px] font-semibold uppercase text-desk-go">
                              best
                            </span>
                          )}
                        </td>
                        <td className="text-desk-muted">{o.sku || "—"}</td>
                        <td className={isBest ? "font-semibold text-desk-go" : ""}>
                          {isCustomer ? "—" : usd(o.effectivePrice)}
                          {o.onSale && o.salePrice != null && (
                            <span className="ml-1 text-[10px] text-desk-muted">sale</span>
                          )}
                        </td>
                        <td className="text-desk-muted">{isCustomer ? "—" : moneyOrDash(o.mapPrice)}</td>
                        <td className="text-desk-muted">{isCustomer ? "—" : moneyOrDash(o.msrp)}</td>
                        <td>
                          {o.inStock
                            ? o.qty != null
                              ? `qty ${o.qty}`
                              : "in stock"
                            : "—"}
                        </td>
                        <td className="px-3 py-1.5 text-right font-sans">
                          {isBest && (
                            <Link
                              href={evaluateHref(g)}
                              className="text-xs text-desk-accent hover:underline"
                            >
                              Evaluate
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        ))}
      </div>

      {hasActiveSearch && !pending && groups.length === 0 && !error && (
        <p className="text-sm text-desk-muted">
          No catalog hits. Try a UPC, clear category (vendors use different category names), or upload a labeled CSV.
        </p>
      )}
    </div>
  );
}
