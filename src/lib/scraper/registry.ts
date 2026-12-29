import type { AdapterInfo, SourceHealth } from "./types";
import type { SiteAdapter } from "./adapters/base";
import { WuxiaBoxAdapter } from "./adapters/wuxiabox";
import { FanMTLAdapter } from "./adapters/fanmtl";
import { WTRLabAdapter } from "./adapters/wtrlab";
import { GenericAdapter } from "./adapters/generic";
import { readJsonFile, writeJsonFile } from "./storage";

const ADAPTERS: SiteAdapter[] = [
  new WuxiaBoxAdapter(),
  new FanMTLAdapter(),
  new WTRLabAdapter(),
  new GenericAdapter(), // always last fallback
];

const HEALTH_FILE = "source-health.json";

function defaultHealth(adapterId: string): SourceHealth {
  return {
    adapterId,
    status: "untested",
    lastMetadataOkAt: null,
    lastChapterOkAt: null,
    lastContentOkAt: null,
    lastError: null,
    lastErrorAt: null,
    totalAttempts: 0,
    totalFailures: 0,
  };
}

function loadHealthMap(): Record<string, SourceHealth> {
  return readJsonFile<Record<string, SourceHealth>>(HEALTH_FILE, {});
}

function buildCompatibility(adapter: SiteAdapter, health: SourceHealth) {
  if (adapter.compatibility) {
    // Never mask explicit login restrictions as healthy
    if (adapter.compatibility.state === "supported_login_restricted") {
      return adapter.compatibility;
    }
    if (health.status === "blocked") {
      return {
        ...adapter.compatibility,
        state: "temporarily_unavailable" as const,
        label: "Access Restricted / Blocked",
        reason: health.lastError || adapter.compatibility.reason,
        alternatives:
          adapter.compatibility.alternatives.length > 0
            ? adapter.compatibility.alternatives
            : [
                "Import an authorized EPUB, HTML, or TXT file directly into IndexedDB",
                "Paste authorized chapter text in Guided Import",
              ],
      };
    }
    if (health.status === "degraded") {
      return {
        ...adapter.compatibility,
        state: "layout_changed" as const,
        label: "Extraction Issues Reported",
        reason: health.lastError || adapter.compatibility.reason,
      };
    }
    return adapter.compatibility;
  }
  return {
    state: adapter.isGeneric ? ("unsupported" as const) : ("supported_accessible" as const),
    label: adapter.isGeneric ? "Heuristic Fallback" : "Supported",
    reason: adapter.description,
    alternatives: [],
  };
}

/**
 * Register a custom source adapter at runtime (inserted ahead of GenericAdapter fallback)
 * so new novel websites can be added without modifying the central extraction engine.
 */
export function registerAdapter(adapter: SiteAdapter): void {
  const existingIdx = ADAPTERS.findIndex((a) => a.id === adapter.id);
  if (existingIdx >= 0) {
    ADAPTERS[existingIdx] = adapter;
    return;
  }
  const genericIdx = ADAPTERS.findIndex((a) => a.isGeneric);
  if (genericIdx >= 0) ADAPTERS.splice(genericIdx, 0, adapter);
  else ADAPTERS.push(adapter);
}

export function detectAdapter(url: string): { adapter: SiteAdapter; info: AdapterInfo } {
  const healthMap = loadHealthMap();
  for (const adapter of ADAPTERS) {
    if (adapter.matchUrl(url)) {
      const health = healthMap[adapter.id] ?? defaultHealth(adapter.id);
      return {
        adapter,
        info: {
          id: adapter.id,
          version: adapter.version ?? "1.0.0",
          name: adapter.name,
          description: adapter.description,
          domains: adapter.domains,
          capabilities: adapter.capabilities,
          compatibility: buildCompatibility(adapter, health),
          isGeneric: adapter.isGeneric,
          health,
        },
      };
    }
  }
  const fallback = ADAPTERS[ADAPTERS.length - 1];
  const health = healthMap[fallback.id] ?? defaultHealth(fallback.id);
  return {
    adapter: fallback,
    info: {
      id: fallback.id,
      version: fallback.version ?? "1.0.0",
      name: fallback.name,
      description: fallback.description,
      domains: fallback.domains,
      capabilities: fallback.capabilities,
      compatibility: buildCompatibility(fallback, health),
      isGeneric: true,
      health,
    },
  };
}

export function listAdapters(): AdapterInfo[] {
  const healthMap = loadHealthMap();
  return ADAPTERS.map((a) => {
    const health = healthMap[a.id] ?? defaultHealth(a.id);
    return {
      id: a.id,
      version: a.version ?? "1.0.0",
      name: a.name,
      description: a.description,
      domains: a.domains,
      capabilities: a.capabilities,
      compatibility: buildCompatibility(a, health),
      isGeneric: a.isGeneric,
      health,
    };
  });
}

export function recordAdapterOutcome(
  adapterId: string,
  kind: "metadata" | "chapters" | "content",
  ok: boolean,
  error?: string,
  blocked = false
): void {
  const map = loadHealthMap();
  const h = map[adapterId] ?? defaultHealth(adapterId);
  const now = new Date().toISOString();

  h.totalAttempts += 1;
  if (ok) {
    if (kind === "metadata") h.lastMetadataOkAt = now;
    if (kind === "chapters") h.lastChapterOkAt = now;
    if (kind === "content") h.lastContentOkAt = now;
    h.status = "healthy";
  } else {
    h.totalFailures += 1;
    h.lastError = error ?? "Unknown error";
    h.lastErrorAt = now;
    h.status = blocked ? "blocked" : "degraded";
  }

  map[adapterId] = h;
  writeJsonFile(HEALTH_FILE, map);
}
