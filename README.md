# Krikbuzz Live

**Krikbuzz Live** is a mobile-first cricket match centre for a continuously simulated five-over match between India and Australia. It combines live delivery updates, scorecards, over predictions, fan chat, match Q&A, and a persistent leaderboard in one full-stack application.

[Open the live match](https://krikbuzz-live-st6k.onrender.com/) · [Architecture and recovery](./ARCHITECTURE.md) · [Test results](#verification-log) · [AI usage](#ai-usage-log)

Select **Sign in** and **Try the shared demo account**. For independent predictions, create a new fan account. The shared account accepts one prediction per over across all visitors. The free service may need about a minute to wake after inactivity.

## Features

- **Continuous match simulation** - new balls are generated every few seconds, with a new match cycle after a chase or completed match.
- **Live scoreboards** - current score, run rate, required rate, batter and bowler figures, current over, and innings state.
- **Real-time delivery feed** - WebSocket updates replay missed deliveries in sequence and broadcast balls, commentary, presence, and leaderboard changes.
- **Five-over scorecards** - batting, bowling, extras, boundaries, wickets, strike, and total statistics.
- **Fan predictions** - predict whether the next over will score `0-5`, `6-10`, or `11+` runs.
- **Leaderboard** - completed picks earn points across match cycles.
- **Moderated fan chat** - authenticated chat with AI-assisted moderation and rate limiting.
- **Match Q&A** - asks about recorded match statistics through a constrained, deterministic answer layer.
- **Offline-friendly UI** - the latest match snapshot is cached in IndexedDB and shown if the server cannot be reached.
- **Installable PWA** - standalone display, theme metadata, icon, and a production service worker.
- **Admin delivery control** - an admin account can manually record one delivery while the live match is running.

India and Australia are the team labels. Players, match events and the stadium image are simulated. This is a cricket simulator, with no external real-world score feed.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, Vite 7, Lucide React |
| Styling | Custom CSS, Inter, Barlow Condensed, Flag Icons |
| Backend | Node.js, Express 5 |
| Real-time | `ws` WebSocket server |
| Database | PGlite locally; PostgreSQL when `DATABASE_URL` is set |
| Authentication | Argon2id password hashing, JWT bearer tokens |
| Validation | Zod |
| AI providers | Groq API or local SmolLM2 135M GGUF model |
| Deployment | Render web service and managed PostgreSQL |
| Tests | Node.js built-in test runner |

## How it works

The [system diagram](./ARCHITECTURE.md#event-flow) traces a delivery from the simulator to connected fans.

The server persists match state and every delivery. WebSocket clients reconnect with their last known sequence number, replay missed deliveries from the database, and then receive live updates directly.

Each legal delivery advances the over and match state. Wides and no-balls are recorded separately and do not count as legal deliveries. Prediction ranges are:

| Prediction | Runs in the completed over |
| --- | --- |
| `0-5` | 0 through 5 |
| `6-10` | 6 through 10 |
| `11+` | 11 or more |

Scoring awards 10 points for an exact range, 3 points for an adjacent range, and 0 points otherwise. Incomplete or unfinished overs are voided.

## Requirements

- Node.js 24 or newer
- npm
- PostgreSQL, only for a managed/cloud deployment
- Optional: a Groq API key for hosted AI

The repository pins the Node.js version to 24 in `render.yaml`; local development can use Node.js 24 or a compatible newer release.

## Local setup

1. Clone and enter the repository:

   ```bash
   git clone https://github.com/48thCoder/Krikbuzz-Live.git
   cd Krikbuzz-Live
   ```

2. Install dependencies:

   ```bash
   npm ci
   ```

3. Build the frontend:

   ```bash
   npm run build
   ```

4. Start the server:

   ```bash
   npm start
   ```

By default, the application is available at `http://localhost:3000`.

Without `DATABASE_URL`, the server uses PGlite and stores local data in `data/local-pg`. The local AI model is loaded from `data/smol.gguf`; `npm start` runs `scripts/model.js` as a prestart hook and downloads a verified model when needed.

For a development server that restarts when server files change:

```bash
npm run model
npm run dev
```

The Vite development server has its own script, but the normal local workflow builds the React app and lets Express serve `client/dist`.

## Environment variables

Copy `.env.example` to `.env` when custom configuration is needed:

```env
PORT=3000
DATABASE_URL=
JWT_SECRET=
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
ADMIN_EMAIL=
ADMIN_PASSWORD=
DEMO_FALLBACK_AFTER=
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | HTTP port; defaults to `3000`. |
| `DATABASE_URL` | No | PostgreSQL connection string. Blank values use PGlite. |
| `JWT_SECRET` | Production only | HS256 signing secret with at least 32 characters. In local mode, a random secret is generated at startup. |
| `GROQ_API_KEY` | No | Enables Groq for commentary, moderation, and match-stat intent resolution. |
| `GROQ_MODEL` | No | Groq chat model; defaults to `openai/gpt-oss-20b`. |
| `DEMO_FALLBACK_AFTER` | No | Render-only UTC expiry timestamp that permits temporary practice storage if the managed database is unavailable. Omit for permanent deployments. |
| `ADMIN_EMAIL` | For admin setup | Email used by `npm run admin`. |
| `ADMIN_PASSWORD` | For admin setup | Password used by `npm run admin`; must be at least 16 characters. |

If `GROQ_API_KEY` is absent, the app uses the bundled local SmolLM2 model downloaded by `scripts/model.js`.

For production on Render or another host, set `JWT_SECRET` and provide a persistent `DATABASE_URL`. Render's `render.yaml` provisions PostgreSQL and injects both settings.

## Demo account

A shared demo fan account is seeded automatically:

```text
Email: fan@krikbuzz.example
Password: TryMatch24!
```

This account can make predictions and use fan chat. It is intended for demonstrations, not production use.

For a local administrator, stop the local server first if using PGlite. Put a fresh email and a private password of at least 16 characters in the two admin settings in your ignored .env file. Run the seed command once. It refuses to promote an existing account.

```bash
npm run admin
```

Remove `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the deployed environment after the account is created. Administrators are authorized to call the manual simulation endpoint.

## NPM scripts

| Command | Description |
| --- | --- |
| `npm start` | Download/verify the local model hook, then start the Express server. |
| `npm run dev` | Start the server with Node's watch mode. |
| `npm run build` | Install and build the React client into `client/dist`. |
| `npm test` | Run API, scoring, and storage tests. |
| `npm run check:live` | Run the 50-reader WebSocket delivery and replay practice check. |
| `npm run admin` | Create or seed an administrator account from environment variables. |
| `npm run model` | Verify or download the local SmolLM2 GGUF model. |

Run frontend-only Vite development mode with:

```bash
npm --prefix client run dev
```

## API overview

All application APIs are rooted at `/api`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/matches` | Match snapshot and live metadata |
| `GET` | `/api/matches/demo/balls?since=<seq>` | Replay deliveries after a sequence number |
| `POST` | `/api/auth/signup` | Create a fan account |
| `POST` | `/api/auth/login` | Sign in and receive a JWT |
| `GET/POST` | `/api/matches/demo/predictions` | Read or lock a prediction |
| `GET` | `/api/matches/demo/leaderboard` | Read rankings |
| `GET/POST` | `/api/matches/demo/chat` | Read or post moderated chat |
| `POST` | `/api/matches/demo/ask` | Ask a constrained match-stat question |
| `POST` | `/api/matches/demo/simulate` | Record one ball as an admin |

Live delivery is available at:

```text
ws(s)://<host>/ws?matchId=demo&since=<last-sequence>
```

Protected endpoints require:

```text
Authorization: Bearer <jwt>
```

Example health check:

```bash
curl http://localhost:3000/api/health
```

## Testing

Run the complete test suite:

```bash
npm test
```

The suite covers API authentication and roles, match scoring, prediction settlement, moderation, WebSocket replay, model queues, and PGlite storage behavior.

For a live server you own or are authorized to test:

```bash
npm run check:live -- http://localhost:3000
# or
npm run check:live -- https://your-server.example
```

The practice check verifies health, 50 WebSocket readers, ordered delivery, HTTP replay, reconnection, delivery timestamps, latency, and creation gaps. It is a development aid, not an uptime or network-capacity certification.

## Deployment

The repository includes `render.yaml` for:

- a Node 24 web service
- a managed PostgreSQL database
- automatic generated `JWT_SECRET`
- the Singapore region
- the `/api/health` health check
- automatic deploys from `main`

The Render build installs only the Linux x64 CPU binding to avoid bundling GPU binaries. Keep the binding version aligned with node-llama-cpp. Use the ordinary local setup on Windows and macOS.

```text
npm ci --ignore-scripts --omit=optional
npm install --no-save --ignore-scripts --omit=optional @node-llama-cpp/linux-x64@3.22.5
npm run model && npm run build
```

Start the service with:

```text
npm start
```

For other platforms, provide Node 24, a persistent PostgreSQL database if you need durable shared state, `JWT_SECRET`, and the build/start commands above.

## Project structure

```text
client/
  public/             PWA icon, manifest, stadium image, service worker
  src/
    App.jsx           App shell, authentication, navigation
    Match.jsx         Scoreboard, scorecard, ball feed
    Fans.jsx          Predictions, rankings, chat and match Q&A
    useMatch.js       HTTP/WebSocket state and offline cache
server/
  app.js              Express routes and real-time match server
  auth.js             Passwords, JWT, validation and rate limits
  ai.js               Commentary, moderation and match Q&A
  db.js               PGlite/PostgreSQL adapter
  hub.js              WebSocket replay and fan presence
  scoring.js          Cricket rules and score calculations
  simulator.js        Match clock and prediction settlement
  model.js            Groq/local model abstraction
  schema.sql          Database schema
  temporary.js        Isolated practice storage if the hosted demo database expires
scripts/
  admin.js            Create an administrator
  model.js            Verify/download the local model
  Krikbuzz_Check.mjs  Live WebSocket practice check
test/                 API, scoring and storage tests
render.yaml           Render deployment configuration
```

## Security notes

- Passwords are hashed with Argon2id.
- Authentication uses short-lived JWT bearer tokens with issuer and audience claims.
- API input is validated and chat text is limited to 280 characters.
- Chat moderation blocks targeted hostility and high-risk language.
- Match Q&A is constrained to recorded statistics and refuses unsupported or prompt-injection-style questions.
- The server sets CSP, `nosniff`, referrer, cache, and frame-ancestor headers.
- Use a strong, unique `JWT_SECRET` and a real PostgreSQL database for shared deployments.

## Hosting limits

The [free Render service](https://render.com/docs/free) can sleep after 15 idle minutes. Deliveries run every 2.5 seconds while the process is awake. Waking a sleeping service resumes the last sequence. The simulator does not invent missed deliveries for the sleep interval.

Render lists **25 January 2027, 11:16 PM IST** as the expiry of this instance of managed PostgreSQL. To retain accounts, scores, chat and ranks beyond expiry, migrate the database before that time and update the connection in Render. The deployment always tries PostgreSQL first. If it is unavailable after the configured date, the site can run a separate, visibly labelled practice session on ephemeral SQLite. That session starts with a new demo account. Its data can disappear on sleep, restart or redeployment and is never merged into the main database.

For another deployment, remove the `DEMO_FALLBACK_AFTER` entry in the Blueprint or set it to the verified expiry of that deployment. No outside service is contacted by the simulator to prevent sleep.

## Data and privacy

PGlite is suitable for local development and single-instance demo use. PostgreSQL is required for a durable shared deployment. User accounts, predictions, chat, match state, and delivery history are stored in the configured database.

## Feature status

| Area | Implementation |
| --- | --- |
| M1 and M2 | Server-verified roles, append-only delivery history and legal-ball scoring |
| M3 | Native WebSockets with ordered HTTP and socket reconnection |
| M4 | Atomic single picks, settlement and live cumulative ranks |
| M5 | Match chat with a sliding rate limit and model-assisted filtering |
| M6 | Constrained commentary and question routing with deterministic calculations |
| M7 | Phone layout, keyboard controls, focus indicators, readable errors and live score announcements |
| Optional | Offline public scorecard via IndexedDB and a service worker. Voice dictation appears in compatible browsers. |
| Outside this build | Multiple Redis-backed hubs, wicket push notifications and generated innings highlights |

## Verification log

| Date | Revision and environment | Result |
| --- | --- | --- |
| 26 Dec 2026 | Local backend, real SmolLM2 | 500/500 messages, 12 ms slowest observed, 2,517 ms maximum creation gap. Replay passed. |
| 26 Dec 2026 | [3c7ef2b](https://github.com/48thCoder/Krikbuzz-Live/commit/3c7ef2b2e32177362837f80df69640dbb1a6479b), public Render service | 500/500 in order, 139 ms slowest, 2,503 ms maximum gap. Reconnected at 21 and verified through 29. |
| 26 Dec 2026 | Public app at 360 px | Demo login, prediction, 3-point settlement, ranking, top scorer answer and scorecard observed. |
| 28 Dec 2026 | [f552c0e](https://github.com/48thCoder/Krikbuzz-Live/commit/f552c0e8f6cdc07ae5c3a1241a949adebe89e9a2), public Render service | 500/500 in order, 180 ms slowest, 2,503 ms maximum gap. Replayed from 2,419 through 2,425. Independently tallied the first 2,413 stored deliveries across 79 innings. Each score matched the totals. |
| 28 Dec 2026 | Maintenance checks on an isolated test database | 8 automated tests passed. Forced post-expiry practice mode delivered 500/500 in order, 41 ms slowest, 2,508 ms maximum gap. |

The public tests used [this deployment](https://krikbuzz-live-st6k.onrender.com/). The checker runs 50 clients on a single host and measures the difference between server and client clocks. Latencies depend on clock alignment. These are samples, not a guarantee of availability.

## AI usage log

| Tool | Contribution | Checks and limits |
| --- | --- | --- |
| ChatGPT and Codex | Assisted with planning, the practice checker, source code, tests, documentation, debugging and deployment. | Ran the eight-event scoring example, concurrent writes, restart, network replay and live browser checks. The hosted database and compute have free-tier limits. |
| GitHub Copilot | Expanded the repository README in commit f552c0e. | Setup, routes, hosting limits and demo account were checked against the source. |
| Image generation | Created the decorative stadium backdrop. | Score, flags and player data are rendered separately by the UI. |
| [SmolLM2 135M Instruct](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF) | Local CPU inference for constrained delivery phrasing, question intent and chat sentiment. | The server restricts output, checks player and innings context and computes numbers. Moderation can misread slang and sarcasm. No model was trained for this project. |
| Optional Groq adapter | Structured alternative to local inference when configured by the operator. | The public deployment uses SmolLM2. Groq was not exercised with a live key. |
