import { q } from './db.js';
import { summarize, bucketOf, points } from './scoring.js';
import { commentary, plainLine } from './ai.js';

const BAT = ['Aarav', 'Rohan', 'Vihaan', 'Kabir', 'Ishaan', 'Arjun', 'Dev', 'Neil', 'Reyansh', 'Yash', 'Om'];
const BOWL = ['Sameer', 'Tariq', 'Manav', 'Joel', 'Farhan'];
export const state = { seq: 0, innings: 1, balls: [], started: 0 };
export const key = (innings, over) => innings * 100 + over;
let order, chain = Promise.resolve(), busy = false;

const fresh = () => order = { striker: 0, other: 1, next: 2 };
function rotate(b) {
  if (b.wicket) order.striker = order.next++;
  else if (!b.extra && b.runs % 2) [order.striker, order.other] = [order.other, order.striker];
  if (!b.extra && b.legal % 6 === 0) [order.striker, order.other] = [order.other, order.striker];
}
const ended = () => { const s = summarize(state.balls); return s.legal >= 120 || s.wickets >= 10; };

export async function load() {
  const [last] = await q("select data from balls where match_id='demo' order by seq desc limit 1");
  fresh();
  if (!last) return;
  state.seq = last.data.seq; state.innings = last.data.innings;
  state.balls = (await q("select data from balls where match_id='demo' and data->>'innings'=$1 order by seq", [String(state.innings)])).map(r => r.data);
  state.started = key(state.innings, last.data.over);
  state.balls.forEach(rotate);
}

async function bowlOne(hub) {
  if (ended()) { state.innings++; state.balls = []; fresh(); }
  const before = summarize(state.balls), over = Math.floor(before.legal / 6) + 1;
  state.started = key(state.innings, over);
  const r = Math.random();
  const extra = r < 0.03 ? 'wide' : r < 0.05 ? 'no ball' : null;
  const wicket = !extra && r > 0.95;
  const runs = extra ? 1 : wicket ? 0 : [0, 0, 0, 1, 1, 1, 1, 2, 2, 4, 4, 6][Math.floor(Math.random() * 12)];
  const ball = { seq: state.seq + 1, innings: state.innings, over, ball: before.legal % 6 + 1,
    batter: BAT[order.striker], bowler: BOWL[(over - 1) % 5], runs, extra, wicket };
  const all = [...state.balls, ball];
  ball.score = summarize(all); ball.legal = ball.score.legal;
  const overDone = !extra && ball.legal % 6 === 0;
  const inningsDone = ball.legal >= 120 || ball.score.wickets >= 10;
  ball.next = inningsDone ? { innings: state.innings + 1, over: 1 } : { innings: state.innings, over: over + 1 };
  await q("insert into balls values('demo',$1,$2)", [ball.seq, ball]);
  state.seq = ball.seq; state.balls = all; rotate(ball);
  hub.ball(ball);

  if (overDone || inningsDone) {
    const actual = bucketOf(all.filter(b => b.over === over).reduce((n, b) => n + b.runs, 0));
    for (const guess of ['0-5', '6-10', '11+'])
      await q(`update predictions set points=$1 where match_id='demo' and innings=$2 and "over"=$3 and bucket=$4`, [points(guess, actual), ball.innings, over, guess]);
    hub.send({ type: 'leaderboard' });
  }
  // Commentary never blocks the feed; skip the model when busy or nobody is watching.
  const useAi = !busy && hub.count() > 0;
  if (useAi) busy = true;
  (useAi ? commentary(ball).finally(() => busy = false) : Promise.resolve(plainLine(ball))).then(async text => {
    await q("update balls set data=data||$1 where match_id='demo' and seq=$2", [{ commentary: text }, ball.seq]);
    hub.send({ type: 'commentary', seq: ball.seq, commentary: text });
  }).catch(console.error);
  return ball;
}
// One ball at a time, even when an admin triggers a ball during the loop.
export function bowl(hub) {
  const run = chain.then(() => bowlOne(hub));
  chain = run.catch(console.error);
  return run;
}
