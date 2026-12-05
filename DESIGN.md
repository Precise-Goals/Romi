# DESIGN.md — Romi Visual & Interface Engineering Contract

> **Visual Direction:** Apple-inspired **Liquid Glass** with subtle tactile film noise, tailored for one-handed Pune mobile navigation.
> **Anti-AI-Slop Mandate:** Enforced via `jakubkrehel/skills` (`better-interface`, `better-ui`, `better-motion`, `better-typography`, `better-colors`, `better-accessibility`, `better-layout`, `better-writing`, `interface-review`, `variant`, `break`), [Impeccable.md](./docs/Impeccable.md), and `web-design-guidelines`.

---

## 1. Typography (Singular Google Font Rule)

- **Exclusive Font:** `Plus Jakarta Sans` loaded once via `next/font/google` (`weights: 300, 400, 500, 600, 700, 800`, variable `--font-jakarta`).
- **Rule:** Zero secondary fonts. Tailwind `@theme inline` maps `--font-sans`, `--font-mono`, and `--font-display` strictly to `var(--font-jakarta)`. All numeric telemetry (distances, ETAs, crowd scores, coordinates, IDs) uses `font-variant-numeric: tabular-nums`.
- **Scale:** Display `32px/800` (`-0.025em`), H1 `24px/700` (`-0.02em`), H2 `18px/600` (`-0.01em`), Body `15px/400` (`1.5`), Caption `12px/500`.

---

## 2. Liquid Glass + Tactile Noise Tokens

```css
:root {
  --bg-canvas: #F5F4F8;
  --ink-primary: #11101C;
  --ink-muted: #52506A;
  --glass-surface: rgba(255, 255, 255, 0.62);
  --glass-elevated: rgba(255, 255, 255, 0.78);
  --glass-border: rgba(255, 255, 255, 0.55);
  --glass-shadow: 0 12px 36px -8px rgba(17, 16, 28, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.75);
  --noise-opacity: 0.032;

  /* Brand & Pune Transit Accents (intentional, never purple-on-white SaaS boilerplate) */
  --saffron: #FF7A00;
  --indigo: #1B1464;
  --metro-purple: #7B2CBF;
  --metro-aqua: #00A8CC;
  --danger: #E53935;
  --ok: #16A34A;

  /* Concentric Radii Rule (jakubkrehel/better-ui: outer = inner + padding) */
  --radius-sheet: 28px;
  --radius-card: 22px;
  --radius-control: 14px;
  --radius-pill: 9999px;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg-canvas: #0A0914;
    --ink-primary: #F4F4FA;
    --ink-muted: #A4A2BA;
    --glass-surface: rgba(22, 20, 38, 0.58);
    --glass-elevated: rgba(30, 27, 50, 0.76);
    --glass-border: rgba(255, 255, 255, 0.16);
    --glass-shadow: 0 16px 40px -10px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  }
}
```

### Liquid Glass & Noise Implementation Rules
1. **Frosted Refraction:** Glass surfaces combine `background: var(--glass-surface)`, `backdrop-filter: blur(24px) saturate(180%)`, hairline specular top highlight (`inset 0 1px 0`), and clean outer edge. Never stack heavy drop-shadows inside glass containers (no cards-nested-in-cards).
2. **Tactile Film Noise Overlay:** Global subtle fixed inline-SVG `feTurbulence` data-URI grain layer (`pointer-events: none`, `opacity: var(--noise-opacity)`, `mix-blend-mode: overlay`) + per-card specular grain sheen so frosted glass reads physical rather than flat plastic.
3. **Anti-Slop Prohibition:** No emoji icons, no rainbow AI-template hero gradients, no rounded-square icon tiles over every heading, no fake shimmering metrics, and no gray low-contrast text on tinted glass (`>= 4.5:1` WCAG AA contrast enforced).

---

## 3. Mobile-First Ergonomics & Motion (`better-motion` + `better-layout`)

- **Viewport & Safe Areas:** Root viewport uses `100dvh`, `viewportFit: "cover"`, bottom dock padded by `calc(env(safe-area-inset-bottom) + 12px)`, and interactive onboarding CTAs respect `visualViewport` keyboard offsets.
- **Touch Targets:** Minimum `44x44px` hit areas on every tab, map chip, voice button, and back control.
- **Thumb-Zone Dock:** Fixed floating Liquid Glass 5-tab bar (`Home`, `Explore`, elevated center `Saathi` Liquid Orb trigger, `Trips`, `Safety`) with Lucide icons (`strokeWidth={1.75}`) and crisp text labels.
- **Motion Physics:**
  - Press feedback: `scale(0.97)` over `140ms` (`cubic-bezier(0.22, 1, 0.36, 1)`), never cheesy bounce/elastic overshoots.
  - Onboarding fade-up: `opacity: 0 -> 1`, `y: 24px -> 0` (`420ms` ease-out); exit `opacity: 0`, `y: -14px` (`220ms`).
  - **Reduced Motion:** Under `@media (prefers-reduced-motion: reduce)`, disable vertical transforms, marquee motion, and orb scale pulses; preserve instant opacity transitions.

---

## 4. Required States & Skill Verification

Every async view (Map, StationSheet, Home Weather, Saathi Chat/Voice, Trips, Issue Heatmap) must ship:
1. **Loading** (proportion-matched Liquid Glass skeleton)
2. **Empty** (clear Pune-contextual guidance + next action)
3. **Error** (explicit non-dummy error banner with diagnostic code + Retry button)
4. **Offline** (connectivity banner driven by `useOffline` / `navigator.onLine`)

Before any UI PR merges to `preview`, run `jakubkrehel/skills` (`interface-review` on diff + `break` on edge overflow/long Marathi strings/missing states) and `web-design-guidelines` across `375x812` and `390x844` mobile viewports.
