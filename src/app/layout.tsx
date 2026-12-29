import type { Metadata } from "next";
import Script from "next/script";
import { Inter, Outfit, JetBrains_Mono, Newsreader } from "next/font/google";
import { Providers } from "./providers";
import { ChromeGate } from "@/components/layout/ChromeGate";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Novara — Digital Novel Archive & Reader",
  description:
    "Next-generation web novel archive, EPUB exporter, and focused reading experience for cultivation epics, cyberpunk noir, and progression fantasy.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${outfit.variable} ${jetbrainsMono.variable} ${newsreader.variable}`}
    >
      <body className="antialiased bg-bg text-text-primary min-h-screen flex flex-col overflow-x-clip">
        <Providers>
          <ChromeGate>{children}</ChromeGate>
        </Providers>
        <Script
          src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
          strategy="lazyOnload"
        />
      </body>
    </html>
  );
}
