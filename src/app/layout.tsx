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
  themeColor: "#000000",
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
      <body className="relative min-h-dvh-safe bg-[var(--bg-canvas)] text-[var(--ink-primary)] font-sans antialiased selection:bg-neutral-900 selection:text-white dark:selection:bg-white dark:selection:text-black overflow-x-hidden">
        {/* Blended aesthetic ambient background gradients (blurry orange-pink and blue-orange, ultra subtle & less opaque) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          {/* Top-right subtle blended orange-pink radial aura */}
          <div
            className="absolute -top-32 -right-32 h-[550px] w-[550px] rounded-full opacity-[0.14] dark:opacity-[0.08] blur-[130px]"
            style={{
              background:
                "radial-gradient(circle, rgba(255, 122, 0, 0.9) 0%, rgba(244, 63, 94, 0.7) 50%, rgba(217, 70, 239, 0) 80%)",
            }}
          />
          {/* Bottom-left subtle blended blue-orange radial aura */}
          <div
            className="absolute -bottom-40 -left-32 h-[600px] w-[600px] rounded-full opacity-[0.12] dark:opacity-[0.07] blur-[140px]"
            style={{
              background:
                "radial-gradient(circle, rgba(14, 165, 233, 0.8) 0%, rgba(251, 146, 60, 0.6) 60%, rgba(255, 255, 255, 0) 85%)",
            }}
          />
        </div>

        <div className="relative z-10">
          {children}
        </div>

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
