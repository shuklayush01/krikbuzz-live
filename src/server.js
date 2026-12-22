import http from 'node:http';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import { q, init } from './db.js';
import { state, key, load, bowl } from './sim.js';
import { BUCKETS } from './scoring.js';
import { ask, isAbusive } from './ai.js';

const { JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 3000 } = process.env;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');
await init();
if (ADMIN_EMAIL && ADMIN_PASSWORD)
  await q("insert into users(email,name,hash,role) values($1,'Admin',$2,'admin') on conflict do nothing", [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)]);
await load();

const app = express();
app.use(express.json({ limit: '10kb' }), express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const clients = new Map(); // socket -> queued messages during replay, or null when live
const push = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const hub = {
  count: () => clients.size,
  send: m => { for (const [ws, queue] of clients) queue ? queue.push(m) : push(ws, m); },
  ball: b => hub.send({ type: 'ball', ...b })
};
const since = n => q("select data from balls where match_id='demo' and seq>$1 order by seq", [Math.max(0, parseInt(n) || 0)]);

wss.on('connection', async (ws, req) => {
  const p = new URL(req.url, 'http://x').searchParams;
  if (p.get('matchId') !== 'demo') return ws.close(1008, 'Unknown match');
  const queue = [];
  clients.set(ws, queue);
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
  try {
    let last = parseInt(p.get('since')) || 0;
    for (const { data } of await since(last)) { push(ws, { type: 'ball', ...data }); last = data.seq; }
    for (const m of queue) if (m.type !== 'ball' || m.seq > last) push(ws, m);
    if (clients.has(ws)) clients.set(ws, null);
  } catch { ws.close(1011); }
});

const fail = (res, code, error) => res.status(code).json({ error });
const auth = (req, res, next) => {
  try { req.user = jwt.verify(req.headers.authorization?.split(' ')[1], JWT_SECRET); next(); }
  catch { fail(res, 401, 'Log in to continue'); }
};
const session = u => ({ token: jwt.sign({ id: u.id, name: u.name, role: u.role }, JWT_SECRET, { expiresIn: '7d' }), user: { id: u.id, name: u.name, email: u.email, role: u.role } });

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 6 || !name?.trim?.()) return fail(res, 400, 'Enter a name, valid email and 6+ character password');
  const [u] = await q('insert into users(email,name,hash) values($1,$2,$3) on conflict do nothing returning *', [email.toLowerCase(), name.trim().slice(0, 40), await bcrypt.hash(password, 10)]);
  u ? res.status(201).json(session(u)) : fail(res, 409, 'Email already registered');
});
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const [u] = await q('select * from users where email=$1', [String(email).toLowerCase()]);
  u && await bcrypt.compare(String(password), u.hash) ? res.json(session(u)) : fail(res, 401, 'Wrong email or password');
});
app.get('/api/matches', (req, res) => res.json({ matches: [{ id: 'demo', title: 'Lucknow Lions vs Mumbai Meteors', status: 'live', lastSeq: state.seq }] }));
app.use('/api/matches/:id', (req, res, next) => req.params.id === 'demo' ? next() : fail(res, 404, 'Match not found'));
app.get('/api/matches/demo/balls', async (req, res) => res.json({ balls: (await since(req.query.since)).map(r => r.data) }));
app.post('/api/matches/demo/predictions', auth, async (req, res) => {
  const { innings, over, bucket } = req.body || {};
  if (![innings, over].every(Number.isInteger) || over < 1 || over > 20 || !BUCKETS.includes(bucket)) return fail(res, 400, 'Invalid prediction');
  if (innings > state.innings + 1 || innings < 1) return fail(res, 400, 'That innings is not open');
  if (key(innings, over) <= state.started) return fail(res, 409, 'That over is locked');
  const rows = await q('insert into predictions values($1,$2,$3,$4,$5) on conflict do nothing returning 1', [req.user.id, 'demo', innings, over, bucket]);
  rows.length ? res.status(201).json({ ok: true }) : fail(res, 409, 'You already predicted this over');
});
app.get('/api/matches/demo/leaderboard', async (req, res) => res.json({ leaderboard: await q("select u.name, coalesce(sum(p.points),0)::int as points from predictions p join users u on u.id=p.user_id where p.match_id='demo' group by u.id order by points desc, u.name limit 20") }));
app.get('/api/matches/demo/chat', async (req, res) => res.json({ messages: (await q("select c.id, u.name, c.text from chat c join users u on u.id=c.user_id where match_id='demo' order by c.id desc limit 30")).reverse() }));
const recent = new Map();
app.post('/api/matches/demo/chat', auth, async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 200) return fail(res, 400, 'Write 1 to 200 characters');
  const now = Date.now(), times = (recent.get(req.user.id) || []).filter(t => now - t < 10000);
  if (times.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  recent.set(req.user.id, [...times, now]);
  if (await isAbusive(text)) return fail(res, 422, 'Message blocked as abusive');
  const [row] = await q("insert into chat(match_id,user_id,text) values('demo',$1,$2) returning id", [req.user.id, text]);
  hub.send({ type: 'chat', id: row.id, name: req.user.name, text });
  res.status(201).json({ ok: true });
});
app.post('/api/matches/demo/ask', auth, async (req, res) => {
  const question = String(req.body?.question || '').slice(0, 200).trim();
  question ? res.json({ answer: await ask(question, [...state.balls]) }) : fail(res, 400, 'Type a question');
});
app.post('/api/matches/demo/simulate', auth, async (req, res) =>
  req.user.role === 'admin' ? res.json({ ball: await bowl(hub) }) : fail(res, 403, 'Admin only'));
app.use((err, req, res, next) => { console.error(err); fail(res, err.status || 500, 'Request failed'); });

server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
setInterval(() => bowl(hub).catch(() => {}), 2500);
