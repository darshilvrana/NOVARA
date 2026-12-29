import crypto from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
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

export class StorageNotConfiguredError extends Error {
  constructor(message = "Object storage (R2/S3) is not configured.") {
    super(message);
    this.name = "StorageNotConfiguredError";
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

export function validateUploadInput(input: {
  kind: StorageObjectKind;
  filename: string;
  contentType: string;
  sizeBytes: number;
}, cfg: ObjectStorageConfig = loadObjectStorageConfig()): {
  sanitizedFilename: string;
  isPrivate: boolean;
} {
  const allowedMimes = ALLOWED_MIME_BY_KIND[input.kind];
  if (!allowedMimes || !allowedMimes.has(input.contentType)) {
    throw new StorageValidationError(
      `Content-Type "${input.contentType}" is not permitted for "${input.kind}" uploads.`,
      415
    );
  }
  const maxKindBytes = Math.min(cfg.maxUploadBytes, MAX_BYTES_BY_KIND[input.kind]);
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    throw new StorageValidationError("File size must be a positive integer.", 400);
  }
  if (input.sizeBytes > maxKindBytes) {
    throw new StorageValidationError(
      `File exceeds limit for ${input.kind} (${Math.round(maxKindBytes / 1024 / 1024)} MB).`,
      413
    );
  }
  return {
    sanitizedFilename: sanitizeFilename(input.filename),
    isPrivate: PRIVATE_KINDS.has(input.kind),
  };
}

export function buildIsolatedObjectKey(
  kind: StorageObjectKind,
  ownerUserId: string,
  sanitizedFilename: string
): string {
  const scope = PRIVATE_KINDS.has(kind) ? "private" : "public";
  return `${scope}/${kind}/${ownerUserId}/${crypto.randomUUID()}-${sanitizedFilename}`;
}

export function createS3Client(cfg: ObjectStorageConfig = loadObjectStorageConfig()): S3Client {
  if (!isStorageConfigured(cfg)) {
    throw new StorageNotConfiguredError();
  }
  return new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint || undefined,
    // Path-style avoids virtual-host DNS issues with custom R2 / local S3 test endpoints
    forcePathStyle: Boolean(cfg.endpoint),
    credentials: {
      accessKeyId: cfg.accessKeyId!,
      secretAccessKey: cfg.secretAccessKey!,
    },
  });
}

export async function createPresignedUpload(
  params: {
    ownerUserId: string;
    kind: StorageObjectKind;
    filename: string;
    contentType: string;
    sizeBytes: number;
    expiresInSeconds?: number;
  },
  cfg: ObjectStorageConfig = loadObjectStorageConfig()
) {
  const validated = validateUploadInput(params, cfg);
  const client = createS3Client(cfg);
  const objectKey = buildIsolatedObjectKey(
    params.kind,
    params.ownerUserId,
    validated.sanitizedFilename
  );
  const expiresIn = Math.max(60, Math.min(900, params.expiresInSeconds ?? 300));

  const command = new PutObjectCommand({
    Bucket: cfg.bucket!,
    Key: objectKey,
    ContentType: params.contentType,
    ContentLength: params.sizeBytes,
    Metadata: {
      "owner-user-id": params.ownerUserId,
      kind: params.kind,
    },
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn });
  return {
    provider: cfg.provider,
    bucket: cfg.bucket!,
    objectKey,
    uploadUrl,
    expiresInSeconds: expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    isPrivate: validated.isPrivate,
    contentType: params.contentType,
    sizeBytes: params.sizeBytes,
  };
}

export async function createPresignedDownload(
  params: {
    objectKey: string;
    downloadFilename?: string;
    isPrivate: boolean;
    expiresInSeconds?: number;
  },
  cfg: ObjectStorageConfig = loadObjectStorageConfig()
) {
  const client = createS3Client(cfg);
  const expiresIn = Math.max(30, Math.min(600, params.expiresInSeconds ?? 180));
  const command = new GetObjectCommand({
    Bucket: cfg.bucket!,
    Key: params.objectKey,
    ResponseContentDisposition: params.downloadFilename
      ? `attachment; filename="${sanitizeFilename(params.downloadFilename)}"`
      : undefined,
  });

  const downloadUrl = await getSignedUrl(client, command, { expiresIn });
  return {
    downloadUrl,
    expiresInSeconds: expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    isPrivate: params.isPrivate,
  };
}

export async function headStoredObject(objectKey: string, cfg = loadObjectStorageConfig()) {
  const client = createS3Client(cfg);
  const res = await client.send(
    new HeadObjectCommand({
      Bucket: cfg.bucket!,
      Key: objectKey,
    })
  );
  return {
    contentLength: res.ContentLength ?? 0,
    contentType: res.ContentType ?? "application/octet-stream",
    eTag: res.ETag ?? null,
  };
}

export async function putBufferObject(
  params: {
    ownerUserId: string;
    kind: StorageObjectKind;
    filename: string;
    contentType: string;
    body: Uint8Array | Buffer;
  },
  cfg = loadObjectStorageConfig()
) {
  const validated = validateUploadInput(
    {
      kind: params.kind,
      filename: params.filename,
      contentType: params.contentType,
      sizeBytes: params.body.byteLength,
    },
    cfg
  );
  const client = createS3Client(cfg);
  const objectKey = buildIsolatedObjectKey(
    params.kind,
    params.ownerUserId,
    validated.sanitizedFilename
  );
  const checksumSha256 = crypto.createHash("sha256").update(params.body).digest("hex");

  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket!,
      Key: objectKey,
      Body: params.body,
      ContentType: params.contentType,
      ContentLength: params.body.byteLength,
      Metadata: {
        "owner-user-id": params.ownerUserId,
        kind: params.kind,
        "sha256": checksumSha256,
      },
    })
  );

  return {
    provider: cfg.provider,
    bucket: cfg.bucket!,
    objectKey,
    sizeBytes: params.body.byteLength,
    checksumSha256,
    isPrivate: validated.isPrivate,
  };
}

export async function deleteStoredObject(objectKey: string, cfg = loadObjectStorageConfig()) {
  const client = createS3Client(cfg);
  await client.send(
    new DeleteObjectCommand({
      Bucket: cfg.bucket!,
      Key: objectKey,
    })
  );
}
