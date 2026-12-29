import type { Express } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { createServerlessDb, storedObjects } from "@novara/database";
import {
  createPresignedDownload,
  createPresignedUpload,
  deleteStoredObject,
  headStoredObject,
  isStorageConfigured,
  StorageValidationError,
} from "@novara/storage";
import { completeUploadSchema, presignUploadSchema } from "@novara/validation";
import { rateLimit, requireAuth, type AuthedRequest } from "./middleware";

export function registerStorageRoutes(app: Express) {
  app.post("/api/v1/storage/presign", requireAuth, rateLimit("storage-presign", 25, 60_000), async (req: AuthedRequest, res, next) => {
    try {
      const parsed = presignUploadSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      if (!isStorageConfigured()) {
        return res.status(503).json({
          error: {
            code: "STORAGE_NOT_CONFIGURED",
            message: "Cloud object storage is disabled or not configured in this environment.",
          },
        });
      }

      const presigned = await createPresignedUpload({
        ownerUserId: req.user!.id,
        kind: parsed.data.kind,
        filename: parsed.data.filename,
        contentType: parsed.data.contentType,
        sizeBytes: parsed.data.sizeBytes,
      });
      res.json(presigned);
    } catch (err) {
      if (err instanceof StorageValidationError) {
        return res.status(err.status).json({ error: { code: "STORAGE_VALIDATION_ERROR", message: err.message } });
      }
      next(err);
    }
  });

  app.post("/api/v1/storage/complete", requireAuth, rateLimit("storage-complete", 25, 60_000), async (req: AuthedRequest, res, next) => {
    try {
      const parsed = completeUploadSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
      }
      if (!isStorageConfigured()) {
        return res.status(503).json({ error: { code: "STORAGE_NOT_CONFIGURED", message: "Object storage is not configured." } });
      }

      const { objectKey, kind, contentType, sizeBytes, checksumSha256, verifyRemoteHead } = parsed.data;
      const isPrivate = kind === "epub" || kind === "manuscript" || kind === "backup";
      const expectedPrefix = `${isPrivate ? "private" : "public"}/${kind}/${req.user!.id}/`;
      if (!objectKey.startsWith(expectedPrefix)) {
        return res.status(403).json({
          error: { code: "FORBIDDEN_OBJECT_KEY", message: "Object key does not match your user isolation prefix." },
        });
      }

      let finalSize = sizeBytes;
      if (verifyRemoteHead) {
        const head = await headStoredObject(objectKey);
        if (head.contentLength > 0) finalSize = head.contentLength;
      }

      const db = createServerlessDb();
      const [record] = await db
        .insert(storedObjects)
        .values({
          ownerUserId: req.user!.id,
          provider: process.env.STORAGE_PROVIDER || "r2",
          bucket: process.env.STORAGE_BUCKET!,
          objectKey,
          kind,
          contentType,
          sizeBytes: finalSize,
          checksumSha256: checksumSha256 ?? null,
          isPrivate,
        })
        .returning();

      res.status(201).json({ object: record });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/storage/:objectId/download-url", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      if (!isStorageConfigured()) {
        return res.status(503).json({ error: { code: "STORAGE_NOT_CONFIGURED", message: "Object storage is not configured." } });
      }
      const db = createServerlessDb();
      const [obj] = await db
        .select()
        .from(storedObjects)
        .where(and(eq(storedObjects.id, String(req.params.objectId)), isNull(storedObjects.deletedAt)))
        .limit(1);

      if (!obj) {
        return res.status(404).json({ error: { code: "NOT_FOUND", message: "Stored object not found." } });
      }
      if (obj.isPrivate && obj.ownerUserId !== req.user!.id) {
        return res.status(403).json({ error: { code: "FORBIDDEN", message: "You do not own this private object." } });
      }

      const signed = await createPresignedDownload({
        objectKey: obj.objectKey,
        downloadFilename: obj.objectKey.split("/").pop(),
        isPrivate: obj.isPrivate,
      });
      res.json(signed);
    } catch (err) {
      next(err);
    }
  });

  app.delete("/api/v1/storage/:objectId", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const db = createServerlessDb();
      const [obj] = await db
        .select()
        .from(storedObjects)
        .where(and(eq(storedObjects.id, String(req.params.objectId)), eq(storedObjects.ownerUserId, req.user!.id)))
        .limit(1);

      if (!obj) {
        return res.status(404).json({ error: { code: "NOT_FOUND", message: "Stored object not found." } });
      }
      if (isStorageConfigured()) {
        await deleteStoredObject(obj.objectKey);
      }
      await db.update(storedObjects).set({ deletedAt: new Date() }).where(eq(storedObjects.id, obj.id));
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });
}
