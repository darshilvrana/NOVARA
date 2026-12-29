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

export function detectAdapter(url: string): { adapter: SiteAdapter; info: AdapterInfo } {
  const healthMap = loadHealthMap();
  for (const adapter of ADAPTERS) {
    if (adapter.matchUrl(url)) {
      return {
        adapter,
        info: {
          id: adapter.id,
          name: adapter.name,
          description: adapter.description,
          domains: adapter.domains,
          capabilities: adapter.capabilities,
          isGeneric: adapter.isGeneric,
          health: healthMap[adapter.id] ?? defaultHealth(adapter.id),
        },
      };
    }
  }
  const fallback = ADAPTERS[ADAPTERS.length - 1];
  return {
    adapter: fallback,
    info: {
      id: fallback.id,
      name: fallback.name,
      description: fallback.description,
      domains: fallback.domains,
      capabilities: fallback.capabilities,
      isGeneric: true,
      health: healthMap[fallback.id] ?? defaultHealth(fallback.id),
    },
  };
}

export function listAdapters(): AdapterInfo[] {
  const healthMap = loadHealthMap();
  return ADAPTERS.map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    domains: a.domains,
    capabilities: a.capabilities,
    isGeneric: a.isGeneric,
    health: healthMap[a.id] ?? defaultHealth(a.id),
  }));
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
