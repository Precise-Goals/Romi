# glossary.md — Romi Domain & Harness Terms

| Term | Definition |
|---|---|
| **Romi** | Pune urban mobility, transit-hub discovery, and personal safety PWA (*"Every station is a doorway to Pune"*). |
| **Saathi** | Romi's tool-grounded conversational AI and full-duplex voice companion inside the app. |
| **`romiId`** | Immutable, collision-checked human-readable user identifier (`ROMI-PUN-XXXXXX`) minted transactionally alongside Firebase Auth `uid`. |
| **Liquid Glass** | Apple-inspired translucent UI surface style combining `backdrop-filter` blur/saturation, specular hairline borders, and subtle tactile SVG film noise. |
| **`jakubkrehel/skills`** | Modular design-engineering skill bundle (`better-interface`, `better-ui`, `better-motion`, `better-typography`, `better-colors`, `better-accessibility`, `better-layout`, `better-writing`, `interface-review`, `variant`, `break`). |
| **Failover (AI/Voice)** | Explicit runtime provider handoff from primary Gemini (`@google/genai`) to secondary Sarvam AI (`saarika:v2.5` + `sarvam-m` + `bulbul:v3`) on upstream failure; never silent fake/mock data. |
| **Cloud Run Standalone** | Next.js `16.4.6` `output: "standalone"` production server packaged in a non-root Alpine Docker container for GCP project `inlaid-micron-471322-u5` (`#944613412108`) in `asia-southeast1`. |
| **Mode A–E / G0–G5** | Harness Engineering lifecycle modes and deterministic quality gates defined in [prompt.md](../prompt.md). |
