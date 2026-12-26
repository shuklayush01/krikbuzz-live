# Krikbuzz Live
Live cricket match centre: WebSocket ball feed, predictions, moderated chat and grounded match Q&A.

## Run
Needs Node 22+ and Postgres (`docker compose up -d`).

    cp .env.example .env   # fill in values
    npm install
    npm start              # http://localhost:3000
    npm test
    npm run test:contract  # while the server runs

## Deploy
One web service (build `npm install`, start `npm start`) plus hosted Postgres. Set the variables from `.env.example`. Run exactly one instance.

## Limits
- No Redis scale-out, innings summary or bonus features.
- AI commentary is skipped (plain line instead) when nobody is watching, the model is busy, or the call fails.
- Q&A covers score, run rate, top scorer and best bowler for the current innings.
# krikbuzz-live
