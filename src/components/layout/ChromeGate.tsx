"use client";

import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";

export function ChromeGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isReader =
    /\/novel\/[^/]+\/chapter\/[^/]+/.test(pathname ?? "") ||
    /\/archived\/[^/]+\/chapter\/[^/]+/.test(pathname ?? "") ||
    /\/catalog\/[^/]+\/chapter\/[^/]+/.test(pathname ?? "");

  if (isReader) {
    return <div className="min-h-screen flex flex-col">{children}</div>;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 w-full">{children}</main>
      <Footer />
    </div>
  );
}
