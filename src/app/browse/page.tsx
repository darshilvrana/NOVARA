import type { Metadata } from "next";
import { BrowseClient } from "@/components/browse/BrowseClient";
import { SharedDiscoverySection } from "@/components/home/SharedDiscoverySection";

export const metadata: Metadata = {
  title: "Browse novels — Novara",
  description: "Filter Novara's archive by genre, tag, status, language, and rating.",
};

export default function BrowsePage() {
  return (
    <div className="container-archive py-10 sm:py-14 space-y-12">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-cyan mb-2 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan" />
          The Full Archive
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-text-primary">
          Browse every novel
        </h1>
        <p className="text-sm sm:text-base text-text-secondary mt-2 leading-relaxed">
          Explore community originals, authorized imports, external discoveries, and the featured catalog.
        </p>
      </div>

      {/* Live Shared Discovery & Community Published Listings */}
      <SharedDiscoverySection />

      {/* Featured Catalog with Filters */}
      <BrowseClient />
    </div>
  );
}
