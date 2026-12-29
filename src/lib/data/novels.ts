import { Novel, Chapter, Review } from "@/types/novel";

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

function makeChapters(count: number, startDate: string): Chapter[] {
  const titles = [
    "The Gate Remembers", "Ashes of the Ninth Seal", "A Debt Paid in Moonlight",
    "The Mercenary's Silence", "Where Iron Meets Prayer", "The Hollow Court",
    "Echoes Beneath the Spire", "A Name Written in Frost", "The Last Vow",
    "Threads of the Loom", "What the Oracle Withheld", "The Duelist's Reckoning",
  ];
  const list: Chapter[] = [];
  const base = new Date(startDate).getTime();
  for (let i = count; i >= 1; i--) {
    list.push({
      id: `ch-${i}`,
      number: i,
      title: titles[i % titles.length],
      releasedAt: new Date(base - (count - i) * 86400000 * 2).toISOString(),
      words: 1800 + ((i * 137) % 1400),
      isPremium: i > count - 6,
    });
  }
  return list;
}

const REVIEW_BANK: Omit<Review, "id">[] = [
  { user: "Kestrel_Vane", avatarColor: "#8b6bff", rating: 5, body: "The pacing in the back half is relentless — every arc closes a door and opens three more.", createdAt: "2026-06-14", likes: 128, replies: 12 },
  { user: "moth.and.ink", avatarColor: "#35e7ff", rating: 4, body: "Translation quality dipped around ch. 80 but recovered fast. World-building carries it.", createdAt: "2026-06-02", likes: 64, replies: 5 },
  { user: "Solene_R", avatarColor: "#ff6b4a", rating: 5, body: "Rare case where the female lead gets an actual arc instead of a reaction shot.", createdAt: "2026-05-22", likes: 201, replies: 30 },
  { user: "graveyard_shift", avatarColor: "#f2c05e", rating: 4, body: "Slow first 20 chapters. Stick with it — the payoff in the capital arc is worth it.", createdAt: "2026-05-10", likes: 47, replies: 3 },
];

function makeReviews(seed: number): Review[] {
  return REVIEW_BANK.map((r, i) => ({ ...r, id: `rv-${seed}-${i}` }));
}

interface Seed {
  title: string;
  originalTitle?: string;
  author: string;
  translator?: string;
  synopsis: string;
  genres: string[];
  tags: string[];
  status: Novel["status"];
  originLanguage: string;
  year: number;
}

const SEEDS: Seed[] = [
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

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export const NOVELS: Novel[] = SEEDS.map((s, i) => {
  const chapterCount = 40 + ((i * 37) % 260);
  const rating = Number((3.6 + ((i * 13) % 14) / 10).toFixed(1));
  return {
    id: `novel-${i + 1}`,
    slug: slugify(s.title),
    title: s.title,
    originalTitle: s.originalTitle,
    author: s.author,
    translator: s.translator,
    coverGradient: GRADIENTS[i % GRADIENTS.length],
    synopsis: s.synopsis,
    genres: s.genres,
    tags: s.tags,
    status: s.status,
    language: "English",
    originLanguage: s.originLanguage,
    rating,
    ratingCount: 400 + ((i * 977) % 12000),
    views: 50000 + ((i * 91121) % 4200000),
    bookmarks: 800 + ((i * 3011) % 60000),
    chapterCount,
    year: s.year,
    popularityRank: i + 1,
    updatedAt: new Date(Date.now() - ((i * 9) % 30) * 3600000).toISOString(),
    chapters: makeChapters(chapterCount, "2026-07-20"),
    reviews: makeReviews(i),
  };
});

export const ALL_GENRES = Array.from(new Set(NOVELS.flatMap((n) => n.genres))).sort();
export const ALL_TAGS = Array.from(new Set(NOVELS.flatMap((n) => n.tags))).sort();
export const ALL_LANGUAGES = Array.from(new Set(NOVELS.map((n) => n.originLanguage))).sort();

export function getNovelBySlug(slug: string): Novel | undefined {
  return NOVELS.find((n) => n.slug === slug);
}

export function trendingNovels() {
  return [...NOVELS].sort((a, b) => b.views - a.views).slice(0, 8);
}

export function newNovels() {
  return [...NOVELS].sort((a, b) => b.year - a.year).slice(0, 8);
}

export function hotNovels() {
  return [...NOVELS].sort((a, b) => b.bookmarks - a.bookmarks).slice(0, 8);
}

export function topRatedNovels() {
  return [...NOVELS].sort((a, b) => b.rating - a.rating).slice(0, 8);
}

export function recommendedFor(novel: Novel, count = 6) {
  return NOVELS.filter((n) => n.id !== novel.id && n.genres.some((g) => novel.genres.includes(g)))
    .slice(0, count);
}
