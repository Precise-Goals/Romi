# Romi: raw.md (master project document)

> App name: **Romi**. The AI companion inside the app is still called **Saathi**.
> Tagline: *Every station is a doorway to Pune.*
> Theme: Urban Mobility (commute planning, last mile, crowd insights) + tourism + safety.
> Scope: **Pune only** (Pune + PCMC). Metro, railway, PMPML bus, tourist spots, stays, hospitals, police, and more.
> AI: **Gemini**, as an agentic in-app companion ("Saathi", inspired by Anna from Forza Horizon 5: a friendly guide that talks, suggests, and acts).
> Font rule: **Poppins only**, for every piece of text including code and numbers.

---

## 0. Table of contents

1. Product summary
2. Users and problems
3. Feature list (MVP / Stretch / Roadmap)
4. App structure (5 pages, bottom navbar)
5. Onboarding (phase-by-phase fade-up) with PAN handling
6. UI/UX system (maximalist theme, Poppins only)
7. Pune data layers and sources
8. System architecture
9. End-to-end tourist workflow (diagram)
10. Gemini agentic workflow (Saathi)
11. Safety: travel history, issue history, SOS
12. Crowd insight engine
13. Data model (Supabase / Postgres)
14. API routes
15. Folder structure
16. PWA and Android packaging
17. Environment variables and setup
18. Verification checklist (end-to-end)
19. Hackathon timeline
20. Demo script and pitch
21. Risks and honest limits
22. Roadmap
23. Writeup (see WRITEUP.md)

---

## 1. Product summary

Romi is an installable (PWA, packaged for Android) city companion for **visitors and residents of Pune**.

- Open the map and see **every Metro station, railway station, and PMPML bus stop** as interactive nodes.
- Toggle layers: **tourist spots, stays, food, hospitals, police stations, pharmacies, ATMs, washrooms**.
- Tap any station to get its **mini city guide**: what to see within a 5/10/15-minute walk, how crowded the station is, nearest hospital and police, and safety score.
- Talk to **Saathi** (Gemini agent): "I have 5 hours, I like history and misal, I'm at Pune Junction" gives a walkable, metro-linked itinerary and map actions.
- **Trips and issue history** are tracked for safety: where you went, what problems you reported, and which stations or routes have repeated issues.
- One-tap **SOS** with live location to trusted contacts and 112.

**Differentiator:** station-first discovery plus a safety memory plus an agent that can act on the map. It's not another A-to-B navigator.

---

## 2. Users and problems

| User | Problem | How Saathi helps |
|---|---|---|
| First-time tourist | Doesn't know where to get off, what's nearby, or what's safe | Station mini-guides, AI itinerary, SOS |
| Out-of-town professional | Needs fast commute and stay near work or metro | Commute planner, stays near stations |
| Student or daily commuter | Crowds, last-mile gaps | Crowd levels, walking isochrones, bus links |
| Woman or solo traveller | Unsafe stretches, night travel | Safety score, trusted-contact trip sharing, issue heatmap |
| Visitor with health need | Unknown hospitals and pharmacies | One-tap "nearest hospital or police" with walking time |
| Elderly or differently abled | Step-free access unknown | Accessibility tags (lifts, ramps) from OSM plus reports |

---

## 3. Feature list

### MVP (build these)
1. Interactive map: Metro (Purple and Aqua lines), railway, bus stops as nodes, with layer toggles.
2. Station sheet: crowd meter, nearby places by walking time, nearest hospital and police, safety score.
3. Walking isochrones (5/10/15 min) from any node.
4. Saathi AI agent (Gemini function calling) with map actions.
5. AI itinerary generator (transit-aware).
6. Trip history (auto-log while a trip is active) and issue reporting with photo and location.
7. Crowd reports (one-tap) combined with time-of-day heuristics.
8. Phase-by-phase fade-up onboarding.
9. SOS button and trusted contacts.
10. Installable PWA plus Android package.

### Stretch
- Voice input and output for Saathi (Web Speech API).
- Marathi / Hindi / English toggle (Poppins supports Devanagari).
- Weather and AQI "good day to walk?" card (Open-Meteo, OpenAQ).
- Gamified stats: CO2 saved, calories, stations explored, "Pune Passport" badges.
- Offline cache of stations and key places.

### Roadmap
- Real-time vehicle positions (if feeds are available), fare calculator, ticket deep links, group trips, other cities.

---

## 4. App structure: 5 pages, bottom navbar (icon + text label)

Bottom navbar is fixed, glass-style, and each tab shows an **icon with a text label underneath**. The active tab has a saffron pill background and slight lift.

| # | Tab label | Icon (lucide-react) | Purpose |
|---|---|---|---|
| 1 | **Home** | `Home` | City hero, quick actions, nearby, weather, nudges |
| 2 | **Explore** | `Map` | Full map, layers, station nodes, places, isochrones |
| 3 | **Saathi** | `Sparkles` (raised centre button) | Gemini agent chat and voice |
| 4 | **Trips** | `Route` | Itineraries, live trip, travel history |
| 5 | **Safety** | `ShieldCheck` | SOS, issue reporting, issue history, trusted contacts, profile entry |

Profile lives behind the avatar on Home and Safety, so the nav stays at 5 items.

### 4.1 Home
- Hero card: "Namaskar, {firstName}" with a Peshwai-pattern gradient, current weather, AQI chip.
- Quick action grid: *Nearest Metro*, *Nearest Hospital*, *Police*, *Stay near me*, *Tourist spots*, *Plan a day*.
- "Near you now" horizontal cards (Luma-style event cards, but for places).
- Crowd ticker (marquee): "Pune Station: busy · Deccan: calm · Swargate: moderate".
- Streak and passport progress.
- Saathi nudge banner: a proactive suggestion.

### 4.2 Explore (map)
- Full-bleed MapLibre map. Metro lines drawn in line colours, stations as nodes (ring and dot), railway as dark-dashed nodes, bus stops as small dots at zoom 14+.
- Floating layer chips: Metro · Rail · Bus · Tourist · Stay · Food · Hospital · Police · Pharmacy · ATM.
- Draggable bottom sheet (snap: peek / half / full) showing the selected node or place.
- Station sheet: name, line chips, crowd meter, "Walk to" list, safety score, nearest hospital and police, "Add to trip", "Ask Saathi".
- Isochrone toggle: 5/10/15 min polygons.
- Search bar with autocomplete over local index.

### 4.3 Saathi (AI)
- Chat UI with a glowing orb avatar, streaming responses, suggestion chips ("Plan 1 day", "Safe route home", "Nearest hospital").
- Response cards, not only text: place cards, route cards, itinerary timeline, with "Show on map" buttons.
- Agent actions visible as small status lines ("Checking crowd at Swargate…", "Finding hospitals within 1 km…").
- Mic button for voice (stretch).

### 4.4 Trips
- Tabs: **Plan** · **Live** · **History**.
- Plan: AI itinerary builder (duration, interests, start station, budget).
- Live: current trip with stop timeline, ETA, share-live-link, and "End trip".
- History: timeline of past trips (date, route, modes, distance, issues attached), with filters.

### 4.5 Safety
- Big SOS button (hold 2 seconds to trigger).
- Trusted contacts list.
- Report an issue (category, severity, photo, auto-geotag, anonymous toggle).
- Issue history: yours plus a heatmap of recent issues around stations.
- Station safety scores leaderboard ("Safest stations tonight").
- Profile and privacy controls (export or delete data).

---

## 5. Onboarding: phase-by-phase fade-up

One question per screen. Each phase **fades up** into place (opacity 0 to 1, translateY 28px to 0), the previous phase fades out upward. Progress bar on top; Back and Next at the bottom; keyboard Enter advances.

### 5.1 Phases and validation

| Phase | Field | Required | Validation |
|---|---|---|---|
| 1 | Full name | Yes | 2 to 60 chars, letters, spaces, `.` `'` |
| 2 | Email | Yes | RFC-style regex; verify via magic link / OTP (Supabase Auth) |
| 3 | Mobile number | Yes | `^[6-9]\d{9}$` with +91 prefix; OTP optional for hackathon |
| 4 | Permanent address | Yes | Line 1, area, city, state, PIN (`^[1-9][0-9]{5}$`) |
| 5 | Date of birth | Yes | Valid date; age at least 13 (under 18: show a note and restrict nothing sensitive) |
| 6 | PAN number | Optional-but-recommended (see 5.3) | `^[A-Z]{5}[0-9]{4}[A-Z]$` (uppercase auto) |
| 7 | Designation | Yes | Free text or chips: Student, Tourist, Employee, Business, Other |
| 8 | Workplace | **Optional** | Free text, "Skip" button |
| 9 | Consent and trusted contact | Yes (consent) | Consent checkbox; optional trusted contact name and number |
| 10 | Welcome | n/a | Confetti and "Meet Saathi" |

### 5.2 State machine

```mermaid
stateDiagram-v2
    [*] --> Name
    Name --> Email: valid name
    Email --> Mobile: valid email
    Mobile --> Address: valid mobile
    Address --> DOB: valid address
    DOB --> PAN: valid date
    PAN --> Designation: valid PAN or skipped
    Designation --> Workplace: designation chosen
    Workplace --> Consent: filled or skipped
    Consent --> Welcome: consent given
    Welcome --> [*]
    Email --> Name: back
    Mobile --> Email: back
    Address --> Mobile: back
    DOB --> Address: back
    PAN --> DOB: back
    Designation --> PAN: back
    Workplace --> Designation: back
    Consent --> Workplace: back
```

### 5.3 PAN card: sensitive data handling (please read)

PAN is a government identifier. Collecting it needs a clear purpose and strong protection, and judges will ask "why do you need it?". Recommended approach:

- **Purpose:** "Verified Traveller" badge and accountability for trusted features (e.g., community issue reports, future ticketing or booking). State this on the screen.
- **Minimise:** validate format client-side, then **store only an encrypted value** (AES-256-GCM, key in server env or KMS) **plus a masked display** (`ABCDE****F`). Never log it, never send it to Gemini, never include it in analytics.
- **Never put it in AI prompts or agent memory.** The agent context gets first name, language, and trusted-contact flags only.
- **Consent screen** with plain language, based on India's DPDP Act 2023 principles: purpose, right to withdraw, right to delete.
- **Make it skippable** (the app works without it; only the badge is locked). This also protects you in a demo.
- **For the hackathon demo, use dummy data** (e.g., `ABCDE1234F`), not real PANs.
- Row Level Security so only the owner can read their profile row. Server-side only decryption.

### 5.4 Fade-up animation (Framer Motion)

```tsx
// components/onboarding/Phase.tsx
"use client";
import { AnimatePresence, motion } from "framer-motion";

const fadeUp = {
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
  exit:    { opacity: 0, y: -16, transition: { duration: 0.25 } },
};

export function PhaseStage({ phaseKey, children }: { phaseKey: string; children: React.ReactNode }) {
  return (
    <AnimatePresence mode="wait">
      <motion.section key={phaseKey} {...fadeUp} className="w-full max-w-md">
        {children}
      </motion.section>
    </AnimatePresence>
  );
}

// Stagger inside a phase: label, input, helper text
export const stagger = { animate: { transition: { staggerChildren: 0.08 } } };
```

Respect `prefers-reduced-motion`: disable the translate and keep a simple opacity fade.

---

## 6. UI/UX system

### 6.1 Direction: "Peshwai Maximalism"
Luma-style clean event-card structure, pushed into maximalism with Pune identity: Paithani-inspired borders, bold gradients, sticker-style chips, thick outlines, layered shadows, marquee tickers, glass nav. Maximal but organised: strong grid, big type, consistent radii.

### 6.2 Font: Poppins only
- Load with `next/font/google`, no other font anywhere (no mono, no serif, no fallback webfonts).
- Weights: 300, 400, 500, 600, 700, 800. Subsets: `latin`, `latin-ext`, `devanagari`.

```ts
// app/layout.tsx
import { Poppins } from "next/font/google";
const poppins = Poppins({
  subsets: ["latin", "latin-ext", "devanagari"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-poppins",
  display: "swap",
});
// <body className={poppins.variable}>
```

```ts
// tailwind.config.ts (excerpt): force Poppins for sans AND mono
fontFamily: {
  sans: ["var(--font-poppins)", "sans-serif"],
  mono: ["var(--font-poppins)", "sans-serif"],
  display: ["var(--font-poppins)", "sans-serif"],
}
```

Type scale (Poppins): Display 800 / 40px, H1 700 / 28px, H2 600 / 20px, Body 400 / 15px, Caption 500 / 12px. Tight letter-spacing (-0.02em) on display.

### 6.3 Design tokens

```css
:root {
  --saffron:  #FF8A00;
  --magenta:  #E6007E;
  --indigo:   #1B1464;
  --ink:      #14102B;
  --cream:    #FFF4E0;
  --lime:     #C6F432;
  --metro-purple: #7B2CBF;  /* Purple Line */
  --metro-aqua:   #00B8D9;  /* Aqua Line */
  --rail:     #3A3A52;
  --danger:   #FF3B30;
  --ok:       #22C55E;
  --radius-lg: 28px;
  --radius-md: 18px;
  --shadow-sticker: 6px 6px 0 var(--ink);
}
```
Dark mode: swap cream background to `#0E0B1F`, keep accents.

### 6.4 Components
- **Sticker card:** 2px ink border, `--shadow-sticker`, radius 28.
- **Gradient hero:** saffron to magenta to indigo with a subtle Paithani motif SVG overlay (inline SVG, no images from other hosts).
- **Chips:** pill, bold, emoji-free icons from lucide.
- **Bottom sheet:** 3 snap points, spring physics.
- **Skeleton loaders** on every async panel.
- **Marquee** for crowd ticker.
- **Orb** for Saathi: radial gradient with CSS animation (pulse on listening, ripple on speaking).
- **Haptics** (`navigator.vibrate`) on SOS hold.

### 6.5 Accessibility
Contrast AA on all text, 44px touch targets, labels on icons (already in nav), reduced-motion support, screen-reader labels for map nodes.

---

## 7. Pune data layers and sources

| Layer | Source | Notes |
|---|---|---|
| Base map | **MapLibre GL JS** + OpenFreeMap or MapTiler tiles | Free, stylable to match theme |
| Metro stations and lines | OSM via Overpass; **plus a hand-curated `metro.json`** | Pune Metro has Purple Line (PCMC to Swargate corridor) and Aqua Line (Vanaz to Ramwadi). Operational sections and stations change, so verify against OSM and the official operator before demo |
| Railway stations | OSM (`railway=station`) | Pune Junction, Shivajinagar, Khadki, Dapodi, Chinchwad, Akurdi, Hadapsar, etc. |
| Bus stops and routes | OSM (`highway=bus_stop`), PMPML GTFS if obtainable | Verify availability. If no GTFS, show stops only |
| Tourist places | OSM (`tourism`, `historic`), OpenTripMap, Wikipedia/Wikidata | Shaniwar Wada, Aga Khan Palace, Dagdusheth Halwai Ganpati Temple, Sinhagad Fort, Parvati Hill, Pataleshwar Cave Temple, Raja Dinkar Kelkar Museum, Osho Garden, Vishrambaug Wada, Tulshibaug, etc. |
| Stays | OSM (`tourism=hotel/hostel/guest_house`), optional Google Places | Photos and ratings need Google Places (optional) |
| Hospitals, clinics, pharmacies | OSM (`amenity=hospital/clinic/pharmacy`) | e.g., Sassoon General, Ruby Hall Clinic, Jehangir, KEM, DPU. Verify from data, don't hardcode |
| Police | OSM (`amenity=police`) | Plus static emergency numbers |
| Walking routes and isochrones | **OpenRouteService** (free key) or Valhalla | Foot-walking profile |
| Weather / AQI | Open-Meteo, OpenAQ | Free |
| Emergency numbers (static) | 112 (national emergency), 100 (police), 108 (ambulance), 1091 (women helpline) | Hardcode in app and show as tel: links |

### 7.1 Overpass queries (Pune bounding box, approximate: south 18.40, west 73.72, north 18.65, east 74.00)

```
/* Railway + metro stations */
[out:json][timeout:60];
(
  node["railway"="station"](18.40,73.72,18.65,74.00);
  node["railway"="halt"](18.40,73.72,18.65,74.00);
);
out body;
```
Filter Metro vs rail in code using `station=subway|light_rail`, `network`, `operator`, or name. Inspect the tags for Pune once and write the rule.

```
/* Tourist + historic */
[out:json][timeout:60];
(
  nwr["tourism"~"attraction|museum|viewpoint|gallery"](18.40,73.72,18.65,74.00);
  nwr["historic"](18.40,73.72,18.65,74.00);
);
out center;
```

```
/* Stays */
[out:json][timeout:60];
nwr["tourism"~"hotel|hostel|guest_house|apartment"](18.40,73.72,18.65,74.00);
out center;
```

```
/* Safety + health */
[out:json][timeout:60];
(
  nwr["amenity"~"hospital|clinic|pharmacy|police"](18.40,73.72,18.65,74.00);
);
out center;
```

**Strategy:** run these **once at build time** (script), normalise into static GeoJSON files in `/public/data/`, and serve them from the CDN. This avoids live Overpass limits, works offline, and loads fast.

### 7.2 Metro fallback graph
Because Pune Metro is only ~30 stations, keep `metro.json` as a graph: stations, lines, ordered sequence, interchange stations (e.g., the Civil Court area interchange; verify), average inter-station time. Use Dijkstra for metro-leg routing; use ORS for walking legs. This is reliable even without GTFS.

---

## 8. System architecture

```mermaid
flowchart TD
    subgraph Client["Client: Next.js PWA / Android TWA"]
        UI["UI: Home, Explore, Saathi, Trips, Safety"]
        MAP["MapLibre map"]
        SW["Service worker cache"]
    end

    subgraph Server["Next.js Route Handlers"]
        AG["/api/saathi: Gemini agent loop"]
        TL["Tool executor"]
        RT["/api/route"]
        IS["/api/isochrone"]
        CR["/api/crowd"]
        IR["/api/issues"]
        TR["/api/trips"]
        SO["/api/sos"]
    end

    subgraph Data["Data"]
        SB[("Supabase Postgres + Auth + Storage")]
        ST[("Static GeoJSON: stations, places, hospitals, police")]
    end

    subgraph External["External services"]
        GM["Gemini API"]
        ORS["OpenRouteService"]
        OM["Open-Meteo / OpenAQ"]
        TILES["Map tiles"]
    end

    UI --> MAP
    MAP --> TILES
    UI --> AG
    UI --> RT
    UI --> CR
    UI --> IR
    UI --> TR
    UI --> SO
    SW -.-> ST
    AG --> GM
    AG --> TL
    TL --> ST
    TL --> RT
    TL --> IS
    TL --> CR
    TL --> IR
    RT --> ORS
    IS --> ORS
    UI --> OM
    CR --> SB
    IR --> SB
    TR --> SB
    SO --> SB
```

---

## 9. End-to-end tourist workflow

This is the primary journey judges should see in the demo: **arrive, onboard, discover, plan, travel, stay safe, report, review**.

```mermaid
flowchart TD
    A["Tourist arrives in Pune"] --> B["Opens app or installs PWA"]
    B --> C{"First time?"}
    C -- Yes --> D["Onboarding: name, email, mobile, address, DOB, PAN, designation, workplace"]
    C -- No --> H["Home"]
    D --> E["Consent + trusted contact"]
    E --> F["Welcome from Saathi"]
    F --> H
    H --> I["Explore map: stations + layers"]
    H --> J["Ask Saathi"]
    I --> K["Tap station: crowd, safety, nearby, isochrone"]
    J --> L["Saathi plans itinerary using tools"]
    K --> M["Add places to trip"]
    L --> M
    M --> N["Trip plan: walk + metro + bus legs"]
    N --> O["Start live trip"]
    O --> P["Location logged while trip active"]
    P --> Q{"Problem on the way?"}
    Q -- No --> R["Reach stop, see nearby spots, nudges from Saathi"]
    Q -- Minor issue --> S["Report issue: category, photo, geotag"]
    Q -- Emergency --> T["SOS: call 112 + SMS live link to trusted contacts"]
    S --> U["Issue stored, safety score updated"]
    T --> U
    R --> V{"More stops?"}
    U --> V
    V -- Yes --> P
    V -- No --> W["End trip"]
    W --> X["Trip saved to history: route, time, issues, CO2 saved"]
    X --> Y["Passport badges + feedback"]
    Y --> Z["Data improves crowd and safety insights for next users"]
```

**Verification (see section 18):** every box above maps to a test case.

---

## 10. Gemini agentic workflow: "Saathi"

### 10.1 Personality (Anna-style)
Warm, upbeat local guide with light Punekar flavour. Short, spoken-style sentences. Proactive but not pushy. Speaks the user's language (English / Hinglish / Marathi). Never gives medical or legal advice. In emergencies it stops chatting and surfaces SOS.

### 10.2 Tools (Gemini function declarations)

| Tool | Input | Output | Side effect |
|---|---|---|---|
| `search_places` | category, near (lat,lng or stationId), radius, interests | ranked places with walk time | none |
| `get_station_info` | stationId | lines, facilities, crowd, safety score, nearby | none |
| `plan_route` | from, to, modes, depart time | legs with time and cost | none |
| `get_isochrone` | origin, minutes | polygon GeoJSON | map action |
| `get_crowd_level` | stationId, time | level 0 to 100 and label | none |
| `nearest_emergency` | type (hospital/police/pharmacy), origin | list with walk or drive time and phone | none |
| `build_itinerary` | start, hours, interests, budget, pace | ordered stops with timings | none |
| `get_weather_aqi` | lat,lng | temperature, rain chance, AQI | none |
| `log_issue` | category, severity, text, location | issueId | **write, needs user confirm** |
| `start_trip` / `end_trip` | route or tripId | tripId | **write, needs user confirm** |
| `trigger_sos` | none | countdown started | **write, hard-routed, see 10.4** |
| `map_action` | flyTo / highlight / openSheet / showRoute | UI command | UI only |

### 10.3 Agent loop

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client UI
    participant S as /api/saathi
    participant G as Gemini
    participant T as Tool executor
    participant D as Data (static + Supabase)

    U->>C: "5 hours, love history and misal, at Pune Junction"
    C->>S: message + context (lang, location, active trip flag)
    S->>G: system prompt + history + tool declarations
    G-->>S: functionCall search_places
    S->>T: run search_places
    T->>D: query places near station
    D-->>T: places
    T-->>S: result
    S->>G: functionResponse
    G-->>S: functionCall build_itinerary
    S->>T: run build_itinerary
    T-->>S: stops and timings
    S->>G: functionResponse
    G-->>S: final answer + map_action list
    S-->>C: stream text + cards + map actions
    C-->>U: itinerary card and map flyTo
    U->>C: "Start this trip"
    C->>U: confirmation dialog
    U->>C: Confirm
    C->>S: confirmed start_trip
    S->>T: run start_trip
    T->>D: insert trip row
```

### 10.4 Guardrails
- **Grounding:** the system prompt says "Only recommend places returned by tools. If a tool returns nothing, say so." This prevents invented places.
- **Confirmation for writes:** `log_issue`, `start_trip`, `end_trip` need an explicit confirm tap from the user, handled in the client, not by the model.
- **SOS is deterministic:** keywords ("help", "attack", "accident", "chest pain", "मदद") and the SOS button bypass Gemini and go straight to the SOS flow. The model never decides whether to call emergency services.
- **No PII to the model:** no PAN, no full address, no email. Send first name, language, and coarse location only.
- **API key stays server-side**; rate-limit per user (e.g., 20 requests/min).
- **Tool-call cap** of 6 per user turn to avoid loops; timeout of 20 s.
- **Disclaimer** on health and safety suggestions: "Call 112 for emergencies."

### 10.5 Proactive nudges (the "Anna" feel)
Client-side geofences (stations, key tourist spots) trigger a small request to Saathi with context. Examples:
- Within 200 m of Shaniwar Wada: "You're next to Shaniwar Wada. Open till evening. Want a 20-minute walk to Kasba Ganpati?"
- Station crowd above 80: "Deccan is packed now. Walking to the next station is 9 minutes. Want that route?"
- Late night with active trip: "Nearest police is 400 m. Want me to share your trip with your contact?"
Limit to 1 nudge per 20 minutes; user can mute.

### 10.6 Reference implementation sketch

```ts
// app/api/saathi/route.ts (sketch; verify SDK method names against current @google/genai docs)
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
const MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash"; // use the current Flash model available to you

const tools = [{
  functionDeclarations: [
    {
      name: "search_places",
      description: "Find places near a Pune station or coordinate",
      parameters: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING, description: "tourist|stay|food|hospital|police|pharmacy" },
          stationId: { type: Type.STRING },
          radiusMeters: { type: Type.NUMBER },
        },
        required: ["category"],
      },
    },
    // ...other tools from section 10.2
  ],
}];

export async function POST(req: Request) {
  const { messages, context } = await req.json();
  const contents = [...messages];

  for (let step = 0; step < 6; step++) {
    const res = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: { systemInstruction: SYSTEM_PROMPT(context), tools },
    });

    const calls = res.functionCalls;
    if (!calls?.length) return Response.json({ text: res.text, actions: collectActions() });

    contents.push(res.candidates![0].content!);
    const parts = [];
    for (const c of calls) {
      const result = await runTool(c.name!, c.args, context); // tool executor
      parts.push({ functionResponse: { name: c.name!, response: { result } } });
    }
    contents.push({ role: "user", parts });
  }
  return Response.json({ text: "Let me simplify. What should I focus on?" });
}
```

System prompt skeleton:
```
You are Saathi, a friendly local guide for Pune. Be warm, brief, practical.
Use tools for every factual claim about places, routes, crowd, safety.
Never invent places. If a tool returns nothing, say so.
Never ask for or repeat sensitive IDs. For emergencies, tell the user to use the SOS button or call 112.
Offer map actions with short suggestions. Reply in the user's language.
```

---

## 11. Safety: travel history, issue history, SOS

### 11.1 Travel history
- A **trip** starts when the user taps "Start trip" (or confirms via Saathi). While active, the app samples location every 15 to 30 s (foreground, with Screen Wake Lock) and stores breadcrumbs.
- On end, the app computes distance, duration, modes, stations touched, CO2 saved (vs. a car or two-wheeler baseline; state the formula), and saves a trip summary.
- History view: timeline with route line preview, issues attached, and a delete button.
- **Privacy:** tracking is opt-in per trip, stored under RLS, with an auto-delete option (30/90/365 days) and a full export or delete.

**Honest limit:** a PWA cannot reliably track location in the background on Android. For the hackathon, track while the app is open (Wake Lock). If you need true background tracking, wrap with Capacitor and a background geolocation plugin (roadmap).

### 11.2 Issue history

```mermaid
flowchart TD
    A["User taps Report issue"] --> B["Choose category"]
    B --> C["Severity: low, medium, high"]
    C --> D["Add note + optional photo"]
    D --> E["Auto-attach location + station + active trip id"]
    E --> F{"Anonymous?"}
    F -- Yes --> G["Store without user link in public heatmap"]
    F -- No --> H["Store linked to user + public heatmap (coarse)"]
    G --> I["Rate-limit + spam check"]
    H --> I
    I --> J["Saved to issues table"]
    J --> K["Recompute station safety score"]
    K --> L["Heatmap and Safety tab update"]
    J --> M{"Severity high?"}
    M -- Yes --> N["Suggest SOS + nearest police"]
    M -- No --> O["Confirmation + thanks"]
```

Categories: harassment or unsafe feeling, overcrowding, theft or lost item, broken infrastructure (lift, escalator, lighting), overcharging (auto or cab), accident, cleanliness, other.

### 11.3 Station safety score (0 to 100, transparent formula)
```
safety = 100
       - 4 * issues_last_90d_weighted_by_severity (capped)
       - crowd_penalty (if crowd > 85)
       - night_penalty (if hour in 22..5 and no police within 800 m)
       + 5 if police within 500 m
       + 5 if hospital within 1 km
clamp(0..100)
```
Show "how this is calculated" in the UI. It's a heuristic, not a guarantee.

### 11.4 SOS
- Hold button 2 s (haptic), 5-second cancel countdown.
- Actions: open `tel:112`; send SMS to trusted contacts via `sms:` link with a live trip link; write an SOS event row.
- Live link page shows the latest location until the trip ends (token-based, expiring).
- Show nearest police and hospital with walking time.

---

## 12. Crowd insight engine

No hardware needed.

```
crowd(station, t) = clamp( base(station_type, hour, weekday)
                         + Σ report_i.weight * exp(-(t - report_i.time) / τ) , 0, 100)
```
- `base`: lookup table (peak 8 to 10 am and 5 to 8 pm on weekdays, tourist and festival spikes at weekends; Ganeshotsav and big events can be a manual override flag).
- Reports: "Empty / Moderate / Busy / Packed" one tap; weight by a trust score (account age, past accuracy); τ about 20 min; reports expire after 45 min.
- Output labels: Calm (0 to 30), Moderate (31 to 60), Busy (61 to 85), Packed (86 to 100).

---

## 13. Data model (Supabase / Postgres)

```mermaid
erDiagram
    USERS ||--|| PROFILES : has
    USERS ||--o{ TRIPS : takes
    USERS ||--o{ ISSUES : reports
    USERS ||--o{ TRUSTED_CONTACTS : sets
    USERS ||--o{ SOS_EVENTS : triggers
    USERS ||--o{ AGENT_MESSAGES : chats
    TRIPS ||--o{ TRIP_POINTS : records
    TRIPS ||--o{ ISSUES : "may include"
    STATIONS ||--o{ CROWD_REPORTS : receives
    STATIONS ||--o{ ISSUES : "near"

    PROFILES {
        uuid user_id PK
        text full_name
        text email
        text phone
        jsonb permanent_address
        date dob
        text pan_encrypted
        text pan_masked
        text designation
        text workplace
        boolean consent_given
        timestamptz created_at
    }
    TRIPS {
        uuid id PK
        uuid user_id FK
        text title
        timestamptz started_at
        timestamptz ended_at
        numeric distance_km
        jsonb modes
        numeric co2_saved_g
        text status
    }
    TRIP_POINTS {
        bigint id PK
        uuid trip_id FK
        float lat
        float lng
        timestamptz ts
    }
    ISSUES {
        uuid id PK
        uuid user_id FK
        uuid trip_id FK
        text station_id
        text category
        int severity
        text note
        text photo_url
        float lat
        float lng
        boolean anonymous
        timestamptz created_at
    }
    CROWD_REPORTS {
        uuid id PK
        text station_id
        int level
        uuid user_id FK
        timestamptz created_at
    }
    TRUSTED_CONTACTS {
        uuid id PK
        uuid user_id FK
        text name
        text phone
    }
    SOS_EVENTS {
        uuid id PK
        uuid user_id FK
        float lat
        float lng
        text live_token
        timestamptz created_at
    }
    AGENT_MESSAGES {
        uuid id PK
        uuid user_id FK
        text role
        text content
        timestamptz created_at
    }
    STATIONS {
        text id PK
        text name
        text type
        text line
        float lat
        float lng
    }
```

Security: enable RLS on all user tables (`user_id = auth.uid()`); public heatmap reads from a **view** that exposes only coarse location (rounded to ~200 m), category, severity and time, never user ids.

---

## 14. API routes

| Route | Method | Purpose |
|---|---|---|
| `/api/saathi` | POST | Gemini agent loop (stream) |
| `/api/route` | POST | Multimodal route (metro graph + walking via ORS) |
| `/api/isochrone` | GET | Walking polygons (cached by station + minutes) |
| `/api/places` | GET | Filter static places by category, bbox, radius |
| `/api/crowd` | GET / POST | Read level, submit report |
| `/api/issues` | GET / POST | List own issues, create issue, heatmap view |
| `/api/trips` | GET / POST / PATCH | CRUD trips and points |
| `/api/sos` | POST | Create SOS event and live token |
| `/api/onboarding` | POST | Validate and save profile (encrypts PAN server-side) |
| `/api/weather` | GET | Proxy for Open-Meteo / OpenAQ with cache |

---

## 15. Folder structure

```
romi/
├─ app/
│  ├─ (onboarding)/start/page.tsx
│  ├─ (tabs)/
│  │  ├─ layout.tsx              # bottom navbar
│  │  ├─ home/page.tsx
│  │  ├─ explore/page.tsx
│  │  ├─ saathi/page.tsx
│  │  ├─ trips/page.tsx
│  │  └─ safety/page.tsx
│  ├─ live/[token]/page.tsx      # public live-trip link
│  ├─ api/ ... (routes from section 14)
│  ├─ layout.tsx                 # Poppins here
│  └─ manifest.ts
├─ components/
│  ├─ nav/BottomNav.tsx
│  ├─ map/{MapView,Layers,StationSheet,IsochroneLayer}.tsx
│  ├─ saathi/{ChatPanel,Orb,Cards,ToolStatus}.tsx
│  ├─ onboarding/{PhaseStage,fields/*}.tsx
│  ├─ safety/{SosButton,IssueForm,Heatmap}.tsx
│  └─ ui/ (shadcn)
├─ lib/
│  ├─ gemini/{client,tools,prompt}.ts
│  ├─ routing/{metroGraph,walk,planner}.ts
│  ├─ crowd.ts
│  ├─ safetyScore.ts
│  ├─ crypto.ts                  # PAN encryption
│  ├─ validators.ts              # zod schemas
│  └─ supabase/{client,server}.ts
├─ scripts/fetch-osm.ts          # Overpass to /public/data/*.geojson
├─ public/
│  ├─ data/{stations,metro,places,hospitals,police,stays}.geojson
│  └─ icons/ (maskable PWA icons)
├─ docs/{raw.md,WRITEUP.md}
└─ .env.local
```

---

## 16. PWA and Android packaging

1. **PWA:** Serwist (or next-pwa) with a service worker; precache app shell and `/public/data/*`; runtime-cache tiles with a size cap; offline fallback page.
2. **Manifest:** `display: standalone`, theme colour saffron, maskable icons (192 and 512), `start_url: /home`, shortcuts (Nearest Metro, SOS, Ask Saathi).
3. **Install prompt:** capture `beforeinstallprompt` and show a styled "Install Romi" card on Home.
4. **Android build:** PWABuilder or **Bubblewrap (TWA)** to produce an APK/AAB. Needs HTTPS hosting plus a Digital Asset Links file at `/.well-known/assetlinks.json`.
5. **If you need native-only features** (background location, push), use **Capacitor** instead.

---

## 17. Environment variables and setup

```
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash        # use the current Flash model available to you
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=           # server only
ORS_API_KEY=
PAN_ENCRYPTION_KEY=                  # 32-byte base64, server only
NEXT_PUBLIC_MAP_STYLE_URL=           # OpenFreeMap / MapTiler style URL
```

```bash
npx create-next-app@latest romi --ts --tailwind --app
cd romi
npm i maplibre-gl framer-motion lucide-react zod @supabase/supabase-js @google/genai
npm i -D tsx
npx shadcn@latest init
npm i @serwist/next && npm i -D serwist
npx tsx scripts/fetch-osm.ts   # builds /public/data/*.geojson
npm run dev
```

---

## 18. Verification checklist (end-to-end)

Run this before demo. Each row maps to the workflow diagram in section 9.

| # | Step | Expected result | Pass |
|---|---|---|---|
| 1 | Open app fresh | Onboarding starts at the Name phase with fade-up | ☐ |
| 2 | Enter invalid email | Inline error; Next disabled | ☐ |
| 3 | Enter invalid mobile (e.g., 12345) | Error shown | ☐ |
| 4 | Enter PAN `abcde1234f` | Auto-uppercased, accepted; stored masked and encrypted | ☐ |
| 5 | Skip workplace | Proceeds to consent | ☐ |
| 6 | Finish onboarding | Welcome screen, lands on Home | ☐ |
| 7 | Bottom nav | 5 tabs, each with icon and text label, active state visible | ☐ |
| 8 | Explore: toggle Metro / Rail / Bus / Hospital / Police | Nodes appear and disappear correctly | ☐ |
| 9 | Tap a station | Sheet shows crowd, safety, nearby, hospital, police | ☐ |
| 10 | Isochrone 10 min | Polygon renders | ☐ |
| 11 | Ask Saathi: "5 hours, history and food from Pune Junction" | Tool statuses, itinerary card, map flyTo | ☐ |
| 12 | Saathi never names a place not in the dataset | Spot-check 5 answers | ☐ |
| 13 | Start trip (confirm dialog) | Trip row created; Live tab active | ☐ |
| 14 | Move or simulate location | Breadcrumbs saved | ☐ |
| 15 | Report an issue | Appears in history; station score recomputed | ☐ |
| 16 | Hold SOS 2 s | Countdown, `tel:112`, SMS link, SOS row, live token page works | ☐ |
| 17 | End trip | Summary saved in History with CO2 saved | ☐ |
| 18 | Offline mode (DevTools) | Home, stations, and cached data still load | ☐ |
| 19 | Install PWA on Android Chrome | Installs and opens standalone | ☐ |
| 20 | Fonts | Inspect: only Poppins loaded (Network tab) | ☐ |
| 21 | RLS | A second user cannot read the first user's trips, issues, or profile | ☐ |
| 22 | Gemini key | Not present in client bundle | ☐ |

**Diagram verification:** paste each Mermaid block into mermaid.live (or GitHub preview) and confirm it renders. Check each flow matches the actual screens.

---

## 19. Hackathon timeline (about 36 to 48 hours)

| Hours | Goal |
|---|---|
| 0 to 4 | Repo, Next.js, Poppins, theme tokens, bottom nav shell, Supabase project, OSM fetch script to GeoJSON |
| 4 to 10 | Explore map: stations, layers, station sheet, nearby places |
| 10 to 16 | Onboarding with fade-up, validation, encrypted PAN, auth |
| 16 to 24 | Saathi agent: tools plus streaming chat plus map actions; itinerary |
| 24 to 30 | Trips (live and history), issues, crowd reports, SOS |
| 30 to 36 | Isochrones, safety score, home screen polish, maximalist styling |
| 36 to 42 | PWA, offline, APK via PWABuilder, QA with the checklist |
| 42 to 48 | Writeup, README, 2-min video, deck, rehearsal |

Cut order if short on time: voice, weather, gamification, bus routes (keep stops), isochrones.

---

## 20. Demo script (about 3 minutes) and pitch

1. **Hook (15 s):** "You step off at Pune Junction. What now?"
2. **Onboarding (20 s):** fade-up phases, consent, done.
3. **Explore (40 s):** toggle layers, tap Shivajinagar or Deccan, show crowd, safety, hospital, police, isochrone.
4. **Saathi (50 s):** "5 hours, history and misal" gives the itinerary and map actions; ask "nearest hospital?" and watch tools run.
5. **Safety (40 s):** start trip, report an issue, show the heatmap and history, SOS countdown (cancel it).
6. **Close (15 s):** "Built on open data and Gemini. Any Indian city with OSM can follow."

**Judging angles:** Urban Mobility fit (commute, last mile, crowd), real Pune data, agentic AI that acts (not just chats), safety memory, privacy-aware design, installable Android app.

---

## 21. Risks and honest limits

| Risk | Mitigation |
|---|---|
| Pune Metro status and stations change | Verify against OSM and the official operator; keep `metro.json` editable |
| PMPML GTFS may be unavailable | Show bus stops and basic routes; no live timings claim |
| Real-time crowd needs data | Heuristic plus crowdsourcing; label as "estimated" |
| Background GPS in PWA is unreliable | Foreground tracking; Capacitor on roadmap |
| PAN is sensitive | Skippable, encrypted, masked, never sent to AI, dummy data in demo |
| LLM hallucination | Tool-grounded answers only; show source chips |
| Gemini rate limits or latency | Flash model, streaming, caching common queries, tool-call cap |
| OSM data gaps (ratings, photos, hours) | Wikipedia images; optional Google Places for stays |
| Safety score is a heuristic | Show the formula and disclaimer; not a guarantee |

---

## 22. Roadmap
- Live vehicle data, fare and ticket deep links.
- Native background tracking, push alerts for station issues.
- Community moderation and trust scores.
- Women-safety routing with lighting data.
- Multi-city expansion (any city with OSM and a transit graph).
- Partner data: city police and metro operator dashboards for aggregated issue insights.

---

## 23. Writeup
The submission writeup (what we built, how, why it matters, impact) is in **WRITEUP.md**. Link placeholders are marked `[ADD LINK]`.