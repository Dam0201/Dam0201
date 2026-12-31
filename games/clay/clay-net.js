// 점토인간 서바이벌 서버. attach(wss) 로 어느 ws 서버에나 붙일 수 있고, 혼자 연습할 땐 브라우저 안에서도 돈다
const World = require('./src/world.js');
const W = World.WEAPONS;

// ---------- 바꿔도 되는 숫자 ----------
const RULES = {
  max: 8, min: 4,                        // 최대 인원 / 모자라면 봇으로 채우는 인원
  build: 60000, ready: 3000, end: 9000,  // 건설, 전투 준비, 결과 화면 (ms)
  pieces: 60,                            // 한 사람이 세울 수 있는 개수
  blockHp: 100, hp: World.HP, head: 1.6,
  dropEvery: 3000, dropMax: 24, fall: 25,   // fall = 섬에서 떨어졌을 때 데미지
           // 무기 떨어지는 간격 / 바닥에 깔리는 최대 개수
  zoneAt: 75000, zoneTime: 50000, zoneDps: 10, zoneMin: 5   // 이때부터 안전 구역이 좁아진다
};
const GRAB = { reach: 1.05, cone: .5, time: 3000, safe: 1500 };
const PUNCH = { delay: 90, push: 5.5 };
const FAST = 1.9;   // 버섯 '빨라짐' 배율
const DROPS = Object.keys(W).flatMap(k => Array(Math.round((W[k].n || 0) * 2)).fill(k)), BOTNO = ['portal', 'flash', 'smoke', 'shield', 'meteor', 'mine', 'blower', 'vacuum', 'santa', 'flail'];   // BOTNO = 봇이 안 줍는 것
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', TICK = 50;
const COIN_MS = 1700;   // 동전이 떨어질 때까지
const DECK = W.card.suits.flatMap((s, i) => Array(s.n).fill(i));   // 조커는 드물게
const pick = a => a[Math.random() * a.length | 0];

function attach(wss, over) {
  const R = { ...RULES, ...over }, rooms = new Map();
  const send = (p, o) => { if (p.ws && p.ws.readyState === 1) p.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
  const all = (r, o, but) => { const s = JSON.stringify(o); for (const p of r.players.values()) if (p !== but) send(p, s); };
  const card = p => [p.id, p.name, p.x, p.y, p.z, p.yaw, p.bot ? 1 : 0, p.alive ? 1 : 0, p.wear || null];
  const lookAt = a => a[Math.floor(Math.random() * a.length)][0], botWear = () => ({ hat: Math.random() < .5 ? lookAt(World.LOOKS.hat) : '', top: '', cape: Math.random() < .3 ? lookAt(World.LOOKS.cape) : '', win: lookAt(World.LOOKS.win) });
  const people = r => [...r.players.values()], alive = r => people(r).filter(p => p.alive), humans = r => people(r).filter(p => !p.bot);
  const makeCode = () => { let c; do { c = Array.from({ length: 4 }, () => pick(CHARS)).join(''); } while (rooms.has(c)); return c; };
  const bcard = o => o.cut && o.cut.size ? [o.id, o.k, o.x, o.y, o.z, o.r, o.by, o.hp, [...o.cut]] : [o.id, o.k, o.x, o.y, o.z, o.r, o.by, o.hp];
  const icard = i => [i.id, i.w, i.x, i.y, i.z, i.to];
  const held = p => p.slot === 1 && p.w ? p.w : 'fist', n = v => Math.round(v * 1000) / 1000;

  function makeRoom(code) {
    const r = { code, players: new Map(), next: 1, space: World.makeSpace('hall'), map: 'forest', items: new Map(), shots: [], mines: [], fields: [], gates: [], pets: [], uid: 1, phase: 'lobby', until: 0, started: 0, nextDrop: 0, zone: 0, zoneHit: 0, winner: null }; r.zone = World.edge(r.space);
    r.set = { pub: true, min: R.min, max: R.max, build: R.build, pieces: R.pieces, dropEvery: R.dropEvery, zoneAt: R.zoneAt, fall: R.fall };   // 방마다 방장이 바꿀 수 있다
    rooms.set(code, r); return r;
  }
  const phaseMsg = r => ({ t: 'ph', phase: r.phase, left: r.until ? Math.max(0, r.until - Date.now()) : 0, winner: r.winner });
  const who = r => { const h = humans(r)[0]; all(r, { t: 'who', host: h ? h.id : 0, min: r.set.min, max: r.set.max, set: r.set, map: r.space.map, pick: r.map, champ: r.champ || null }); };

  // ---------- 사람 ----------
  function put(p, x, y, z, yaw) { p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.tp++; p.gate = true; p.h = World.H; p.at = Date.now(); p.hist = []; if (p.body) Object.assign(p.body, World.makeBody(x, y, z)); send(p, { t: 'tp', x, y, z, yaw, n: p.tp }); }
  function seat(r, p) { const [x, z] = World.seatsOf(r.space)[p.seat % 8]; put(p, x, 0, z, Math.atan2(-x, -z)); }
  function reset(p) { Object.assign(p, { hpk: 1, hp: R.hp, w: '', ammo: 0, slot: 2, nx: {}, ice: 0, warm: 0, chill: 0, chillSent: 0, burn: null, pair: null, by: null, f: 2, holding: null, heldBy: null, safe: 0, until: 0, mustLetGo: false, lastFire: 0, stun: 0, built: 0, pitch: 0 }); inv(p); }
  function inv(p) { send(p, { t: 'inv', w: p.w, ammo: Math.ceil(p.ammo), s: p.suit || 0 }); }
  function enter(r, p, name, bot) {
    const taken = new Set(people(r).map(q => q.seat)); let s = 0; while (taken.has(s)) s++;
    if (bot) p.wear = botWear();
    Object.assign(p, { id: r.next++, name, room: r, seat: s, bot: !!bot, alive: r.phase === 'lobby' || r.phase === 'build', tp: 0, hist: [], x: 0, y: 0, z: 0, yaw: 0 });
    r.players.set(p.id, p);
  }
  function join(p, m) {
    if (p.room) return;
    const name = String(m.name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 10);
    if (!name) return send(p, { t: 'no', why: '이름을 적어 주세요.' });
    p.wear = World.wearOf(m.wear);
    let r;
    if (m.code === null || m.code === undefined) { r = makeRoom(makeCode()); if (m.tut) { r.tut = true; Object.assign(r.set, { min: 2, build: 0, zoneAt: 1e12, fall: 0, dropEvery: 6000 }); } }   // 튜토리얼: 건설 시간 제한 없음, 허수아비 봇 하나
    else {
      const code = String(m.code).toUpperCase(); r = rooms.get(code);
      // 서버가 잠깐 끊겼다 돌아온 경우엔 쓰던 코드로 방을 다시 연다
      if (!r && m.again === true && /^[A-Z0-9]{4}$/.test(code)) r = makeRoom(code);
      if (!r) return send(p, { t: 'no', why: '없는 방이에요. 코드를 확인해 주세요.' });
      if (r.players.size >= r.set.max) {
        const b = people(r).find(q => q.bot && r.phase === 'build');
        if (!b) return send(p, { t: 'no', why: `방이 꽉 찼어요. (최대 ${r.set.max}명)` });
        leave(b);
      }
    }
    enter(r, p, name);
    send(p, { t: 'in', id: p.id, code: r.code, map: r.space.map, pick: r.map, champ: r.champ || null, rules: { pieces: r.set.pieces, blockHp: R.blockHp }, alive: p.alive, players: people(r).filter(q => q !== p).map(card), blocks: [...r.space.objs.values()].map(bcard), items: [...r.items.values()].map(icard) });
    for (const f of r.fields) send(p, fcard(f, Date.now())); for (const g of r.gates) send(p, gcard(g));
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
    r.pool = null;
    if (r.phase !== 'lobby') return;
    while (r.players.size < Math.max(2, r.set.min)) { const b = { ws: null }; enter(r, b, '봇 ' + (people(r).filter(q => q.bot).length + 1), true); b.body = World.makeBody(0, 0, 0); b.ai = { t: 0 }; all(r, { t: 'join', p: card(b) }); }
    r.space.setMap(r.map); r.items.clear(); all(r, { t: 'clear' }); who(r);   /* 대기실에서 고른 맵으로 */
    const seats = World.seatsOf(r.space).map((_, i) => i).sort(() => Math.random() - .5);
    r.winner = null; r.zone = World.edge(r.space);
    for (const p of people(r)) { release(p, 0); p.alive = true; p.seat = seats.pop(); reset(p); seat(r, p); }
    setPhase(r, 'build', r.set.build); all(r, { t: 'rules', pieces: r.set.pieces });
  }
  function advance(r, now) {
    if (r.phase === 'build') {
      for (const p of people(r)) { release(p, 0); p.alive = true; p.hpk = 1; p.hp = R.hp; p.gave = new Map(); p.took = new Map(); p.kills = 0; seat(r, p); }   // 각자 자리로
      setPhase(r, 'ready', R.ready);
    } else if (r.phase === 'ready') {
      r.started = now; r.nextDrop = now + r.set.dropEvery; r.zoneHit = now;
      setPhase(r, 'fight', 0); for (let i = 0; i < r.players.size + 6; i++) dropRandom(r);
      if (r.tut) for (const h of humans(r)) drop(r, 'pistol', h.x + Math.sin(h.yaw) * 2.5, h.y + 3, h.z + Math.cos(h.yaw) * 2.5, W.pistol.ammo || 0);   // 튜토리얼: 눈앞에 권총
    } else if (r.phase === 'end') {
      for (const p of people(r)) if (p.bot) { r.players.delete(p.id); all(r, { t: 'out', id: p.id }); }
      r.space.setMap('hall'); r.items.clear(); r.winner = null; r.zone = World.edge(r.space);
      all(r, { t: 'clear' }); who(r);
      for (const p of people(r)) { p.alive = true; reset(p); seat(r, p); }
      setPhase(r, 'lobby', 0); who(r);
    }
  }
  // 탈락했을 때와 판이 끝났을 때 본인에게 보여 주는 딜량
  const tally = (m, o, d) => { const k = o ? o.id : 0, e = m.get(k) || [o ? o.name : '', 0]; e[1] += d; m.set(k, e); };
  const top = m => [...m].map(([id, [name, d]]) => [id, name, Math.round(d)]).filter(e => e[2]).sort((a, b) => b[2] - a[2]);
  const stat = p => { if (p.gave) send(p, { t: 'stat', sum: Math.round([...p.gave.values()].reduce((s, e) => s + e[1], 0)), kills: p.kills, gave: top(p.gave), took: top(p.took) }); };
  const sweep = r => { r.shots = []; r.mines = []; r.fields = []; r.gates = []; r.pets = []; };
  // 공격이 닿을 수 있는 모두 (내가 부른 꼬마는 뺀다)
  const foes = (r, by) => r.pets.length ? alive(r).concat(r.pets.filter(q => q.alive && q.by !== by)) : alive(r);
  function checkWin(r) {
    if (r.phase === 'build' || r.phase === 'lobby' || r.phase === 'end') return;
    const a = alive(r); if (a.length > 1 && a.some(p => !p.bot)) return;
    // 사람이 모두 탈락하면 봇끼리 끝까지 기다리지 않는다
    r.winner = !a.length ? null : a.length > 1 ? [0, '봇들'] : [a[0].id, a[0].name]; if (a.length === 1) r.champ = { n: a[0].name, w: a[0].wear || {} };   /* 대기실 동상이 된다 */
    if (!r.tut) for (const p of humans(r)) if (p.gave) send(p, { t: 'gold', n: 10 + 5 * (p.kills || 0) + (r.winner && r.winner[0] === p.id ? 40 : 0) });   // 한 판마다 골드
    for (const p of people(r)) release(p, 0);
    sweep(r); for (const p of people(r)) { p.burn = null; stat(p); } setPhase(r, 'end', R.end);
  }
  function hurt(r, p, dmg, by, w, head) {
    if (p.buff && p.buff.k === 'star' && p.alive && dmg > 0) return;   // 무지개 버섯: 잠깐 무적
    if (r.phase !== 'fight' || !p.alive) return;
    if (p.pet) { p.hp -= dmg; p.alive = p.hp > 0; all(r, { t: 'pet', id: p.id, x: n(p.x), y: n(p.y), z: n(p.z), by: by ? by.id : 0, dead: p.alive ? 0 : 1 }); return; }
    if (p.nap) wake(r, p);                      // 맞으면 잠이 깬다
    if (by && by !== p) p.by = { by, w, t: Date.now() };
    const real = Math.min(p.hp, dmg); p.hp -= real;   // 남은 체력보다 큰 데미지는 딜량에 안 넣는다
    if (by && by !== p) tally(by.gave, p, real); tally(p.took, by, real);
    all(r, { t: 'dmg', id: p.id, hp: Math.ceil(p.hp), d: Math.max(1, Math.round(real)), by: by ? by.id : 0, w, head: head ? 1 : 0 });
    if (p.hp > 0) return;
    const now = Date.now();
    p.alive = false; release(p, now); if (p.heldBy) release(p.heldBy, now);
    if (p.w) drop(r, p.w, p.x, p.y + 1, p.z, p.ammo);
    p.w = ''; p.ammo = 0; p.burn = null; inv(p); r.pets = r.pets.filter(q => q.by !== p);
    all(r, { t: 'die', id: p.id, by: by ? by.id : 0, w });
    if (by && by !== p) by.kills++; stat(p);
    checkWin(r);
  }

  // ---------- 떨어지는 무기 ----------
  function drop(r, w, x, y, z, ammo) {
    [x, z] = World.clampIn(r.space, x, z, World.edge(r.space) - .6); y = Math.max(1, y);
    const i = { id: r.uid++, w, x, y, z, ammo, to: World.floorAt(r.space, x, z, y) };
    r.items.set(i.id, i); all(r, { t: 'item', i: icard(i) });
  }
  // 한 판에서 한 번 나온 무기는 다시 안 나온다. 다 나오면 처음부터 (회복약은 따로 언제든)
  const POOL = Object.keys(W).filter(k => W[k].n > 0 && !W[k].item), POTION = DROPS.filter(k => k === 'potion').length / DROPS.length;
  function nextWeapon(r) {
    if (Math.random() < POTION) return 'potion'; if (!r.pool || !r.pool.length) r.pool = POOL.slice();
    const i = Math.floor(Math.random() * r.pool.length);   // 모든 무기가 똑같은 확률
    return r.pool.splice(i, 1)[0];
  }
  function dropRandom(r) { const w = nextWeapon(r), L = Math.max(2, r.zone - 1.5), [x, z] = World.randomIn(r.space, Math.min(L, World.edge(r.space) - 1.5)); drop(r, w, x, World.TALL - .3, z, W[w].ammo || 0); }
  function resettle(r) { for (const i of r.items.values()) { const to = World.floorAt(r.space, i.x, i.z, i.y); if (to !== i.to) { i.to = to; all(r, { t: 'item', i: icard(i) }); } } }
  // 저절로 줍는 것: 회복약(다쳤을 때), 같은 무기, 빈손일 때 아무거나
  const wants = (i, p) => i.w === 'potion' ? p.hp < hpTop(p) : p.bot && BOTNO.includes(i.w) ? false : p.w === i.w ? !!W[i.w].ammo && p.ammo < W[i.w].ammo * 2 : !p.w;
  function take(r, i, p) {
    if (i.w === 'potion') { p.hp = Math.min(hpTop(p), p.hp + W.potion.heal); p.burn = null; all(r, { t: 'heal', id: p.id, hp: Math.ceil(p.hp) }); }
    else if (p.w === i.w) p.ammo += i.ammo;
    else { const old = p.w, a = p.ammo; p.w = i.w; p.ammo = i.ammo; p.pair = null; p.slot = 1; p.suit = pick(DECK); if (old) drop(r, old, p.x, p.y + 1, p.z, a); }
    r.items.delete(i.id); all(r, { t: 'gone', id: i.id, by: p.id }); inv(p);
  }
  // 버섯: 잠시 거대화(2배) · 소형화(반) · 빨라짐 중 하나
  const BUFFS = ['big', 'small', 'fast', 'star'], BUFF_MS = 12000, STAR_MS = 4000;   // 무적은 짧게
  // 체력도 몸 크기만큼: 거대화 2배, 소형화 반 (지금 남은 비율은 그대로)
  function buff(r, p, k) { const ms = k === 'star' ? STAR_MS : BUFF_MS; p.buff = k ? { k, until: Date.now() + ms } : null; p.big = k === 'big' ? 2 : k === 'small' ? .5 : 1; if (p.body) p.body.big = p.big;
    const f0 = p.hpk || 1, f1 = p.big; p.hpk = f1; if (r.phase === 'fight' && p.alive && f0 !== f1) p.hp = Math.max(1, Math.round(p.hp * f1 / f0 * 10) / 10);
    all(r, { t: 'buff', id: p.id, k: k || '', ms: k ? ms : 0, hp: Math.ceil(p.hp), max: hpTop(p) }); }
  const hpTop = p => R.hp * (p.hpk || 1);
  const near = (i, p, d) => i.y <= i.to && Math.hypot(i.x - p.x, i.z - p.z) < d && Math.abs(i.y - p.y) < 1.2;

  // ---------- 건설물 ----------
  function build(r, p, m) {
    if (r.phase !== 'build' || p.heldBy || !Number.isInteger(m.k) || !World.kinds(r.space).includes(m.k) || ![0, 1, 2, 3].includes(m.r) || ![m.x, m.y, m.z].every(Number.isFinite)) return;
    if (p.built >= r.set.pieces) return;
    const o = World.snap(m);
    if (Math.hypot(o.x - p.x, o.y - p.y - 1, o.z - p.z) > 9 || World.whyNot(r.space, o, people(r))) return;
    o.id = r.uid++; o.by = p.id; o.hp = o.max = R.blockHp * (World.PIECES[o.k].tough || 1); p.built++;
    r.space.add(o); all(r, { t: 'b', b: bcard(o) });
  }
  // quiet = 건설 시간에 망치로 치운 것 (드럼통도 안 터진다)
  // ---------- 무기와 블럭 재질 ----------
  // 무기가 블럭에 주는 피해 배율. Infinity = 바로 없어짐 (불에 타거나 녹음), 음수 = 그만큼 고쳐짐
  const HOW = { greatsword: 'blade', scythe: 'blade', crowbar: 'blunt', lamp: 'blunt', recorder: 'blunt', rock: 'blunt', lasso: 'blunt', flame: 'fire', molotov: 'fire', laser: 'heat', ice: 'frost', fist: 'blunt', bat: 'blunt', shield: 'blunt', duck: 'blunt', knife: 'blade', katana: 'blade', claws: 'blade', saw: 'blade', axe: 'blade', shuriken: 'blade', blood: 'blade', aura: 'blade', 'bayonet+': 'blade', hole: 'pull' };
  const VS = {
    fire: { wood: Infinity, grass: Infinity, shroom: Infinity, ice: Infinity, snow: Infinity, stone: .3, metal: .3 },   // 나무·풀은 타 버리고, 얼음·눈은 녹아 버린다
    heat: { ice: 4, snow: 4, wood: 1.5, grass: 2, metal: .5 },                     // 레이저는 얼음·눈을 빨리 녹인다
    frost: { ice: -3, snow: -3, grass: .5 },                                        // 얼음 발사기는 얼음·눈을 다시 얼려 고친다
    blade: { wood: 2.5, grass: Infinity, shroom: 3, snow: 1.5, ice: .6, stone: .25, metal: .25 },   // 칼은 나무를 잘 베고 풀은 한 번에 벤다. 돌·쇠엔 안 든다
    blunt: { ice: 3, snow: 2, clay: 1.3, stone: .6, metal: .5, shroom: .3 },        // 둔기는 얼음을 깨뜨린다. 버섯은 말랑해서 튕긴다
    bullet: { metal: .4, stone: .6, ice: 1.5, snow: .5, shroom: .5 },               // 총알은 쇠·돌에 튕기고, 얼음엔 금이 가고, 눈엔 박혀 버린다
    pull: { grass: Infinity, snow: Infinity, ice: 2 }
  };
  // 캔디 월드 재질: 솜사탕은 불에 녹고 칼에 잘 잘린다, 사탕은 둔기에 깨진다, 과자는 바삭, 젤리는 말랑해서 둔기·총알이 덜 든다
  Object.assign(VS.fire, { sugar: Infinity, candy: 2, cookie: 1.5, jelly: .5 }); Object.assign(VS.blade, { sugar: 3, cookie: 1.2, jelly: 1.5, candy: .5 });
  Object.assign(VS.blunt, { candy: 2.5, cookie: 1.6, jelly: .3, sugar: .6 }); Object.assign(VS.bullet, { candy: .8, jelly: .5, sugar: 1.4 });
  // 케이크: 맞은 자리 둘레만 몽글몽글 떨어져 나간다. 다 떨어지면 없어진다
  const cakeR = dmg => Math.max(.2, Math.min(.55, .18 + dmg / 150));
  function carve(r, o, cells) {
    const got = World.cutCake(r.space, o, cells); if (!got.length) return;
    if (!r.cutQ) r.cutQ = new Map();
    if (World.cakeLeft(o) <= 0) { r.cutQ.delete(o.id); r.space.remove(o.id); const b = r.players.get(o.by); if (b) b.built = Math.max(0, b.built - 1); all(r, { t: 'bx', id: o.id, how: 'cake' }); }
    else { const q = r.cutQ.get(o.id); if (q) for (const i of got) q.push(i); else r.cutQ.set(o.id, got); }
    r.settle = true;
  }
  const vsOf = (w, o) => { const P = World.PIECES[o.k], how = HOW[w] || 'bullet'; if (how === 'fire' && P.barrel) return { how, k: Infinity }; const k = VS[how][P.mat]; return { how, k: k === undefined ? 1 : k }; };
  function hitBlock(r, id, dmg, w, at, rad) {
    const o = r.space.objs.get(id); if (!o) return;
    if (World.PIECES[o.k].cake) { if (dmg > 0) carve(r, o, World.cakeBall(o, at || [o.x, o.y + .5, o.z], rad || cakeR(dmg))); return; }
    const { how, k } = vsOf(w, o), mat = World.PIECES[o.k].mat;
    if (k < 0) { o.hp = Math.min(o.max || o.hp, o.hp - dmg * k); return all(r, { t: 'bh', id, hp: Math.ceil(o.hp), how: 'mend' }); }
    const end = how === 'fire' || how === 'heat' ? (mat === 'ice' || mat === 'snow' ? 'melt' : 'burn') : mat === 'ice' ? 'shatter' : '';
    smash(r, id, k === Infinity ? 1e9 : dmg * k, false, end);
  }
  // 금간 얼음: 깨지면 판이 사라지고 물이 드러난다 (구멍은 그대로 남는다)
  const crackStage = o => o.hp > o.max * .66 ? 0 : o.hp > o.max * .33 ? 1 : 2;
  function breakIce(r, o) { if (o.broken) return; o.broken = true; o.hp = 0; r.space.reshape(o); all(r, { t: 'crk', id: o.id }); resettle(r); }
  function smash(r, id, dmg, quiet, how) {
    const o = r.space.objs.get(id); if (!o) return;
    if (World.PIECES[o.k].crack && r.phase === 'fight') { if (o.broken) return; o.hp -= dmg; return o.hp > 0 ? all(r, { t: 'bh', id, hp: Math.ceil(o.hp) }) : breakIce(r, o); }
    o.hp -= dmg;
    if (o.hp > 0) return all(r, { t: 'bh', id, hp: Math.ceil(o.hp) });
    r.space.remove(id); const b = r.players.get(o.by); if (b) b.built = Math.max(0, b.built - 1);
    all(r, how ? { t: 'bx', id, how } : { t: 'bx', id }); resettle(r);
    if (World.PIECES[o.k].barrel && !quiet) blowBarrel(r, o, b);
  }
  // 드럼통이 터진다. 세운 사람이 터뜨린 셈이고, 가까운 드럼통도 이어서 터진다
  function blowBarrel(r, o, by) {
    const at = [o.x, o.y + .6, o.z]; all(r, { t: 'end', id: 0, w: 'barrel', x: n(at[0]), y: n(at[1]), z: n(at[2]), c: 1 });
    explode(r, by && by.room === r ? by : null, 'barrel', W.barrel, at, 1);
    for (const q of [...r.space.objs.values()]) if (World.PIECES[q.k].barrel && Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) < 3) smash(r, q.id, 1e9);
  }
  // 자동차: 도로를 따라 달리다 끝나면 사라지고, 잠시 뒤 세운 자리에서 다시 나온다. 닿으면 날아가고 다친다
  const SPAWN_SAFE = 4000;
  function drive(r, now) {
    const dt = TICK / 1000, out = [];
    for (const o of r.space.objs.values()) {
      if (!World.PIECES[o.k].car) continue;
      const c = o.c || (o.c = { x: o.x, y: o.y, z: o.z, dx: 0, dz: 1, on: true, back: 0, hit: new Map() }), box = o.boxes[0];
      if (!c.on) { if (now > c.back) Object.assign(c, { x: o.x, y: o.y, z: o.z, on: true }); }
      else if (!World.drive(r.space, c, dt)) { c.on = false; c.back = now + World.CAR.wait; }
      const b = c.on ? World.carBox(c) : [o.x, -99, o.z, o.x, -98, o.z]; for (let i = 0; i < 6; i++) box[i] = b[i];   // 총알·광선도 지금 자리에서 맞는다
      const safe = r.phase === 'ready' || (r.phase === 'fight' && now - (r.started || 0) < SPAWN_SAFE);   // 자리에 막 선 사람은 치지 않는다 (스폰킬 방지)
      if (c.on && !safe) for (const p of [...alive(r), ...r.pets]) {
        const m = World.bodyBox(p); if (!(m[0] < b[3] && m[3] > b[0] && m[1] < b[4] && m[4] > b[1] && m[2] < b[5] && m[5] > b[2]) || now < (c.hit.get(p.id) || 0)) continue;
        c.hit.set(p.id, now + 900); const side = (p.x - c.x) * c.dz - (p.z - c.z) * c.dx;
        knock(r, p, Math.atan2(c.dx, c.dz) + (side > 0 ? -.5 : .5), World.CAR.push, World.CAR.up); hurt(r, p, World.CAR.dmg, r.players.get(o.by) || null, 'car');
      }
      out.push([o.id, n(c.x), n(c.z), c.dx, c.dz, c.on ? 1 : 0]);
    }
    return out;
  }

  // ---------- 잡기 · 공격 ----------
  function around(r, p, reach, cone, ok, tall = 1.1) {
    const list = [];
    for (const o of ok ? r.players.values() : [...r.players.values(), ...r.pets]) {
      if (o === p || o.by === p || !o.alive || Math.abs(o.y - p.y) > tall || (ok && !ok(o))) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d >= reach || (d > .2 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / d < cone)) continue;
      if (d > .3 && World.ray(r.space, [p.x, p.y + World.gunAt(p) - .1, p.z], [dx / d, 0, dz / d], d).n) continue;   // 벽 너머는 안 닿는다
      list.push({ o, d });
    }
    return list.sort((a, b) => a.d - b.d).map(q => q.o);
  }
  // 놓은 뒤 다시 잡으려면 버튼을 뗐다 눌러야 하고, 풀려난 사람은 잠깐 잡히지 않는다
  function release(p, now) { if (p.holding) { p.holding.heldBy = null; p.holding.safe = now + GRAB.safe; p.holding = null; p.mustLetGo = true; } }
  function knock(r, o, yaw, power, up = 0, gust = 0) {
    release(o, Date.now()); if (!o.heldBy && power >= World.SHOVE) o.stun = Date.now() + 250; const x = Math.sin(yaw) * power, z = Math.cos(yaw) * power;
    if (o.body) { o.body.kx = x; o.body.kz = z; o.body.climb = null; if (gust) o.body.gust = gust; if (up) { o.body.vy = Math.max(o.body.vy, up); o.body.ground = false; } } all(r, { t: 'hit', id: o.id, x, z, y: up, ...(gust ? { g: gust } : {}) });
  }
  // 방패를 들고 src 쪽을 보고 있으면 막는다
  function guarded(r, o, src, dmg) {
    if (!src || held(o) !== 'shield' || Date.now() < o.ice) return false;
    const dx = src.x - o.x, dz = src.z - o.z, d = Math.hypot(dx, dz); if (d > .05 && (dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw)) / d < .25) return false;
    all(r, { t: 'block', id: o.id }); spend(r, o, dmg); return true;
  }
  function freeze(r, o, ms) { const now = Date.now(); if (now < o.warm) return; release(o, now); o.nap = false; o.ice = now + ms; o.warm = o.ice + 1500; all(r, { t: 'ice', id: o.id, ms }); }
  function mend(r, p, up, w) { if (r.phase !== 'fight' || !p.alive || p.hp >= hpTop(p)) return; up = Math.min(up, hpTop(p) - p.hp); p.hp += up; all(r, { t: 'heal', id: p.id, hp: Math.ceil(p.hp), n: Math.round(up), w }); }
  function doze(r, o, ms) { const now = Date.now(); if (!o.alive || now < o.warm) return; release(o, now); o.ice = now + ms; o.warm = o.ice + 2500; o.nap = true; all(r, { t: 'ice', id: o.id, ms, nap: 1 }); }
  function wake(r, o) { o.nap = false; if (Date.now() < o.ice) { o.ice = 0; o.warm = Date.now() + 2500; all(r, { t: 'ice', id: o.id, ms: 0 }); } }
  function ignite(o, by, ms, w) { const now = Date.now(); if (!o.burn || now > o.burn.until) o.burn = { next: now + 500 }; Object.assign(o.burn, { until: now + ms, by, w }); }
  // 쓸 수 있는 횟수를 줄이고, 다 쓰면 부러진다
  function spend(r, p, n = 1) { if (!p.w || !W[p.w].ammo) return; p.ammo -= n; p.suit = pick(DECK); if (p.ammo <= 0) { const w = p.w; p.w = ''; p.ammo = 0; p.pair = null; if (!W[w].hand && !W[w].snap) all(r, { t: 'broke', id: p.id, w }); } inv(p); }
  // 쏜 순간 그 사람 화면에서의 자리. 서버가 아는 자리와 너무 멀거나 벽 너머면 믿지 않는다
  function from(r, p, m) {
    if (![m.x, m.y, m.z].every(Number.isFinite)) return p;
    const v = [m.x - p.x, m.y - p.y, m.z - p.z], l = Math.hypot(...v);
    return l < 2.5 && (l < .01 || !World.ray(r.space, [p.x, p.y + World.gunAt(p), p.z], v.map(q => q / l), l).n) ? { x: m.x, y: m.y, z: m.z, h: p.h } : p;
  }

  // ---------- 날아가는 무기 ----------
  function flyShots(r) {
    const now = Date.now();
    for (const b of [...r.shots]) {
      const a = [b.x, b.y, b.z], g = W[b.w];
      if (g.proj.home) {                        // 가까운 상대 쪽으로 조금씩 꺾는다
        let t = null, bd = g.proj.home; for (const o of foes(r, b.by)) if (o !== b.by) { const v = [o.x - b.x, o.y + 1 - b.y, o.z - b.z], d = Math.hypot(...v); if (d < bd && (v[0] * b.vx + v[1] * b.vy + v[2] * b.vz) / d / g.proj.speed > .2 && !World.ray(r.space, a, v.map(q => q / d), d - .3).n) { bd = d; t = v.map(q => q / d); } }
        if (t) { const v = [b.vx, b.vy, b.vz].map((q, i) => q + t[i] * g.proj.speed * .28), l = Math.hypot(...v) / g.proj.speed; [b.vx, b.vy, b.vz] = v.map(q => q / l); all(r, { t: 'bend', id: b.id, o: a.map(n), v: [b.vx, b.vy, b.vz].map(n) }); }
      }
      if (g.yoyo) { yoyo(r, b, g, a, now); if (r.phase !== 'fight') return; continue; }
      if (g.twister) { twister(r, b, g, a, now); continue; }
      if (g.wave) { wave(r, b, g, a, now); if (r.phase !== 'fight') return; continue; }
      World.fly(b, TICK / 1000);
      const v = [b.x - a[0], b.y - a[1], b.z - a[2]], l = Math.hypot(...v) || 1e-6, d = v.map(q => q / l), h = World.ray(r.space, a, d, l); let t = h.n ? h.t : null, who = null, head = false;
      for (const o of foes(r, b.by)) if (o !== b.by) { const q = World.rayBody(a, d, o); if (q && q.t < (t === null ? l : t)) { t = q.t; who = o; head = q.head; } }
      if (g.proj.fat && !who) for (const o of foes(r, b.by)) if (o !== b.by) for (const hy of [.5, 1.3]) {
        const c = [o.x, o.y + hy * (o.big || 1), o.z], s = Math.max(0, Math.min(l, (c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1] + (c[2] - a[2]) * d[2]));
        if (Math.hypot(a[0] + d[0] * s - c[0], a[1] + d[1] * s - c[1], a[2] + d[2] * s - c[2]) < g.proj.fat + .3 && s < (t === null ? l : t)) { t = s; who = o; head = false; }
      }
      if (t === null && g.flail && Math.hypot(b.x - b.by.x, b.z - b.by.z) > g.flail.len) t = l;   // 사슬 끝까지 가면 거기 떨어진다
      if (t === null && b.y > -14 && now < b.end) continue;
      r.shots.splice(r.shots.indexOf(b), 1);
      if (t === null && g.open && b.y > -4) t = l;   // 블랙홀은 어느 만큼 날면 허공에서도 열린다
      if (t === null) { all(r, { t: 'end', id: b.id, w: '' }); if (g.flail) ballAt(r, b.by, null); if (g.back) drop(r, b.w, b.x, 1, b.z, 1); continue; }   // 섬 밖으로 떨어짐 (도끼는 가장자리로 돌아온다)
      land(r, b, g, a.map((q, i) => q + d[i] * Math.max(0, t - .05)), who, head, who ? 0 : h.id); if (r.phase !== 'fight') return;
    }
  }
  const unshot = (r, b) => { const i = r.shots.indexOf(b); if (i >= 0) r.shots.splice(i, 1); all(r, { t: 'end', id: b.id, w: '' }); };
  // 요요: 끝까지 날아가거나 무언가에 맞으면 던진 손으로 돌아온다 (가고 올 때 한 번씩 맞힌다)
  function yoyo(r, b, g, a, now) {
    const p = b.by; if (!p.alive || !r.players.has(p.id) || now > b.end) return unshot(r, b);
    const s = g.proj.speed, dt = TICK / 1000;
    if (b.back) { const hand = [p.x, p.y + World.gunAt(p), p.z], v = hand.map((q, i) => q - a[i]), d = Math.hypot(...v) || 1e-6; if (d < s * 1.2 * dt + .6) return unshot(r, b); [b.vx, b.vy, b.vz] = v.map(q => q / d * s * 1.2); all(r, { t: 'bend', id: b.id, o: a.map(n), v: [b.vx, b.vy, b.vz].map(n) }); }
    World.fly(b, dt); const v = [b.x - a[0], b.y - a[1], b.z - a[2]], l = Math.hypot(...v) || 1e-6, d = v.map(q => q / l); b.went = (b.went || 0) + l; b.hit = b.hit || new Set();
    if (g.wisp && !b.back) { const h = World.ray(r.space, a, d, l); if (h.n || b.went >= g.yoyo) { if (h.n) [b.x, b.y, b.z] = a.map((q, i) => q + d[i] * Math.max(0, h.t - .05)); const i = r.shots.indexOf(b); if (i >= 0) r.shots.splice(i, 1); all(r, { t: 'end', id: b.id, w: 'wisp', x: n(b.x), y: n(b.y), z: n(b.z), c: 0 }); if (p.w === b.w) { p.w = ''; p.ammo = 0; p.pair = null; inv(p); } return; } }
    if (!b.back) { const h = World.ray(r.space, a, d, l); if (h.n) { b.back = true; [b.x, b.y, b.z] = a.map((q, i) => q + d[i] * Math.max(0, h.t - .05)); if (h.id && r.phase === 'fight') hitBlock(r, h.id, g.dmg, b.w, [b.x, b.y, b.z]); } }
    for (const o of foes(r, p)) if (o !== p && !b.hit.has(o.id)) { const q = World.rayBody(a, d, o); if (q && q.t <= l) { b.hit.add(o.id); b.back = true; const src = { x: a[0] - b.vx, z: a[2] - b.vz }; if (!guarded(r, o, src, g.dmg)) { knock(r, o, Math.atan2(b.vx, b.vz), 3); hurt(r, o, g.dmg * (q.head ? R.head : 1), p, b.w, q.head); } if (r.phase !== 'fight') return; } }
    if (b.went >= g.yoyo) b.back = true; if (b.back && !b.turned) { b.turned = true; if (!g.wisp) b.hit.clear(); }
  }
  // 마검의 검기: 곧게 날아가며 닿는 모두를 한 번씩 베고 지나간다. 건설물에 닿으면 흩어진다
  function wave(r, b, g, a, now) {
    if (now > b.end) return unshot(r, b);
    World.fly(b, TICK / 1000); const v = [b.x - a[0], b.y - a[1], b.z - a[2]], l = Math.hypot(...v) || 1e-6, d = v.map(q => q / l), h = World.ray(r.space, a, d, l); b.hit = b.hit || new Set();
    const L = h.n ? h.t : l, half = g.wave.w / 2;
    for (const o of foes(r, b.by)) if (o !== b.by && !b.hit.has(o.id)) for (const hy of [.45, 1.25]) {
      const c = [o.x, o.y + hy * (o.big || 1), o.z], s = Math.max(0, Math.min(L, (c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1] + (c[2] - a[2]) * d[2])), p = a.map((q, k) => q + d[k] * s);
      if (Math.hypot(p[0] - c[0], p[2] - c[2]) > half + .25 || Math.abs(p[1] - c[1]) > .75) continue;
      b.hit.add(o.id); if (!guarded(r, o, { x: a[0] - b.vx, z: a[2] - b.vz }, g.dmg)) { knock(r, o, Math.atan2(b.vx, b.vz), 4); hurt(r, o, g.dmg, b.by, b.w); } if (r.phase !== 'fight') return; break;
    }
    if (h.n) { const at = a.map((q, k) => q + d[k] * Math.max(0, h.t - .05)); const i = r.shots.indexOf(b); if (i >= 0) r.shots.splice(i, 1); all(r, { t: 'end', id: b.id, w: b.w, x: n(at[0]), y: n(at[1]), z: n(at[2]), c: 1 }); if (h.id && r.phase === 'fight') hitBlock(r, h.id, g.wall, b.w, at); }
  }
  // 토네이도: 바닥을 타고 천천히 나아가며 닿는 사람을 하늘로 띄운다
  function twister(r, b, g, a, now) {
    const T = g.twister, dt = TICK / 1000; if (now > b.end) return unshot(r, b);
    World.fly(b, dt); const l = Math.hypot(b.x - a[0], b.z - a[2]) || 1e-6, h = World.ray(r.space, [a[0], a[1] + .6, a[2]], [(b.x - a[0]) / l, 0, (b.z - a[2]) / l], l + .3);
    if (h.n) return unshot(r, b);
    const f = World.floorAt(r.space, b.x, b.z, b.y + .6); if (f > -5 && f > b.y - 1.5) { if (Math.abs(f - b.y) > .02) { b.y = f; b.vy = 0; all(r, { t: 'bend', id: b.id, o: [b.x, b.y, b.z].map(n), v: [b.vx, 0, b.vz].map(n) }); } } else { b.vy -= 18 * dt; if (b.y < -6) return unshot(r, b); }
    b.hit = b.hit || {};
    for (const o of foes(r, b.by)) if (o !== b.by && Math.hypot(o.x - b.x, o.z - b.z) < T.r && o.y > b.y - 1 && o.y < b.y + 2.6 && (b.hit[o.id] || 0) < now) { b.hit[o.id] = now + 800; if (o.body) o.body.vy = 0; knock(r, o, Math.atan2(b.vx, b.vz), T.push || 3, T.lift, 1.3); hurt(r, o, g.dmg, b.by, b.w); if (r.phase !== 'fight') return; }
  }
  function ballAt(r, p, at, pick) { p.ball = at ? { x: at[0], y: at[1], z: at[2] } : null; all(r, at ? { t: 'ball', id: p.id, x: n(at[0]), y: n(at[1]), z: n(at[2]) } : { t: 'ball', id: p.id, pick: pick ? 1 : 0 }); }
  // 쇠공: 다가가면 줍고, 사슬보다 멀어지면 끌려온다. 철퇴를 놓거나 쓰러지면 사라진다
  function balls(r) {
    for (const p of r.players.values()) { const b = p.ball; if (!b || b.fly) continue; const L = W.flail.flail.len;
      if (r.phase !== 'fight' || !p.alive || p.w !== 'flail') { ballAt(r, p, null); continue; }
      const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < 1.5 && Math.abs(p.y - b.y) < 2.4) { ballAt(r, p, null, true); continue; }
      if (d > L) { const k = (d - L + .05) / d, x = b.x + (p.x - b.x) * k, z = b.z + (p.z - b.z) * k, f = World.floorAt(r.space, x, z, Math.max(b.y, p.y) + 1); ballAt(r, p, [x, f > -5 ? f : p.y, z]); }
    }
  }
  function land(r, b, g, [x, y, z], who, head, id) {
    const now = Date.now(); all(r, { t: 'end', id: b.id, w: b.w, x: n(x), y: n(y), z: n(z), c: b.c });
    if (g.flail) {   // 쇠공: 맞으면 크게 다치고 날아간다. 그 자리에 떨어져 주워야 한다
      const p = b.by; if (who) { if (!guarded(r, who, { x: x - b.vx, z: z - b.vz }, g.dmg)) { knock(r, who, Math.atan2(b.vx, b.vz), g.push, g.lift); hurt(r, who, g.dmg * (head ? R.head : 1), p, b.w, head); } } else if (id) hitBlock(r, id, g.wall, b.w, [x, y, z]);
      const f = World.floorAt(r.space, x, z, y + .5); if (r.players.has(p.id)) ballAt(r, p, f > -5 ? [x, f, z] : [p.x, p.y, p.z]); return;
    }
    if (g.field) { const f = { id: r.uid++, kind: g.field.kind, x, y: g.field.kind === 'hole' ? Math.max(y, 1.3) : Math.max(World.floorAt(r.space, x, z, y + .3), -2), z, r: g.field.r, until: now + g.field.ms, next: now, by: b.by, w: b.w }; r.fields.push(f); all(r, fcard(f, now)); return; }
    if (b.w === 'flash') {
      for (const o of alive(r)) {
        const v = [x - o.x, y - o.y - World.eye(o), z - o.z], d = Math.hypot(...v) || .1; if (d > 20 || World.ray(r.space, [o.x, o.y + World.eye(o), o.z], v.map(q => q / d), d - .1).n) continue;
        const look = World.dir(o.yaw, o.pitch || 0), face = (look[0] * v[0] + look[1] * v[1] + look[2] * v[2]) / d > .2, ms = 3200 * (1 - d / 28) * (face ? 1 : .3); if (o.ai) o.ai.blind = now + ms; send(o, { t: 'blind', ms });
      }
      return;
    }
    if (g.boom) return explode(r, b.by, b.w, g, [x, y, z], b.c);
    if (g.trip) { for (const o of alive(r)) if (o !== b.by && Math.hypot(o.x - x, o.y + .9 - y, o.z - z) < g.trip.r) { o.trip = now + g.trip.ms; send(o, { t: 'trip', ms: g.trip.ms }); } return; }
    if (g.yank && who) {   // 올가미: 끌어당기고, 무기를 빼앗는다
      const p = b.by; knock(r, who, Math.atan2(p.x - who.x, p.z - who.z), 7, 2.5); hurt(r, who, g.dmg, p, b.w); if (r.phase !== 'fight' || who.pet || !who.w || !p.alive || !r.players.has(p.id)) return;
      const w = who.w, a = who.ammo; who.w = ''; who.ammo = 0; who.pair = null; who.slot = 2; inv(who);
      if (!p.w || p.w === b.w) { if (p.w && p.ammo > 0) drop(r, p.w, p.x, p.y + 1, p.z, p.ammo); p.w = w; p.ammo = a; p.pair = null; p.slot = 1; p.suit = pick(DECK); inv(p); } else drop(r, w, p.x, p.y + 1, p.z, a);
      all(r, { t: 'yank', id: who.id, by: p.id, w }); return;
    }
    if (who) {
      const dmg = g.dmg * (g.charge ? .2 + .8 * b.c : 1) * (head ? R.head : 1), src = { x: x - b.vx, z: z - b.vz };
      if (!guarded(r, who, src, dmg)) { if (g.knock) knock(r, who, Math.atan2(b.vx, b.vz), g.knock, g.knock * .45); if (g.freeze) freeze(r, who, g.freeze); hurt(r, who, dmg, b.by, b.w, head); }
    } else if (id) { const l = Math.hypot(b.vx, b.vy, b.vz) || 1; hitBlock(r, id, g.dmg, b.w, [x + b.vx / l * .17, y + b.vy / l * .17, z + b.vz / l * .17]); }
    if (g.back && r.phase === 'fight') drop(r, b.w, x, y, z, 1);
  }
  function explode(r, by, w, g, [x, y, z], c = 1) {
    const B = g.boom, radius = B.radius * (.5 + .5 * c), power = g.dmg * (.08 + .92 * c * c), hits = [];
    for (const o of foes(r, by)) {
      const v = [o.x - x, o.y + .9 - y, o.z - z], d = Math.hypot(...v) || .01; if (d > radius + .4) continue;
      const cover = World.ray(r.space, [x, y, z], v.map(q => q / d), d).n ? .4 : 1;   // 벽 뒤에 숨으면 덜 아프다
      hits.push({ o, yaw: Math.atan2(v[0], v[2]), dmg: power * (1 - .8 * Math.max(0, Math.min(1, (d - 1) / Math.max(.5, radius - 1)))) * cover });
    }
    const s = B.smash * c, light = m => m === 'ice' || m === 'snow' || m === 'grass', cakeBite = Math.max(.55, s * .6, radius * .25);
    for (const o of [...r.space.objs.values()]) if (World.PIECES[o.k].cake && o.boxes.some(q => Math.hypot(Math.max(q[0] - x, 0, x - q[3]), Math.max(q[1] - y, 0, y - q[4]), Math.max(q[2] - z, 0, z - q[5])) < cakeBite)) carve(r, o, World.cakeBall(o, [x, y, z], cakeBite));
    const gone = [...r.space.objs.values()].filter(o => { if (World.PIECES[o.k].cake) return false; const reach = light(World.PIECES[o.k].mat) ? Math.max(s, radius * .75) : s; const hit = reach > .5 && o.boxes.some(q => Math.hypot(Math.max(q[0] - x, 0, x - q[3]), Math.max(q[1] - y, 0, y - q[4]), Math.max(q[2] - z, 0, z - q[5])) < reach); if (hit && World.PIECES[o.k].crack) { if (r.phase === 'fight') breakIce(r, o); return false; } return hit; });   // 얼음·눈·풀은 폭발에 약하다
    for (const o of gone) { r.space.remove(o.id); const q = r.players.get(o.by); if (q) q.built = Math.max(0, q.built - 1); }
    if (gone.length) { all(r, { t: 'bxs', ids: gone.map(o => o.id) }); resettle(r); }
    for (const h of hits.sort((p, q) => (p.o === by) - (q.o === by))) {      // 쏜 사람은 마지막에
      const block = h.o !== by && guarded(r, h.o, { x, z }, h.dmg); knock(r, h.o, h.yaw, B.push * (block ? .5 : 1) * (.4 + .6 * c), B.push * .55 * c); if (!block) hurt(r, h.o, h.o === by ? h.dmg * .6 : h.dmg, by, w);
    }
  }
  const fcard = (f, now) => ({ t: 'field', id: f.id, kind: f.kind, x: n(f.x), y: n(f.y), z: n(f.z), r: f.r, ms: f.until - now });
  const gcard = g => ({ t: 'gate', id: g.id, a: g.a, b: g.b });

  // ---------- 공격 한 번 ----------
  function fire(r, p, m) {
    if (Date.now() < (p.tipped || 0)) return;
    const now = Date.now(); if (!p.alive || p.heldBy || p.holding || now < p.ice || r.phase === 'ready' || r.phase === 'end') return;
    if (![m.yaw, m.pt].every(Number.isFinite)) return;
    const w = r.phase === 'fight' ? held(p) : 'fist', alt = !!(m.alt && W[w].alt), su = p.suit || 0, g = alt ? W[w].alt : w === 'card' ? { ...W.card, ...W.card.suits[su] } : W[w], key = w + (alt ? '+' : '');
    if ((p.nx[key] || 0) - now > 100) return; p.nx[key] = Math.max(p.nx[key] || 0, now) + g.gap * .97;   // 조금 몰려 와도 평균 속도만 지키면 된다
    const c = g.charge ? Math.max(0, Math.min(1, +m.c || 0)) : 1; p.shotAt = now;   // 공격하면 수풀 속에서도 잠깐 드러난다
    if (g.melee) {
      all(r, { t: 'punch', id: p.id, w }, p); const yaw = m.yaw, pt = m.pt, hit = g.dmg * (g.sharpen && W[w].ammo ? 1 + g.sharpen * Math.max(0, Math.min(1, 1 - p.ammo / W[w].ammo)) : 1);   // 캔디케인은 닳을수록 세다
      setTimeout(() => {
        if (p.room !== r || p.heldBy || !p.alive) return;
        const keep = p.yaw; p.yaw = yaw; let list = around(r, p, g.melee, g.sweep ? 0 : g.narrow || .35, null, 1.6); p.yaw = keep; if (!g.sweep && !g.narrow) list = list.slice(0, 1);
        for (const o of list) { const block = guarded(r, o, p, hit); if (g.push) knock(r, o, yaw, g.push * (block ? .4 : 1), g.lift || (g.push > 10 ? 3.5 : 0)); if (!block) {
            const was = o.hp; hurt(r, o, hit, p, w); if (g.flip && o.alive && !o.pet) { o.tipped = Date.now() + g.flip; all(r, { t: 'tip', id: o.id, ms: g.flip }); }   /* 뒤집개: 홀라당 뒤집혀 넘어진다 */
            if (g.steal && !o.pet && p.alive && p.hp < hpTop(p)) { mend(r, p, (was - Math.max(0, o.hp)) * g.steal, w); }
          } }
        if (g.crush && r.phase === 'fight') {   // 거대 해머: 내리친 자리 둘레의 건설물을 모두
          const e = [p.x, p.y + World.eye(p), p.z], d = World.dir(yaw, pt), h = World.ray(r.space, e, d, g.melee + .4, 'see'), at = e.map((q, k) => q + d[k] * Math.min(h.t, g.melee));
          for (const o of [...r.space.objs.values()]) if (o.boxes.some(q => Math.hypot(Math.max(q[0] - at[0], 0, at[0] - q[3]), Math.max(q[1] - at[1], 0, at[1] - q[4]), Math.max(q[2] - at[2], 0, at[2] - q[5])) < g.crush)) hitBlock(r, o.id, g.wall, key, at, 1.3);
          all(r, { t: 'end', id: 0, w: 'mallet', x: n(at[0]), y: n(at[1]), z: n(at[2]), c: 1 });
        } else if (!list.length && r.phase === 'fight') { const h = World.ray(r.space, [p.x, p.y + World.eye(p), p.z], World.dir(yaw, pt), g.melee + .4, 'see'); if (h.id) { const e = [p.x, p.y + World.eye(p), p.z], d = World.dir(yaw, pt); hitBlock(r, h.id, g.wall, key, e.map((q, k) => q + d[k] * (h.t + .12))); } }
      }, Math.min(PUNCH.delay, g.gap / 2));
      if (g.fuel) spend(r, p);
      return;
    }
    const me = from(r, p, m), eye = [me.x, me.y + World.eye(me), me.z], gun = [me.x, me.y + World.gunAt(me), me.z];
    if (g.yoyo && r.shots.some(b => b.by === p && b.w === w)) return;   // 요요는 돌아와야 다시 던진다
    if (g.flail) { if (p.ball) return; p.ball = { fly: 1 }; }   // 쇠공은 던지면 주워 와야 다시 던진다
    if (g.santa) {   // 내가 보는 방향으로 썰매가 조준한 곳 위를 지나가며 줄줄이 폭격
      const S = g.santa, look = World.dir(m.yaw, m.pt), h = World.ray(r.space, eye, look, 70), at = eye.map((q, k) => q + look[k] * (h.n ? h.t : 30)), l = Math.hypot(look[0], look[2]) || 1, dx = look[0] / l, dz = look[2] / l, L = 34, H = 17;
      all(r, { t: 'santa', id: p.id, ms: S.fly, a: [n(at[0] - dx * L), n(at[2] - dz * L)], b: [n(at[0] + dx * L), n(at[2] + dz * L)], h: H }); spend(r, p);
      for (let k = 0; k < S.bombs; k++) {
        const s = -S.len / 2 + S.len * k / (S.bombs - 1), u = .5 + s / (2 * L), j = (Math.random() - .5) * 3, x = at[0] + dx * s - dz * j, z = at[2] + dz * s + dx * j;
        setTimeout(() => {
          if (r.phase !== 'fight') return; const f = World.floorAt(r.space, x, z, H), ms = Math.round((H - Math.max(f, -3)) / S.fall * 1000);
          all(r, { t: 'gdrop', x: n(x), z: n(z), y0: H, y1: n(Math.max(f, -3)), ms });
          setTimeout(() => { if (r.phase !== 'fight' || f < -5) return; all(r, { t: 'end', id: 0, w: 'santa', x: n(x), y: n(f + .4), z: n(z), c: 1 }); explode(r, r.players.has(p.id) ? p : null, 'santa', g, [x, f + .4, z], 1); }, ms);
        }, Math.round(u * S.fly));
      }
      return;
    }
    if (g.meteor) {   // 조준한 곳(없으면 앞쪽 멀리) 바닥으로 운석이 떨어진다
      const look = World.dir(m.yaw, m.pt), h = World.ray(r.space, eye, look, 70), at = eye.map((q, k) => q + look[k] * (h.n ? h.t : 40));
      if (!h.n) { const f = World.floorAt(r.space, at[0], at[2], at[1] + .5); at[1] = f > -5 ? f : 0; }
      all(r, { t: 'meteor', id: p.id, x: n(at[0]), y: n(at[1]), z: n(at[2]), ms: g.meteor }); spend(r, p);
      setTimeout(() => { if (r.phase !== 'fight') return; all(r, { t: 'end', id: 0, w: 'meteor', x: n(at[0]), y: n(at[1] + .6), z: n(at[2]), c: 1 }); explode(r, r.players.has(p.id) ? p : null, 'meteor', g, [at[0], at[1] + .6, at[2]], 1); }, g.meteor);
      return;
    }
    if (g.mine) {   // 발 앞 바닥에 놓는다 (막혀 있거나 허공이면 발밑)
      const s = Math.sin(m.yaw), c2 = Math.cos(m.yaw); let x = me.x + s * 1.1, z = me.z + c2 * 1.1, y = World.floorAt(r.space, x, z, me.y + 1);
      if (y < me.y - 2 || World.ray(r.space, [me.x, me.y + .4, me.z], [s, 0, c2], 1.1).n) { x = me.x; z = me.z; y = World.floorAt(r.space, x, z, me.y + .5); }
      const q = { id: r.uid++, x, y, z, by: p, arm: now + g.mine.arm }; r.mines.push(q); all(r, { t: 'mine', id: q.id, x: n(x), y: n(y), z: n(z) }); spend(r, p); return;
    }
    if (g.wind) {   // 바라보는 쪽으로 바람: 닿는 사람을 계속 민다
      const look = World.dir(m.yaw, m.pt); all(r, { t: 'gust', id: p.id, yaw: m.yaw, pt: m.pt, w: p.w }, p);
      for (const o of foes(r, p)) if (o !== p) {
        const v = [o.x - gun[0], o.y + .9 - gun[1], o.z - gun[2]], d = Math.hypot(...v); if (d > g.wind.range || (d > .6 && (v[0] * look[0] + v[1] * look[1] + v[2] * look[2]) / d < .82) || World.ray(r.space, gun, v.map(q => q / d), d).n) continue;
        const k = g.wind.push * (1 - .3 * d / g.wind.range), l = Math.hypot(look[0], look[2]) || 1; let x = look[0] / l * k, z = look[2] / l * k;
        if (g.wind.pull) { const hd = Math.hypot(v[0], v[2]); if (hd < 1.1) continue; const q = k * Math.min(1, (hd - 1.1) / 1.6) / hd; x = -v[0] * q; z = -v[2] * q; }   // 청소기: 내 쪽으로 끌어온다 (가까이 오면 멈춘다)
        if (o.body) { o.body.kx = x; o.body.kz = z; o.body.gust = .3; } else send(o, { t: 'blow', x: n(x), z: n(z) });
      }
      if (g.wind.pull) for (const b of [...r.shots]) { if (b.by === p || W[b.w].flail) continue; const v = [b.x - gun[0], b.y - gun[1], b.z - gun[2]], d = Math.hypot(...v); if (d > g.wind.range || (d > .8 && (v[0] * look[0] + v[1] * look[1] + v[2] * look[2]) / d < .82)) continue; unshot(r, b); }   // 청소기: 날아오는 투사체도 빨아들여 없앤다
      spend(r, p); return;
    }
    if (g.proj) {
      const { o, v } = World.launch(r.space, me, m.yaw, m.pt, g, c), id = r.uid++;
      if (g.twister) { const f = World.floorAt(r.space, o[0], o[2], me.y + .6); o[1] = f > -5 ? f : me.y; const l = Math.hypot(v[0], v[2]) || 1; v[0] = v[0] / l * g.proj.speed; v[2] = v[2] / l * g.proj.speed; v[1] = 0; }
      r.shots.push({ id, by: p, w, c, x: o[0], y: o[1], z: o[2], vx: v[0], vy: v[1], vz: v[2], grav: g.proj.grav, end: now + (g.twister ? g.twister.ms : g.wave ? g.wave.len / g.proj.speed * 1000 : g.open || 6000) });
      all(r, { t: 'toss', id, by: p.id, w, o: o.map(n), v: v.map(n), c }); spend(r, p); return;
    }
    if (g.summon) {
      const s = g.summon, q = { x: me.x + Math.sin(m.yaw) * 1.1, y: me.y + .05, z: me.z + Math.cos(m.yaw) * 1.1 }; if (World.stuck(r.space, q)) Object.assign(q, { x: me.x, z: me.z });
      const mine = r.pets.filter(o => o.by === p); if (mine.length >= s.max) r.pets.splice(r.pets.indexOf(mine[0]), 1);
      r.pets.push({ id: r.uid++, pet: true, alive: true, by: p, ...q, yaw: m.yaw, h: .95, hp: s.hp, until: now + s.ms, bite: now + 500, hist: [], body: World.makeBody(q.x, q.y, q.z) });
      all(r, { t: 'call', id: p.id, x: n(q.x), y: n(q.y), z: n(q.z) }); spend(r, p); return;
    }
    if (g.snap) {   // 동전: 앞면이면 가장 가까운 사람, 뒷면이면 나
      spend(r, p); const up = Math.random() < .5, t = alive(r).filter(o => o !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) - Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z))[0], v = up ? t : p;
      all(r, { t: 'coin', id: p.id, up: up ? 1 : 0, to: v ? v.id : 0 });
      setTimeout(() => { if (r.phase === 'fight' && v && v.alive && r.players.has(v.id)) hurt(r, v, 1e6, p, 'gauntlet'); }, COIN_MS); return;
    }
    const look = World.dir(m.yaw, m.pt);
    if (w === 'portal') {
      const h = World.ray(r.space, eye, look, 60); if (!h.n) return inv(p);   // 허공엔 못 연다
      const at = eye.map((q, k) => q + look[k] * h.t + h.n[k] * .04); if (!h.n[1]) at[1] = Math.max(at[1], World.floorAt(r.space, at[0] + h.n[0] * .3, at[2] + h.n[2] * .3, at[1]) + .95);
      const s = { p: at.map(n), n: h.n }; let q = p.pair; if (q && !q.b) q.b = s; else { q = p.pair = { id: r.uid++, a: s, b: null }; r.gates.push(q); }
      all(r, gcard(q)); spend(r, p); return;
    }
    if (g.cone) {
      all(r, { t: 'flame', id: p.id, yaw: m.yaw, pt: m.pt }, p); const h = World.ray(r.space, gun, look, g.cone, 'see');   // 불은 풀·나뭇잎에도 붙는다
      for (const o of foes(r, p)) if (o !== p) {
        const v = [o.x - gun[0], o.y + .9 - gun[1], o.z - gun[2]], d = Math.hypot(...v); if (d > g.cone || (d > .8 && (v[0] * look[0] + v[1] * look[1] + v[2] * look[2]) / d < .9) || World.ray(r.space, gun, v.map(q => q / d), d).n) continue;
        if (!guarded(r, o, p, g.dmg)) { ignite(o, p, g.burn, w); hurt(r, o, g.dmg, p, w); }
      }
      if (h.id) hitBlock(r, h.id, 5, w, gun.map((q, k) => q + look[k] * (h.t + .12))); spend(r, p); return;
    }
    // 쏜 사람 화면에 보이던 시점의 위치로 되돌려 판정한다
    const at = Number.isFinite(m.v) ? Math.max(now - 400, Math.min(now, m.v)) : now;
    const targets = foes(r, p).filter(o => o !== p).map(o => ({ o, p: past(o, at) })), ends = [], got = new Map(), broke = new Map();
    const near = (o, d, t) => { let who = null, head = false; for (const q of targets) { const b = World.rayBody(o, d, q.p); if (b && b.t < t) { t = b.t; who = q.o; head = b.head; } } return { t, who, head }; };
    const cast = (o, d) => { const h = World.ray(r.space, o, d, 90); return { h, ...near(o, d, h.t) }; };
    const toward = look => { const far = cast(eye, look).t + .02, to = look.map((v, k) => eye[k] + v * far - gun[k]), l = Math.hypot(...to); return to.map(v => v / l); };   // 조준점이 가리키는 곳으로, 눈이 아니라 몸에서
    if (g.bounce) {
      let hit = null; const b = World.bounce(r.space, gun, toward(look), g.bounce, (o, d, t) => { const q = near(o, d, t); if (q.who) { hit = { ...q, src: { x: o[0], z: o[2] } }; return q.t; } return 0; });
      all(r, { t: 'beam', id: p.id, e: b.pts.map(q => q.map(n)) }, p); if (hit) { const dmg = g.dmg * (hit.head ? R.head : 1); if (!guarded(r, hit.who, hit.src, dmg)) hurt(r, hit.who, dmg, p, w, hit.head); } else if (b.id) { const e = b.pts[b.pts.length - 1], a = b.pts[b.pts.length - 2], l = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]) || 1; hitBlock(r, b.id, g.dmg, w, e.map((q, k) => q + (q - a[k]) / l * .12)); }
      spend(r, p); return;
    }
    if (g.boom) {                               // 쏘는 순간 닿은 자리에서 터진다
      const d = toward(look), { h, t, who } = cast(gun, d), e = gun.map((q, k) => q + d[k] * Math.max(0, t - .05));
      all(r, { t: 'shot', id: p.id, w, c, s: su, e: [e.map(n)] }); spend(r, p);
      if (who || h.n) { all(r, { t: 'end', id: 0, w: w === 'card' ? 'bomb' : w, x: n(e[0]), y: n(e[1]), z: n(e[2]), c: w === 'card' ? .4 : c }); explode(r, p, w, g, e, c); }
      return;
    }
    const pull = g.charge ? .2 + .8 * c : 1;    // 덜 당기면 약하다
    for (let i = 0; i < (g.pellets || 1); i++) {
      const a = Math.random() * 7, s = Math.sqrt(Math.random()) * g.spread, d = toward(World.dir(m.yaw + Math.cos(a) * s / Math.max(.3, Math.cos(m.pt)), m.pt + Math.sin(a) * s)), { h, t, who, head } = cast(gun, d);
      ends.push(d.map((v, k) => Math.round((gun[k] + v * t) * 100) / 100));
      if (who) { const e = got.get(who) || { d: 0, head: false }; e.d += World.power(g, t) * pull * (head ? R.head : 1); e.head = e.head || head; got.set(who, e); }
      else if (h.id) { const q = broke.get(h.id) || { d: 0, at: [] }, dm = World.power(g, t) * pull; q.d += dm; q.at.push([gun.map((v, k) => v + d[k] * (t + .12)), dm]); broke.set(h.id, q); }
    }
    all(r, { t: 'shot', id: p.id, w, c, s: su, e: ends }); spend(r, p);
    if (g.freeze) all(r, { t: 'end', id: 0, w: 'ice', x: ends[0][0], y: ends[0][1], z: ends[0][2], c });
    for (const [id, q] of broke) { const o = r.space.objs.get(id); if (o && World.PIECES[o.k].cake) for (const [at, dm] of q.at) hitBlock(r, id, dm, w, at); else hitBlock(r, id, q.d, w); }
    for (const [o, e] of got) if (!guarded(r, o, p, e.d)) { if (g.knock) knock(r, o, m.yaw, g.knock, 2.5); if (g.freeze) freeze(r, o, g.freeze); hurt(r, o, e.d, p, w, e.head); if (g.sleep) doze(r, o, g.sleep); if (g.paint && !o.pet) { send(o, { t: 'paint', ms: g.paint }); if (o.ai) o.ai.blind = Math.max(o.ai.blind || 0, now + 900); } if (g.mend && !o.pet) mend(r, p, g.mend, w); }
  }
  function past(o, at) {
    const h = o.hist; if (!h.length || at >= h[h.length - 1][0]) return o;
    for (let i = h.length - 1; i > 0; i--) if (h[i - 1][0] <= at) { const a = h[i - 1], b = h[i], k = (at - a[0]) / (b[0] - a[0] || 1); return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, z: a[3] + (b[3] - a[3]) * k, h: b[4], big: o.big }; }
    return { x: h[0][1], y: h[0][2], z: h[0][3], h: h[0][4], big: o.big };
  }

  // ---------- 봇 (인원이 모자랄 때만) ----------
  // 연기가 둘 사이를 가리는가
  const hazy = (f, p, o) => { const d = [o.x - p.x, o.z - p.z], t = Math.max(0, Math.min(1, ((f.x - p.x) * d[0] + (f.z - p.z) * d[1]) / (d[0] * d[0] + d[1] * d[1] || 1))); return Math.hypot(p.x + d[0] * t - f.x, p.z + d[1] * t - f.z) < f.r * .8; };
  function think(r, p, now) {
    const b = p.body, a = p.ai; if (!p.alive || r.phase === 'ready' || r.phase === 'end') return;
    if (now < p.ice) { b.vx = b.vz = 0; return; }
    if (now < (p.tipped || 0)) { for (let i = 0; i < 2; i++) World.step(r.space, b, { f: 0, s: 0, yaw: p.yaw }, TICK / 2000); return; }   /* 뒤집혀 넘어진 동안은 못 움직인다 */
    if (r.tut) { const h = humans(r)[0]; b.vx = b.vz = 0; if (h) p.yaw = Math.atan2(h.x - p.x, h.z - p.z); return; }   // 튜토리얼 허수아비: 가만히 서서 바라보기만
    if (p.heldBy) { Object.assign(b, { x: p.x, y: p.y, z: p.z, vy: 0, climb: null }); return; }
    if (now > a.t || Math.hypot(a.x - p.x, a.z - p.z) < .8) { const L = Math.min(World.edge(r.space) - 3, Math.max(1, r.zone - 2)); a.t = now + 3500; for (let k = 0; k < 8; k++) { [a.x, a.z] = World.randomIn(r.space, L); if (World.floorAt(r.space, a.x, a.z, 20) > -1) break; } }
    let tx = a.x, tz = a.z, foe = null, run = false; const g0 = W[held(p)], range = g0.cone || (g0.melee ? 0 : g0.hand ? 12 : 24);
    if (r.phase === 'build') {
      if (now > (a.b || 0)) { a.b = now + 1800 + Math.random() * 1500; const k = pick(World.kinds(r.space)), d = 2.5; build(r, p, { k, r: Math.random() * 4 | 0, x: p.x + Math.sin(p.yaw) * d, y: World.floorAt(r.space, p.x + Math.sin(p.yaw) * d, p.z + Math.cos(p.yaw) * d, 3), z: p.z + Math.cos(p.yaw) * d }); }
    } else if (r.phase === 'fight') {
      const gun = [p.x, p.y + World.gunAt(p), p.z]; let bd = range || 9;
      for (const o of alive(r)) if (o !== p) {
        const v = [o.x - p.x, o.y - p.y - (World.isLow(o) ? 1.05 : .5), o.z - p.z], d = Math.hypot(...v);
        const u = [v[0], v[1] + World.EYE - World.gunAt(p), v[2]], l = Math.hypot(...u);
        if (d < bd && !World.ray(r.space, gun, u.map(q => q / l), l - .3, 'see').n && !(World.bushHides(r.space, p, o) && !(now < (o.shotAt || 0) + 900)) && now > (a.blind || 0) && !r.fields.some(f => f.kind === 'smoke' && hazy(f, p, o))) { bd = d; foe = { o, v, d }; }
      }
      const it = [...r.items.values()].filter(i => i.y <= i.to && Math.max(Math.abs(i.x), Math.abs(i.z)) < r.zone && wants(i, p) && (!p.w || Math.hypot(i.x - p.x, i.z - p.z) < 8)).sort((i, j) => Math.hypot(i.x - p.x, i.z - p.z) - Math.hypot(j.x - p.x, j.z - p.z))[0];
      if (it) { tx = it.x; tz = it.z; run = true; } else if (foe && (g0.melee || g0.cone)) { tx = foe.o.x; tz = foe.o.z; run = true; }
    }
    const go = Math.atan2(tx - p.x, tz - p.z), face = foe ? Math.atan2(foe.v[0], foe.v[2]) : go;
    const diff = Math.atan2(Math.sin(face - p.yaw), Math.cos(face - p.yaw)); p.yaw += Math.max(-.25, Math.min(.25, diff));
    const g1 = W[held(p)], rel = go - p.yaw, ox = b.x, oz = b.z, oy = b.y, climbing = !!b.climb, hop = (a.still || 0) > 4;
    const pit = b.ground && r.space.lakes.length && World.floorAt(r.space, b.x + Math.sin(go) * .9, b.z + Math.cos(go) * .9, b.y + .3) < -1;   // 앞이 초코 호수면 멈추고 다른 데로
    if (pit) { a.t = 0; b.vx = b.vz = 0; return; }
    for (const f of r.fields) if (f.kind === 'hole') World.pull(b, f, TICK / 1000);
    const flip = now < (p.trip || 0) ? -1 : 1;
    for (let i = 0; i < 2; i++) World.step(r.space, b, { f: climbing ? 1 : Math.cos(rel) * flip, s: climbing ? 0 : -Math.sin(rel) * flip, yaw: climbing ? Math.atan2(...b.climb || [0, 1]) : p.yaw, jump: hop && i === 0 && !climbing, run, mul: (g1.move || 1) * (p.buff && p.buff.k === 'fast' ? FAST : 1) * (r.party ? PARTY.speed : 1), grip: g1.climb }, TICK / 2000);
    a.still = Math.hypot(b.x - ox, b.y - oy, b.z - oz) < .03 ? (a.still || 0) + 1 : 0; if (a.still > 14) { a.t = 0; a.still = 0; }
    p.x = b.x; p.y = b.y; p.z = b.z; p.f = (b.ground ? 2 : 0) | (b.climb ? 4 : 0);
    if (r.phase === 'fight') for (const [o, c] of World.touchCake(r.space, b)) carve(r, o, c);
    if (foe && a.foe !== foe.o) { a.foe = foe.o; a.f = now + 700; } if (!foe) a.foe = null;   // 발견하고 잠깐 뒤에 쏜다
    if (foe && Math.abs(diff) < .3 && now > (a.f || 0)) {
      const g = W[held(p)]; if (g.melee ? foe.d > g.melee : foe.d > range + 1 || (g.boom || g.open) && foe.d < (g.open ? 8 : 4)) return;
      a.f = now + g.gap * (g.auto ? 1.6 : 2.5) + Math.random() * 250; const e = () => (Math.random() - .5) * .22;
      const P = g.proj, far = P ? foe.d * P.grav / P.speed / P.speed / 2 - (P.lift || 0) / P.speed : 0;
      p.pitch = -Math.asin(foe.v[1] / foe.d); fire(r, p, { yaw: face + e(), pt: p.pitch - far + e() * .7, c: Math.random() * .6 + .4 });
    }
  }

  wss.on('connection', ws => {
    const p = { ws, room: null }; let count = 0, since = Date.now();
    ws.on('message', raw => {
      const now = Date.now(); if (now - since > 1000) { since = now; count = 0; } if (++count > 150) return;
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join') return join(p, m);
      if (m.t === 'wear') { const r = p.room; if (r && r.phase === 'lobby') { p.wear = World.wearOf(m.wear); all(r, { t: 'wear', id: p.id, wear: p.wear }, p); } return; }
      if (m.t === 'list') { if (p.room) return; const l = [...rooms.values()].filter(r => r.set.pub && !r.tut && humans(r).length).slice(0, 60).map(r => ({ code: r.code, host: humans(r)[0].name, map: r.map, n: humans(r).length, max: r.set.max, phase: r.phase })); return send(p, { t: 'list', rooms: l }); }   // 방 찾기: 공개 방 목록
      const r = p.room; if (!r) return;
      if (m.t === 'p') {
        if (m.n !== p.tp || ![m.x, m.y, m.z, m.yaw, m.pt].every(Number.isFinite)) return;
        p.yaw = m.yaw; p.pitch = Math.max(-1.6, Math.min(1.6, m.pt)); p.f = m.f & 31; p.h = p.f & 8 ? World.LOW : World.H; p.slot = m.w === 1 ? 1 : 2;
        if (!(p.f & 1)) p.mustLetGo = false;
        if (!p.heldBy && p.alive && r.phase !== 'ready' && now > p.ice) { const L = World.ROOM + 40, c = (v, a, b) => Math.max(a, Math.min(b, v)); p.x = c(m.x, -L, L); p.y = c(m.y, -40, 80); p.z = c(m.z, -L, L); }
        p.at = now;
      } else if (m.t === 'ping') send(p, { t: 'pong', c: m.c });
      else if (m.t === 'chat') { const s = typeof m.s === 'string' ? m.s.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) : ''; if (s && !p.bot && now - (p.chatAt || 0) > 600) { p.chatAt = now; all(r, { t: 'chat', id: p.id, s }); } }   // 채팅
      else if (!p.alive) return;
      else if (m.t === 'f') fire(r, p, m);
      else if (m.t === 'b') build(r, p, m);
      else if (m.t === 'cake') { const o = r.space.objs.get(m.id), s = p.big || 1; if (r.phase === 'fight' && !p.heldBy && o && World.PIECES[o.k].cake && Array.isArray(m.c) && m.c.length <= 120) carve(r, o, m.c.filter(i => { if (!Number.isInteger(i) || i < 0 || i >= World.cakeAll(o)) return false; const c = World.cakeAt(o, i); return Math.hypot(c[0] - p.x, c[2] - p.z) < .75 * s + .5 && c[1] > p.y - .3 && c[1] < p.y + 2.2 * s; })); }
      else if (m.t === 'x') { const o = r.space.objs.get(m.id); if (r.phase === 'build' && !p.heldBy && o && now - p.lastFire > 120 && Math.hypot(o.x - p.x, o.z - p.z) < 10) { p.lastFire = now; smash(r, m.id, 1e9, true); } }
      else if (m.t === 'drop') { if (r.phase === 'fight' && p.alive && p.w && !p.heldBy && !p.holding) { const w = p.w, a = p.ammo, yaw = p.yaw || 0; p.w = ''; p.ammo = 0; p.pair = null; p.slot = 2; inv(p); drop(r, w, p.x + Math.sin(yaw) * 1.1, p.y + 1, p.z + Math.cos(yaw) * 1.1, a); const i = [...r.items.values()].pop(); i.no = p.id; i.noUntil = Date.now() + 2000; } }   // Q: 든 무기 버리기 (2초 동안은 저절로 다시 줍지 않는다)
      else if (m.t === 'take') { const i = [...r.items.values()].filter(i => near(i, p, 1.5) && i.w !== 'potion' && i.w !== 'shroom' && i.w !== p.w).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (i && r.phase === 'fight' && !p.heldBy) take(r, i, p); }
      else if (m.t === 'map') { const h = humans(r)[0]; if (h === p && r.phase === 'lobby' && World.MAPS[m.m] && !World.MAPS[m.m].hall && m.m !== r.map) { r.map = m.m; who(r); } }
      else if (m.t === 'set') { const h = humans(r)[0], o = World.ROOMSET.find(q => q.k === m.k); if (h === p && r.phase === 'lobby' && o && o.opts.some(q => q[0] === m.v) && !(m.k === 'max' && m.v < humans(r).length)) { r.set[m.k] = m.v; who(r); } }
      else if (m.t === 'kick') { const h = humans(r)[0], q = r.players.get(m.id); if (h === p && q && q !== p && !q.bot) { send(q, { t: 'no', why: '방장이 방에서 내보냈어요' }); leave(q); } }
      else if (m.t === 'next') { if (r.tut && r.phase === 'build') advance(r, now); }   // 튜토리얼: 건설을 다 배우면 전투로
      else if (m.t === 'start') { const h = humans(r)[0]; if (h === p) start(r); }
    });
    ws.on('close', () => leave(p)); ws.on('error', () => {});
    ws.alive = true; ws.on('pong', () => ws.alive = true);
  });

  // 섬에서 떨어지면 다치고, 떨어진 곳 근처로 돌아온다. 방금 민 사람이 있으면 그 사람 공이다
  function fell(r, p, now) {
    release(p, now); const L = Math.max(1, Math.min(World.edge(r.space) - 2, r.phase === 'fight' ? r.zone - 1 : 99)), [x, z] = World.clampIn(r.space, p.x, p.z, L), by = p.by && now - p.by.t < 6000 && r.players.has(p.by.by.id) ? p.by.by : null;
    p.ice = 0; p.nap = false; if (r.set.fall > 0) hurt(r, p, r.set.fall, by, 'fall'); if (p.alive || r.phase !== 'fight') { const s = World.safeSpot(r.space, x, z, L); put(p, s.x, s.y + .05, s.z, Math.atan2(-s.x, -s.z)); } else p.y = -9;   // 가속패드 함정에 다시 떨어지지 않게
  }
  // 파리지옥: 가까이 온 사람(펫도)에게 고개를 돌리고, 잠깐 뒤 입을 다문다. 그 사이에 빠져나가면 안 물린다
  function bites(r, now) {
    if (r.phase !== 'fight') return; const T = World.TRAP;
    for (const o of r.space.objs.values()) {
      if (!World.PIECES[o.k].trap || now < (o.bite || 0)) continue;
      const near = q => q.alive !== false && Math.hypot(q.x - o.x, q.z - o.z) < T.r && q.y > o.y - .8 && q.y < o.y + 2.2, d = q => Math.hypot(q.x - o.x, q.z - o.z);
      const t = [...alive(r), ...r.pets].filter(near).sort((a, b) => d(a) - d(b))[0]; if (!t) continue;
      const a = Math.atan2(t.x - o.x, t.z - o.z); o.bite = now + T.gap; all(r, { t: 'bite', id: o.id, a: n(a) });
      setTimeout(() => {
        if (r.phase !== 'fight' || !r.space.objs.has(o.id)) return; const by = r.players.get(o.by) || null;
        for (const q of [...alive(r), ...r.pets]) { if (!near(q)) continue; const b = Math.atan2(q.x - o.x, q.z - o.z), off = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); if (off > 1.2 && d(q) > .9) continue;
          knock(r, q, b, T.push, T.up); hurt(r, q, T.dmg, by && by !== q ? by : null, 'trap'); if (r.phase !== 'fight') return; }
      }, T.bite);
    }
  }
  // 불길, 화상, 포탈
  function hazards(r, now) {
    for (const q of [...r.mines]) {
      if (now < q.arm) continue; const t = [...alive(r), ...r.pets].find(o => Math.hypot(o.x - q.x, o.z - q.z) < .7 && o.y > q.y - .4 && o.y < q.y + .9); if (!t) continue;
      r.mines.splice(r.mines.indexOf(q), 1); all(r, { t: 'mineX', id: q.id }); all(r, { t: 'end', id: 0, w: 'mine', x: n(q.x), y: n(q.y + .3), z: n(q.z), c: 1 });
      explode(r, r.players.has(q.by.id) ? q.by : null, 'mine', W.mine, [q.x, q.y + .3, q.z], 1); if (r.phase !== 'fight') return;
    }
    for (const f of [...r.fields]) {
      if (now > f.until) { r.fields.splice(r.fields.indexOf(f), 1); continue; }
      if (f.kind === 'hole' && now >= f.next) {
        f.next = now + 300; for (const o of foes(r)) if (Math.hypot(o.x - f.x, o.y + .9 - f.y, o.z - f.z) < 1.8) hurt(r, o, W[f.w].dmg, f.by, f.w); if (r.phase !== 'fight') return;
        for (const o of [...r.space.objs.values()]) if (o.boxes.some(q => Math.hypot(Math.max(q[0] - f.x, 0, f.x - q[3]), Math.max(q[1] - f.y, 0, f.y - q[4]), Math.max(q[2] - f.z, 0, f.z - q[5])) < 3)) hitBlock(r, o.id, 40, 'hole', [f.x, f.y, f.z], 1.1);
      }
      if (f.kind === 'heal') { if (now >= f.next) { f.next = now + 500; for (const o of alive(r)) if (Math.hypot(o.x - f.x, o.z - f.z) < f.r && o.y > f.y - .6 && o.y < f.y + 2) mend(r, o, 6, 'gift'); } continue; }
      if (f.kind !== 'fire' || now < f.next) continue; f.next = now + 400;
      if (r.phase === 'fight') for (const o of [...r.space.objs.values()]) if (vsOf('molotov', o).k === Infinity && o.boxes.some(q => q[1] < f.y + 1.2 && q[4] > f.y - .6 && Math.hypot(Math.max(q[0] - f.x, 0, f.x - q[3]), Math.max(q[2] - f.z, 0, f.z - q[5])) < f.r)) hitBlock(r, o.id, 1, 'molotov');   // 불길에 닿은 나무·풀·눈·얼음
      for (const o of foes(r)) if (Math.hypot(o.x - f.x, o.z - f.z) < f.r && o.y > f.y - .6 && o.y < f.y + 1.2) { ignite(o, f.by, 700, f.w); hurt(r, o, W[f.w].dmg, f.by, f.w); }
    }
    for (const p of alive(r)) if (p.burn) { if (now > p.burn.until) p.burn = null; else if (now > p.burn.next) { p.burn.next = now + 500; hurt(r, p, 5, p.burn.by, p.burn.w); } }
    const close = (s, p) => { const y = Math.max(p.y, Math.min(p.y + (p.h || World.H), s.p[1])); return Math.hypot(s.p[0] - p.x, s.p[1] - y, s.p[2] - p.z) < .8; };
    for (const p of alive(r)) if (!p.heldBy) {
      let on = null; for (const g of r.gates) if (g.b) { if (close(g.a, p)) on = g.b; else if (close(g.b, p)) on = g.a; if (on) break; }
      if (!on) { p.gate = false; continue; } if (p.gate) continue;
      for (const k of [1, .7, .45]) {
        const [x, y, z] = on.p, v = on.n, q = { x: x + v[0] * k, y: v[1] > 0 ? y : v[1] < 0 ? y - World.H - .1 : y - .93, z: z + v[2] * k }; if (World.stuck(r.space, q)) continue;
        all(r, { t: 'warp', x: n(p.x), y: n(p.y), z: n(p.z) }); release(p, now); const yaw = v[1] ? p.yaw : Math.atan2(v[0], v[2]); put(p, q.x, q.y, q.z, yaw); all(r, { t: 'warp', x: n(q.x), y: n(q.y), z: n(q.z) }); break;
      }
      p.gate = true;
    }
  }
  // 불러낸 꼬마들: 주인 말고 가장 가까운 사람에게 달려가 때린다
  function petsGo(r, now) {
    for (const q of [...r.pets]) {
      if (!q.alive || now > q.until || q.y < -9 || World.drowned(r.space, q) || !q.by.alive || q.by.room !== r) { r.pets.splice(r.pets.indexOf(q), 1); continue; }
      if (now < q.ice) continue; const b = q.body, t = alive(r).filter(o => o !== q.by).sort((a, c) => Math.hypot(a.x - q.x, a.y - q.y, a.z - q.z) - Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z))[0]; if (!t) continue;
      const d = Math.hypot(t.x - q.x, t.z - q.z), hit = d < 1.1 && Math.abs(t.y - q.y) < 1.3, ox = b.x, oy = b.y, oz = b.z; q.yaw = Math.atan2(t.x - q.x, t.z - q.z);
      for (const f of r.fields) if (f.kind === 'hole') World.pull(b, f, TICK / 1000);
      for (let i = 0; i < 2; i++) World.step(r.space, b, { f: d < .7 && hit ? 0 : 1, s: 0, yaw: b.climb ? Math.atan2(...b.climb) : q.yaw, jump: !b.climb && i === 0 && q.still > 4, run: true, mul: .85 }, TICK / 2000);
      q.still = !hit && Math.hypot(b.x - ox, b.y - oy, b.z - oz) < .03 ? (q.still || 0) + 1 : 0; q.x = b.x; q.y = b.y; q.z = b.z;
      if (hit && now > q.bite) { q.bite = now + 650; if (!guarded(r, t, q, W.summon.dmg)) hurt(r, t, W.summon.dmg, q.by, 'summon'); if (r.phase !== 'fight') return; }
    }
  }
  function tick(r, now) {
    if (r.cutQ && r.cutQ.size) { for (const [id, c] of r.cutQ) all(r, { t: 'cut', id, c }); r.cutQ.clear(); }   // 이번 틱에 깎인 케이크 칸 (케이크마다 한 번)
    if (r.settle) { r.settle = false; resettle(r); }
    if (r.until && now >= r.until) advance(r, now);
    if (r.phase !== 'fight') for (const p of people(r)) if (p.buff) buff(r, p, '');
    for (const p of people(r)) if (p.bot) think(r, p, now);
    for (const i of [...r.items.values()]) { if (i.y > i.to) { i.y = Math.max(i.to, i.y - 5 * TICK / 1000); } if (i.to < -5 && i.y < -1) { r.items.delete(i.id); all(r, { t: 'gone', id: i.id, by: 0 }); } }
    if (r.phase === 'fight') {
      for (const p of people(r)) if (p.nap && now > p.ice) p.nap = false;
      for (const p of people(r)) if (p.buff && (now > p.buff.until || !p.alive)) buff(r, p, '');
      flyShots(r); balls(r); if (r.phase === 'fight') { hazards(r, now); bites(r, now); } if (r.phase === 'fight') petsGo(r, now); if (r.phase !== 'fight') sweep(r);
      if (now > r.nextDrop) { r.nextDrop = now + r.set.dropEvery; if (r.items.size < R.dropMax) dropRandom(r); }
      for (const p of alive(r)) if (!p.heldBy) for (const i of [...r.items.values()]) if (near(i, p, .8) && wants(i, p) && !(i.no === p.id && now < i.noUntil)) take(r, i, p);
      { const E = World.edge(r.space), m = Math.min(E, R.zoneMin); r.zone = m + (E - m) * Math.max(0, Math.min(1, 1 - (now - r.started - r.set.zoneAt) / R.zoneTime)); }   // 끝까지 좁아져도 가운데 반지름 5m 는 남는다
      if (r.zone < World.edge(r.space) && now - r.zoneHit > 500) { r.zoneHit = now; for (const p of alive(r)) if (World.outside(r.space, p.x, p.z, r.zone)) hurt(r, p, R.zoneDps / 2, null, 'zone'); }
      if ((World.MAPS[r.space.map] || {}).cold) {   // 설산: 점점 얼어 다치고, 모닥불 곁에선 녹는다
        const C = World.COLD, dt = TICK / 1000, fires = [...r.space.objs.values()].filter(o => World.PIECES[o.k].campfire);
        for (const p of alive(r)) {
          const warm = fires.some(o => Math.hypot(p.x - o.x, p.z - o.z) < C.warm && Math.abs(p.y - o.y) < 2.5); p.chill = Math.max(0, Math.min(1, (p.chill || 0) + (warm ? -dt / C.thaw : dt / C.full)));
          if (p.chill <= C.from) p.chillHit = 0;   // 얼어붙은 뒤엔 띄엄띄엄 한 번에 크게 (더 얼수록 조금씩 잦아진다)
          else { const gap = C.gap[0] + (C.gap[1] - C.gap[0]) * (p.chill - C.from) / (1 - C.from); if (!p.chillHit) p.chillHit = now - gap + C.first; if (now - p.chillHit >= gap) { p.chillHit = now; hurt(r, p, C.hit, null, 'cold'); } }
          const v = Math.round(p.chill * 20) / 20; if (v !== p.chillSent) { p.chillSent = v; send(p, { t: 'chill', v }); }
        }
      }
      for (const p of alive(r)) {   // 차가운 물에 빠지면 추워서 다친다. 금간 얼음 위에 서 있으면 점점 금이 간다
        if (World.inWater(r.space, p) && now - (p.coldHit || 0) > 500) { p.coldHit = now; hurt(r, p, World.WATER.dps / 2, null, 'cold'); }
        if (Math.abs(p.y) < .06) for (const o of [...r.space.objs.values()]) if (World.PIECES[o.k].crack && !o.broken && Math.hypot(p.x - o.x, p.z - o.z) < World.LAKE.r) { const st = crackStage(o); o.hp -= 1; if (o.hp <= 0) breakIce(r, o); else if (crackStage(o) !== st) all(r, { t: 'bh', id: o.id, hp: Math.ceil(o.hp) }); }
      }
    }
    for (const p of people(r)) {
      const want = p.f & 1 && p.alive && r.phase !== 'ready' && r.phase !== 'end';
      if (p.holding && (!want || now > p.until)) { const down = !!(p.f & 1); release(p, now); p.mustLetGo = down; }
      if (!p.holding && want && !p.mustLetGo && !p.heldBy && now > p.stun) {
        const o = around(r, p, GRAB.reach, GRAB.cone, o => !o.heldBy && now > o.safe)[0];
        if (o) { release(o, now); p.holding = o; o.heldBy = p; p.until = now + GRAB.time; }
      }
    }
    for (const p of people(r)) if ((p.y < -9 || World.drowned(r.space, p)) && !p.heldBy) fell(r, p, now);
    for (const p of people(r)) if (p.holding) { const f = World.front(r.space, p); p.holding.x = f.x; p.holding.y = f.y; p.holding.z = f.z; }
    const list = people(r), cars = r.phase === 'lobby' ? [] : drive(r, now);
    // 위치를 언제 잰 것인지도 함께 보내야 받는 쪽에서 고르게 이어진다
    for (const p of list) { if (p.bot || p.heldBy || !p.at) p.at = now; p.hist.push([p.at, p.x, p.y, p.z, p.h]); if (p.hist.length > 12) p.hist.shift(); }
    all(r, { t: 's', n: now, z: n(r.zone), c: cars.length ? cars : undefined, p: list.map(p => [p.id, n(p.x), n(p.y), n(p.z), n(p.yaw), n(p.pitch), p.f | (now < p.ice ? p.nap ? 128 : 32 : 0) | (p.burn ? 64 : 0), r.phase === 'fight' ? held(p) : 'fist', p.alive ? 1 : 0, p.at ? now - p.at : 0]), g: (q => q.length ? q : undefined)(list.filter(p => p.holding).map(p => [p.id, p.holding.id])), m: r.pets.length ? r.pets.map(q => [q.id, n(q.x), n(q.y), n(q.z), n(q.yaw), q.by.id]) : undefined });
  }
  const loop = setInterval(() => { const now = Date.now(); for (const r of [...rooms.values()]) tick(r, now); }, TICK);
  const ping = setInterval(() => { for (const ws of wss.clients || []) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 25000);
  wss.on('close', () => { clearInterval(loop); clearInterval(ping); });
  return { rooms, dropTest: drop, hurt, dropRandom };
}
module.exports = { attach };
