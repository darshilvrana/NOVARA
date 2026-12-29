export type CatalogKind = "original" | "authorized_import" | "external_discovery";
export type RightsStatus = "original_owner" | "authorized_license" | "metadata_only";
export type ArchiveMode =
  | "full"
  | "range"
  | "latest"
  | "missing"
  | "update"
  | "metadata_only";
export type ArchiveDestination = "library" | "private_archive" | "local" | "epub";
export type ArchiveJobStatus =
  | "pending"
  | "running"
  | "paused"
  | "completed"
  | "completed_with_errors"
  | "cancelled"
  | "failed";
export type StorageObjectKind = "epub" | "cover" | "manuscript" | "avatar" | "banner" | "backup";
export type UserRole = "reader" | "author" | "moderator" | "admin";

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface SafeUserSummary {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
  isPublicProfile: boolean;
  createdAt: string;
}

export interface StoredObjectRef {
  id: string;
  bucket: string;
  objectKey: string;
  kind: StorageObjectKind;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string | null;
  isPrivate: boolean;
  ownerUserId: string;
}

export function getAvailabilityForKind(kind: CatalogKind) {
  if (kind === "original") {
    return {
      badge: "Original Work",
      actionLabel: "Read on NOVARA",
      readableOnNovara: true,
    } as const;
  }
  if (kind === "authorized_import") {
    return {
      badge: "Authorized Import",
      actionLabel: "Read on NOVARA",
      readableOnNovara: true,
    } as const;
  }
  return {
    badge: "External Source",
    actionLabel: "Read at Original Source",
    readableOnNovara: false,
  } as const;
}

export function normalizeUrlForIdentity(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = "";
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "ref", "fbclid"]) {
      u.searchParams.delete(k);
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = u.pathname.replace(/\/+$/, "");
    const search = u.searchParams.toString();
    return `${u.protocol}//${host}${pathname}${search ? `?${search}` : ""}`;
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, "");
  }
}

export function normalizeNovelUrlForIdentity(rawUrl: string): string {
  return normalizeUrlForIdentity(rawUrl).replace(/(\/novel\/[a-z0-9]+)_\d+(\.html)$/i, "$1$2");
}

export function extractSourceNovelId(url: string, adapterId: string): string | null {
  if (adapterId === "wuxiabox") {
    const m = url.match(/\/novel\/([a-zA-Z0-9]+?)(?:_\d+)?\.html/i);
    return m ? `wuxiabox:${m[1].toLowerCase()}` : null;
  }
  if (adapterId === "fanmtl") {
    const m = url.match(/\/novel\/([^/?#]+?)(?:\.html)?$/i);
    return m ? `fanmtl:${m[1].toLowerCase()}` : null;
  }
  if (adapterId === "wtrlab") {
    const m = url.match(/\/serie-(\d+)/i) || url.match(/\/novel\/(\d+)(?:\/|$|\?)/i);
    return m ? `wtrlab:${m[1]}` : null;
  }
  return null;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function slugifyText(input: string): string {
  const s = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return s || "novel";
}

export type LogLevel = "debug" | "info" | "warn" | "error";

const REDACT_KEYS = new Set([
  "password",
  "passwordhash",
  "passwordsalt",
  "token",
  "tokenhash",
  "cookie",
  "authorization",
  "secret",
  "secretaccesskey",
  "databaseurl",
  "directurl",
]);

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value
      .replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/gi, "$1***$2")
      .replace(/(bearer\s+)[A-Za-z0-9._\-]+/gi, "$1***");
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => scrubValue(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : scrubValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function createLogger(service: string) {
  const emit = (level: LogLevel, msg: string, meta?: Record<string, unknown>) => {
    const entry = {
      ts: new Date().toISOString(),
      level,
      service,
      msg,
      ...(meta ? { meta: scrubValue(meta) } : {}),
    };
    const line = JSON.stringify(entry);
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  };
  return {
    debug: (msg: string, meta?: Record<string, unknown>) => emit("debug", msg, meta),
    info: (msg: string, meta?: Record<string, unknown>) => emit("info", msg, meta),
    warn: (msg: string, meta?: Record<string, unknown>) => emit("warn", msg, meta),
    error: (msg: string, meta?: Record<string, unknown>) => emit("error", msg, meta),
  };
}
