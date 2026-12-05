# PRODUCT.md — Romi (Pune Urban Mobility, Discovery & Safety Companion)

> Durable product truth per [Impeccable.md](./docs/Impeccable.md) & [docs/raw.md](./docs/raw.md). Visual tokens live separately in [DESIGN.md](./DESIGN.md).

## 1. Purpose & Promise
**Romi** (*"Every station is a doorway to Pune"*) turns every Pune Metro station, suburban rail halt, and PMPML bus stop into an intelligent local gateway—combining station-first discovery, real-time safety intelligence, and **Saathi**, a tool-grounded conversational text and voice companion.

## 2. Audience & Operating Context
- **Primary users:** First-time visitors, daily commuters, students, solo/night travelers, elderly/accessibility-seeking riders, and health-urgent travelers within **Pune + PCMC** (`18.40..18.65 N, 73.72..74.00 E`).
- **Environment:** Mobile-first browser & installable standalone PWA (`375px–430px` primary viewports), flaky urban cellular networks inside metro concourses, bright outdoor sunlight, one-handed thumb operation.
- **Data principle:** **Zero dummy data and zero silent fake fallbacks.** All POIs, transit nodes, routes, crowd levels, safety metrics, and AI replies originate from verified datasets, live APIs, or Firestore `asia-southeast1`. Failures log loudly via `console.error` and surface clear retry controls.

## 3. Core Journeys
1. **Resilient Onboarding & UserID Creation (`/start`):** Anonymous Firebase Auth `uid` + atomic `ROMI-PUN-XXXXXX` ID minted on entry -> 10-phase fade-up progression -> seamless Email/Google account linking with duplicate-account merge protection -> optional AES-256-GCM encrypted PAN -> DPDP consent.
2. **Home (`/home`):** Personalized greeting (`Namaskar, {firstName}`), live Pune weather/AQI suitability, crowd marquee across major hubs, quick emergency/discovery actions, and "Near you now" cards.
3. **Explore (`/explore`):** Full-bleed MapLibre GL map with Metro Purple/Aqua lines, rail, bus, tourist, stay, food, hospital, police, and pharmacy layers + 3-snap StationSheet + 5/10/15-min ORS walking isochrones.
4. **Saathi AI & ChatGPT-Style Voice (`/saathi` & Voice Call Overlay):** Tool-grounded multimodal chat + full-duplex voice calls (Gemini Live WebSocket primary, Sarvam AI `saarika:v2.5` + `sarvam-m` + `bulbul:v3` secondary), deterministic emergency keyword interception, and interactive map/itinerary cards.
5. **Trips (`/trips`) & Safety (`/safety`, `/live/[token]`):** Itinerary builder, foreground Wake Lock trip breadcrumbs with CO2 saved, photo issue reporting to Firebase Storage, coarse issue heatmap, station safety scores, and 2-second haptic SOS hold.

## 4. Product Constraints
- **Font:** Singular Google Font (`Plus Jakarta Sans`) across every UI surface, number, and code block.
- **Privacy (DPDP Act India):** Age `< 13` blocked; PAN encrypted server-side and excluded from AI prompts, logs, and Firebase Analytics; `firestore.rules` enforce strict user ownership; public issue heatmap exposes only ~200m rounded coordinates.
- **Hosting:** Google Cloud Run (`inlaid-micron-471322-u5` / `#944613412108`) in `asia-southeast1`, co-located with Firebase Firestore `asia-southeast1`.
