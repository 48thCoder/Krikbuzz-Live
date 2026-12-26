# Krikbuzz Live

**Krikbuzz Live** is a mobile-first cricket match centre for a continuously simulated five-over match between India and Australia. It combines live delivery updates, scorecards, over predictions, fan chat, match Q&A, and a persistent leaderboard in one full-stack application.

**Live demo:** https://krikbuzz-live-st6k.onrender.com/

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

The teams, players, stadium, and match simulation are fictional/demo data.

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

```text
React/Vite client
       |
       | HTTP / WebSocket
       v
Express server + match hub
       |
       +--> Match simulator / scoring engine
       +--> Auth and rate limiting
       +--> Commentary and chat moderation
       +--> PGlite or PostgreSQL
```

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
   npm --prefix client ci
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
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | HTTP port; defaults to `3000`. |
| `DATABASE_URL` | No | PostgreSQL connection string. Blank values use PGlite. |
| `JWT_SECRET` | Production only | HS256 signing secret with at least 32 characters. In local mode, a random secret is generated at startup. |
| `GROQ_API_KEY` | No | Enables Groq for commentary, moderation, and match-stat intent resolution. |
| `GROQ_MODEL` | No | Groq chat model; defaults to `openai/gpt-oss-20b`. |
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

To create an administrator:

```bash
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='a-long-secure-password' npm run admin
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

Deploy by creating a Render Blueprint from this repository or by using your normal Render project configuration. Ensure the build command runs both the model download and client build:

```text
npm ci --ignore-scripts && npm run model && npm run build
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

## Data and privacy

PGlite is suitable for local development and single-instance demo use. PostgreSQL is required for a durable shared deployment. User accounts, predictions, chat, match state, and delivery history are stored in the configured database.
