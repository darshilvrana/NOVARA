export type CatalogKind =
  | "original"            // User-created original work (readable on NOVARA)
  | "authorized_import"   // Imported with verified rights/license (readable on NOVARA)
  | "external_discovery"; // External source metadata listing only (external link, NO chapter text)

export type AvailabilityLabel =
  | "Read on NOVARA"
  | "Authorized Import"
  | "Metadata Only"
  | "Read at Original Source";

export interface SharedNovelSource {
  id: string;
  adapterId: string;
  adapterName: string;
  sourceUrl: string;
  canonicalUrl: string;
  aliases: string[];
  sourceNovelId: string | null;
  available: boolean;
  lastVerifiedAt: string;
  lastError: string | null;
}

export interface SharedChapterIndexEntry {
  number: number;
  index: number;
  title: string;
  sourceUrl: string;
  adapterId: string;
  canonicalKey: string; // e.g. `${number}:${normalizedTitle}`
  fingerprint: string | null; // SHA-256 content hash only (NO chapter text stored!)
  wordCount: number | null;
  available: boolean;
  hasAuthorizedContent: boolean;
  discoveredAt: string;
  lastVerifiedAt: string;
}

export interface ArchiveContribution {
  id: string;
  contributorUserId: string; // never exposed publicly
  sourceUrl: string;
  adapterId: string;
  chaptersIndexed: number;
  timestamp: string;
}

export interface SourceScanRecord {
  id: string;
  novelId: string;
  sourceUrl: string;
  adapterId: string;
  adapterName: string;
  chaptersFound: number;
  newChapters: number;
  missingDetected: number;
  status: "ok" | "blocked" | "error";
  error: string | null;
  scannedAt: string;
}

export interface RightsDeclaration {
  status: "self_original" | "licensed_import" | "metadata_only" | "pending_review" | "takedown";
  declarationText: string;
  evidenceNote?: string;
  verifiedByAdmin: boolean;
  declaredByUserId: string | null;
  declaredAt: string;
}

export interface SharedNovelRecord {
  id: string;
  slug: string;
  kind: CatalogKind;
  title: string;
  normalizedTitle: string;
  author: string;
  description: string;
  coverUrl: string;
  genres: string[];
  tags: string[];
  language: string;
  status: string; // Ongoing, Completed, Hiatus, Draft, etc.
  incompleteMetadata: boolean;
  rights: RightsDeclaration;
  sources: SharedNovelSource[];
  chapterIndex: SharedChapterIndexEntry[];
  contributions: ArchiveContribution[];
  latestChapterNumber: number;
  latestChapterTitle: string | null;
  totalIndexedChapters: number;
  discoveryCount: number;
  followCount: number;
  ownerUserId: string | null; // set for community/original works
  createdAt: string;
  updatedAt: string;
  lastVerifiedAt: string;
}

export interface NovelFollowRecord {
  userId: string;
  novelId: string; // SharedNovelRecord.id OR static catalog slug
  novelSlug: string;
  novelTitle: string;
  createdAt: string;
}

export interface SharedCatalogDB {
  novels: SharedNovelRecord[];
  scans: SourceScanRecord[];
  follows: NovelFollowRecord[];
  backfilledJobIds: string[];
}

export function getAvailabilityForKind(kind: CatalogKind): {
  badge: string;
  actionLabel: AvailabilityLabel;
  readableOnNovara: boolean;
} {
  if (kind === "original") {
    return { badge: "Original Work", actionLabel: "Read on NOVARA", readableOnNovara: true };
  }
  if (kind === "authorized_import") {
    return { badge: "Authorized Import", actionLabel: "Read on NOVARA", readableOnNovara: true };
  }
  return { badge: "External Source", actionLabel: "Read at Original Source", readableOnNovara: false };
}

export interface PublicSharedNovelView {
  id: string;
  slug: string;
  kind: CatalogKind;
  badge: string;
  actionLabel: AvailabilityLabel;
  readableOnNovara: boolean;
  title: string;
  author: string;
  description: string;
  coverUrl: string;
  genres: string[];
  tags: string[];
  language: string;
  status: string;
  incompleteMetadata: boolean;
  primarySourceName: string | null;
  primarySourceUrl: string | null;
  sources: {
    adapterId: string;
    adapterName: string;
    sourceUrl: string;
    available: boolean;
    lastVerifiedAt: string;
  }[];
  totalIndexedChapters: number;
  latestChapterNumber: number;
  latestChapterTitle: string | null;
  discoveryCount: number;
  followCount: number;
  createdAt: string;
  updatedAt: string;
  lastVerifiedAt: string;
}
