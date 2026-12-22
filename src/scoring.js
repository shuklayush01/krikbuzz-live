export function summarize(balls) {
  const runs = balls.reduce((n, b) => n + b.runs, 0);
  const wickets = balls.filter(b => b.wicket).length;
  const legal = balls.filter(b => !b.extra).length;
  return { runs, wickets, legal, overs: `${Math.floor(legal / 6)}.${legal % 6}`, runRate: legal ? +(runs * 6 / legal).toFixed(2) : 0 };
}
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = runs => runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
export function points(guess, actual) {
  const d = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}
export function stats(balls) {
  const bat = {}, bowl = {};
  for (const b of balls) {
    bat[b.batter] = (bat[b.batter] || 0) + (b.extra ? 0 : b.runs);
    const w = bowl[b.bowler] ||= { wickets: 0, runs: 0 };
    w.runs += b.runs; if (b.wicket) w.wickets++;
  }
  return { bat, bowl };
}
