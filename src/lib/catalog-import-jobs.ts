/**
 * In-memory catalog import jobs for async CSV uploads.
 * Survives within one Node process; lost on restart (acceptable on this host).
 */

import type { ImportResult } from "@/lib/csv/importer";

export type CatalogImportJobStatus = "queued" | "running" | "done" | "error";

export type CatalogImportJob = {
  id: string;
  dealerId: string;
  vendorName: string;
  sourceFile: string;
  replace: boolean;
  status: CatalogImportJobStatus;
  createdAt: number;
  updatedAt: number;
  result?: ImportResult;
  error?: string;
};

type Store = {
  jobs: Map<string, CatalogImportJob>;
  /** dealerId or "__global__" -> jobId currently running */
  runningByDealer: Map<string, string>;
};

function store(): Store {
  const g = globalThis as unknown as { __mgwCatalogImportJobs?: Store };
  if (!g.__mgwCatalogImportJobs) {
    g.__mgwCatalogImportJobs = {
      jobs: new Map(),
      runningByDealer: new Map(),
    };
  }
  return g.__mgwCatalogImportJobs;
}

export function normalizeVendorKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/['']/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 64);
}

export function createImportJob(input: {
  dealerId: string;
  vendorName: string;
  sourceFile: string;
  replace: boolean;
}): CatalogImportJob {
  const id = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const now = Date.now();
  const job: CatalogImportJob = {
    id,
    dealerId: input.dealerId,
    vendorName: input.vendorName,
    sourceFile: input.sourceFile,
    replace: input.replace,
    status: "queued",
    createdAt: now,
    updatedAt: now,
  };
  store().jobs.set(id, job);
  return job;
}

export function getImportJob(id: string): CatalogImportJob | null {
  return store().jobs.get(id) ?? null;
}

/** True if this dealer (or the whole host when dealerId is empty admin platform) already has a running import. */
export function hasActiveImport(dealerId: string): boolean {
  const s = store();
  // Host-wide lock: any running job blocks new imports on this small box.
  for (const jobId of s.runningByDealer.values()) {
    const j = s.jobs.get(jobId);
    if (j && (j.status === "queued" || j.status === "running")) return true;
  }
  // Also scan in case map drifted
  for (const j of s.jobs.values()) {
    if (j.status === "queued" || j.status === "running") return true;
  }
  void dealerId;
  return false;
}

export function markImportRunning(job: CatalogImportJob): void {
  job.status = "running";
  job.updatedAt = Date.now();
  store().runningByDealer.set(job.dealerId || "__platform__", job.id);
  store().jobs.set(job.id, job);
}

export function markImportDone(job: CatalogImportJob, result: ImportResult): void {
  job.status = "done";
  job.result = result;
  job.updatedAt = Date.now();
  store().runningByDealer.delete(job.dealerId || "__platform__");
  store().jobs.set(job.id, job);
}

export function markImportError(job: CatalogImportJob, error: string): void {
  job.status = "error";
  job.error = error;
  job.updatedAt = Date.now();
  store().runningByDealer.delete(job.dealerId || "__platform__");
  store().jobs.set(job.id, job);
}

/** Drop jobs older than 2 hours to avoid unbounded growth. */
export function pruneOldImportJobs(): void {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  const s = store();
  for (const [id, j] of s.jobs) {
    if (j.updatedAt < cutoff && j.status !== "running" && j.status !== "queued") {
      s.jobs.delete(id);
    }
  }
}
