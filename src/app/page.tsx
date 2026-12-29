import { HeroSection } from "@/components/home/HeroSection";
import { ArchiverWorkspace } from "@/components/home/ArchiverWorkspace";
import { SharedDiscoverySection } from "@/components/home/SharedDiscoverySection";
import { Shelf } from "@/components/home/Shelf";
import { GenreStrip } from "@/components/home/GenreStrip";
import { SectionHeading } from "@/components/ui/SectionHeading";
import {
  trendingNovels,
  newNovels,
  topRatedNovels,
  hotNovels,
} from "@/lib/data/novels";

export default function Home() {
  const trending = trendingNovels();
  const recentlyUpdated = newNovels();
  const topRated = topRatedNovels();
  const popular = hotNovels();

  return (
    <div className="w-full">
      <HeroSection />

      <div className="container-archive py-14 sm:py-20 space-y-20">
        {/* Live Hybrid Public Catalog (External Discoveries & Community Published) */}
        <SharedDiscoverySection />

        {/* Universal Novel Archiver */}
        <ArchiverWorkspace />

        {/* Popular Genres */}
        <section>
          <SectionHeading
            eyebrow="Browse by Category"
            title="Popular Genres"
            href="/genres"
            hrefLabel="All genres"
          />
          <GenreStrip />
        </section>

        {/* Trending */}
        <Shelf
          eyebrow="Trending Now"
          title="Trending Across All Realms"
          description="Most-read ongoing and completed series across the Novara archive."
          novels={trending}
          href="/rankings"
          hrefLabel="Full rankings"
          ranked
        />

        {/* Latest / Recently Updated */}
        <Shelf
          eyebrow="Fresh Releases"
          title="Recently Updated & New"
          description="Newly added series and ongoing translations moving through the archive."
          novels={recentlyUpdated}
          href="/browse"
          hrefLabel="Browse all"
        />

        {/* Top Rated */}
        <Shelf
          eyebrow="Reader Acclaim"
          title="Top-Rated Novels"
          description="Highest-rated worlds curated by reader reviews."
          novels={topRated}
          href="/browse"
          hrefLabel="Explore catalog"
        />

        {/* Recommended / Most Bookmarked */}
        <Shelf
          eyebrow="Most Bookmarked"
          title="Recommended by the Archive"
          description="Series readers keep pinned to their shelves."
          novels={popular}
          href="/browse"
          hrefLabel="View catalog"
          layout="grid"
        />
      </div>
    </div>
  );
}
