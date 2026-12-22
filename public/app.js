const $ = s => document.querySelector(s);
const api = async (path, body) => {
  const r = await fetch('/api' + path, body && { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.token}` } });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
};
const M = '/matches/demo';
let last = 0, next = null, retry = 500;
const show = e => $('#msg').textContent = e.message || e;
const li = (list, text, id) => { const el = document.createElement('li'); el.textContent = text; if (id) el.id = id; $(list).append(el); return el; };

function ball(b) {
  if (b.seq <= last) return;
  last = b.seq; next = b.next; $('#empty')?.remove();
  $('#score').textContent = `${b.score.runs}/${b.score.wickets}`;
  $('#meta').textContent = `Innings ${b.innings}, ${b.score.overs} overs, run rate ${b.score.runRate}`;
  $('#ptitle').textContent = `Predict runs in over ${next.over}, innings ${next.innings}`;
  const text = `${b.over}.${b.ball} ${b.commentary || `${b.bowler} to ${b.batter}: ${b.wicket ? 'OUT' : b.extra || b.runs}`}`;
  $('#feed').prepend(li('#feed', text, 'b' + b.seq));
  while ($('#feed').children.length > 60) $('#feed').lastChild.remove();
}
const chatLine = m => { if (!$('#c' + m.id)) li('#chat', `${m.name}: ${m.text}`, 'c' + m.id).scrollIntoView({ block: 'nearest' }); };
async function board() {
  const { leaderboard } = await api(M + '/leaderboard');
  $('#board').textContent = '';
  leaderboard.forEach(r => li('#board', `${r.name}: ${r.points}`));
  if (!leaderboard.length) li('#board', 'No predictions yet. Be the first.');
}
function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${last}`);
  ws.onopen = () => { retry = 500; $('#status').textContent = 'Live'; api(M + '/chat').then(d => d.messages.forEach(chatLine)).catch(show); board().catch(show); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'ball') ball(m);
    if (m.type === 'commentary') { const el = $('#b' + m.seq); if (el) el.textContent = el.textContent.split(' ')[0] + ' ' + m.commentary; }
    if (m.type === 'chat') chatLine(m);
    if (m.type === 'leaderboard') board().catch(show);
  };
  ws.onclose = () => { $('#status').textContent = 'Offline. Reconnecting…'; setTimeout(connect, retry); retry = Math.min(retry * 2, 8000); };
}
const on = (sel, fn) => $(sel).onsubmit = async e => { e.preventDefault(); show(''); try { await fn(e.target, e.submitter); } catch (err) { show(err); } };
on('#auth', async (f, btn) => {
  const d = await api('/auth/' + btn.value, Object.fromEntries(new FormData(f)));
  localStorage.token = d.token; f.hidden = true;
});
on('#ask', async f => { $('#answer').textContent = 'Checking…'; $('#answer').textContent = (await api(M + '/ask', { question: f.q.value })).answer; });
on('#send', async f => { await api(M + '/chat', { text: f.text.value }); f.reset(); });
document.querySelectorAll('#buckets button').forEach(b => b.onclick = async () => {
  try { await api(M + '/predictions', { ...next, bucket: b.textContent }); show(`Saved: ${b.textContent}`); board(); } catch (e) { show(e); }
});
$('#auth').hidden = !!localStorage.token;
api('/matches').then(d => { last = Math.max(0, d.matches[0].lastSeq - 40); connect(); }).catch(show);
