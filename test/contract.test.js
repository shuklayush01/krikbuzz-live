import test from 'node:test';
import assert from 'node:assert';
const url = process.env.URL || 'http://localhost:3000';
test('health', async () => assert.deepEqual(await (await fetch(url + '/api/health')).json(), { status: 'ok' }));
test('balls after seq are ordered with no gaps', async () => {
  const { balls } = await (await fetch(url + '/api/matches/demo/balls?since=0')).json();
  balls.forEach((b, i) => assert.equal(b.seq, i + 1));
});
test('simulate needs auth', async () => assert.equal((await fetch(url + '/api/matches/demo/simulate', { method: 'POST' })).status, 401));
