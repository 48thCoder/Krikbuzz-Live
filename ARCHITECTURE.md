# Krikbuzz Live architecture

One Node process hosts the React app, HTTP API, native WebSocket hub, simulator and commentary worker. The public room is `demo`. Each game has two innings of up to five overs. A new cycle starts on the next delivery after the game ends.

## Event flow

```mermaid
flowchart TD
  F["Fan on phone"] -->|HTTPS| A["Express API"]
  A -->|Picks, login, history| D[("PostgreSQL")]
  A -->|Admin only| S["Simulator"]
  S -->|Score and settle| D
  S -->|After commit| H["WebSocket hub"]
  D -->|Ordered replay| H
  D -->|Pending lines| W["Commentary worker"]
  W --> L["Language model"]
  A -->|Moderation and questions| L
  W -->|Save line| D
  W -->|Line and sequence| H
  A -->|Approved chat| H
  H -->|Replay then live| F
```

## Data model

| Table | Identity | Stored state |
| --- | --- | --- |
| users | UUID and unique normalized email | Public name, Argon2id hash and server-assigned role |
| matches | Match ID | Current game, innings, total, batting pair, next due time and last sequence |
| balls | Match and sequence | Immutable outcome and score fields, plus a commentary line, retry count and lease expiry |
| predictions | Match, cycle, innings, over and user | Bucket, nullable points and void flag |
| chat | Message ID | Approved text only, user, match and timestamp |

The [schema](server/schema.sql) runs on startup. The seed uses a conflict check to preserve existing rows. [db.js](server/db.js) selects PostgreSQL for hosted storage and PGlite for local development. PGlite provides PostgreSQL semantics through a single local process. The hosted service pools connections so one long query need not block all other readers.

## From delivery to score

[scoring.js](server/scoring.js) applies each ball to a copy of the previous state. Every event increments the sequence. Only a legal ball advances the over. For example, a dot, a wide and a four produce 5/0 at 0.2 overs. A decimal overs label represents completed overs and the remaining ball count. Run rate is six times total runs divided by legal balls.

The generator models bowled dismissals, wides and no-ball penalties with a free hit. Odd bat runs rotate strike. The sixth legal ball swaps ends. Ten wickets, 30 legal balls or a successful chase end the innings. The last ball retains the original innings. A new cycle resets cricket totals while the sequence keeps increasing. Byes, run-outs and other uncommon events are outside the simulation.

## One prediction per over

The timer and admin endpoint share the [same writer](server/simulator.js). The writer locks the match row, rechecks the due time, inserts one delivery, updates the snapshot and settles completed picks before committing. Only then does it send the ball to the hub.

A pick acquires the same row lock and compares its target to the open cycle, innings and over. A wide can start an over, so the lock follows the first event rather than the first legal ball. The primary key stops two tabs from making duplicate predictions. Only unsettled rows can receive points. The total includes extras. An exact bucket earns 10, an adjacent bucket earns 3 and the remaining bucket earns 0. A partial over or unplayed future over is void. Total points, exact picks and a stable user ID determine rank.

## Recovery without gaps

1. The client fetches a snapshot, recent events through its last sequence, and the open prediction. It opens a socket at that sequence.
2. The [hub](server/hub.js) registers the viewer in queueing mode before reading its replay limit. It reads 128 rows at a time, in sequence order. HTTP history uses the same decoder and streams 256 rows at a time.
3. The server drains queued messages, discards duplicate deliveries and switches to live publishing in the same synchronous turn. The ready frame marks the transition. A slow reader with excessive buffered data reconnects instead of blocking other readers.
4. Only the next contiguous ball advances the [client cursor](client/src/useMatch.js). Commentary updates an existing sequence. An unexpected gap or a stalled feed causes reconnection with the last applied cursor. The client persists the public snapshot and cursor together in IndexedDB. The service worker caches the app shell and excludes API responses.
5. A process restart reads the saved due time and state. The clock resumes without fabricating a backlog for a period when the service was asleep.

## Grounding, permissions and moderation

The server signs access tokens with an expiry, issuer and audience. It verifies the expected algorithm and reads the current role from storage for each protected call. Signup always creates a fan. Private keys, password hashes and admin credentials stay off the public API.

[model.js](server/model.js) uses a single CPU inference context or an optional structured-output provider. The simulator never waits for inference.

- A null commentary line doubles as a durable job. The worker claims a row under a lease, supplies only delivery facts and restricts generation to valid phrases. The roster supplies names. Invalid responses and timeouts retry with backoff. The matching sequence receives a separate commentary event exactly once on successful update.
- A question selects candidate statistics, then a model selects a permitted label. The application limits events to the requested innings and snapshot sequence. Code computes the answer and includes all tied top scorers. Future and unsupported questions get a refusal. The model cannot issue SQL or provide a score.
- Chat reserves a slot before calling the model. Five attempts in a rolling ten seconds exhaust the allowance. A sixth gets HTTP 429. A deterministic abuse filter and model sentiment check reject targeted hostility with HTTP 422. An unavailable classifier results in HTTP 503. Only approved text enters the database and the room.

## Hosting and failure modes

The free web service can sleep without traffic. The managed database expires before the end of January. Once the configured UTC deadline passes, a failed connection on startup can activate a separate [temporary SQLite store](server/temporary.js). The server still tries PostgreSQL first. Repeated post-expiry database failures on a running server request a supervisor restart. A banner identifies the isolated practice session. No production accounts or messages are copied. Its local data can disappear at any restart. This preserves a way to try the app during a database outage, without providing durable continuity.

## At 100,000 fans

At a nominal 600 bytes per delivery every 2.5 seconds, 100,000 viewers generate roughly 24 MB/s of outgoing ball data, before TLS, chat or commentary. Open sockets, buffered bytes, egress and concurrent replay scans become the first constraints. This deployment has one hub and a process-local limiter.

For more viewers, partition connections across hubs, retain one fenced simulator and use a transactional outbox. Publish committed sequence numbers through Redis. Each hub should recover missing sequences from PostgreSQL because pub/sub alone cannot replay history. Move rate limits into shared storage, separate inference capacity from the web service and send rank changes in smaller batches.
