import type {
  AdapterInfo,
  ArchiveJobRecord,
  ArchiveJobSummary,
  ChapterDiscoveryResult,
  DiscoveredChapter,
  ExtractedMetadata,
  JobOptions,
} from "@/lib/scraper/types";

export class ArchiveAPIError extends Error {
  status: number;
  blocked: boolean;
  code?: string;
  adapter?: AdapterInfo;
  constructor(message: string, status: number, blocked = false, code?: string, adapter?: AdapterInfo) {
    super(message);
    this.name = "ArchiveAPIError";
    this.status = status;
    this.blocked = blocked;
    this.code = code;
    this.adapter = adapter;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/archive${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ArchiveAPIError(
      typeof data.error === "string" ? data.error : `Request failed (HTTP ${res.status})`,
      res.status,
      Boolean(data.blocked),
      typeof data.code === "string" ? data.code : undefined,
      data.adapter && typeof data.adapter === "object" ? (data.adapter as AdapterInfo) : undefined
    );
  }
  return data as T;
}

export const archiveAPI = {
  getAdapters: () => request<{ adapters: AdapterInfo[] }>("/adapters"),

  detect: (url: string) =>
    request<{ adapter: AdapterInfo; url: string }>("/detect", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),

  extractMetadata: (url: string) =>
    request<{ metadata: ExtractedMetadata; adapter: AdapterInfo }>("/metadata", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),

  discoverChapters: (url: string) =>
    request<ChapterDiscoveryResult>("/chapters", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),

  listJobs: () => request<{ jobs: ArchiveJobSummary[] }>("/jobs"),

  createJob: (payload: {
    sourceUrl: string;
    novelInfo: ArchiveJobRecord["novelInfo"];
    chapters: DiscoveredChapter[];
    options?: Partial<JobOptions>;
  }) =>
    request<{ jobId: string; job: ArchiveJobSummary }>("/jobs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getJob: (jobId: string) =>
    request<{
      job: Omit<ArchiveJobRecord, "chapters"> & {
        chapters: Omit<ArchiveJobRecord["chapters"][number], "content">[];
      };
    }>(`/jobs/${encodeURIComponent(jobId)}`),

  jobAction: (jobId: string, action: "start" | "pause" | "resume" | "cancel" | "retry") =>
    request<{ success: boolean }>(`/jobs/${encodeURIComponent(jobId)}`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }),

  getJobChapters: (jobId: string) =>
    request<{
      chapters: {
        index: number;
        number: number;
        title: string;
        url: string;
        content: string;
        wordCount: number;
        hash: string;
        images: string[];
        scrapedAt: string;
      }[];
    }>(`/jobs/${encodeURIComponent(jobId)}/chapters`),

  deleteJob: (jobId: string) =>
    request<{ success: boolean }>(`/jobs/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
    }),
};
