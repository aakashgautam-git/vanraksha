# VanRaksha 🌳

**Forest monitoring, citizen incident reporting and ranger response for India, built with the MERN stack.**

Illegal logging, mining, forest fires and encroachment often happen where no official is watching. By the time a periodic survey picks them up, the forest is already gone. People who live and travel near forests often see these things first, but they have no simple way to tell the right people, or to know whether anyone acted.

VanRaksha closes that gap:

- **Anyone can put a forest under watch.** Pin a spot on the satellite map and VanRaksha scans the 1.28 km tile around it from orbit. It finds the clearest **Sentinel-2** passes of that exact tile (latest, 1 and 2 months earlier, and a year ago) plus the latest **Sentinel-1 radar** passes, and measures what changed pixel by pixel: **hectares of forest lost**, classed as clearing, bare soil, built-up or burn scar. Context signals are added on top (protected areas, mines, fires, terrain, citizen reports) to give an **explainable 0–100 risk score**. **Autopilot** rescans every watched area daily.
- **Citizens** drop a pin, choose what is happening, describe it and attach a photo. They can then follow the report through every stage.
- **The server triages each report automatically.** It checks the location against protected-area boundaries and looks for other recent reports nearby, then assigns a **0–100 priority score with the reasons shown**.
- **Forest officers** sign in with a **PIN** and work a queue sorted by priority. They review, dispatch a team and close each case with a recorded outcome. A dashboard shows open work, response times and hotspots.

> The idea and the look (dark console, satellite map, area-of-interest scanner, watchlist) are adapted from [VanRakshak](https://github.com/Annsishh/vanraksha), a satellite forest-loss monitoring project. This repo rebuilds the *Sentinel-1/2 scan → watchlist → citizen reports → prioritised alert → ranger desk* loop as a focused, well-tested MERN application. Like the original, imagery comes free from Microsoft Planetary Computer; change detection here uses transparent spectral rules rather than the original's YOLO model (see [How satellite change detection works](#how-satellite-change-detection-works)).

---

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Running the tests](#running-the-tests)
- [API reference](#api-reference)
- [How satellite change detection works](#how-satellite-change-detection-works)
- [How a scan is scored](#how-a-scan-is-scored)
- [How prioritisation works](#how-prioritisation-works)
- [Testing & debugging notes](#testing--debugging-notes)
- [Known limitations](#known-limitations)
- [AI development experience: Code0](#ai-development-experience-code0)
- [Project structure](#project-structure)
- [Data sources & attribution](#data-sources--attribution)

---

## Screenshots

**Landing page.** The live card shows the highest-risk watched tile as its latest **Sentinel-2** pass, with the detected change painted inside the scanned square, and the reasons for its score.

![Landing](docs/screenshots/landing.jpg)

**Area detail: satellite evidence** for the Hasdeo Arand coal block. The Sentinel-2 timeline (a year ago → 2 months → 1 month → latest), the change map on the latest pass (yellow: canopy cleared, orange: bare soil, pink: burn scar, green: regrowth), the measured hectares, the Sentinel-1 result and every data source.

![Watch detail](docs/screenshots/watch-detail.jpg)

| Before / after slider (Sentinel-2, a year apart) | Sentinel-1 radar: earlier vs latest pass |
|---|---|
| ![Before/after](docs/screenshots/before-after.jpg) | ![Radar](docs/screenshots/radar.jpg) |

| Scan console: area of interest, fire hotspots, top watched areas | Watchlist with autopilot |
|---|---|
| ![Scan](docs/screenshots/scan.jpg) | ![Watchlist](docs/screenshots/watchlist.jpg) |

| Officer sign-in: PIN only | Citizen sign-in: email + password |
|---|---|
| ![Officer sign-in](docs/screenshots/officer-signin.jpg) | ![Citizen sign-in](docs/screenshots/citizen-signin.jpg) |

| Ranger dashboard | Incident detail (ranger view) |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.jpg) | ![Incident detail](docs/screenshots/incident-ranger.jpg) |

| Report form with live protected-area check | Priority-sorted queue | Mobile |
|---|---|---|
| ![Report form](docs/screenshots/report-form.jpg) | ![Queue](docs/screenshots/queue.jpg) | ![Mobile](docs/screenshots/mobile-landing.jpg) |

More in [`docs/screenshots/`](docs/screenshots).

---

## Features

### Forest monitoring (Scan & Watchlist)
- **Scan any spot.** Click the satellite map, type coordinates (`12.50, 75.80`) or use GPS, then **Scan & add to watchlist**. The server queries these sources in parallel, each with its own timeout:

  | Source | What it adds | Key needed |
  |---|---|---|
  | **Sentinel-2 L2A** (Planetary Computer) | Clearest 10 m pass of the tile in 4 windows; year-on-year and 2-month change in hectares by class | no |
  | **Sentinel-1 RTC** (Planetary Computer) | Newest radar pass vs up to 3 earlier same-orbit passes; canopy backscatter drop in hectares (works through cloud) | no |
  | Protected areas (own DB) | Is the tile inside a park or reserve? | no |
  | Citizen reports (own DB) | Open and confirmed reports within 2 km, last 90 days | no |
  | OpenStreetMap Overpass | Mines, quarries and industrial land within 3 km | no |
  | NASA FIRMS (VIIRS) | Active fire hotspots in the last 24 h | free `FIRMS_MAP_KEY` |
  | Open-Meteo elevation | Elevation and slope (steep clearing → landslide risk) | no |
  | OSM Nominatim | Place name (district, state) | no |

- **Explainable risk score (0–100).** Every point has a label, such as *"Inside Bandipur Tiger Reserve (strict protection): +30"*. A source that is down or disabled is shown as such and **adds nothing**: a missing source never inflates or hides risk silently.
- **Satellite evidence panel** on every watched area:
  - **Sentinel-2 timeline**: four dated true-colour passes, each with its cloud cover over *this* tile; click one to enlarge;
  - **change map**: each changed 20 m pixel painted by class on the latest pass, with hectares per class, vegetation cover before → after and fresh loss;
  - **before / after slider** between the year-ago and latest passes;
  - **Sentinel-1 radar pair**: the earlier and latest pass, with the pixels where canopy backscatter dropped;
  - **high-res basemap** (Esri) for context, clearly labelled as undated.
- **Map layers**: Esri satellite, **EOX Sentinel-2 cloudless**, dark, streets and terrain.
- **Watchlist.** Every area sorted by risk, with severity counts, last-scan time, a manual **Rescan** and an **Autopilot** switch per area. Areas within 200 m of an existing one are refused (`409`) with a link to the original.
- **Autopilot.** A background job rescans areas whose last scan is older than `RESCAN_HOURS` (default 24). It handles a few areas per tick, one at a time, to be polite to the free APIs.
- **Risk history.** Each scan is stored, so the detail page shows a sparkline of the score over time and what triggered each scan (create / manual / autopilot).
- **Report here.** From a watched area, a citizen can file an incident with the coordinates prefilled. Reports then raise the area's score on its next scan.
- **Live fire hotspots panel** (with a FIRMS key): the strongest fires in India in the last 24 h, also drawn on the map.
- **Public landing page** whose live card shows the highest-risk watched area from `GET /api/public/highlight`.

### Citizens
- **Sign up and sign in** with email and password (bcrypt-hashed, JWT sessions). Public sign-up only ever creates citizen accounts.
- **Report an incident** in under a minute:
  - choose a category (illegal logging, mining, fire, encroachment, poaching, dumping, other) with a title and description;
  - set the location by tapping a map, typing coordinates or using **"Use my location"** (GPS);
  - optionally add the estimated area (hectares), a nearby landmark and a photo (JPEG, PNG or WebP, up to 5 MB).
- **Live protected-area check.** While choosing the location, the form tells you whether the spot is inside a watched protected area.
- **My reports**: every report you filed, with a progress tracker (Reported → Under review → Team dispatched → Resolved).
- **Incident page** with the full activity timeline. You can add updates, and you can withdraw a report until a ranger picks it up.

### Rangers (forest officers)
- **Sign in with a PIN only**: no email or password. Each officer has their own PIN, stored as a keyed HMAC so it can be looked up but is useless without the server secret. `OFFICER_PIN` opens a *Duty Officer* account; PIN sign-in has a strict rate limit (10 tries per 15 minutes). Officer-only pages send signed-out visitors straight to the PIN tab.
- **Dashboard** with:
  - open and critical counts, new reports, **median first-response time** and **confirmation rate** (the share of closed reports verified as real);
  - a map of open incidents over the protected areas;
  - severity, status and category breakdowns, a 14-day trend and the most affected areas.
- **Incident queue**, sorted by priority, with:
  - filters for status, severity, category and assignment ("assigned to me", "unassigned"), plus free-text search and pagination;
  - filters kept in the URL, so a filtered view can be bookmarked or shared.
- **Workflow actions** with server-enforced rules:
  - review → dispatch (assign yourself or another ranger) → resolve, or close as "no action";
  - resolving or closing **requires an outcome note**;
  - closed cases can be reopened.
- **Explainable priority.** Every incident shows *why* it scored what it did.
- **Watch areas**: create, edit and delete protected areas (centre + radius, strict or moderate protection) on a map.

### Engineering
- Layered backend: routes → validation → controllers → services → models.
- **zod validation** on every body, query and route parameter, returning per-field error messages that the UI shows next to the right input.
- **Central error handling** maps Mongoose, Multer, JWT and JSON-parse errors to clean HTTP responses. A failed upload is deleted from disk.
- **Security:**
  - Helmet headers with a tuned CSP, CORS allow-list and rate-limited auth endpoints;
  - NoSQL-injection-safe inputs: unknown keys are stripped and operator objects are rejected;
  - escaped regex search and random upload file names;
  - other people's reports return 404, so ids can't be probed.
- **MongoDB features used:** `2dsphere` geo indexes, `$geoNear` and `$geoWithin` queries, a single-pass `$facet` aggregation for the dashboard, and compound indexes for the queue.
- **Resilient external calls.** Each source has a timeout, a short in-memory cache (failures are never cached) and a uniform `ok / unavailable / disabled` result, so one slow API can't break a scan. The scan endpoints have their own rate limit.
- **Raw satellite data, no image libraries.** Bands are fetched from Planetary Computer as NumPy `.npy` arrays and parsed by a ~40-line reader, so the server works on real reflectance and backscatter values with no native dependencies.
- **174 automated tests** (151 API + 23 UI). The API tests run against a real in-memory MongoDB; every external API, including Planetary Computer, is stubbed (the satellite stub serves synthetic band arrays with a known 4 ha clearing).
- **No-install demo mode.** `MONGO_URI=memory` starts a throwaway database seeded with demo data.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router 7, Vite, Leaflet / react-leaflet (Esri, EOX Sentinel-2 cloudless, CARTO dark, OSM, OpenTopoMap layers), Canvas change overlays, Axios, plain CSS (dark theme, no UI library) |
| Backend | Node.js 20+, Express 5, Mongoose 9, zod, JSON Web Tokens, bcryptjs, Multer, Helmet, express-rate-limit, Morgan, native `fetch` |
| Satellite data | Copernicus Sentinel-2 L2A and Sentinel-1 RTC via Microsoft Planetary Computer (STAC search + raster API, free, no key) |
| Other data | OpenStreetMap Overpass & Nominatim, NASA FIRMS, Open-Meteo elevation, Esri World Imagery (all free) |
| Database | MongoDB 7+ (local, Docker or Atlas), or an in-memory MongoDB for demos |
| Testing | Vitest, Supertest, mongodb-memory-server, React Testing Library, jsdom |
| Tooling | ESLint (flat config), Prettier config, concurrently, Docker Compose |

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React SPA (Vite)"]
    Pages["Pages<br/>Landing · Scan · Watchlist · Watch detail<br/>Report · My reports · Dashboard · Queue · Boundaries"]
    Ctx["AuthContext<br/>(JWT in localStorage)"]
    ApiLayer["api/ (Axios)<br/>auth header · error normalising"]
    Pages --> Ctx
    Pages --> ApiLayer
  end

  subgraph Server["Express 5 API"]
    MW["helmet · cors · rate-limit<br/>protect / authorize · multer"]
    Val["validate(zod)"]
    Ctrl["controllers<br/>(thin HTTP layer)"]
    Svc["services<br/>scan · risk · autopilot · officer<br/>incident · priority · workflow · stats"]
    Ana["analysis/<br/>landChange (NDVI·NBR·MNDWI)<br/>radarChange (VH dB)"]
    Src["sources/<br/>sentinel2 · sentinel1 · planetary<br/>terrain · place · osm · fires"]
    Models["Mongoose models<br/>User · Incident · WatchArea<br/>Watch · Scan"]
    Err["central errorHandler"]
    MW --> Val --> Ctrl --> Svc --> Models
    Svc --> Src
    Src --> Ana
    Ctrl -.throws.-> Err
  end

  Src --> PC["Microsoft Planetary Computer<br/>STAC + raster API (.npy crops)"]
  Src --> Ext["Open-Meteo · Nominatim<br/>Overpass · NASA FIRMS"]

  ApiLayer -- "JSON / multipart over /api" --> MW
  Models --> DB[("MongoDB<br/>2dsphere indexes")]
  Pages -- "Sentinel crops (JPEG)" --> PC
  Pages -- "map tiles" --> Tiles["Esri · EOX · CARTO · OSM"]
```

**Request flow when filing a report** (`POST /api/incidents`):

1. Multer parses the multipart form and stores the photo under a random name.
2. zod validates and coerces the fields (lat/lng strings → numbers, `""` → not provided).
3. `incident.service` runs two queries in parallel:
   - `WatchArea.findContaining()`: a `$geoNear` aggregation that keeps areas whose radius contains the point, strictest first;
   - a count of reports filed within 1 km in the last 7 days (`$geoWithin`/`$centerSphere`).
4. `priority.service.scoreIncident()`, a pure function, returns `{ score, severity, factors[] }`.
5. The incident is saved with its first timeline entry and returned as `{ data }` with status `201`.
6. If any step fails, the error handler deletes the uploaded photo and returns `{ error: { message, code, details } }`.

**Request flow when scanning an area** (`POST /api/watches`):

1. zod validates `{ lat, lng, name?, autopilot? }`. A watch within 200 m of an existing one is refused with `409` and `details.watchId`.
2. `scan.service.runScan()` starts eight lookups in parallel: protected area, nearby incidents, Sentinel-2, Sentinel-1, terrain, place name, OSM features and fires. Each runs through `runSource()`, which never throws. It returns `{status: 'ok', data}`, `{status: 'unavailable', error}` (timeout or bad response) or `{status: 'disabled', reason}` (no key, or `EXTERNAL_SOURCES=false`), with a hard deadline (15 s; 40 s for satellite sources). Satellite results are cached for 6 hours per tile.
3. `risk.service.scoreSite()`, a pure function, turns the results into `{ riskScore, severity, headline, factors[] }`.
4. A `Scan` document stores the score, the factors and every source's raw result. The `Watch` keeps a denormalised `latest` summary, so the watchlist is one indexed query sorted by risk.
5. Autopilot (`autopilot.service`) calls the same `runScan()` with `trigger: 'autopilot'`.

**Data model** (simplified):

```text
User        { name, email (unique, citizens), password (bcrypt, citizens), pinHash (HMAC, officers), role: citizen|ranger, phone }
WatchArea   { name (unique), type, protectionLevel: strict|moderate, state, center: GeoJSON Point, radiusKm }
Watch       { name, location: GeoJSON Point, autopilot, createdBy → User, scanCount, lastScannedAt,
              latest{ scan → Scan, riskScore, severity, headline, place, protectedArea } }
Scan        { watch → Watch, trigger: create|manual|autopilot, tile{bbox}, riskScore, severity, headline,
              factors[{label, points, kind}], context{protectedArea, incidents}, durationMs,
              sources{ sentinel2{frames[], change, recent}, sentinel1{latest, references[], change}, place, terrain, … } }
Incident    { title, description, category, location: GeoJSON Point, locationName, estimatedAreaHa, photoUrl,
              priorityScore, severity, priorityFactors[{label, points}], watchArea{id, name, protectionLevel},
              status, reporter → User, assignedTo → User, firstResponseAt, resolvedAt,
              timeline[{ type: created|status_change|note, status, note, by, byName, byRole, at }] }
```

The incident stores a **snapshot** of the matched watch area and of each timeline author's name. History stays accurate even if an area is later edited or deleted.

---

## Getting started

### Prerequisites
- **Node.js 20 or newer** (`node -v`)
- **MongoDB**, one of:
  - **nothing at all**: use demo mode (option A below);
  - Docker, for a local MongoDB 7 (option B);
  - a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (option C).

### 1. Install

```bash
git clone https://github.com/<your-username>/vanraksha.git
cd vanraksha
npm run install:all          # installs root, server and client dependencies
```

### 2. Configure

```bash
cp server/.env.example server/.env
```

Keys can go in `server/.env` or in a `.env` at the repo root; the root file wins when both set a key. Neither file is committed. The defaults work for local development. The main settings:

| Variable | Default | Purpose |
|---|---|---|
| `MONGO_URI` | `mongodb://127.0.0.1:27017/vanraksha` | MongoDB connection string, or `memory` for an in-memory DB |
| `PORT` | `5050` | API port. Not 5000, which macOS AirPlay Receiver uses |
| `JWT_SECRET` | dev fallback | **Required in production**. Use a long random string |
| `OFFICER_PIN` | empty | PIN (4–32 characters) that opens the *Duty Officer* account. **Required in production**. Demo data adds officers with PINs `2468` and `1357` |
| `AUTH_SECRET` | `JWT_SECRET` | Secret that keys stored PIN hashes |
| `CLIENT_ORIGIN` | `http://localhost:5173` | CORS allow-list (comma-separated) |
| `SEED_ON_START` | `false` | Seed demo data at start-up if the database is empty |
| `EXTERNAL_SOURCES` | `true` | Set `false` to scan offline (only your own DB is used) |
| `FIRMS_MAP_KEY` | empty | Free NASA FIRMS key for live fire hotspots ([get one here](https://firms.modaps.eosdis.nasa.gov/api/map_key/), takes a minute). Without it, fires show as "disabled" |
| `AUTOPILOT_INTERVAL_MIN` | `10` | How often autopilot checks for stale areas (`0` turns it off) |
| `RESCAN_HOURS` | `24` | An autopilot area is rescanned once its last scan is this old |

### 3. Run

**Option A: instant demo, no MongoDB needed**
```bash
npm run dev:demo
```
This starts an in-memory MongoDB, seeds it and runs the API and web app together. Seeding also scans seven example watch areas with live Sentinel-1/2 and public data (about 30–60 s). Data resets when you stop it.

**Option B: local MongoDB with Docker**
```bash
docker compose up -d         # MongoDB 7 on localhost:27017
npm run seed                 # optional: load demo data
npm run dev                  # API on :5050, web app on :5173
```

**Option C: MongoDB Atlas.** Put your `mongodb+srv://…` string in `server/.env` as `MONGO_URI`, then run `npm run seed` (optional) and `npm run dev`.

Open **http://localhost:5173** for the landing page. **Launch app** (or *Officer sign-in* / *Citizen sign-in* in the top bar) takes you to sign-in, which has one-click demo buttons:

| Role | How to sign in |
|---|---|
| Officer | **PIN `2468`** (Meera Nair) or **`1357`** (Arjun Rao), or your own `OFFICER_PIN` (*Duty Officer*) |
| Citizen | `citizen@vanraksha.in` / `Citizen@123` (or create an account) |

### Production build

```bash
JWT_SECRET=<long-random-string> OFFICER_PIN=<pin> MONGO_URI=<uri> npm start
```

This builds the React app, then serves the API and the built SPA from a single Express process on `PORT`.

### Useful scripts (run from the repo root)

| Command | What it does |
|---|---|
| `npm run dev` | API (with `node --watch`) and Vite dev server together |
| `npm run dev:demo` | Same, with the in-memory database and auto-seed |
| `npm run seed` | Wipe the database and load demo users, areas, incidents and scanned watch areas |
| `npm test` | All server and client tests |
| `npm run lint` | ESLint for server and client |
| `npm run build` | Production build of the client |
| `npm start` | Build the client and serve everything in production mode |

---

## Running the tests

```bash
npm test                     # everything
npm test --prefix server     # API: 151 tests
npm test --prefix client     # UI: 23 tests
```

- **Server.** Unit tests cover the priority rules, the workflow state machine, the **site risk rules** (including satellite evidence), the **change-detection rules** (each land-change class from typical reflectances, cloud masking, haze detection, speckle removal, radar loss with the weather discount), the `.npy` parser, Sentinel scene selection and band decoding, and the **parsers for every external source** (Overpass JSON, FIRMS CSV including the "Invalid MAP_KEY" reply, Nominatim, Open-Meteo slope maths). Integration tests use **Supertest** against the real Express app and a **real in-memory MongoDB** (each test file gets its own, wiped after every test). They cover:
  - **auth**: hashing, citizen-only sign-up, duplicate emails, uniform login errors, NoSQL injection, expired and deleted accounts, **officer PIN sign-in** (keyed hashes, wrong PIN, malformed PINs, the Duty Officer account and PIN changes, officers blocked from email sign-in);
  - **incidents**: photo upload and cleanup, scoring inside and outside areas, corroboration, citizen vs ranger visibility, filters, pagination, regex-safe search, the full workflow, assignment rules, notes, withdrawal;
  - **watch areas**: CRUD, permissions, geo-containment, overlapping areas, validation;
  - **stats**: KPIs, median response time, confirmation rate, empty states;
  - **watches**: a full scan on synthetic Sentinel-2/1 arrays (4 windows found, 4 ha clearing measured and scored, change map stored), no satellite pass at all, scan scoring from stubbed upstream APIs, sources that time out or are disabled, duplicate-area `409`, rescans building history, ownership rules for edit and delete, autopilot picking only stale areas, the public highlight endpoint;
  - **app-level**: health, JSON 404s, malformed JSON, security headers.
- **Client.** Form validation logic, coordinate parsing, satellite-tile maths and Sentinel render URLs, badge and progress components, and the login page in both modes (citizen email/password, officer PIN only, tab switching, errors, token storage and role-based redirect, with the API mocked).

The first run downloads a MongoDB binary (~100 MB) for `mongodb-memory-server`.

---

## API reference

Every response is JSON. Success: `{ "data": … }`. Error: `{ "error": { "message", "code", "details"? } }`, where `details` is `[{ field, message }]` for validation errors.
Authenticated routes need `Authorization: Bearer <token>`.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/health` | public | API and database status |
| POST | `/api/auth/register` | public | Create a citizen account |
| POST | `/api/auth/login` | public | Citizen sign-in `{ email, password }` → `{ token, user }` |
| POST | `/api/auth/officer` | public (10 tries / 15 min) | Officer sign-in `{ pin }` → `{ token, user }` |
| GET | `/api/auth/me` | signed in | Current user |
| GET | `/api/incidents` | signed in | List. Citizens get their own; rangers get all. Query: `status`, `severity`, `category` (comma-separated), `q`, `assigned=me\|none`, `sort=priority\|newest\|oldest`, `page`, `limit` (≤ 100) |
| POST | `/api/incidents` | signed in | File a report (multipart: fields + optional `photo`) |
| GET | `/api/incidents/:id` | reporter or ranger | Full incident with timeline |
| PATCH | `/api/incidents/:id/status` | ranger | `{ status, note?, assigneeId? }`, validated by the workflow |
| POST | `/api/incidents/:id/notes` | reporter or ranger | `{ note }` |
| DELETE | `/api/incidents/:id` | reporter (while `reported`) or ranger | Withdraw or delete |
| GET | `/api/watch-areas` | signed in | All protected areas |
| GET | `/api/watch-areas/check?lat=&lng=` | signed in | The area containing a point, or `null` |
| POST / PATCH / DELETE | `/api/watch-areas[/:id]` | ranger | Manage areas |
| GET | `/api/watches` | signed in | Watchlist, highest risk first |
| POST | `/api/watches` | signed in | `{ lat, lng, name?, autopilot? }`: create **and scan** (`201` with `{ watch, scan }`; `409` + `details.watchId` if within 200 m of another) |
| GET | `/api/watches/:id` | signed in | Watch with its last 10 scans |
| POST | `/api/watches/:id/scan` | signed in | Rescan now |
| PATCH / DELETE | `/api/watches/:id` | creator or ranger | Rename, toggle autopilot, remove |
| GET | `/api/fires` | signed in | Live FIRMS hotspots in India (`enabled: false` without a key) |
| GET | `/api/public/highlight` | public | Highest-risk watched area (with its Sentinel-2 pass and change map) and totals, for the landing page |
| GET | `/api/stats/overview` | ranger | Dashboard data (one `$facet` aggregation) |
| GET | `/api/users/rangers` | ranger | Rangers available for assignment |

Status codes used: `200`, `201`, `204`, `400` (validation / bad id / bad JSON), `401` (missing, invalid or expired token), `403` (wrong role), `404`, `409` (duplicate, or a workflow move that isn't allowed, with `details.allowed`), `413` (file too large), `429` (rate limited), `500`.

---

## How satellite change detection works

Everything comes from **Microsoft Planetary Computer** (free, no key): a STAC search finds scenes, and its raster API returns crops of exactly the 1.28 km tile as NumPy arrays (64 × 64 pixels, 20 m each, 0.04 ha).

**Sentinel-2** ([`sources/sentinel2.js`](server/src/services/sources/sentinel2.js), rules in [`analysis/landChange.js`](server/src/services/analysis/landChange.js)):

1. Four windows: the last 30 days, the 30 days before that, the 30 before that, and the **same season a year ago** (so monsoon greening or dry-season leaf fall isn't mistaken for loss).
2. In each window, up to 6 candidate scenes are fetched (blue, green, red, NIR, two SWIR bands and the Scene Classification Layer). The one with the least cloud, shadow and no-data **over this tile** wins. A scene that is 70% cloud overall can still show this tile clearly. A crop over 20% cloudy is shown but not analysed.
3. Every pixel clear in both images is classified from standard indices:

   | Class | Rule (before → after) |
   |---|---|
   | Canopy cleared / thinned | NDVI ≥ 0.45 → drops ≥ 0.2 to below 0.45, still ≥ 0.25 |
   | Bare soil / excavation | as above, NDVI ends below 0.25, not flat-bright |
   | Built-up | as above, bright and spectrally flat (blue/red > 0.75), NDBI > 0 |
   | Burn scar | dNBR > 0.27, NBR after < 0.1, dark surface |
   | New water | MNDWI rises above 0.1 |
   | Regrowth | sparse (NDVI < 0.3) → gains ≥ 0.2 |

4. **Sanity checks.** If the forest that was *not* classed as lost still shifted (median NDVI change beyond ±0.1), or loss covers over 90% of a forested tile, the pair is marked *unreliable* (haze, smoke, season). Its pixels are still shown, but not scored. A second comparison, latest vs ~2 months ago with isolated pixels removed, measures **fresh** loss.

**Sentinel-1** ([`sources/sentinel1.js`](server/src/services/sources/sentinel1.js), rules in [`analysis/radarChange.js`](server/src/services/analysis/radarChange.js)): the newest radar pass is compared with up to three earlier passes from the **same orbit** (different orbits view the ground at different angles). Both are smoothed 3 × 3. A pixel counts as loss when it looked like canopy (VH ≥ −17 dB) and its VH fell by **3 dB or more** beyond the tile-wide darkening from wet or dry weather (median, capped at 1 dB). It also needs 3 changed neighbours, and the total must reach 1 ha. Radar sees through cloud, so it covers the monsoon.

The change maps are stored with each scan (one byte per pixel) and painted over the imagery in the browser.

**Tested on real tiles:** an active open-cast coal mine (Hasdeo Arand) measures **48.7 ha** of loss year-on-year, 27 ha of it in the last two months, plus 6.6 ha of radar loss. Intact reserves (Bandipur, Silent Valley, Nagarhole) measure 0 ha.

## How a scan is scored

The rules live in [`server/src/services/risk.service.js`](server/src/services/risk.service.js), a pure, unit-tested function:

| Signal | Points |
|---|---|
| **Sentinel-2 loss vs a year ago** | ≥ 5 ha +35 · ≥ 1 ha +25 · ≥ 0.25 ha +12 |
| **Fresh loss** (last ~2 months) | ≥ 0.25 ha +15 |
| **Burn scar** | ≥ 1 ha +10 |
| **Sentinel-1 radar loss** | ≥ 5 ha +20 · ≥ 1 ha +12 |
| Tile inside a protected area | strict +30 · moderate +15 |
| Open citizen reports within 2 km (last 90 days) | +8 each, max +24 |
| Confirmed (resolved) reports within 2 km | +6 each, max +18 |
| Mine or quarry (OSM) | within 1 km +20 · within 3 km +12 |
| Industrial land (OSM) within 3 km | +8 |
| Active fire (FIRMS, 24 h) | within 5 km +20 · within 25 km +8 |
| Slope ≥ 15° | +6 (clearing steep ground raises landslide risk) |

The score is capped at 100, and severity uses the same thresholds as incidents. The headline is the biggest factor, or *"No risk signals found in this tile"*.

## How prioritisation works

The rules live in [`server/src/services/priority.service.js`](server/src/services/priority.service.js), a pure, unit-tested function:

| Signal | Points |
|---|---|
| Category | fire 35 · logging / mining / poaching 30 · encroachment 20 · dumping / other 10 |
| Inside a watched area | strict protection +40 · moderate +20 |
| Estimated area affected | ≥ 5 ha +20 · ≥ 1 ha +10 · ≥ 0.1 ha +5 |
| Corroboration | +5 for each other non-rejected report within 1 km in the last 7 days (max +15) |

The score is capped at 100. Severity: **critical ≥ 75**, **high ≥ 50**, **medium ≥ 25**, otherwise **low**. Each point is stored with a readable label, so the UI can show *"Inside Bandipur Tiger Reserve (strict protection): +40"*.

**Workflow** ([`workflow.service.js`](server/src/services/workflow.service.js)):

```text
reported ──► under_review ──► dispatched ──► resolved
    │              │               │
    └──────────────┴───────────────┴──────► rejected        (resolved / rejected → under_review = reopen)
```

Invalid moves return `409` with the allowed next states. Resolving or rejecting requires a note. Dispatching assigns a ranger (yourself by default), and a citizen can never be assigned. The first move out of `reported` records `firstResponseAt`, which feeds the dashboard's median response time.

---

## Testing & debugging notes

How the app was verified, beyond the automated tests:

- **Manual API checks** with `curl` against a real MongoDB 7 (Docker). These covered login, filters, the dashboard aggregation, geo checks, and error cases: invalid enums, `page=0`, a `{"$gt": ""}` injection attempt, malformed JSON and unknown routes.
- **End-to-end browser walkthrough** with headless Chrome, in both the Vite dev server and the production build. It covered:
  - citizen sign-in, the empty-form validation errors, the protected-area banner, filing a report and My Reports;
  - ranger dashboard, queue filters, and review → dispatch;
  - resolving without a note is blocked;
  - watch areas, mobile layout and the 404 page;
  - after the redesign: the landing page's live card, an invalid-coordinates error, the duplicate-area `409` with its link, the watchlist, and a citizen report from prefilled coordinates;
  - after adding Sentinel-1/2 and PIN sign-in: wrong and correct officer PINs, no email field on the officer tab, citizen-only registration, a signed-out visit to `/dashboard` landing on the PIN tab, every satellite image loading (timeline, before/after, radar pair), the change-map overlay, and a **live scan of a new area through the UI (about 3–4 s, real Planetary Computer data)**.

  The only console error was the expected `401` from the deliberately wrong PIN. The screenshots above came from that run.

**Bugs found and fixed along the way:**

| Problem | Cause | Fix |
|---|---|---|
| Maps were blank in the production build | Helmet's default Content-Security-Policy (`img-src 'self'`) blocked OpenStreetMap tiles and `blob:` photo previews | Added a tuned `img-src` directive, plus a regression test on the header |
| The "Pick the location" error and form banner stayed visible after the user fixed the fields | Typing coordinates cleared `errors.lat`, but the message is stored under `errors.location` | Coordinate edits now clear the shared `location` error and the banner |
| The API wouldn't start on port 5000 on macOS | macOS AirPlay Receiver listens on 5000 | Default API port moved to 5050 (Vite proxy updated) |
| An empty coordinate field would become `0` (a valid point in the ocean) | `z.coerce.number("")` returns `0` | Shared `numberField()` helper treats `""` as "not provided" before coercing |
| `req.query = …` threw in Express 5 | `req.query` is a read-only getter in Express 5 | The validator writes parsed values to `req.validated` instead |
| Integration tests failed on a nearly full disk | MongoDB 8 refuses to build indexes with < 500 MB free | The test database lowers `indexBuildMinAvailableDiskSpaceMB` (test-only) |
| Scans hung for 20 s or more when Overpass was busy | The main Overpass server queues requests, and some mirrors answer with an HTML error page | Three mirrors with a 5 s timeout each, HTML replies treated as "unavailable", and a 15 s deadline per source |
| A NASA FIRMS key typo looked like "no fires" | FIRMS answers HTTP 200 with the text `Invalid MAP_KEY` | The CSV parser detects that reply and reports the source as unavailable, with a test |
| The radar image showed a white band | Rendering `10*log10(vh)` as an expression drops the no-data mask, so the area outside the radar pass rendered at full brightness | Render the VH band directly (mask kept, black outside) with a gamma curve close to a dB scale |
| An active coal mine was flagged "unreliable" | The haze check took the median NDVI shift over *all* forest pixels, which moves when most of the tile really was cleared | Measure the shift only over forest that wasn't classed as lost, with a separate check for near-total loss |
| Radar reported ~3 ha of "loss" in an intact reserve | Wet ground darkened the whole tile by ~0.8 dB, pushing speckle over the 3 dB threshold | Discount the tile-wide darkening (median, capped at 1 dB) before testing each pixel |
| Map would re-centre on every render | The watch-area form built a new `{lat, lng}` object each render, re-triggering `flyTo` | Memoised with `useMemo` |

---

## Known limitations

- **Change detection is rule-based, at 20 m.** Transparent spectral thresholds, not the original's trained YOLO model, at 20 m pixels to keep each scan to a few small requests. Patches under ~0.25 ha, selective logging under an intact canopy, and very cloudy seasons can be missed. Sentinel-1 helps with cloud, but radar alone is noisy, so it needs ≥ 1 ha to count.
- **Parts of the original app are not built:** the Night watch poaching risk map, Telegram/SMS/voice alerts, the System / Kafka status page, the 3D Simulator and the AI assistant.
- **Overpass is often busy.** Mines and industry then show as "unavailable" and add no points. FIRMS needs a free key.
- **Autopilot runs inside the API process.** With several server instances it would run on each; a real deployment would use a single worker or a job queue (BullMQ, Agenda).
- **Protected areas are circles** (centre + radius), not real boundary polygons. The seeded parks are approximate. Real boundaries (e.g. WDPA GeoJSON) would use `Polygon` geometry with `$geoIntersects`.
- **Scores are computed when a report is filed.** Adding or editing a watch area later doesn't re-score existing incidents, and new nearby reports don't raise older ones. A background re-scoring job would fix this.
- **No real-time updates or notifications.** Rangers refresh the dashboard to see new reports. WebSockets/SSE and SMS/Telegram alerts are natural next steps.
- **Photos are stored on the local disk** and served publicly under random names. Production should use object storage (S3, Cloudinary) with signed URLs and EXIF/GPS stripping.
- **Auth is a JWT in `localStorage`**, with no refresh tokens, password reset or email verification. An httpOnly-cookie session would resist XSS better.
- **Officer accounts are created from `OFFICER_PIN` or the seed.** A real deployment needs an admin screen to issue and revoke per-officer PINs. PINs are short by nature: they rely on the rate limit and the server-side secret.
- **Map tiles and live data need internet access.** The free public services (Planetary Computer, Esri, EOX, OSM, CARTO, Nominatim) are fine for demos but not for heavy production use. The browser renders Sentinel crops directly from Planetary Computer, which takes a second or two per image.
- **The UI is English only.** The original VanRakshak project also targets Hindi and Kannada.
- **Shared constants are duplicated** between the server and client (`constants.js`). A shared package would remove the drift risk.

---

## AI development experience: Code0

<!--
  ✍️ TODO (Aakash): fill this section in from your OWN Code0 sessions before submitting.
  Install: https://marketplace.visualstudio.com/items?itemName=frigga.code0
  For each activity write: what you asked, what Code0 produced, what YOU checked
  (ran tests, read the diff, tried it in the browser), and what you kept or changed.
  Delete this comment and the "Suggested activities" list when done.
-->

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) during development for codebase understanding, test writing, debugging and refactoring. In every case I reviewed the output and verified it independently before keeping it.

| # | Activity | How Code0 helped | What I verified independently | Outcome |
|---|---|---|---|---|
| 1 | _e.g. Understanding the report-filing request flow_ | _…_ | _…_ | _…_ |
| 2 | _…_ | _…_ | _…_ | _…_ |
| 3 | _…_ | _…_ | _…_ | _…_ |
| 4 | _…_ | _…_ | _…_ | _…_ |
| 5 | _…_ | _…_ | _…_ | _…_ |

**Suggested activities** (real tasks in this codebase that suit Code0; delete this list once the table is filled):

1. **Application understanding.** Ask Code0 to explain how `POST /api/incidents` flows through `routes/index.js` → `validate` → `incident.controller` → `incident.service` → `priority.service`. Check its explanation against the code and the `incidents.test.js` cases.
2. **Test generation.** Ask Code0 for unit tests for `csvEnum()` and `numberField()` in `server/src/validators/common.js` (blank strings, arrays, invalid values). Run `npm test --prefix server` and check that the tests fail when you break the function.
3. **API creation.** Have Code0 help add a `GET /api/incidents/export.csv` endpoint (rangers only, same filters as the queue). Verify it with Supertest and by opening the file.
4. **Debugging.** Paste the CSP console error (`img-src 'self'` blocking tiles) into Code0 and compare its diagnosis with the fix in `server/src/app.js`.
5. **Refactoring.** Ask Code0 to extract the repeated "form state + field errors" logic from `ReportIncident.jsx`, `Register.jsx` and `WatchAreas.jsx` into a `useForm` hook. Confirm `npm test` and `npm run lint` still pass and the forms behave the same in the browser.

---

## Project structure

```text
vanraksha/
├── package.json              # root scripts: dev, dev:demo, test, lint, build, start
├── docker-compose.yml        # local MongoDB 7
├── docs/screenshots/
├── server/
│   ├── src/
│   │   ├── app.js            # Express app factory (middleware, routes, error handling)
│   │   ├── server.js         # connect DB → (seed) → listen, graceful shutdown
│   │   ├── config/           # env.js (validated config), db.js (Mongo / in-memory)
│   │   ├── routes/index.js   # all routes with their middleware chains
│   │   ├── middleware/       # auth (protect/authorize), validate (zod), upload (multer), errorHandler
│   │   ├── validators/       # zod schemas: auth, incident, watchArea, watch, shared helpers
│   │   ├── controllers/      # thin HTTP handlers
│   │   ├── services/         # business logic: scan, risk, autopilot, officer, incident, priority, workflow, stats
│   │   │   ├── sources/      # sentinel2, sentinel1, planetary (STAC + .npy), terrain, place, osm, fires
│   │   │   └── analysis/     # landChange (Sentinel-2 spectral rules), radarChange (Sentinel-1 VH)
│   │   ├── models/           # Mongoose: User, Incident, WatchArea, Watch, Scan
│   │   ├── utils/            # AppError, constants, geo helpers, http (fetchWithTimeout, TtlCache)
│   │   └── seed/seed.js      # demo data (uses the real services)
│   └── tests/                # unit/ + integration/ (Vitest + Supertest + in-memory MongoDB)
└── client/
    └── src/
        ├── api/              # Axios instance (auth header, error normalising) + endpoint functions
        ├── context/          # AuthContext (session, login/register/logout, expiry handling)
        ├── hooks/            # useApi (loading/error/race-safe), useDebouncedValue
        ├── components/       # Layout, Maps, SatellitePanel, TileImage (+ change overlay, before/after), Foliage, …
        ├── pages/            # Landing, Scan, Watchlist, WatchDetail, Login, Register, ReportIncident,
        │                     # MyReports, IncidentDetail, Dashboard, IncidentQueue, WatchAreas, NotFound
        ├── utils/            # constants, formatting, validation, imagery (Esri/Sentinel URLs, tile maths)
        └── styles.css        # dark theme: design tokens + responsive layout
```

---

## Data sources & attribution

- **Contains modified Copernicus Sentinel-1 and Sentinel-2 data**, accessed through **Microsoft Planetary Computer**.
- Basemaps: **Esri World Imagery** (Esri, Maxar, Earthstar Geographics); **Sentinel-2 cloudless** by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020).
- Map data: **© OpenStreetMap contributors** (tiles, Nominatim, Overpass). Dark basemap: **© CARTO**. Terrain: **OpenTopoMap** (CC-BY-SA).
- Elevation: **Open-Meteo** (Copernicus DEM GLO-90).
- Active fires: **NASA FIRMS**, VIIRS S-NPP near-real-time.
- Protected-area circles and demo incidents in the seed are approximate and for demonstration only.

Nominatim is called at most once per second with an identifying User-Agent, as its usage policy asks. All results are cached briefly.

---

## License

MIT
