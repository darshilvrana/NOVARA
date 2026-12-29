import { z } from "zod";

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine((raw) => {
    try {
      const u = new URL(raw);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Only HTTP and HTTPS URLs are permitted");

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

export const catalogQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  kind: z.enum(["original", "authorized_import", "external_discovery"]).optional(),
  genre: z.string().trim().max(48).optional(),
  source: z.string().trim().max(48).optional(),
  sort: z.enum(["recent", "popular", "chapters", "updated"]).default("recent"),
});

export const catalogMatchSchema = z.object({
  url: safeHttpUrlSchema,
  adapterId: z.string().trim().max(40).optional(),
  title: z.string().trim().max(200).optional(),
});

export const registerUserSchema = z.object({
  email: z.string().trim().email().max(160).toLowerCase(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/, "Username may only contain letters, numbers, underscores, and hyphens"),
  displayName: z.string().trim().min(1).max(60),
  password: z.string().min(8).max(128),
});

export const loginUserSchema = z.object({
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(128),
});

export const createArchiveJobSchema = z.object({
  sourceUrl: safeHttpUrlSchema,
  archiveMode: z
    .enum(["full", "range", "latest", "missing", "update", "metadata_only"])
    .default("range"),
  destination: z.enum(["library", "private_archive", "local", "epub"]).default("private_archive"),
  registerPublicDiscovery: z.boolean().default(true),
  novelInfo: z.object({
    title: z.string().trim().min(1).max(200),
    author: z.string().trim().max(120).default("Unknown Author"),
    coverUrl: safeHttpUrlSchema.optional().or(z.literal("")),
    description: z.string().max(4000).default(""),
    genres: z.array(z.string().trim().max(40)).max(12).default([]),
    status: z.string().trim().max(40).default("Unknown"),
  }),
  chapters: z
    .array(
      z.object({
        index: z.number().int().min(1),
        number: z.number().int().min(1),
        title: z.string().trim().min(1).max(240),
        url: safeHttpUrlSchema,
      })
    )
    .min(1)
    .max(500),
  options: z
    .object({
      concurrency: z.number().int().min(1).max(3).default(1),
      delayMinMs: z.number().int().min(300).max(5000).default(700),
      delayMaxMs: z.number().int().min(400).max(8000).default(1400),
      maxRetries: z.number().int().min(0).max(5).default(2),
    })
    .optional(),
});

export const archiveJobActionSchema = z.object({
  action: z.enum(["pause", "resume", "cancel", "retry"]),
});

export const createPublishedWorkSchema = z.object({
  title: z.string().trim().min(2).max(140),
  synopsis: z.string().trim().max(4000).default(""),
  coverUrl: safeHttpUrlSchema.optional().or(z.literal("")),
  genres: z.array(z.string().trim().max(40)).max(8).default([]),
  tags: z.array(z.string().trim().max(40)).max(16).default([]),
  language: z.string().trim().min(2).max(20).default("en"),
  contentWarnings: z.array(z.string().trim().max(60)).max(8).default([]),
  kind: z.enum(["original", "authorized_import"]).default("original"),
  publicationStatus: z.enum(["Ongoing", "Completed", "Hiatus"]).default("Ongoing"),
  rightsConfirmed: z.literal(true, {
    message: "You must explicitly confirm that you own or are authorized to publish this work.",
  }),
  rightsStatement: z.string().trim().max(600).default(""),
  sourceAttribution: z.string().trim().max(300).default(""),
});

export const createPublishedChapterSchema = z.object({
  number: z.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(180),
  rawContent: z.string().min(10).max(250_000),
  status: z.enum(["draft", "scheduled", "published"]).default("draft"),
  scheduledFor: z.string().datetime().nullable().optional(),
});

export const createReportSchema = z.object({
  targetType: z.enum(["novel", "chapter", "review", "user"]),
  targetId: z.string().uuid(),
  reason: z.enum(["copyright", "unauthorized_import", "spam", "harassment", "metadata_error", "other"]),
  details: z.string().trim().min(10).max(2000),
});

export const presignUploadSchema = z.object({
  kind: z.enum(["epub", "cover", "manuscript", "avatar", "banner", "backup"]),
  filename: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[a-zA-Z0-9._\- ]+$/, "Filename contains unsupported characters"),
  contentType: z.enum([
    "application/epub+zip",
    "application/json",
    "image/jpeg",
    "image/png",
    "image/webp",
    "text/plain",
    "text/markdown",
  ]),
  sizeBytes: z.number().int().min(1).max(25 * 1024 * 1024),
  novelId: z.string().uuid().optional(),
});

export const completeUploadSchema = z.object({
  objectKey: z.string().trim().min(5).max(400),
  kind: z.enum(["epub", "cover", "manuscript", "avatar", "banner", "backup"]),
  contentType: z.enum([
    "application/epub+zip",
    "application/json",
    "image/jpeg",
    "image/png",
    "image/webp",
    "text/plain",
    "text/markdown",
  ]),
  sizeBytes: z.number().int().min(1).max(25 * 1024 * 1024),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  verifyRemoteHead: z.boolean().default(true),
});

export const reviewSchema = z.object({
  novelId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(2).max(140),
  body: z.string().trim().min(10).max(5000),
  hasSpoilers: z.boolean().default(false),
});

export const collectionSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(600).default(""),
  isPublic: z.boolean().default(false),
});
