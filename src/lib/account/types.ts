export type LibraryCategory =
  | "reading"
  | "plan_to_read"
  | "completed"
  | "on_hold"
  | "dropped"
  | "archived";

export type NotificationCategory =
  | "novel_update"
  | "reading"
  | "community"
  | "account"
  | "announcement";

export interface NotificationPreferences {
  enabled: boolean;
  novelUpdates: boolean;
  readingReminders: boolean;
  community: boolean;
  account: boolean;
  announcements: boolean;
  emailEnabled: boolean; // false/informational unless email provider configured
}

export interface ReadingPreferences {
  fontFamily: "serif" | "sans" | "dyslexic-friendly";
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  background: "void" | "midnight" | "sepia" | "paper";
  autoScrollSpeed: number;
  autoNextChapter: boolean;
  showProgressBar: boolean;
  smartQuotes: boolean;
}

export interface AppearancePreferences {
  theme: "dark" | "light" | "system";
  density: "comfortable" | "compact";
  reducedMotion: boolean;
  highContrast: boolean;
  fontScale: number;
  language: "en";
}

export interface UserPreferences {
  notifications: NotificationPreferences;
  reading: ReadingPreferences;
  appearance: AppearancePreferences;
}

export interface UserAccountRecord {
  id: string;
  email: string;
  emailVerified: boolean;
  username: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl: string;
  bannerGradient: [string, string];
  favoriteGenres: string[];
  profileVisibility: "public" | "private";
  activityPublic: boolean;
  passwordHash: string;
  passwordSalt: string;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface SafeUser {
  id: string;
  email: string;
  emailVerified: boolean;
  username: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl: string;
  bannerGradient: [string, string];
  favoriteGenres: string[];
  profileVisibility: "public" | "private";
  activityPublic: boolean;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface PublicProfile {
  username: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl: string;
  bannerGradient: [string, string];
  favoriteGenres: string[];
  profileVisibility: "public" | "private";
  activityPublic: boolean;
  createdAt: string;
  stats?: {
    novelsInLibrary: number;
    completedNovels: number;
    chaptersRead: number;
    reviewsCount: number;
    collectionsCount: number;
    achievementsUnlocked: number;
  };
}

export interface UserSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent: string;
  deviceLabel: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface SafeSession {
  id: string;
  deviceLabel: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  current: boolean;
}

export interface NotificationItem {
  id: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  description: string;
  href: string;
  read: boolean;
  dedupeKey?: string;
  createdAt: string;
}

export interface LibraryEntry {
  id: string;
  userId: string;
  novelSlug: string;
  category: LibraryCategory;
  favorite: boolean;
  priority: "low" | "normal" | "high";
  notes: string;
  progressChapter: number;
  addedAt: string;
  updatedAt: string;
}

export interface ReadingHistoryEntry {
  id: string;
  userId: string;
  novelSlug: string;
  novelTitle: string;
  chapterNumber: number;
  chapterTitle: string;
  progressPct: number;
  durationSec: number;
  readAt: string;
}

export interface ReadingEvent {
  id: string;
  userId: string;
  novelSlug: string;
  chapterNumber: number;
  genres: string[];
  durationSec: number;
  completedChapter: boolean;
  timestamp: string;
}

export interface CollectionRecord {
  id: string;
  userId: string;
  slug: string;
  name: string;
  description: string;
  visibility: "public" | "private";
  novelSlugs: string[];
  coverGradient: [string, string];
  createdAt: string;
  updatedAt: string;
}

export interface ReviewRecord {
  id: string;
  userId: string;
  novelSlug: string;
  rating: number;
  title: string;
  body: string;
  hasSpoilers: boolean;
  helpfulUserIds: string[];
  reportsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingGoalsRecord {
  userId: string;
  dailyChapters: number;
  weeklyChapters: number;
  monthlyChapters: number;
  annualNovels: number;
  updatedAt: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  category: "reading" | "completion" | "streak" | "exploration" | "community";
  target: number;
  icon: "book" | "trophy" | "flame" | "compass" | "message" | "layers" | "star";
}

export interface UserAchievementRecord {
  userId: string;
  achievementId: string;
  unlockedAt: string;
}

export interface AccountDatabase {
  users: UserAccountRecord[];
  sessions: UserSessionRecord[];
  notifications: NotificationItem[];
  library: LibraryEntry[];
  history: ReadingHistoryEntry[];
  events: ReadingEvent[];
  collections: CollectionRecord[];
  reviews: ReviewRecord[];
  goals: ReadingGoalsRecord[];
  achievements: UserAchievementRecord[];
}

export function defaultUserPreferences(): UserPreferences {
  return {
    notifications: {
      enabled: true,
      novelUpdates: true,
      readingReminders: true,
      community: true,
      account: true,
      announcements: true,
      emailEnabled: false,
    },
    reading: {
      fontFamily: "serif",
      fontSize: 19,
      lineHeight: 1.85,
      contentWidth: 680,
      background: "void",
      autoScrollSpeed: 40,
      autoNextChapter: false,
      showProgressBar: true,
      smartQuotes: true,
    },
    appearance: {
      theme: "dark",
      density: "comfortable",
      reducedMotion: false,
      highContrast: false,
      fontScale: 1,
      language: "en",
    },
  };
}
