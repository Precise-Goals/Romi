import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FF7A00",
};

export const metadata: Metadata = {
  title: {
    default: "Romi — Every station is a doorway to Pune",
    template: "%s · Romi",
  },
  description:
    "Every station is a doorway to Pune. Station-first urban mobility, transit-hub discovery, personal safety, and Saathi voice companion for Pune & PCMC.",
  applicationName: "Romi",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Romi",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${plusJakartaSans.className}`}
    >
      <body className="min-h-dvh-safe bg-[var(--bg-canvas)] text-[var(--ink-primary)] font-sans antialiased selection:bg-[var(--saffron)]/20">
        {children}
        <svg
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[60] h-full w-full mix-blend-overlay"
          style={{ opacity: "var(--noise-opacity)" }}
        >
          <filter id="romi-film-noise">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves="3"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#romi-film-noise)" />
        </svg>
      </body>
    </html>
  );
}
