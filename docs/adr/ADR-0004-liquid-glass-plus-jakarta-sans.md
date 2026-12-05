# ADR-0004 — Apple Liquid Glass + Tactile Film Noise & Singular Plus Jakarta Sans

- **Status:** Accepted
- **Date:** 2026-12-05
- **Supersedes:** [raw.md](../raw.md) §6 Peshwai Maximalism + Poppins

## Context
[docs/raw.md](../raw.md) specified thick-bordered "Peshwai Maximalism" with Poppins. User requirements now mandate an Apple-inspired **Liquid Glass + noisy tactile UI**, anti-AI-slop discipline via `jakubkrehel/skills`, and one singular Google Font modeled after Segoe UI. Because Segoe UI is Microsoft-proprietary and absent from Google Fonts, a faithful open-source Google Font equivalent is required.

## Decision
1. **Singular Font:** Load **only `Plus Jakarta Sans`** via `next/font/google` (`weights 300..800`) and map `--font-sans`, `--font-mono`, and `--font-display` to `--font-jakarta` with `tabular-nums`.
2. **Liquid Glass + Noise Contract ([DESIGN.md](../../DESIGN.md)):** Translucent blurred layers, specular 1px top inset borders, subtle inline SVG `feTurbulence` film grain (`opacity: 0.032`), concentric corner radii (`outer = inner + padding`), `44px+` touch targets, `100dvh` safe-area layout, and `prefers-reduced-motion` support.
3. **Anti-AI-Slop Enforcement:** Every UI PR passes `jakubkrehel/skills` (`interface-review`, `break`) and `web-design-guidelines` across `375x812` and `390x844` viewports.

## Consequences
- Clean, uncluttered mobile map readability with zero visual fatigue or nested-card AI-slop patterns.
- Marathi/Devanagari strings fall back cleanly to system Devanagari glyphs only if Devanagari script is rendered, while all Latin/numeric/UI glyphs strictly use `Plus Jakarta Sans`.
