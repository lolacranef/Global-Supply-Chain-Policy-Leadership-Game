import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hub } from '../shared/hub.js';
import { AI_CONFIG } from '../shared/world/ai.js';

AI_CONFIG.sims = 1; // keep the Monte Carlo leaders cheap in tests

function conn(extra = {}) {
  const c = { inbox: [], send: (m) => c.inbox.push(m), ...extra };
  c.last = (type) => [...c.inbox].reverse().find((m) => m.type === type);
  return c;
}

test('hub routes create, join and play between connections', () => {
  const hub = new Hub();
  const a = conn();
  const b = conn();
  const la = hub.connect(a);
  const lb = hub.connect(b);
  la.message({ type: 'create', name: 'Ana' });
  const code = a.last('joined').code;
  lb.message({ type: 'join', name: 'Ben', code });
  assert.equal(a.last('state').state.players.length, 2);

  la.message({ type: 'claim', country: 'EU' });
  lb.message({ type: 'claim', country: 'US' });
  la.message({ type: 'settings', patch: { timerSec: 0, rounds: 1 } });
  la.message({ type: 'start' });
  la.message({ type: 'submit', actions: [{ type: 'joinClub' }, { type: 'dueDiligence' }] });
  lb.message({ type: 'submit', actions: [{ type: 'joinClub' }, { type: 'stockpile', chain: 'chip' }] });
  assert.equal(b.last('state').state.phase, 'decide', 'EU owes an ownership trace');
  const sent = b.inbox.length;
  la.message({ type: 'preview', key: 'k1', actions: [{ type: 'audit', chain: 'magnet' }] });
  assert.match(a.last('error').message, /hidden/, 'forecasts are hidden in play');
  assert.equal(b.inbox.length, sent, 'and the refusal is private');
  la.message({ type: 'op', index: 1, score: 0.9 });
  assert.equal(b.last('state').state.phase, 'resolve');

  lb.message({ type: 'next' });
  assert.equal(b.last('error').message, 'Only the host can do that.');
});

test('P2P-style hub: one room, guests cannot create rooms', () => {
  const hub = new Hub({ maxRooms: 1, makeCode: () => 'WXYZ' });
  const host = conn({ canCreate: true });
  const guest = conn({ canCreate: false });
  hub.connect(host).message({ type: 'create', name: 'Host' });
  assert.equal(host.last('joined').code, 'WXYZ');
  const lg = hub.connect(guest);
  lg.message({ type: 'create', name: 'Sneaky' });
  assert.match(guest.last('error').message, /host/);
  lg.message({ type: 'join', name: 'Guest', code: 'wxyz' });
  assert.equal(guest.last('joined').code, 'WXYZ');
});

test('closing a connection marks the player offline; resume restores them', () => {
  const hub = new Hub();
  const a = conn();
  const b = conn();
  const la = hub.connect(a);
  const lb = hub.connect(b);
  la.message({ type: 'create', name: 'Ana' });
  const { code } = a.last('joined');
  lb.message({ type: 'join', name: 'Ben', code });
  const { token } = b.last('joined');
  lb.close();
  assert.equal(a.last('state').state.players.find((p) => p.name === 'Ben').connected, false);
  const b2 = conn();
  hub.connect(b2).message({ type: 'resume', code, token });
  assert.equal(b2.last('state').state.you.name, 'Ben');
  assert.equal(a.last('state').state.players.find((p) => p.name === 'Ben').connected, true);
});
