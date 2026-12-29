import { count } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { normalizeTitle } from "@novara/shared";
import { createPooledDb } from "./client";
import * as schema from "./schema";

export interface EditorialSeedItem {
  slug: string;
  title: string;
  originalTitle?: string;
  author: string;
  translator?: string;
  synopsis: string;
  genres: string[];
  tags: string[];
  status: string;
  language: string;
  originLanguage: string;
  year: number;
  chapterCount: number;
  rating: number;
  ratingCount: number;
  views: number;
  bookmarks: number;
  popularityRank: number;
  coverGradient: [string, string];
}

export const EDITORIAL_ACHIEVEMENT_SEEDS = [
  { key: "first-chapter", title: "First Page Turned", description: "Read your first chapter on Novara.", category: "reading", threshold: 1 },
  { key: "ten-chapters", title: "Late-Night Reader", description: "Read 10 chapters across the archive.", category: "reading", threshold: 10 },
  { key: "hundred-chapters", title: "Century of Chapters", description: "Complete 100 chapters.", category: "reading", threshold: 100 },
  { key: "first-completed", title: "Series Finisher", description: "Mark your first novel as Completed in your library.", category: "completion", threshold: 1 },
  { key: "streak-7", title: "Seven-Day Streak", description: "Read on 7 consecutive calendar days.", category: "streak", threshold: 7 },
  { key: "genre-explorer", title: "Genre Explorer", description: "Read chapters spanning 5 distinct genres.", category: "exploration", threshold: 5 },
  { key: "curator", title: "Archive Curator", description: "Create 2 custom collections in your account.", category: "community", threshold: 2 },
  { key: "first-review", title: "First Critique", description: "Publish a review for a novel.", category: "community", threshold: 1 },
] as const;

export const EDITORIAL_NOVEL_SEEDS: Omit<
  EditorialSeedItem,
  "slug" | "language" | "chapterCount" | "rating" | "ratingCount" | "views" | "bookmarks" | "popularityRank" | "coverGradient"
>[] = [
  {
    title: "Nine Suns Over Ashvale",
    originalTitle: "灰谷九阳",
    author: "Wren Solmere",
    translator: "Archive Collective",
    synopsis: "Cast out of his clan for a cultivation deviation that should have killed him, Ren Kaizo discovers the deviation isn't a flaw — it's a suppressed bloodline the sects have been hunting for three hundred years. Every step toward power draws the hunters closer.",
    genres: ["Fantasy", "Cultivation", "Action"],
    tags: ["Reincarnation", "Hidden Bloodline", "Sect Politics", "Overpowered MC", "Revenge"],
    status: "ongoing",
    originLanguage: "Chinese",
    year: 2023,
  },
  {
    title: "The Cartographer of Drowned Cities",
    author: "Imogen Faust",
    synopsis: "A surveyor hired to map a flooded metropolis realizes the water is rising on a schedule — and something beneath the old financial district is counting down with it.",
    genres: ["Fantasy", "Mystery", "Horror"],
    tags: ["Slow Burn", "Post-Apocalyptic", "Female Lead", "Eldritch"],
    status: "ongoing",
    originLanguage: "English",
    year: 2024,
  },
  {
    title: "Grey Wire Requiem",
    originalTitle: "グレイワイア鎮魂歌",
    author: "Souta Amagi",
    translator: "Neon Scrolls",
    synopsis: "In a Neo-Osaka where memories are currency, a debt-collector for the black market starts finding his own missing memories inside the people he's supposed to be repossessing from.",
    genres: ["Cyberpunk", "Sci-Fi", "Thriller"],
    tags: ["Amnesia", "Dystopia", "Anti-Hero", "Body Horror", "Corporate Intrigue"],
    status: "ongoing",
    originLanguage: "Japanese",
    year: 2022,
  },
  {
    title: "Sovereign of the Ember Court",
    author: "Callista Rho",
    synopsis: "The seventh daughter of a dying dynasty inherits a throne nobody wants — a court built on a volcano that hasn't erupted in a thousand years because of a promise she never made.",
    genres: ["Fantasy", "Political", "Romance"],
    tags: ["Strong Female Lead", "Court Intrigue", "Slow Burn Romance", "Royalty"],
    status: "completed",
    originLanguage: "English",
    year: 2021,
  },
  {
    title: "The Last Bell of Kaelport",
    originalTitle: "케일포트의 마지막 종",
    author: "Han Seoyul",
    translator: "Lantern & Ink",
    synopsis: "Every soul in Kaelport hears the bell toll once before they die. A bellringer who's heard it toll for herself twice now has to figure out why the dead keep leaving her notes.",
    genres: ["Fantasy", "Mystery", "Drama"],
    tags: ["Time Loop", "Death Flag", "Slice of Life", "Bittersweet"],
    status: "ongoing",
    originLanguage: "Korean",
    year: 2024,
  },
  {
    title: "Iron Bloom Academy",
    author: "Desmond Achebe",
    synopsis: "A war orphan enrolls in the empire's most prestigious mecha-pilot academy under a dead noble's name, only to find the academy's real curriculum is deciding which students survive to graduate.",
    genres: ["Sci-Fi", "Action", "School Life"],
    tags: ["Academy", "Mecha", "Underdog", "Ensemble Cast"],
    status: "ongoing",
    originLanguage: "English",
    year: 2023,
  },
  {
    title: "A Thousand Names for Winter",
    originalTitle: "冬に千の名前",
    author: "Yuzuki Hoshina",
    translator: "Archive Collective",
    synopsis: "A god of winter, bound to a single valley for breaking a vow no one remembers, starts collecting the names travelers give the cold — hoping one of them will finally be a way out.",
    genres: ["Fantasy", "Slice of Life", "Romance"],
    tags: ["Gods", "Slow Burn", "Isekai", "Wholesome"],
    status: "completed",
    originLanguage: "Japanese",
    year: 2020,
  },
  {
    title: "Debt Collector of the Ninth Hell",
    author: "Marguerite Voss",
    synopsis: "Hell outsources its worst accounts to a freelance reaper with a spreadsheet, a grudge against Heaven's audit department, and a client list that includes her own ex-husband.",
    genres: ["Fantasy", "Comedy", "Action"],
    tags: ["Reaper MC", "Dark Comedy", "Anti-Hero", "Bureaucracy"],
    status: "ongoing",
    originLanguage: "English",
    year: 2025,
  },
  {
    title: "The Duke's Seventh Try",
    originalTitle: "공작의 일곱 번째 삶",
    author: "Baek Jiwon",
    translator: "Lantern & Ink",
    synopsis: "Six lives spent perfecting the art of dying gloriously for a kingdom that never thanked him. On his seventh, he decides to try something new: staying alive and letting the kingdom earn it.",
    genres: ["Fantasy", "Regression", "Political"],
    tags: ["Regression", "Male Lead", "Strategy", "Redemption"],
    status: "ongoing",
    originLanguage: "Korean",
    year: 2023,
  },
  {
    title: "Static Between Stars",
    author: "Priya Okonkwo-Lindqvist",
    synopsis: "The last working radio operator on a generation ship picks up a transmission from a planet the ship's own logs insist doesn't exist — sent in her own voice.",
    genres: ["Sci-Fi", "Mystery", "Drama"],
    tags: ["Generation Ship", "Time Paradox", "Female Lead", "Slow Burn"],
    status: "hiatus",
    originLanguage: "English",
    year: 2022,
  },
  {
    title: "Ghostlight Tavern",
    originalTitle: "幽灯酒馆",
    author: "Mo Xianyue",
    translator: "Neon Scrolls",
    synopsis: "A tavern that only opens on the anniversary of its owner's death serves one drink per ghost, one truth per drink, and one very unwelcome living customer who won't stop coming back.",
    genres: ["Fantasy", "Slice of Life", "Horror"],
    tags: ["Ghosts", "Found Family", "Episodic", "Bittersweet"],
    status: "ongoing",
    originLanguage: "Chinese",
    year: 2024,
  },
  {
    title: "The Algorithm Ate My Kingdom",
    author: "Felix Bramante",
    synopsis: "A game designer wakes up as the final boss of the RPG he was fired from before launch — with full access to the dev console and none of the patience for the plot he wrote.",
    genres: ["Fantasy", "Comedy", "LitRPG"],
    tags: ["Reincarnation", "Villain MC", "LitRPG", "Comedy", "Meta"],
    status: "ongoing",
    originLanguage: "English",
    year: 2025,
  },
];

const GRADIENTS: [string, string][] = [
  ["#8b6bff", "#35e7ff"],
  ["#ff6b4a", "#f2c05e"],
  ["#35e7ff", "#4fdc8c"],
  ["#c14fff", "#8b6bff"],
  ["#ff4a8d", "#ff6b4a"],
  ["#4fdc8c", "#35e7ff"],
  ["#f2c05e", "#ff6b4a"],
  ["#6c4cf0", "#c14fff"],
];

export function buildEditorialSeeds(): EditorialSeedItem[] {
  return EDITORIAL_NOVEL_SEEDS.map((s, i) => ({
    ...s,
    slug: s.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
    language: "English",
    chapterCount: 40 + ((i * 37) % 260),
    rating: Number((3.6 + ((i * 13) % 14) / 10).toFixed(1)),
    ratingCount: 400 + ((i * 977) % 12000),
    views: 50000 + ((i * 91121) % 4200000),
    bookmarks: 800 + ((i * 3011) % 60000),
    popularityRank: i + 1,
    coverGradient: GRADIENTS[i % GRADIENTS.length],
  }));
}

/**
 * Repeatable, idempotent seed of NOVARA's curated editorial novel metadata and achievement definitions.
 * Does NOT invent or overwrite user chapter prose.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function seedEditorialCatalog(dbOverride?: PgDatabase<any, typeof schema>) {
  const owned = dbOverride ? null : createPooledDb();
  const db = dbOverride ?? owned!.db;
  const seeds = buildEditorialSeeds();

  try {
    const [{ c: beforeNovels }] = await db.select({ c: count() }).from(schema.novels);
    let upsertedNovels = 0;
    let upsertedAchievements = 0;

    await db.transaction(async (tx) => {
      for (const s of seeds) {
        await tx
          .insert(schema.novels)
          .values({
            slug: s.slug,
            kind: "original",
            workflowStatus: "published",
            title: s.title,
            normalizedTitle: normalizeTitle(s.title),
            author: s.author,
            description: s.synopsis,
            genres: s.genres,
            tags: s.tags,
            language: s.language,
            publicationStatus: s.status.charAt(0).toUpperCase() + s.status.slice(1),
            incompleteMetadata: false,
            isEditorial: true,
            popularityRank: s.popularityRank,
            editorialMeta: {
              originalTitle: s.originalTitle ?? null,
              translator: s.translator ?? null,
              coverGradient: s.coverGradient,
              originLanguage: s.originLanguage,
              rating: s.rating,
              ratingCount: s.ratingCount,
              views: s.views,
              bookmarks: s.bookmarks,
              year: s.year,
            },
            totalIndexedChapters: s.chapterCount,
            latestChapterNumber: s.chapterCount,
          })
          .onConflictDoUpdate({
            target: schema.novels.slug,
            set: {
              title: s.title,
              author: s.author,
              description: s.synopsis,
              genres: s.genres,
              tags: s.tags,
              isEditorial: true,
              popularityRank: s.popularityRank,
              editorialMeta: {
                originalTitle: s.originalTitle ?? null,
                translator: s.translator ?? null,
                coverGradient: s.coverGradient,
                originLanguage: s.originLanguage,
                rating: s.rating,
                ratingCount: s.ratingCount,
                views: s.views,
                bookmarks: s.bookmarks,
                year: s.year,
              },
              updatedAt: new Date(),
            },
          });
        upsertedNovels++;
      }

      for (const a of EDITORIAL_ACHIEVEMENT_SEEDS) {
        await tx
          .insert(schema.achievements)
          .values(a)
          .onConflictDoUpdate({
            target: schema.achievements.key,
            set: {
              title: a.title,
              description: a.description,
              category: a.category,
              threshold: a.threshold,
            },
          });
        upsertedAchievements++;
      }
    });

    const [{ c: afterNovels }] = await db.select({ c: count() }).from(schema.novels);
    return {
      beforeNovels: Number(beforeNovels),
      afterNovels: Number(afterNovels),
      upsertedNovels,
      upsertedAchievements,
    };
  } finally {
    if (owned) await owned.pool.end();
  }
}

const entry = process.argv[1] || "";
if (entry.endsWith("seed-editorial.ts") || entry.endsWith("seed-editorial.js")) {
  seedEditorialCatalog()
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error("Editorial seed failed:", err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
