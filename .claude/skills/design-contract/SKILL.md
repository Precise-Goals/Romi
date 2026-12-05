---
name: design-contract
description: Use whenever building or changing any UI, component, page, style, or animation in Romi. Enforces Plus Jakarta Sans, Apple Liquid Glass + tactile film noise tokens from DESIGN.md, mobile ergonomics, and jakubkrehel/skills quality checks.
---

# Romi Design Contract

1. **Source of Truth:** Read `DESIGN.md` and `PRODUCT.md` first. Every visual token, radius, glass opacity, and motion curve must come from `DESIGN.md`.
2. **Singular Font Mandate (`Plus Jakarta Sans`):**
   - Load **only** `Plus Jakarta Sans` via `next/font/google` (`weights: 300, 400, 500, 600, 700, 800`, `variable: "--font-jakarta"`, `display: "swap"`).
   - Map `--font-sans`, `--font-mono`, and `--font-display` strictly to `var(--font-jakarta), sans-serif` inside `src/app/globals.css` `@theme inline`.
   - Zero secondary webfonts, zero monospace fonts, zero system-UI font overrides. Apply `font-variant-numeric: tabular-nums` on distances, ETAs, crowd scores, coordinates, and `romiId`.
3. **Apple Liquid Glass + Tactile Film Noise:**
   - Surfaces combine `background: var(--glass-surface)` / `var(--glass-elevated)`, `backdrop-filter: blur(24px) saturate(180%)`, hairline specular top highlight (`inset 0 1px 0`), and concentric radii (`--radius-sheet: 28px`, `--radius-card: 22px`, `--radius-control: 14px`, `--radius-pill: 9999px`).
   - Include global fixed inline-SVG `feTurbulence` grain overlay (`pointer-events: none`, `opacity: var(--noise-opacity)`, `mix-blend-mode: overlay`).
   - Never nest cards inside cards, never stack heavy drop-shadows inside glass containers, and never ship unstyled shadcn defaults or purple-on-white SaaS boilerplate.
4. **Anti-AI-Slop & Copy Rules:**
   - Zero emoji as UI icons — use `lucide-react` (`strokeWidth={1.75}`) with accessible text labels.
   - Zero lorem ipsum, zero fake shimmering metrics, zero dummy Pune stations or places.
   - Enforce `>= 4.5:1` WCAG AA contrast on tinted glass in both light (`#F5F4F8`) and dark (`#0A0914`) color schemes.
5. **Mobile-First Ergonomics & Motion:**
   - Root viewport uses `100dvh`, `viewportFit: "cover"`, bottom dock padded by `calc(env(safe-area-inset-bottom) + 12px)`, and onboarding CTAs track `visualViewport` keyboard offsets.
   - Minimum `44x44px` touch targets on every tab, map chip, voice control, and back button.
   - Motion uses crisp deceleration (`cubic-bezier(0.22, 1, 0.36, 1)`) without cheesy bounce/elastic overshoots, and respects `@media (prefers-reduced-motion: reduce)`.
6. **Mandatory 4 Async States:** Every async screen/sheet (Map, StationSheet, Home Weather, Saathi Chat/Voice, Trips, Issue Heatmap) must implement **Loading** (proportion-matched Liquid Glass skeleton), **Empty** (Pune-contextual guidance), **Error** (explicit non-dummy error banner with diagnostic code + Retry button), and **Offline** (`useOffline` connectivity banner).
7. **Verification Gate:** Before merging any UI PR, audit `375x812` and `390x844` mobile viewports with `jakubkrehel/skills` (`interface-review`, `break`, `better-accessibility`, `better-typography`), `web-design-guidelines`, and Playwright font/console assertions.
