/**
 * Krikbuzz Live | read-only practice check for your own server
 * Node.js 24, no npm packages. Run from a terminal with a synchronised clock.
 *   node Krikbuzz_Check.mjs http://localhost:3000
 *   node Krikbuzz_Check.mjs https://your-own-app.example
 *
 * This is an independent development aid. It samples 50 connections from one
 * machine. It cannot reproduce an evaluator's network or certify uptime.
 * Two extra fields used by this guide (not required by the competition):
 * GET /api/matches -> {matches:[{id:"demo",lastSeq:123}]} or the array itself.
 * Each ball includes createdAtMs, server epoch milliseconds at creation.
 * Uses contiguous per-match integer sequences, beginning with 1.
 * Exit codes: 0 sample passed, 1 a check failed, 2 timing could not be verified.
 */
import { setTimeout as pause } from 'node:timers/promises';

const count = 50;
const sampleSize = 10;
const peers = [];
let failure, closing = false;
const fail = msg => { throw new Error(msg) };
const check = (ok, msg) => { if (!ok) fail(msg) };
const record = message => { if (!closing && !failure) failure = new Error(message) };

async function waitFor(test, ms, description) {
  const end = Date.now() + ms;
  while (!test()) {
    if (failure) throw failure;
    if (Date.now() >= end) fail('Timeout waiting for ' + description);
    await pause(20);
  }
  if (failure) throw failure;
}
async function main() {
  check(process.argv[2], 'Usage: node Krikbuzz_Check.mjs http://localhost:3000');
  const url = new URL(process.argv[2]);
  check(['http:', 'https:'].includes(url.protocol) && url.pathname === '/' &&
        !url.username && !url.password && !url.search && !url.hash,
        'Use only the base URL of a server you own or have permission to test.');
  const get = async path => {
    const response = await fetch(new URL(path, url), {
      signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store'
    });
    check(response.ok, path + ' returned HTTP ' + response.status);
    return response.json();
  };
  const last = async () => {
    const data = await get('/api/matches');
    const matches = Array.isArray(data) ? data : data.matches;
    const demo = Array.isArray(matches) && matches.find(m => m.id === 'demo');
    check(demo, 'No demo record. Check the matches response shape in the guide.');
    check(Number.isSafeInteger(demo.lastSeq) && demo.lastSeq >= 0,
          'Add an integer lastSeq to the demo snapshot, or adapt last() in this helper.');
    return demo.lastSeq;
  };
  const httpReplay = async (since, through) => {
    const { balls } = await get('/api/matches/demo/balls?since=' + since);
    check(Array.isArray(balls), 'Expected an object with a balls array.');
    check(balls.length >= through - since, 'HTTP replay was incomplete.');
    balls.forEach((ball, i) => {
      check(ball.seq === since + i + 1, 'HTTP replay out of order at index ' + i);
    });
  };
  function connect(name, since) {
    const addr = new URL('/ws?matchId=demo&since=' + since, url);
    addr.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(addr);
    const peer = { name, ws, last: since, data: new Map(), retired: false, closed: false };
    peers.push(peer);
    ws.addEventListener('message', ({ data }) => {
      if (peer.retired || closing) return;
      const received = Date.now();
      try {
        const ball = JSON.parse(data);
        if (ball.type !== 'ball') return;
        check(Number.isSafeInteger(ball.seq) && ball.seq === peer.last + 1,
              name + ' expected seq ' + (peer.last + 1) + ', received ' + ball.seq);
        peer.last = ball.seq;
        peer.data.set(ball.seq, {received, created: ball.createdAtMs});
      } catch (error) { record(name + ': ' + error.message) }
    });
    ws.addEventListener('error', () => {
      if (!peer.retired) record(name + ' WebSocket error. Check /ws, TLS and the server log.');
    });
    ws.addEventListener('close', event => {
      peer.closed = true;
      if (!peer.retired) record(name + ' closed unexpectedly with code ' + event.code);
    });
    return peer;
  }
  check((await get('/api/health')).status === 'ok', 'Health status must be ok.');
  const cursor = await last();
  console.log('Health OK. Connecting 50 readers to demo from seq ' + cursor + '…');
  const readers = Array.from({length: count}, (_, i) => connect('fan' + (i + 1), cursor));
  await waitFor(() => readers.every(p => p.ws.readyState === WebSocket.OPEN),
                15000, 'all sockets to open');
  const start = await last();
  check(start >= cursor, 'The server sequence moved backwards.');
  const end = start + sampleSize;
  console.log('Sampling ' + (start+1) + ' through ' + end + ' after all sockets opened…');
  await waitFor(() => readers.every(p => p.last >= end), 40000, 'ten balls at all 50 clients');
  await httpReplay(start, end);
  const lags = [], intervals = [], spreads = [];
  let previous, timestampsOK = true;
  for (let seq = start + 1; seq <= end; seq++) {
    const entries = readers.map(p => p.data.get(seq));
    check(entries.every(Boolean), 'A reader missed seq ' + seq);
    const arrivals = entries.map(e => e.received);
    spreads.push(Math.max(...arrivals) - Math.min(...arrivals));
    const created = entries[0].created;
    if (!Number.isSafeInteger(created) || created < 1000000000000 ||
        !entries.every(e => e.created === created)) {
      timestampsOK = false;
    } else {
      if (previous !== undefined) intervals.push(created - previous);
      previous = created;
      lags.push(...arrivals.map(t => t - created));
    }
  }
  console.log('Received 500/500 in order. Largest same-ball arrival spread: ' +
              Math.max(...spreads) + ' ms. HTTP replay OK.');
  const absent = readers[0], observer = readers[1];
  const saved = absent.last;
  absent.retired = true;
  absent.ws.close(1000, 'practice reconnect');
  await waitFor(() => absent.closed, 6000, 'the first socket to close');
  const watchFrom = Math.max(observer.last, saved);
  await waitFor(() => observer.last >= watchFrom + 3, 15000, 'three missed balls');
  const beforeReturn = await last();
  check(beforeReturn >= saved + 3, 'The demo snapshot lags the live stream.');
  const returning = connect('returning fan', saved);
  await waitFor(() => returning.ws.readyState === WebSocket.OPEN, 10000, 'reconnection');
  const resumeAt = Math.max(beforeReturn, await last(), observer.last, returning.last);
  await waitFor(() => returning.last >= resumeAt + 1 && observer.last >= resumeAt + 1,
                12000, 'ordered replay and the next live delivery');
  await httpReplay(saved, resumeAt + 1);
  if (failure) throw failure;
  console.log('Reconnected from ' + saved + '. Replay and live sequence verified through ' +
              (resumeAt + 1) + '.');
  if (!timestampsOK || lags.length !== 500 || Math.min(...lags) < 0 ||
      intervals.some(t => t < 0)) {
    console.warn('INCOMPLETE: check identical createdAtMs values in epoch ms and sync both clocks.');
    process.exitCode = 2;
    return;
  }
  const worst = Math.max(...lags), maxGap = Math.max(...intervals);
  console.log('Slowest estimated delivery: ' + worst + ' ms. Largest creation gap: ' +
              maxGap + ' ms. Cross-machine times depend on clock alignment.');
  check(worst < 1000, 'Estimated latency reached 1 s. Verify clocks, then inspect the slow path.');
  check(maxGap <= 3000, 'Observed an interval longer than 3 s between ball creation times.');
  console.log('PASS for this sample only. Test auth, scoring, AI, chat, persistence and UI separately.');
}
try {
  await main();
} catch (error) {
  console.error('FAIL: ' + error.message);
  process.exitCode = 1;
} finally {
  closing = true;
  for (const p of peers) {
    if (p.ws.readyState <= WebSocket.OPEN) p.ws.close();
  }
}
