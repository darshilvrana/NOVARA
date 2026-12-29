import { readJsonFile, writeJsonFile } from "@/lib/scraper/storage";
import type { AccountDatabase, SafeUser, UserAccountRecord } from "./types";

const STORE_FILE = "account-store.json";

function emptyDB(): AccountDatabase {
  return {
    users: [],
    sessions: [],
    notifications: [],
    library: [],
    history: [],
    events: [],
    collections: [],
    reviews: [],
    goals: [],
    achievements: [],
  };
}

export function readAccountDB(): AccountDatabase {
  const data = readJsonFile<Partial<AccountDatabase>>(STORE_FILE, emptyDB());
  return {
    users: Array.isArray(data.users) ? data.users : [],
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    notifications: Array.isArray(data.notifications) ? data.notifications : [],
    library: Array.isArray(data.library) ? data.library : [],
    history: Array.isArray(data.history) ? data.history : [],
    events: Array.isArray(data.events) ? data.events : [],
    collections: Array.isArray(data.collections) ? data.collections : [],
    reviews: Array.isArray(data.reviews) ? data.reviews : [],
    goals: Array.isArray(data.goals) ? data.goals : [],
    achievements: Array.isArray(data.achievements) ? data.achievements : [],
  };
}

export function writeAccountDB(db: AccountDatabase): boolean {
  return writeJsonFile(STORE_FILE, db);
}

export function toSafeUser(u: UserAccountRecord): SafeUser {
  return {
    id: u.id,
    email: u.email,
    emailVerified: u.emailVerified,
    username: u.username,
    displayName: u.displayName,
    bio: u.bio,
    avatarColor: u.avatarColor,
    avatarUrl: u.avatarUrl,
    bannerGradient: u.bannerGradient,
    favoriteGenres: u.favoriteGenres,
    profileVisibility: u.profileVisibility,
    activityPublic: u.activityPublic,
    preferences: u.preferences,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

export function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "collection";
}
