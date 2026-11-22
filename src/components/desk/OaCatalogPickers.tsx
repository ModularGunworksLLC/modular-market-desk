
"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CatalogCombobox } from "@/components/desk/CatalogCombobox";

type CatalogItem = { id: number; name: string; isCommon?: boolean; modelCount?: number; caliberCount?: number; soldCount?: number; soldP25?: number | null; soldMedian?: number | null };

export type OaPickSelection = { manufacturerId: number; manufacturer: string; modelId: number; model: string; caliberId: number; caliber: string; condition: "NEW" | "USED" };

type ExtPick = { manufacturer?: string; model?: string; caliber?: string; seq?: number } | null;

type Props = { condition: string; resetKey?: number; externalPick?: ExtPick; onPick: (sel: OaPickSelection) => void };

function bucket(c: string): "NEW" | "USED" { return c === "new" ? "NEW" : "USED"; }

function norm(s: string) { return s.toLowerCase().replace(/[^a-z0-9]/g, ""); }


export function OaCatalogPickers({ condition, resetKey, externalPick, onPick }: Props) {

  const cond = bucket(condition);

  const [manufacturers, setManufacturers] = useState<CatalogItem[]>([]);

  const [models, setModels] = useState<CatalogItem[]>([]);

  const [calibers, setCalibers] = useState<CatalogItem[]>([]);

  const [mfrId, setMfrId] = useState<number | "">("");

  const [modelId, setModelId] = useState<number | "">("");

  const [caliberId, setCaliberId] = useState<number | "">("");

  const [error, setError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);

  const lastPickKey = useRef(""), savedNames = useRef({ mfr: "", mod: "", cal: "" }), onPickRef = useRef(onPick);

  onPickRef.current = onPick;

  useEffect(() => {

    if (!externalPick?.manufacturer && !externalPick?.model) return;

    const mfr = externalPick.manufacturer ?? "", rawMod = externalPick.model ?? "";

    const strippedMod = mfr && rawMod.toLowerCase().startsWith(mfr.toLowerCase()) ? rawMod.slice(mfr.length).trim() : rawMod;

    savedNames.current = { mfr, mod: strippedMod || rawMod, cal: externalPick.caliber ?? "" };

    if (manufacturers.length && mfr) {

      const hit = manufacturers.find((x) => norm(x.name) === norm(mfr)) ?? manufacturers.find((x) => norm(x.name).includes(norm(mfr)) || norm(mfr).includes(norm(x.name)));

      if (hit) setMfrId(hit.id);

    }

  }, [externalPick, manufacturers]);


  useEffect(() => {

    setLoading(true); setError(null);

    fetch(`/api/oa/catalog?level=manufacturers&condition=${cond}`).then(async (r) => {

      const j = (await r.json()) as { items?: CatalogItem[]; error?: string };

      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);

      const list = j.items ?? []; setManufacturers(list);

      if (savedNames.current.mfr) { const m = list.find((x) => norm(x.name) === norm(savedNames.current.mfr)); if (m) setMfrId(m.id); }

      if (!list.length) setError("Catalog not synced yet.");

    }).catch((e: Error) => setError(e.message)).finally(() => setLoading(false));

    lastPickKey.current = "";

  }, [cond, resetKey]);

  useEffect(() => {

    if (!mfrId) { setModels([]); setModelId(""); setCalibers([]); setCaliberId(""); return; }

    const mObj = manufacturers.find((x) => x.id === mfrId); if (mObj) savedNames.current.mfr = mObj.name;

    fetch(`/api/oa/catalog?level=models&condition=${cond}&manufacturerId=${mfrId}`).then(async (r) => {

      const list = ((await r.json()) as { items?: CatalogItem[] }).items ?? []; setModels(list);

      const target = norm(savedNames.current.mod);

      const match = target ? (list.find((x) => norm(x.name) === target) ?? list.find((x) => norm(x.name).includes(target) || target.includes(norm(x.name)))) : null;

      setModelId(match ? match.id : ""); if (!match) { setCalibers([]); setCaliberId(""); }

    }).catch(() => setModels([]));

  }, [cond, mfrId, manufacturers]);


  useEffect(() => {

    if (!modelId) { setCalibers([]); setCaliberId(""); return; }

    const mObj = models.find((x) => x.id === modelId); if (mObj) savedNames.current.mod = mObj.name;

    fetch(`/api/oa/catalog?level=calibers&condition=${cond}&modelId=${modelId}`).then(async (r) => {

      const cals = ((await r.json()) as { items?: CatalogItem[] }).items ?? []; setCalibers(cals);

      const target = norm(savedNames.current.cal);

      const match = target ? (cals.find((x) => norm(x.name) === target) ?? cals.find((x) => norm(x.name).includes(target) || target.includes(norm(x.name)))) : null;

      if (match) setCaliberId(match.id); else if (cals.length === 1 && cals) setCaliberId(cals[0]?.id ?? ""); else setCaliberId("");

    }).catch(() => setCalibers([]));

  }, [cond, modelId, models]);

  useEffect(() => {

    if (typeof mfrId !== "number" || typeof modelId !== "number" || typeof caliberId !== "number") return;

    const mfr = manufacturers.find((m) => m.id === mfrId), mod = models.find((m) => m.id === modelId), cal = calibers.find((c) => c.id === caliberId);

    if (!mfr || !mod || !cal) return;

    savedNames.current = { mfr: mfr.name, mod: mod.name, cal: cal.name };

    const key = `${cond}:${mfr.id}:${mod.id}:${cal.id}`; if (key === lastPickKey.current) return; lastPickKey.current = key;

    onPickRef.current({ manufacturerId: mfr.id, manufacturer: mfr.name, modelId: mod.id, model: mod.name, caliberId: cal.id, caliber: cal.name, condition: cond });

  }, [mfrId, modelId, caliberId, manufacturers, models, calibers, cond]);


  const selectedCaliber = useMemo(() => calibers.find((c) => c.id === caliberId) ?? null, [calibers, caliberId]);

  const makeItems = useMemo(() => {

    const common = manufacturers.filter((m) => m.isCommon), rest = manufacturers.filter((m) => !m.isCommon);

    return (common.length ? [...common, ...rest] : manufacturers).map((m) => ({ id: m.id, name: m.name, hint: m.modelCount != null ? `${m.modelCount} models` : undefined }));

  }, [manufacturers]);

  const modelItems = useMemo(() => models.map((m) => ({ id: m.id, name: m.name, hint: m.caliberCount != null ? `${m.caliberCount} cal` : undefined })), [models]);

  return (<div className="col-span-2 space-y-2 rounded-md border border-desk-border bg-desk-panel2/60 p-3">

    <div className="flex items-baseline justify-between gap-2"><h3 className="text-xs font-semibold uppercase tracking-wide text-desk-muted">Market Catalog (Make → Model → Caliber)</h3><span className="text-[10px] text-desk-muted">{cond} comps</span></div>

    {loading && <p className="text-xs text-desk-muted">Loading manufacturers…</p>}

    {error && <p className="text-xs text-desk-nogo">{error}</p>}

    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">

      <CatalogCombobox label="Make" items={makeItems} value={mfrId} onChange={setMfrId} placeholder="Search make…" disabled={!manufacturers.length} />

      <CatalogCombobox label="Model" items={modelItems} value={modelId} onChange={setModelId} placeholder={mfrId ? "Search model…" : "Pick make first"} disabled={!models.length} />

      <div><label className="field-label">Caliber</label><select className="field-input" value={caliberId === "" ? "" : String(caliberId)} onChange={(e) => setCaliberId(e.target.value ? Number(e.target.value) : "")} disabled={!calibers.length}><option value="">{modelId ? "Select caliber…" : "Pick model first"}</option>{calibers.map((c) => (<option key={c.id} value={c.id}>{c.name}{c.soldCount ? ` · ${c.soldCount} sold` : ""}</option>))}</select></div>

    </div>

    {selectedCaliber && <p className="text-[11px] text-desk-go">Ready — {selectedCaliber.soldCount ? `${selectedCaliber.soldCount} verified comps found` : "Catalog item matched"}.</p>}

  </div>);

}

