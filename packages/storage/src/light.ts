import crypto from "node:crypto";
import { loadObjectStorageConfig, type ObjectStorageConfig } from "@novara/config";
import type { StorageObjectKind } from "@novara/shared";

const PRIVATE_KINDS = new Set<StorageObjectKind>(["epub", "manuscript", "backup"]);

const ALLOWED_MIME_BY_KIND: Record<StorageObjectKind, Set<string>> = {
  epub: new Set(["application/epub+zip"]),
  backup: new Set(["application/json"]),
  manuscript: new Set(["text/plain", "text/markdown", "application/json"]),
  cover: new Set(["image/jpeg", "image/png", "image/webp"]),
  avatar: new Set(["image/jpeg", "image/png", "image/webp"]),
  banner: new Set(["image/jpeg", "image/png", "image/webp"]),
};

const MAX_BYTES_BY_KIND: Record<StorageObjectKind, number> = {
  epub: 25 * 1024 * 1024,
  backup: 25 * 1024 * 1024,
  manuscript: 10 * 1024 * 1024,
  cover: 5 * 1024 * 1024,
  avatar: 2 * 1024 * 1024,
  banner: 4 * 1024 * 1024,
};

export class StorageValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "StorageValidationError";
    this.status = status;
  }
}

export function isStorageConfigured(cfg = loadObjectStorageConfig()): boolean {
  return cfg.provider !== "unconfigured" && Boolean(cfg.bucket && cfg.accessKeyId && cfg.secretAccessKey);
}

export function sanitizeFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() || "file";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "file").slice(0, 120);
}

function hmac(key: crypto.BinaryLike, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function signS3QueryUrl(
  method: "PUT" | "GET" | "HEAD" | "DELETE",
  objectKey: string,
  expiresInSeconds: number,
  cfg: ObjectStorageConfig,
  extraQuery: Record<string, string> = {}
): string {
  const endpoint = cfg.endpoint || `https://s3.${cfg.region}.amazonaws.com`;
  const base = new URL(endpoint.replace(/\/+$/, ""));
  const encodedKey = objectKey
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
  const pathPrefix = base.pathname === "/" ? "" : base.pathname.replace(/\/+$/, "");
  const canonicalUri = `${pathPrefix}/${encodeURIComponent(cfg.bucket!)}/${encodedKey}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const queryParams = new URLSearchParams({
    ...extraQuery,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${cfg.accessKeyId!}/${credentialScope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresInSeconds),
    "X-Amz-SignedHeaders": "host",
  });

  // Sort query parameters lexicographically per SigV4 spec
  const sortedEntries = Array.from(queryParams.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const canonicalQuery = sortedEntries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalHeaders = `host:${base.host}\n`;
  const canonicalRequest = `${method}\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\nhost\nUNSIGNED-PAYLOAD`;
  const hashedReq = crypto.createHash("sha256").update(canonicalRequest).digest("hex");
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${hashedReq}`;

  const kDate = hmac(`AWS4${cfg.secretAccessKey!}`, dateStamp);
  const kRegion = hmac(kDate, cfg.region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmac(kSigning, stringToSign).toString("hex");

  return `${base.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function createPresignedUploadLight(
  params: {
    ownerUserId: string;
    kind: StorageObjectKind;
    filename: string;
    contentType: string;
    sizeBytes: number;
    expiresInSeconds?: number;
  },
  cfg = loadObjectStorageConfig()
) {
  if (!isStorageConfigured(cfg)) throw new Error("Object storage (R2/S3) is not configured.");
  const allowedMimes = ALLOWED_MIME_BY_KIND[params.kind];
  if (!allowedMimes || !allowedMimes.has(params.contentType)) {
    throw new StorageValidationError(`Content-Type "${params.contentType}" not permitted for "${params.kind}".`, 415);
  }
  const maxKindBytes = Math.min(cfg.maxUploadBytes, MAX_BYTES_BY_KIND[params.kind]);
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    throw new StorageValidationError("File size must be positive.", 400);
  }
  if (params.sizeBytes > maxKindBytes) {
    throw new StorageValidationError(`File exceeds ${Math.round(maxKindBytes / 1024 / 1024)} MB limit.`, 413);
  }

  const isPrivate = PRIVATE_KINDS.has(params.kind);
  const safeName = sanitizeFilename(params.filename);
  const objectKey = `${isPrivate ? "private" : "public"}/${params.kind}/${params.ownerUserId}/${crypto.randomUUID()}-${safeName}`;
  const expiresIn = Math.max(60, Math.min(900, params.expiresInSeconds ?? 300));
  const uploadUrl = signS3QueryUrl("PUT", objectKey, expiresIn, cfg);

  return {
    provider: cfg.provider,
    bucket: cfg.bucket!,
    objectKey,
    uploadUrl,
    expiresInSeconds: expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    isPrivate,
    contentType: params.contentType,
    sizeBytes: params.sizeBytes,
  };
}

export async function createPresignedDownloadLight(
  params: {
    objectKey: string;
    downloadFilename?: string;
    isPrivate: boolean;
    expiresInSeconds?: number;
  },
  cfg = loadObjectStorageConfig()
) {
  if (!isStorageConfigured(cfg)) throw new Error("Object storage (R2/S3) is not configured.");
  const expiresIn = Math.max(30, Math.min(600, params.expiresInSeconds ?? 180));
  const extra: Record<string, string> = params.downloadFilename
    ? { "response-content-disposition": `attachment; filename="${sanitizeFilename(params.downloadFilename)}"` }
    : {};
  const downloadUrl = signS3QueryUrl("GET", params.objectKey, expiresIn, cfg, extra);
  return {
    downloadUrl,
    expiresInSeconds: expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    isPrivate: params.isPrivate,
  };
}

export async function headStoredObjectLight(objectKey: string, cfg = loadObjectStorageConfig()) {
  if (!isStorageConfigured(cfg)) throw new Error("Object storage (R2/S3) is not configured.");
  const url = signS3QueryUrl("HEAD", objectKey, 60, cfg);
  const res = await fetch(url, { method: "HEAD" });
  if (!res.ok) throw new Error(`Object HEAD failed with HTTP ${res.status}`);
  return {
    contentLength: Number(res.headers.get("content-length") || 0),
    contentType: res.headers.get("content-type") || "application/octet-stream",
  };
}
