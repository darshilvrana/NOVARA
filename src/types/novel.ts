export type NovelStatus = "ongoing" | "completed" | "hiatus" | "dropped";

export interface Chapter {
  id: string;
  number: number;
  title: string;
  releasedAt: string;
  words: number;
  isPremium?: boolean;
}

export interface Review {
  id: string;
  user: string;
  avatarColor: string;
  rating: number;
  body: string;
  createdAt: string;
  likes: number;
  replies: number;
}

export interface Novel {
  id: string;
  slug: string;
  title: string;
  originalTitle?: string;
  author: string;
  translator?: string;
  coverGradient: [string, string];
  synopsis: string;
  genres: string[];
  tags: string[];
  status: NovelStatus;
  language: string;
  originLanguage: string;
  rating: number;
  ratingCount: number;
  views: number;
  bookmarks: number;
  chapterCount: number;
  year: number;
  popularityRank: number;
  updatedAt: string;
  chapters: Chapter[];
  reviews: Review[];
}
