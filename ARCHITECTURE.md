# Architecture
One Node process serves the REST API, WebSocket hub, simulator and static web client. Postgres stores everything.

| File | Job |
|---|---|
| src/server.js | routes, auth, roles, rate limit, WebSocket hub and replay |
| src/sim.js | bowls a ball every 2.5 s, stores it, scores predictions |
| src/scoring.js | pure scoreboard, bucket and stats functions |
| src/ai.js | commentary, moderation, grounded Q&A |
| src/db.js | connection and tables |
| public/ | mobile-first client |
| test/ | unit and contract tests |

**Reconnect:** the socket is registered first and live messages are queued. Stored balls after `since` are sent, then the queue, skipping duplicates.

**No invented stats:** the model only picks a question type. The server builds the answer from stored balls. Commentary with an unexpected number is discarded.

**At 100,000 fans:** the single process's broadcast loop and memory break first. Next step: several socket servers fed by Redis pub/sub, one simulator, recent balls cached in Redis.
