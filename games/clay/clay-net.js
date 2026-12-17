// 점토인간 서바이벌 서버. attach(wss) 로 어느 ws 서버에나 붙일 수 있고, 혼자 연습할 땐 브라우저 안에서도 돈다
const World = require('./src/world.js');
const W = World.WEAPONS;

// ---------- 바꿔도 되는 숫자 ----------
const RULES = {
  max: 8, min: 4,                        // 최대 인원 / 모자라면 봇으로 채우는 인원
  build: 60000, ready: 3000, end: 6000,  // 건설, 전투 준비, 결과 화면 (ms)
  pieces: 60,                            // 한 사람이 세울 수 있는 개수
  blockHp: 100, hp: 100, head: 1.6,
  dropEvery: 4000, dropMax: 14,          // 무기 떨어지는 간격 / 바닥에 깔리는 최대 개수
  zoneAt: 75000, zoneTime: 50000, zoneDps: 10   // 이때부터 안전 구역이 좁아진다
};
const GRAB = { reach: 1.05, cone: .5, time: 3000, safe: 1500 };
const PUNCH = { delay: 90, push: 5.5 };
const DROPS = ['knife', 'knife', 'pistol', 'pistol', 'pistol', 'smg', 'smg', 'smg', 'shotgun', 'shotgun', 'sniper'];
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', TICK = 50;
const pick = a => a[Math.random() * a.length | 0];

function attach(wss, over) {
  const R = { ...RULES, ...over }, rooms = new Map();
  const send = (p, o) => { if (p.ws && p.ws.readyState === 1) p.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
  const all = (r, o, but) => { const s = JSON.stringify(o); for (const p of r.players.values()) if (p !== but) send(p, s); };
  const card = p => [p.id, p.name, p.x, p.y, p.z, p.yaw, p.bot ? 1 : 0, p.alive ? 1 : 0];
  const people = r => [...r.players.values()], alive = r => people(r).filter(p => p.alive), humans = r => people(r).filter(p => !p.bot);
  const makeCode = () => { let c; do { c = Array.from({ length: 4 }, () => pick(CHARS)).join(''); } while (rooms.has(c)); return c; };
  const bcard = o => [o.id, o.k, o.x, o.y, o.z, o.r, o.by, o.hp];
  const icard = i => [i.id, i.w, i.x, i.y, i.z, i.to];
  const held = p => p.slot === 1 && p.gun ? p.gun : p.slot === 2 && p.knife ? 'knife' : p.slot === 4 && p.bomb ? 'bomb' : 'fist';

  function makeRoom(code) {
    const r = { code, players: new Map(), next: 1, space: World.makeSpace(), items: new Map(), uid: 1, phase: 'lobby', until: 0, started: 0, nextDrop: 0, zone: World.ROOM, zoneHit: 0, winner: null };
    rooms.set(code, r); return r;
  }
  const phaseMsg = r => ({ t: 'ph', phase: r.phase, left: r.until ? Math.max(0, r.until - Date.now()) : 0, winner: r.winner });
  const who = r => { const h = humans(r)[0]; all(r, { t: 'who', host: h ? h.id : 0, min: R.min, max: R.max }); };

  // ---------- 사람 ----------
  function put(p, x, y, z, yaw) { p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.tp++; p.h = World.H; p.at = Date.now(); p.hist = []; if (p.body) Object.assign(p.body, World.makeBody(x, y, z)); send(p, { t: 'tp', x, y, z, yaw, n: p.tp }); }
  function seat(r, p) { const [x, z] = World.SEATS[p.seat % 8]; put(p, x, 0, z, Math.atan2(-x, -z)); }
  function reset(p) { Object.assign(p, { hp: R.hp, gun: null, ammo: 0, knife: false, bomb: false, slot: 3, f: 2, holding: null, heldBy: null, safe: 0, until: 0, mustLetGo: false, lastFire: 0, stun: 0, built: 0, pitch: 0 }); inv(p); }
  function inv(p) { send(p, { t: 'inv', gun: p.gun, ammo: p.ammo, knife: p.knife, bomb: p.bomb }); }
  function enter(r, p, name, bot) {
    const taken = new Set(people(r).map(q => q.seat)); let s = 0; while (taken.has(s)) s++;
    Object.assign(p, { id: r.next++, name, room: r, seat: s, bot: !!bot, alive: r.phase === 'lobby' || r.phase === 'build', tp: 0, hist: [], x: 0, y: 0, z: 0, yaw: 0 });
    r.players.set(p.id, p);
  }
  function join(p, m) {
    if (p.room) return;
    const name = String(m.name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 10);
    if (!name) return send(p, { t: 'no', why: '이름을 적어 주세요.' });
    let r;
    if (m.code === null || m.code === undefined) r = makeRoom(makeCode());
    else {
      const code = String(m.code).toUpperCase(); r = rooms.get(code);
      // 서버가 잠깐 끊겼다 돌아온 경우엔 쓰던 코드로 방을 다시 연다
      if (!r && m.again === true && /^[A-Z0-9]{4}$/.test(code)) r = makeRoom(code);
      if (!r) return send(p, { t: 'no', why: '없는 방이에요. 코드를 확인해 주세요.' });
      if (r.players.size >= R.max) {
        const b = people(r).find(q => q.bot && r.phase === 'build');
        if (!b) return send(p, { t: 'no', why: `방이 꽉 찼어요. (최대 ${R.max}명)` });
        leave(b);
      }
    }
    enter(r, p, name);
    send(p, { t: 'in', id: p.id, code: r.code, rules: { pieces: R.pieces, blockHp: R.blockHp }, alive: p.alive, players: people(r).filter(q => q !== p).map(card), blocks: [...r.space.objs.values()].map(bcard), items: [...r.items.values()].map(icard) });
    send(p, phaseMsg(r)); reset(p); seat(r, p);
    all(r, { t: 'join', p: card(p) }, p); who(r);
  }
  function leave(p) {
    const r = p.room; if (!r) return;
    const now = Date.now(), was = p.alive;
    release(p, now); if (p.heldBy) release(p.heldBy, now);
    r.players.delete(p.id); p.room = null;
    if (!humans(r).length) { rooms.delete(r.code); return; }
    all(r, { t: 'out', id: p.id }); who(r);
    if (was) checkWin(r);
  }

  // ---------- 한 판의 흐름 ----------
  function setPhase(r, phase, ms) { r.phase = phase; r.until = ms ? Date.now() + ms : 0; all(r, phaseMsg(r)); }
  function start(r) {
    if (r.phase !== 'lobby') return;
    while (r.players.size < R.min) { const b = { ws: null }; enter(r, b, '봇 ' + (people(r).filter(q => q.bot).length + 1), true); b.body = World.makeBody(0, 0, 0); b.ai = { t: 0 }; all(r, { t: 'join', p: card(b) }); }
    const seats = World.SEATS.map((_, i) => i).sort(() => Math.random() - .5);
    r.winner = null; r.zone = World.ROOM;
    for (const p of people(r)) { release(p, 0); p.alive = true; p.seat = seats.pop(); reset(p); seat(r, p); }
    setPhase(r, 'build', R.build);
  }
  function advance(r, now) {
    if (r.phase === 'build') {
      for (const p of people(r)) { release(p, 0); p.alive = true; p.hp = R.hp; seat(r, p); }   // 각자 자리로
      setPhase(r, 'ready', R.ready);
    } else if (r.phase === 'ready') {
      r.started = now; r.nextDrop = now + R.dropEvery; r.zoneHit = now;
      setPhase(r, 'fight', 0); for (let i = 0; i < Math.max(5, r.players.size + 1); i++) dropRandom(r);
      r.bombs = []; drop(r, 'bomb', 0, World.TALL - .3, 0, 0);   // 한 판에 하나, 방 한가운데
    } else if (r.phase === 'end') {
      for (const p of people(r)) if (p.bot) { r.players.delete(p.id); all(r, { t: 'out', id: p.id }); }
      r.space.clear(); r.items.clear(); r.winner = null; r.zone = World.ROOM;
      all(r, { t: 'clear' });
      for (const p of people(r)) { p.alive = true; reset(p); seat(r, p); }
      setPhase(r, 'lobby', 0); who(r);
    }
  }
  function checkWin(r) {
    if (r.phase === 'build' || r.phase === 'lobby' || r.phase === 'end') return;
    const a = alive(r); if (a.length > 1 && a.some(p => !p.bot)) return;
    // 사람이 모두 탈락하면 봇끼리 끝까지 기다리지 않는다
    r.winner = !a.length ? null : a.length > 1 ? [0, '봇들'] : [a[0].id, a[0].name];
    for (const p of people(r)) release(p, 0);
    setPhase(r, 'end', R.end);
  }
  function hurt(r, p, dmg, by, w, head) {
    if (r.phase !== 'fight' || !p.alive) return;
    p.hp = Math.max(0, p.hp - dmg);
    all(r, { t: 'dmg', id: p.id, hp: Math.ceil(p.hp), by: by ? by.id : 0, w, head: head ? 1 : 0 });
    if (p.hp > 0) return;
    const now = Date.now();
    p.alive = false; release(p, now); if (p.heldBy) release(p.heldBy, now);
    if (p.gun) drop(r, p.gun, p.x, p.y + 1, p.z, p.ammo); if (p.knife) drop(r, 'knife', p.x + .4, p.y + 1, p.z, 0);
    if (p.bomb) drop(r, 'bomb', p.x - .4, p.y + 1, p.z, 0);
    p.gun = null; p.knife = p.bomb = false; inv(p);
    all(r, { t: 'die', id: p.id, by: by ? by.id : 0, w });
    checkWin(r);
  }

  // ---------- 떨어지는 무기 ----------
  function drop(r, w, x, y, z, ammo) {
    const L = World.ROOM - .4; x = Math.max(-L, Math.min(L, x)); z = Math.max(-L, Math.min(L, z));
    const i = { id: r.uid++, w, x, y, z, ammo, to: World.floorAt(r.space, x, z, y) };
    r.items.set(i.id, i); all(r, { t: 'item', i: icard(i) });
  }
  function dropRandom(r) { const w = pick(DROPS), L = Math.max(2, r.zone - 1.5), a = () => (Math.random() * 2 - 1) * Math.min(L, World.ROOM - 1.5); drop(r, w, a(), World.TALL - .3, a(), W[w].ammo || 0); }
  function resettle(r) { for (const i of r.items.values()) { const to = World.floorAt(r.space, i.x, i.z, i.y); if (to !== i.to) { i.to = to; all(r, { t: 'item', i: icard(i) }); } } }
  function take(r, i, p) {
    if (i.w === 'knife') { if (p.knife) return; p.knife = true; if (p.slot === 3) p.slot = 2; }
    else if (i.w === 'bomb') p.bomb = true;
    else {
      if (p.gun === i.w) p.ammo += i.ammo;
      else { if (p.gun) drop(r, p.gun, p.x, p.y + 1, p.z, p.ammo); p.gun = i.w; p.ammo = i.ammo; }
      if (p.bot) p.slot = 1;
    }
    r.items.delete(i.id); all(r, { t: 'gone', id: i.id, by: p.id }); inv(p);
  }
  const near = (i, p, d) => i.y <= i.to && Math.hypot(i.x - p.x, i.z - p.z) < d && Math.abs(i.y - p.y) < 1.2;

  // ---------- 건설물 ----------
  function build(r, p, m) {
    if (r.phase !== 'build' || p.heldBy || !Number.isInteger(m.k) || !World.PIECES[m.k] || ![0, 1, 2, 3].includes(m.r) || ![m.x, m.y, m.z].every(Number.isFinite)) return;
    if (p.built >= R.pieces) return;
    const o = World.snap(m);
    if (Math.hypot(o.x - p.x, o.y - p.y - 1, o.z - p.z) > 9 || World.whyNot(r.space, o, people(r))) return;
    o.id = r.uid++; o.by = p.id; o.hp = R.blockHp; p.built++;
    r.space.add(o); all(r, { t: 'b', b: bcard(o) });
  }
  function smash(r, id, dmg) {
    const o = r.space.objs.get(id); if (!o) return;
    o.hp -= dmg;
    if (o.hp > 0) return all(r, { t: 'bh', id, hp: Math.ceil(o.hp) });
    r.space.remove(id); const b = r.players.get(o.by); if (b) b.built = Math.max(0, b.built - 1);
    all(r, { t: 'bx', id }); resettle(r);
  }

  // ---------- 잡기 · 공격 ----------
  function inFront(r, p, reach, cone, ok) {
    let best = null, bd = reach;
    for (const o of r.players.values()) {
      if (o === p || !o.alive || Math.abs(o.y - p.y) > .9 || (ok && !ok(o))) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d >= bd || (d > .2 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d < cone)) continue;
      if (d > .3 && World.ray(r.space, [p.x, p.y + World.gunAt(p) - .1, p.z], [dx / d, 0, dz / d], d).n) continue;   // 벽 너머는 안 닿는다
      best = o; bd = d;
    }
    return best;
  }
  // 놓은 뒤 다시 잡으려면 버튼을 뗐다 눌러야 하고, 풀려난 사람은 잠깐 잡히지 않는다
  function release(p, now) { if (p.holding) { p.holding.heldBy = null; p.holding.safe = now + GRAB.safe; p.holding = null; p.mustLetGo = true; } }
  function knock(r, o, yaw, power) { release(o, Date.now()); if (!o.heldBy) o.stun = Date.now() + 250; const x = Math.sin(yaw) * power, z = Math.cos(yaw) * power; if (o.body) { o.body.kx = x; o.body.kz = z; o.body.climb = null; } all(r, { t: 'hit', id: o.id, x, z }); }
  // 쏜 순간 그 사람 화면에서의 자리. 서버가 아는 자리와 너무 멀거나 벽 너머면 믿지 않는다
  function from(r, p, m) {
    if (![m.x, m.y, m.z].every(Number.isFinite)) return p;
    const v = [m.x - p.x, m.y - p.y, m.z - p.z], l = Math.hypot(...v);
    return l < 2.5 && (l < .01 || !World.ray(r.space, [p.x, p.y + World.gunAt(p), p.z], v.map(q => q / l), l).n) ? { x: m.x, y: m.y, z: m.z, h: p.h } : p;
  }
  // 폭탄: 무엇에든 닿으면 터진다
  function flyBombs(r) {
    for (const b of [...r.bombs]) {
      const a = [b.x, b.y, b.z]; World.fly(b, TICK / 1000);
      const v = [b.x - a[0], b.y - a[1], b.z - a[2]], l = Math.hypot(...v), d = v.map(q => q / l), h = World.ray(r.space, a, d, l); let t = h.n ? h.t : null;
      for (const o of alive(r)) if (o !== b.by) { const q = World.rayBody(a, d, o); if (q && q.t < (t === null ? l : t)) t = q.t; }
      if (t !== null) { r.bombs.splice(r.bombs.indexOf(b), 1); t = Math.max(0, t - .05); explode(r, b, a.map((q, i) => q + d[i] * t)); if (r.phase !== 'fight') return; }
    }
  }
  function explode(r, b, [x, y, z]) {
    const g = W.bomb, hits = []; all(r, { t: 'boom', id: b.id, x, y, z });
    for (const o of alive(r)) {
      const v = [o.x - x, o.y + .9 - y, o.z - z], d = Math.hypot(...v) || .01; if (d > g.radius) continue;
      const cover = World.ray(r.space, [x, y, z], v.map(q => q / d), d).n ? .4 : 1;   // 벽 뒤에 숨으면 덜 아프다
      hits.push({ o, yaw: Math.atan2(v[0], v[2]), dmg: g.dmg * (1 - .8 * Math.max(0, d - 1) / (g.radius - 1)) * cover });
    }
    const gone = [...r.space.objs.values()].filter(o => o.boxes.some(q => Math.hypot(Math.max(q[0] - x, 0, x - q[3]), Math.max(q[1] - y, 0, y - q[4]), Math.max(q[2] - z, 0, z - q[5])) < g.smash));
    for (const o of gone) { r.space.remove(o.id); const q = r.players.get(o.by); if (q) q.built = Math.max(0, q.built - 1); }
    if (gone.length) { all(r, { t: 'bxs', ids: gone.map(o => o.id) }); resettle(r); }
    for (const h of hits.sort((p, q) => (p.o === b.by) - (q.o === b.by))) { knock(r, h.o, h.yaw, 9); hurt(r, h.o, h.dmg, b.by, 'bomb'); }   // 던진 사람은 마지막에
  }
  function fire(r, p, m) {
    const now = Date.now(); if (!p.alive || p.heldBy || p.holding || now < p.stun || r.phase === 'ready' || r.phase === 'end') return;
    if (![m.yaw, m.pt].every(Number.isFinite)) return;
    const w = r.phase === 'fight' ? held(p) : 'fist', g = W[w];
    if (now - p.lastFire < g.gap * .85) return; p.lastFire = now;
    if (g.thrown) {
      const s = from(r, p, m), o = [s.x, s.y + World.eye(s), s.z], v = World.toss(m.yaw, m.pt), id = r.uid++;
      p.bomb = false; p.slot = p.gun ? 1 : p.knife ? 2 : 3; inv(p);
      r.bombs.push({ id, by: p, x: o[0], y: o[1], z: o[2], vx: v[0], vy: v[1], vz: v[2] }); all(r, { t: 'toss', id, by: p.id, o, v }); return;
    }
    if (g.melee) {
      all(r, { t: 'punch', id: p.id, w }, p);
      const yaw = m.yaw, pt = m.pt;
      setTimeout(() => {
        if (p.room !== r || p.heldBy || !p.alive) return;
        const keep = p.yaw; p.yaw = yaw; const o = inFront(r, p, g.melee, .55); p.yaw = keep;
        if (o) { knock(r, o, yaw, w === 'fist' ? PUNCH.push : 2.5); hurt(r, o, g.dmg, p, w); return; }
        if (r.phase === 'fight') { const h = World.ray(r.space, [p.x, p.y + World.eye(p), p.z], World.dir(yaw, pt), g.melee + .4); if (h.id) smash(r, h.id, w === 'fist' ? 12 : 34); }
      }, PUNCH.delay);
      return;
    }
    p.ammo--;
    const me = from(r, p, m), eye = [me.x, me.y + World.eye(me), me.z], gun = [me.x, me.y + World.gunAt(me), me.z];
    // 쏜 사람 화면에 보이던 시점의 위치로 되돌려 판정한다
    const at = Number.isFinite(m.v) ? Math.max(now - 400, Math.min(now, m.v)) : now;
    const targets = alive(r).filter(o => o !== p).map(o => ({ o, p: past(o, at) })), ends = [], got = new Map(), broke = new Map();
    for (let i = 0; i < (g.pellets || 1); i++) {
      const a = Math.random() * 7, s = Math.sqrt(Math.random()) * g.spread, look = World.dir(m.yaw + Math.cos(a) * s / Math.max(.3, Math.cos(m.pt)), m.pt + Math.sin(a) * s);
      // 조준점이 가리키는 곳을 찾고, 총알은 눈이 아니라 몸(총 높이)에서 그곳으로 날아간다
      const cast = (o, d) => { const h = World.ray(r.space, o, d, 60); let t = h.t, who = null, head = false; for (const q of targets) { const b = World.rayBody(o, d, q.p); if (b && b.t < t) { t = b.t; who = q.o; head = b.head; } } return { h, t, who, head }; };
      const far = cast(eye, look).t + .02, to = look.map((v, k) => eye[k] + v * far - gun[k]), l = Math.hypot(...to), d = to.map(v => v / l);
      const { h, t, who, head } = cast(gun, d);
      ends.push(d.map((v, k) => Math.round((gun[k] + v * t) * 100) / 100));
      if (who) { const e = got.get(who) || { d: 0, head: false }; e.d += World.power(g, t) * (head ? R.head : 1); e.head = e.head || head; got.set(who, e); }
      else if (h.id) broke.set(h.id, (broke.get(h.id) || 0) + World.power(g, t));
    }
    all(r, { t: 'shot', id: p.id, w, e: ends });
    if (p.ammo <= 0) { p.gun = null; p.slot = p.knife ? 2 : 3; }
    inv(p);
    for (const [id, d] of broke) smash(r, id, d);
    for (const [o, e] of got) hurt(r, o, e.d, p, w, e.head);
  }
  function past(o, at) {
    const h = o.hist; if (!h.length || at >= h[h.length - 1][0]) return o;
    for (let i = h.length - 1; i > 0; i--) if (h[i - 1][0] <= at) { const a = h[i - 1], b = h[i], k = (at - a[0]) / (b[0] - a[0] || 1); return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, z: a[3] + (b[3] - a[3]) * k, h: b[4] }; }
    return { x: h[0][1], y: h[0][2], z: h[0][3], h: h[0][4] };
  }

  // ---------- 봇 (인원이 모자랄 때만) ----------
  function think(r, p, now) {
    const b = p.body, a = p.ai; if (!p.alive || r.phase === 'ready' || r.phase === 'end') return;
    if (p.heldBy) { Object.assign(b, { x: p.x, y: p.y, z: p.z, vy: 0, climb: null }); return; }
    if (now > a.t || Math.hypot(a.x - p.x, a.z - p.z) < .8) { const L = Math.min(13, Math.max(1, r.zone - 2)); a.t = now + 3500; a.x = (Math.random() * 2 - 1) * L; a.z = (Math.random() * 2 - 1) * L; }
    let tx = a.x, tz = a.z, foe = null, run = false;
    if (r.phase === 'build') {
      if (now > (a.b || 0)) { a.b = now + 1800 + Math.random() * 1500; const k = Math.random() * 5 | 0, d = 2.5; build(r, p, { k, r: Math.random() * 4 | 0, x: p.x + Math.sin(p.yaw) * d, y: World.floorAt(r.space, p.x + Math.sin(p.yaw) * d, p.z + Math.cos(p.yaw) * d, 3), z: p.z + Math.cos(p.yaw) * d }); }
    } else if (r.phase === 'fight') {
      const gun = [p.x, p.y + World.gunAt(p), p.z]; let bd = p.gun ? 16 : 7;
      for (const o of alive(r)) if (o !== p) {
        const v = [o.x - p.x, o.y - p.y - (World.isLow(o) ? 1.05 : .5), o.z - p.z], d = Math.hypot(...v);
        const u = [v[0], v[1] + World.EYE - World.gunAt(p), v[2]], l = Math.hypot(...u);
        if (d < bd && !World.ray(r.space, gun, u.map(q => q / l), l - .3).n) { bd = d; foe = { o, v, d }; }
      }
      const it = !p.gun && [...r.items.values()].filter(i => i.y <= i.to && i.w !== 'knife' && i.w !== 'bomb').sort((i, j) => Math.hypot(i.x - p.x, i.z - p.z) - Math.hypot(j.x - p.x, j.z - p.z))[0];
      if (it) { tx = it.x; tz = it.z; run = true; } else if (foe && !p.gun) { tx = foe.o.x; tz = foe.o.z; run = true; }
    }
    const go = Math.atan2(tx - p.x, tz - p.z), face = foe ? Math.atan2(foe.v[0], foe.v[2]) : go;
    const diff = Math.atan2(Math.sin(face - p.yaw), Math.cos(face - p.yaw)); p.yaw += Math.max(-.25, Math.min(.25, diff));
    const rel = go - p.yaw, ox = b.x, oz = b.z, oy = b.y, climbing = !!b.climb, hop = (a.still || 0) > 4;
    for (let i = 0; i < 2; i++) World.step(r.space, b, { f: climbing ? 1 : Math.cos(rel), s: climbing ? 0 : -Math.sin(rel), yaw: climbing ? Math.atan2(...b.climb || [0, 1]) : p.yaw, jump: hop && i === 0 && !climbing, run }, TICK / 2000);
    a.still = Math.hypot(b.x - ox, b.y - oy, b.z - oz) < .03 ? (a.still || 0) + 1 : 0; if (a.still > 14) { a.t = 0; a.still = 0; }
    p.x = b.x; p.y = b.y; p.z = b.z; p.f = (b.ground ? 2 : 0) | (b.climb ? 4 : 0);
    if (foe && a.foe !== foe.o) { a.foe = foe.o; a.f = now + 700; } if (!foe) a.foe = null;   // 발견하고 잠깐 뒤에 쏜다
    if (foe && Math.abs(diff) < .3 && now > (a.f || 0)) {
      const g = W[held(p)]; if (g.melee && foe.d > g.melee) return;
      a.f = now + g.gap * (g.auto ? 1.6 : 2.5) + Math.random() * 250; const e = () => (Math.random() - .5) * .24;
      p.pitch = -Math.asin(foe.v[1] / foe.d); fire(r, p, { yaw: face + e(), pt: p.pitch + e() });
    }
  }

  wss.on('connection', ws => {
    const p = { ws, room: null }; let count = 0, since = Date.now();
    ws.on('message', raw => {
      const now = Date.now(); if (now - since > 1000) { since = now; count = 0; } if (++count > 150) return;
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join') return join(p, m);
      const r = p.room; if (!r) return;
      if (m.t === 'p') {
        if (m.n !== p.tp || ![m.x, m.y, m.z, m.yaw, m.pt].every(Number.isFinite)) return;
        p.yaw = m.yaw; p.pitch = Math.max(-1.6, Math.min(1.6, m.pt)); p.f = m.f & 31; p.h = p.f & 8 ? World.LOW : World.H; p.slot = [1, 2, 3, 4].includes(m.w) ? m.w : 3;
        if (!(p.f & 1)) p.mustLetGo = false;
        if (!p.heldBy && p.alive && r.phase !== 'ready') { const L = World.ROOM - World.HALF; p.x = Math.max(-L, Math.min(L, m.x)); p.y = Math.max(0, Math.min(World.TALL, m.y)); p.z = Math.max(-L, Math.min(L, m.z)); }
        p.at = now;
      } else if (m.t === 'ping') send(p, { t: 'pong', c: m.c }); else if (!p.alive) return;
      else if (m.t === 'f') fire(r, p, m);
      else if (m.t === 'b') build(r, p, m);
      else if (m.t === 'x') { const o = r.space.objs.get(m.id); if (r.phase === 'build' && !p.heldBy && o && now - p.lastFire > 120 && Math.hypot(o.x - p.x, o.z - p.z) < 10) { p.lastFire = now; smash(r, m.id, 1e9); } }
      else if (m.t === 'take') { const i = [...r.items.values()].filter(i => near(i, p, 1.5) && i.w !== 'knife' && i.w !== 'bomb').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (i && r.phase === 'fight' && !p.heldBy) take(r, i, p); }
      else if (m.t === 'start') { const h = humans(r)[0]; if (h === p) start(r); }
    });
    ws.on('close', () => leave(p)); ws.on('error', () => {});
    ws.alive = true; ws.on('pong', () => ws.alive = true);
  });

  const n = v => Math.round(v * 1000) / 1000;
  function tick(r, now) {
    if (r.until && now >= r.until) advance(r, now);
    for (const p of people(r)) if (p.bot) think(r, p, now);
    for (const i of r.items.values()) if (i.y > i.to) i.y = Math.max(i.to, i.y - 5 * TICK / 1000);
    if (r.phase === 'fight') {
      flyBombs(r); if (r.phase !== 'fight') r.bombs = [];
      if (now > r.nextDrop) { r.nextDrop = now + R.dropEvery; if (r.items.size < R.dropMax) dropRandom(r); }
      for (const p of alive(r)) if (!p.heldBy) for (const i of [...r.items.values()]) if (near(i, p, .8) && (i.w === 'knife' ? !p.knife : i.w === 'bomb' ? !p.bot : !p.gun || p.gun === i.w)) take(r, i, p);
      r.zone = World.ROOM * Math.max(0, Math.min(1, 1 - (now - r.started - R.zoneAt) / R.zoneTime));
      if (now - r.zoneHit > 500) { r.zoneHit = now; for (const p of alive(r)) if (Math.max(Math.abs(p.x), Math.abs(p.z)) > r.zone) hurt(r, p, R.zoneDps / 2, null, 'zone'); }
    }
    for (const p of people(r)) {
      const want = p.f & 1 && p.alive && r.phase !== 'ready' && r.phase !== 'end';
      if (p.holding && (!want || now > p.until)) { const down = !!(p.f & 1); release(p, now); p.mustLetGo = down; }
      if (!p.holding && want && !p.mustLetGo && !p.heldBy && now > p.stun) {
        const o = inFront(r, p, GRAB.reach, GRAB.cone, o => !o.heldBy && now > o.safe);
        if (o) { release(o, now); p.holding = o; o.heldBy = p; p.until = now + GRAB.time; }
      }
    }
    for (const p of people(r)) if (p.holding) { const f = World.front(r.space, p); p.holding.x = f.x; p.holding.y = f.y; p.holding.z = f.z; }
    const list = people(r);
    // 위치를 언제 잰 것인지도 함께 보내야 받는 쪽에서 고르게 이어진다
    for (const p of list) { if (p.bot || p.heldBy || !p.at) p.at = now; p.hist.push([p.at, p.x, p.y, p.z, p.h]); if (p.hist.length > 12) p.hist.shift(); }
    all(r, { t: 's', n: now, z: n(r.zone), p: list.map(p => [p.id, n(p.x), n(p.y), n(p.z), n(p.yaw), n(p.pitch), p.f, r.phase === 'fight' ? held(p) : 'fist', p.alive ? 1 : 0, p.at]), g: list.filter(p => p.holding).map(p => [p.id, p.holding.id]) });
  }
  const loop = setInterval(() => { const now = Date.now(); for (const r of [...rooms.values()]) tick(r, now); }, TICK);
  const ping = setInterval(() => { for (const ws of wss.clients || []) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 25000);
  wss.on('close', () => { clearInterval(loop); clearInterval(ping); });
  return { rooms, dropTest: drop, hurt };
}
module.exports = { attach };
