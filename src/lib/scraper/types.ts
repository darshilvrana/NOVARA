export type AdapterStatus = "healthy" | "degraded" | "untested" | "blocked";

export type SourceCompatibilityState =
  | "supported_accessible"
  | "supported_login_restricted"
  | "unsupported"
  | "temporarily_unavailable"
  | "metadata_only_chapters_unavailable"
  | "partial_availability"
  | "layout_changed";

export type SourceAccessCode =
  | "login_required"
  | "anti_bot"
  | "rate_limited"
  | "not_found"
  | "timeout"
  | "layout_changed"
  | "network_error"
  | "unsupported_content";

export interface AdapterCompatibility {
  state: SourceCompatibilityState;
  label: string;
  reason: string;
  alternatives: string[];
}

export interface AdapterCapabilities {
  metadata: boolean;
  chapters: boolean;
  pagination: boolean;
  content: boolean;
  requiresBrowserFallback: boolean;
}

export interface SourceHealth {
  adapterId: string;
  status: AdapterStatus;
  lastMetadataOkAt: string | null;
  lastChapterOkAt: string | null;
  lastContentOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  totalAttempts: number;
  totalFailures: number;
}

export interface AdapterInfo {
  id: string;
  name: string;
  description: string;
  domains: string[];
  capabilities: AdapterCapabilities;
  compatibility: AdapterCompatibility;
  isGeneric: boolean;
  health?: SourceHealth;
}

export interface ExtractedMetadata {
  title: string;
  author: string;
  coverUrl: string;
  description: string;
  genres: string[];
  status: string;
  chapterCount?: number;
  canonicalUrl: string;
  adapterId: string;
  adapterName: string;
}

export interface DiscoveredChapter {
  index: number;
  number: number;
  title: string;
  url: string;
}

export interface ExtractedChapterContent {
  title: string;
  html: string;
  wordCount: number;
  hash: string;
  images: string[];
  url: string;
}

export interface CleanedContent {
  html: string;
  wordCount: number;
  hash: string;
  images: string[];
}

export interface ChapterDiscoveryResult {
  chapters: DiscoveredChapter[];
  total: number;
  duplicatesRemoved: number;
  missingNumbers: number[];
  canonicalUrl: string;
  adapterId: string;
  adapterName: string;
}

export type JobStatus =
  | "pending"
  | "running"
  | "paused"
  | "completed"
  | "cancelled"
  | "failed";

export type ChapterJobStatus =
  | "pending"
  | "scraping"
  | "completed"
  | "failed"
  | "skipped";

export interface JobChapter {
  index: number;
  number: number;
  title: string;
  url: string;
  status: ChapterJobStatus;
  wordCount?: number;
  hash?: string;
  content?: string | null;
  images?: string[];
  error?: string | null;
  retries: number;
  scrapedAt?: string | null;
}

export interface JobOptions {
  concurrency: number;
  delayMinMs: number;
  delayMaxMs: number;
  maxRetries: number;
  incremental?: boolean;
  existingUrls?: string[];
  existingHashes?: string[];
}

export interface JobProgress {
  total: number;
  completed: number;
  skipped: number;
  failed: number;
  current: number;
}

export interface ArchiveJobRecord {
  id: string;
  ownerUserId?: string | null;
  sharedNovelId?: string | null;
  archiveMode?: "full" | "range" | "latest" | "missing" | "update" | "metadata_only";
  destination?: "library" | "new_archive" | "existing_archive" | "local" | "epub";
  sourceUrl: string;
  adapterId: string;
  adapterName: string;
  novelInfo: {
    title: string;
    author: string;
    coverUrl?: string;
    description?: string;
    genres?: string[];
    status?: string;
  };
  status: JobStatus;
  chapters: JobChapter[];
  options: JobOptions;
  progress: JobProgress;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  error: string | null;
}

export interface ArchiveJobSummary {
  id: string;
  ownerUserId?: string | null;
  sharedNovelId?: string | null;
  archiveMode?: ArchiveJobRecord["archiveMode"];
  destination?: ArchiveJobRecord["destination"];
  sourceUrl: string;
  adapterId: string;
  adapterName: string;
  novelInfo: ArchiveJobRecord["novelInfo"];
  status: JobStatus;
  progress: JobProgress;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  error: string | null;
}
