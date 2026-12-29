export type WorkKind = "original" | "authorized_import";
export type WorkStatus = "draft" | "pending_review" | "published" | "rejected" | "archived";
export type ChapterPublishStatus = "draft" | "scheduled" | "published";

export interface PublishedWork {
  id: string;
  slug: string;
  ownerUserId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  kind: WorkKind;
  title: string;
  synopsis: string;
  coverUrl: string;
  genres: string[];
  tags: string[];
  language: string;
  contentWarnings: string[];
  publicationStatus: "Ongoing" | "Completed" | "Hiatus";
  workflowStatus: WorkStatus;
  rightsConfirmed: boolean;
  rightsStatement: string;
  sourceAttribution: string;
  views: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublishedChapter {
  id: string;
  workId: string;
  number: number;
  title: string;
  contentHtml: string;
  wordCount: number;
  status: ChapterPublishStatus;
  scheduledFor: string | null;
  revisionCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublishingReport {
  id: string;
  workId: string;
  reporterUserId: string | null;
  reason: string;
  detail: string;
  status: "open" | "reviewed" | "resolved";
  createdAt: string;
}

export interface PublishingDB {
  works: PublishedWork[];
  chapters: PublishedChapter[];
  reports: PublishingReport[];
}
