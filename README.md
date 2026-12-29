# Novara

npm run dev
npm run api:dev
npm run worker:dev

An original AI-assisted web novel platform — glassmorphism UI, cyberpunk/fantasy
aesthetic, a 3D hero scene (floating books orbiting a glowing rune circle), and a
fully customizable chapter reader. Built as the foundation for a larger WTR-LAB-style
platform.

## What's in this build

This is **pass 1** of a much larger spec (20 pages, full backend, auth, admin,
AI translation pipeline). It focuses on getting the core reading experience
production-quality first:

- **Home** — 3D hero (React Three Fiber: floating books, particles, cursor
  parallax), GSAP entrance animation, horizontal-scroll shelves (Trending / New /
  Hot / Top Rated), genre strip
- **Browse** — genre/tag/status/language/rating filters, sorting, infinite scroll
- **Novel detail** — 3D-tilt cover cards, metadata, follow/bookmark, searchable
  chapter list, reviews with rating breakdown, "similar novels"
- **Chapter Reader** — immersive mode, font/size/line-height/width/background
  customization, smart quotes, fullscreen, auto-scroll, full keyboard shortcuts,
  scroll-synced progress bar

Everything runs on **mock data** (`src/lib/data/novels.ts`) — no backend yet, per
your choice to start frontend-only.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Framer Motion ·
GSAP · React Three Fiber / drei / three.js · Zustand · TanStack Query

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

```bash
npm run build   # production build
npm run lint    # eslint
```

## Important: fonts

This was built in a sandboxed environment that couldn't reach
`fonts.googleapis.com`, so `src/app/layout.tsx` currently uses system font
stacks (see the comment block at the top of that file) instead of
`next/font/google`. **On your machine or when deployed, swap it back** — the
exact code to restore is written in that comment. It'll pull in Cormorant
Garamond (display serif), Sora (UI sans), and JetBrains Mono (data/mono), which
is what the design was built around. Until you do, everything still renders
correctly with very close system-font substitutes — nothing is broken, it just
looks slightly different from the intended type pairing.

## Design system

The signature visual idea is **"The Archive"** — a grimoire read through a HUD.
Fantasy magic-circle geometry (the rune rings in the hero, used again as a
recurring motif behind section headers) fused with cyberpunk glow chrome
(glassmorphism panels, cyan/violet gradients, mono-font data readouts).

All design tokens (colors, gradients, shadows, glass blur values) live as CSS
custom properties in `src/app/globals.css`, with a light-mode override block —
this is what drives dark/light mode, toggled via `src/store/theme.ts`.

## Project structure

```
src/
  app/                     # routes (App Router)
    page.tsx               # Home
    browse/page.tsx
    novel/[slug]/page.tsx
    novel/[slug]/chapter/[number]/page.tsx
  components/
    layout/                # Navbar, Footer, ChromeGate, SearchBar, ThemeToggle
    home/                  # Hero3D, HeroSection, Shelf, NovelCard, GenreStrip
    browse/                # FilterPanel, BrowseClient
    novel/                 # NovelHero, ChapterList, ReviewSection
    reader/                # ReaderView, ReaderSettingsPanel
    ui/                    # Button, Badge, RatingStars, SectionHeading
  lib/
    data/novels.ts         # mock dataset + selectors (trending/new/hot/etc.)
    data/chapter-content.ts# original placeholder chapter prose generator
    utils.ts
  store/
    theme.ts               # dark/light mode (persisted)
    reader-settings.ts      # reader customization state
  types/novel.ts
```

`ChromeGate` (in `components/layout`) hides the global navbar/footer specifically
on chapter reader routes so the reader can be a full-bleed immersive page with
its own toolbar — everywhere else gets the normal site chrome.

## What's next

Pages not yet built, in the order they'd naturally follow the core reading flow:
Search (dedicated results page — the nav search bar already does live
autocomplete), Rankings, Genres, Tags, Collections, History, Library, Bookmarks,
Continue Reading, Requests, Reviews (standalone), Profile, Notifications,
Leaderboards, Settings, and the Admin dashboard — plus wiring up a real backend
(you'd mentioned Supabase or a Node/Postgres API as options), auth, PWA/offline
support, and the AI translation pipeline. Say the word and I'll keep going.
