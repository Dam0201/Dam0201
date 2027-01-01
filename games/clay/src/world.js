if (typeof require === 'function' && typeof WEAPONS === 'undefined') globalThis.WEAPONS = require('./weapons.js');
// 서버와 화면이 함께 쓰는 세계 규칙: 섬, 건설 조각, 충돌, 등반, 광선
const World = (() => {
  const HP = 150, SHOVE = 4,   // 이보다 세게 밀리면 잠깐 발을 못 움직인다 (공격은 언제나 된다)
     ROOM = 24, TALL = 14, DEEP = 2, HALF = .24, H = 1.78, EYE = 1.58, GUN = 1.2, LOW = 1.12;   // GUN = 총알이 나가는 높이, LOW = 앉은 키
  // 앉으면 눈과 총도 내려간다
  const SZ = p => p.big || 1, isLow = p => (p.h || H) < H - .01, eye = p => (isLow(p) ? .92 : EYE) * SZ(p), gunAt = p => (isLow(p) ? .68 : GUN) * SZ(p);   // big = 버섯으로 커지거나 작아진 배율
  const DUCK = 2.2, SLIDE = { time: .8, fast: 10.5, slow: 3.5, rest: .6 };   // 앉아 걷는 속도, 슬라이딩
  const GRAV = 17, JUMP = 5.7, PAD = 14, BOOST = 14, WALK = 4.2, RUN = 7.6, CLIMB = 4.2, GRID = .5, STEP = .52;
  // 크기는 [가로, 높이, 깊이]
  const PIECES = [
    { name: '상자', size: [2, 2, 2] }, { name: '벽', size: [3, 2.5, .5] }, { name: '판', size: [3, .5, 3] },
    { name: '기둥', size: [1, 3, 1] }, { name: '계단', size: [2, 2, 2], stair: true },
    { name: '점프패드', size: [1.5, .25, 1.5], pad: true },
    { name: '가속패드', size: [1.5, .25, 1.5], boost: true },
    // 숲 (look = 그리는 모양)
    { name: '바위', size: [1.5, 1.25, 1.5], tough: 2, look: 'rock' },
    { name: '수풀', size: [2, 1.3, 2], soft: true, see: true, look: 'bush' },          // 지나갈 수 있고 총알도 지나간다. 안에 숨으면 안 보인다
    { name: '나무', size: [2.5, 4.4, 2.5], tree: true, look: 'tree' },                 // 줄기는 타고 오르고, 잎은 지나갈 수 있지만 몸을 가린다
    { name: '쓰러진 통나무', size: [3, .9, 1], look: 'log' },
    { name: '그루터기', size: [1, 1.5, 3], stump: true, look: 'stump' },               // 높이가 다른 그루터기 셋 (계단)
    { name: '낮은나무', size: [3, 1.6, 1], soft: true, slow: true, look: 'hedge' },   // 지나갈 수 있지만 느려진다. 총알은 막는다
    { name: '통통버섯', size: [1.5, .6, 1.5], pad: true, look: 'shroom' },
    // 도시
    { name: '도로', size: [3, .12, 9], belt: true, look: 'road' },                    // 14 화살표 쪽으로 천천히 실어 나른다
    { name: '자동차', size: [1.6, 1.3, 1.6], car: true, look: 'car' },                 // 15 도로 위에만. 도로를 따라 달린다
    { name: '빌딩', size: [3, 6, 3], look: 'tower' },                                  // 16
    { name: '잔해', size: [2, .9, 2], look: 'rubble' },                                // 17
    { name: '드럼통', size: [1, 1.2, 1], tough: .3, barrel: true, look: 'barrel' },    // 18 부서지면 터진다
    { name: '파이프', size: [1.5, 1.4, 3], pipe: true, look: 'pipe' },                 // 19 앉아서 안으로 지나간다
    { name: '가로등', size: [1, 4.6, 1], lamp: true, look: 'lamp' },                    // 20 가는 기둥, 타고 오를 수 있다
    // 설산 (얼음은 미끄럽고 매끈해서 매달리지 못한다)
    { name: '얼음 블럭', size: [2, 2, 2], ice: true, look: 'iceblock' },                // 21
    { name: '얼음 판', size: [3, .5, 3], ice: true, look: 'iceplate' },                 // 22
    { name: '얼음 계단', size: [2, 2, 2], stair: true, ice: true, look: 'icestair' },   // 23
    { name: '눈', size: [2, 1.2, 2], soft: true, slow: .2, look: 'snow' },              // 24 몸은 들어갈 수 있지만 몹시 느려진다. 눈을 가리고 총알도 막는다
    { name: '눈 덮인 나무', size: [2.5, 4.4, 2.5], tree: true, look: 'pine' },          // 25
    { name: '눈사람', size: [1, 1.7, 1], look: 'snowman' },                             // 26
    { name: '얼음 벽', size: [3, 2.5, .5], ice: true, look: 'icewall' },                // 27
    { name: '이글루', size: [4.3, 2.8, 4.3], igloo: true, look: 'igloo' },                  // 28 네 방향으로 입구가 뚫린 눈집
    // 캔디 월드 (케이크는 맞거나 몸이 닿은 칸만 조금씩 떨어져 나간다)
    { name: '케이크 블럭', size: [2, 2, 2], cake: true, look: 'cake' },                 // 29
    { name: '케이크 벽', size: [3, 2.5, .5], cake: true, look: 'cake' },                // 30
    { name: '케이크 판', size: [3, .5, 3], cake: true, look: 'cake' },                  // 31
    { name: '솜사탕 나무', size: [2.5, 4.4, 2.5], tree: true, look: 'cotton' },         // 32
    { name: '초코 호수', size: [3, .1, 3], lake: true, look: 'lake' },                   // 33 바닥을 파내고 초코가 고인다 (바닥에만)
    { name: '막대 사탕', size: [1, 3.2, 1], cane: true, look: 'cane' },                  // 34 크리스마스 지팡이 사탕. 막대는 타고 오른다
    { name: '쿠키맨', size: [2.4, 3.2, .6], cookieMan: true, look: 'cookie' },          // 35 커다란 진저브레드 쿠키맨
    { name: '젤리', size: [1.5, 1.2, 1.5], jelly: true, look: 'jelly' },                // 36 닿으면 반대쪽으로 튕겨 나간다
    { name: '삼단 케이크', size: [4, 3, 4], cake: true, tiers: [2, 1.4, .8], look: 'cake' },   // 37 둥근 케이크 세 층 (케이크 블럭처럼 뜯긴다)
    { name: '거대 고목', size: [4, 7, 4], oak: true, look: 'oak' },                    // 38 밑동이 뚫려 지나갈 수 있고, 굵은 가지 위에 설 수 있다
    { name: '눈언덕', size: [8, 2.4, 8], hill: true, look: 'hill' },                   // 39 걸어서 올라가는 완만한 언덕
    { name: '금간 얼음', size: [3, .1, 3], lake: true, crack: true, tough: .3, look: 'crack' },   // 40 바닥에만. 밟거나 맞으면 깨지고 차가운 물이 드러난다
    { name: '파리지옥', size: [1, 1.3, 1], trap: true, tough: 1.5, look: 'trap' },   // 41 전투 중 가까이 온 사람을 덥석 문다
    { name: '모닥불', size: [1.5, .6, 1.5], campfire: true, soft: true, see: true, tough: 2, look: 'campfire' },   // 42 설산: 곁에 있으면 추위가 풀린다
    { name: '거대 스노우볼', size: [4.2, 4.2, 4.2], bigball: true, look: 'bigball' },   // 43 (지금은 안 쓴다) 받침대 위 유리 구슬 속에 눈이 날리는 장식품
    { name: '얼음탑', size: [3.5, 7.2, 3.5], icetower: true, tough: 1.5, look: 'icetower' },   // 44 문으로 들어가 안쪽 사다리를 타고 꼭대기 발판으로 올라간다
    { name: '대형 크리스마스 트리', size: [4, 7.6, 4], xmas: true, look: 'xmas' }   // 45 밑동은 단단하고 잎 속은 들어갈 수 있다
  ];
  // 방장이 Tab 메뉴에서 바꾸는 방 설정 (값, 보이는 글)
  const ROOMSET = [
    { k: 'pub', name: '방 공개', tip: '공개하면 누구나 방 찾기 목록에서 보고 들어올 수 있어요. 비공개는 방 코드를 아는 사람만 들어와요', opts: [[true, '공개'], [false, '비공개']] },
    { k: 'min', name: '봇으로 채우기', tip: '사람이 모자라면 이 인원이 될 때까지 봇이 들어와요', opts: [[2, '2명까지'], [4, '4명까지'], [6, '6명까지'], [8, '8명까지']] },
    { k: 'max', name: '최대 인원', opts: [[4, '4명'], [6, '6명'], [8, '8명']] },
    { k: 'build', name: '건설 시간', opts: [[30000, '30초'], [45000, '45초'], [60000, '1분'], [90000, '1분 30초'], [120000, '2분']] },
    { k: 'pieces', name: '한 사람이 세울 수 있는 개수', opts: [[30, '30개'], [60, '60개'], [100, '100개']] },
    { k: 'dropEvery', name: '떨어지는 무기 양', opts: [[5000, '적게'], [3000, '보통'], [1500, '많이']] },
    { k: 'zoneAt', name: '안전 구역이 좁아지는 때', opts: [[45000, '빨리 (45초)'], [75000, '보통 (75초)'], [120000, '늦게 (2분)']] },
    { k: 'fall', name: '섬에서 떨어졌을 때 데미지', opts: [[0, '없음'], [25, '25'], [50, '50']] }
  ];
  // 재질: 무기마다 다르게 듣는다 (clay 점토, stone 돌, wood 나무, grass 풀, shroom 버섯, metal 쇠, barrel 드럼통, ice 얼음, snow 눈)
  ['clay', 'clay', 'clay', 'clay', 'clay', 'metal', 'metal', 'stone', 'grass', 'wood', 'wood', 'wood', 'grass', 'shroom', 'stone', 'metal', 'stone', 'stone', 'barrel', 'metal', 'metal', 'ice', 'ice', 'ice', 'snow', 'wood', 'snow', 'ice', 'snow', 'cake', 'cake', 'cake', 'sugar', 'choco', 'candy', 'cookie', 'jelly', 'cake', 'wood', 'snow', 'ice', 'wood', 'stone', 'snow'].forEach((m, i) => { PIECES[i].mat = m; });
  const ICETOWER = { top: 5.9, door: 2.2 };   // 꼭대기 발판 높이, 문 높이
  const ICE = { acc: 11, max: 12, drag: 1.5 }, SINK = .45;   // 얼음 위: 누르는 쪽으로 계속 빨라지고(끝없이 가까이) 거의 안 멈춘다, 눈에 꺼지는 빠르기
  const COLD = { full: 30, from: .3, hit: 20, gap: [3200, 1500], first: 1200, warm: 3.6, thaw: 4 };   // 설산 추위: 다 얼기까지(초), 이만큼 얼면 다치기 시작, 다 얼었을 때 초당 데미지, 모닥불 온기 반지름, 다 녹기까지(초)
  const TRAP = { r: 1.6, dmg: 15, gap: 1700, bite: 380, push: 9, up: 5 };   // 파리지옥: 닿는 거리, 데미지, 다시 물기까지, 입을 다무는 때(ms)
  const BELT = 1.8, CAR = { speed: 7, dmg: 35, push: 13, up: 6, wait: 1200, len: 3 };   // 도로가 실어 나르는 빠르기, 자동차
  // fall: [이 거리까지는 그대로, 이 거리부터는 최저, 최저 배율]
  const power = (g, t) => { if (!g.fall) return g.dmg; const [a, b, m] = g.fall; return g.dmg * (1 - (1 - m) * Math.max(0, Math.min(1, (t - a) / (b - a)))); };
  // 각자의 자리 (가장자리를 따라 8곳)
  const SEATS = [[-19, -19], [19, 19], [19, -19], [-19, 19], [0, -19], [0, 19], [-19, 0], [19, 0]];

  const FACE = [[0, 1], [1, 0], [0, -1], [-1, 0]];   // r 이 가리키는 쪽 (가속패드의 화살표)
  // 맵: 고를 수 있는 건설 조각과 시작 자리. round = 둥근 섬의 반지름
  const RING = Array.from({ length: 8 }, (_, i) => { const a = [0, 4, 2, 6, 1, 5, 3, 7][i] * Math.PI / 4 + Math.PI / 8; return [Math.round(Math.sin(a) * 1950) / 100, Math.round(Math.cos(a) * 1950) / 100]; });
  const MAPS = { snow: { name: '설산', pieces: [21, 22, 23, 27, 42, 44, 45, 24, 25, 26], seats: RING.map(([x, z]) => [Math.round(x * 132) / 100, Math.round(z * 132) / 100]), round: 32, wall: true, ice: true, cold: true }, city: { name: '도시', pieces: [14, 15, 16, 17, 18, 19, 20], seats: SEATS, wall: true }, forest: { name: '숲', pieces: [7, 8, 38, 9, 10, 11, 12, 13, 41], seats: RING, round: 25 }, white: { name: '기본', pieces: [0, 1, 2, 3, 4, 5, 6], seats: SEATS }, hall: { name: '대기실', hall: true, pieces: [], seats: RING.map(([x, z]) => [Math.round(x * 52) / 100, Math.round(z * 52) / 100]), round: 20, solid: [[-2.3, 0, -2.3, 2.3, 1.2, 2.3], [-.72, 1.2, -.42, .72, 4.85, .42], [-.33, 4.85, -.42, .63, 6.45, .42]] }, candy: { name: '캔디 월드', pieces: [29, 30, 31, 37, 32, 33, 34, 35, 36], seats: RING, round: 24, sea: -.6 } };
  // 초코 바다: 이 높이 밑으로 빠지면 천천히 가라앉고, 머리까지 잠기면 떨어진 것과 같다
  const SEA = { sink: .42, slow: .4 }, seaOf = s => mapOf(s).sea;
  // 초코 호수: 둥글게 파인 웅덩이에 초코가 고여 있다. 바다와 호수는 물처럼 뜨고 헤엄친다
  const LAKE = { r: 1.5, top: -.3, bottom: -2, w: .25 }, SWIM = { float: 1.15, leap: 8.4, up: 10, down: 14, drag: 2.2, speed: .6, grip: 4 };
  // 호수 자리를 .25m 띠로 나눈 둥근 구멍 [x0, z0, x1, z1]
  function lakeStrips(b) { const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, out = []; for (let x = -LAKE.r; x < LAKE.r - 1e-6; x += LAKE.w) { const m = Math.max(Math.abs(x), Math.abs(x + LAKE.w)), h = Math.sqrt(Math.max(0, LAKE.r * LAKE.r - m * m)); if (h > .05) out.push([cx + x, cz - h, cx + x + LAKE.w, cz + h]); } return out; }
  // (x,z) 의 물(초코) 높이. 없으면 undefined
  function liquidAt(space) { return seaOf(space); }   // 호수 구멍 밑도 바다와 같은 높이의 초코
  // 눈에서 나간 광선이 닿는 초코 호수 (건설 중에 부수려고)
  function rayLake(space, o, d) { if (d[1] >= -1e-4) return null; const t = -o[1] / d[1], x = o[0] + d[0] * t, z = o[2] + d[2] * t; for (const b of space.lakes || []) if (Math.hypot(x - (b[0] + b[3]) / 2, z - (b[2] + b[5]) / 2) < LAKE.r) return { t, id: b.id }; return null; }
  const drowned = (s, p) => { const l = liquidAt(s, p.x, p.z); return l !== undefined && p.y + (p.h || H) * SZ(p) < l - .05; };
  // 금간 얼음이 깨진 자리: 허리까지 차는 차가운 물. 느려지고 추워서 다친다
  const WATER = { top: -.25, bottom: -1.1, slow: .55, dps: 8, out: 1.3 };
  const inWater = (s, p) => p.y < WATER.top && (s.lakes || []).some(b => b.water && Math.hypot(p.x - (b[0] + b[3]) / 2, p.z - (b[2] + b[5]) / 2) < LAKE.r);
  const mapOf = s => MAPS[s.map] || MAPS.white, kinds = s => mapOf(s).pieces, seatsOf = s => mapOf(s).seats, edge = s => mapOf(s).round || ROOM;
  // 안전 구역 밖인가 (둥근 섬은 둥글게 좁아진다)
  const outside = (s, x, z, zone) => mapOf(s).round ? Math.hypot(x, z) > zone : Math.max(Math.abs(x), Math.abs(z)) > zone;
  const clampIn = (s, x, z, L) => { if (mapOf(s).round) { const d = Math.hypot(x, z); return d > L ? [x * L / d, z * L / d] : [x, z]; } return [Math.max(-L, Math.min(L, x)), Math.max(-L, Math.min(L, z))]; };
  const randomIn = (s, L) => { if (mapOf(s).round) { const r = L * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; } return [(Math.random() * 2 - 1) * L, (Math.random() * 2 - 1) * L]; };
  const dims = (k, r) => { const [w, h, d] = PIECES[k].size; return r & 1 ? [d, h, w] : [w, h, d]; };
  function boxesOf(o) { const P = PIECES[o.k]; if (P.tiers && !o.cut) o.cut = cakeVoid(o); const bs = P.cake ? cakeBoxes(o) : rawBoxes(o); if (P.ice || P.snow || P.cake || P.jelly) for (const b of bs) { b.slick = true; if (P.ice) b.ice = true; if (P.snow) b.snow = true; if (P.jelly) b.jelly = true; } return bs; }
  // 조각 안에서 본 상자를 r 만큼 돌려 세계 자리로 (r = 0 이면 +z 가 앞)
  const turn = (o, x0, y0, z0, x1, y1, z1) => { const [a, b, c, d] = [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]][o.r & 3], p = [a * x0 + b * z0, c * x0 + d * z0], q = [a * x1 + b * z1, c * x1 + d * z1]; return [o.x + Math.min(p[0], q[0]), o.y + y0, o.z + Math.min(p[1], q[1]), o.x + Math.max(p[0], q[0]), o.y + y1, o.z + Math.max(p[1], q[1])]; };
  // ---------- 케이크: .25m 칸으로 나뉜다. o.cut = 떨어져 나간 칸 번호 ----------
  const CELL = .25;
  function cakeGrid(o) { const [w, h, d] = dims(o.k, o.r); return { nx: Math.round(w / CELL), ny: Math.round(h / CELL), nz: Math.round(d / CELL), x0: o.x - w / 2, y0: o.y, z0: o.z - d / 2, tiers: PIECES[o.k].tiers }; }
  // 삼단 케이크처럼 둥근 케이크: 층마다 반지름 밖의 칸은 처음부터 없다
  function cakeVoid(o) { const g = cakeGrid(o), T = PIECES[o.k].tiers, per = g.ny / T.length, out = new Set(); for (let y = 0; y < g.ny; y++) { const R = T[Math.min(T.length - 1, Math.floor(y / per))]; for (let z = 0; z < g.nz; z++) for (let x = 0; x < g.nx; x++) if (Math.hypot((x + .5 - g.nx / 2) * CELL, (z + .5 - g.nz / 2) * CELL) > R) out.add((y * g.nz + z) * g.nx + x); } return out; }
  const cakeAll = o => { const g = cakeGrid(o); return g.nx * g.ny * g.nz; }, cakeLeft = o => cakeAll(o) - (o.cut ? o.cut.size : 0);
  // 칸 i 의 가운데
  function cakeAt(o, i) { const g = cakeGrid(o), x = i % g.nx, z = Math.floor(i / g.nx) % g.nz, y = Math.floor(i / g.nx / g.nz); return [g.x0 + (x + .5) * CELL, g.y0 + (y + .5) * CELL, g.z0 + (z + .5) * CELL]; }
  // 남은 칸들을 될 수 있는 대로 큰 상자로 합친다 (멀쩡하면 상자 하나)
  function cakeBoxes(o) {
    const g = cakeGrid(o), { nx, ny, nz } = g, cut = o.cut, used = new Uint8Array(nx * ny * nz), I = (x, y, z) => (y * nz + z) * nx + x, ok = i => !used[i] && !(cut && cut.has(i)), out = [];
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      if (!ok(I(x, y, z))) continue;
      let x1 = x + 1; while (x1 < nx && ok(I(x1, y, z))) x1++;
      let z1 = z + 1; grow: while (z1 < nz) { for (let a = x; a < x1; a++) if (!ok(I(a, y, z1))) break grow; z1++; }
      let y1 = y + 1; up: while (y1 < ny) { for (let c = z; c < z1; c++) for (let a = x; a < x1; a++) if (!ok(I(a, y1, c))) break up; y1++; }
      for (let b = y; b < y1; b++) for (let c = z; c < z1; c++) for (let a = x; a < x1; a++) used[I(a, b, c)] = 1;
      out.push([g.x0 + x * CELL, g.y0 + y * CELL, g.z0 + z * CELL, g.x0 + x1 * CELL, g.y0 + y1 * CELL, g.z0 + z1 * CELL]);
    }
    return out;
  }
  // 칸 번호 범위 (상자 [x0..x1] 이 걸치는 칸)
  const span = (a, b, o0, n) => [Math.max(0, Math.floor((a - o0) / CELL + 1e-6)), Math.min(n, Math.ceil((b - o0) / CELL - 1e-6))];
  // 상자 b 에 닿는 남은 칸들
  function cakeIn(o, b) {
    const g = cakeGrid(o), [xa, xb] = span(b[0], b[3], g.x0, g.nx), [ya, yb] = span(b[1], b[4], g.y0, g.ny), [za, zb] = span(b[2], b[5], g.z0, g.nz), out = [];
    for (let y = ya; y < yb; y++) for (let z = za; z < zb; z++) for (let x = xa; x < xb; x++) { const i = (y * g.nz + z) * g.nx + x; if (!o.cut || !o.cut.has(i)) out.push(i); }
    return out;
  }
  // (x,y,z) 둘레 R 안의 남은 칸들. 하나도 없으면 가장 가까운 한 칸
  function cakeBall(o, [px, py, pz], R) {
    const g = cakeGrid(o), e = Math.max(R, .4), [xa, xb] = span(px - e, px + e, g.x0, g.nx), [ya, yb] = span(py - e, py + e, g.y0, g.ny), [za, zb] = span(pz - e, pz + e, g.z0, g.nz), out = []; let best = -1, bd = .42;
    for (let y = ya; y < yb; y++) for (let z = za; z < zb; z++) for (let x = xa; x < xb; x++) {
      const i = (y * g.nz + z) * g.nx + x; if (o.cut && o.cut.has(i)) continue;
      const d = Math.hypot(g.x0 + (x + .5) * CELL - px, g.y0 + (y + .5) * CELL - py, g.z0 + (z + .5) * CELL - pz); if (d < R) out.push(i); else if (d < bd) { bd = d; best = i; }
    }
    if (!out.length && best >= 0) out.push(best); return out;
  }
  // 몸이 닿은 케이크 칸들: [[조각, 칸들], ...]. 발밑(올라서 있는 것)은 빼고 옆과 머리 위만
  function touchCake(space, p) {
    const s = SZ(p), w = HALF * s + .07, b = [p.x - w, p.y + .1, p.z - w, p.x + w, p.y + (p.h || H) * s + .06, p.z + w], out = [];
    for (const o of space.objs.values()) if (PIECES[o.k].cake && o.boxes.some(q => over(b, q))) { const c = cakeIn(o, b); if (c.length) out.push([o, c]); }
    return out;
  }
  // 칸들을 떼어 낸다. 새로 떨어진 칸만 돌려준다
  function cutCake(space, o, cells) {
    const all = cakeAll(o); o.cut = o.cut || new Set(); const got = [];
    for (const i of cells) if (Number.isInteger(i) && i >= 0 && i < all && !o.cut.has(i)) { o.cut.add(i); got.push(i); }
    if (got.length) space.reshape(o); return got;
  }
  function rawBoxes(o) {
    const [w, h, d] = dims(o.k, o.r);
    const P = PIECES[o.k], f = (b, q) => Object.assign(b, q);
    if (P.tree) return [[o.x - .4, o.y, o.z - .4, o.x + .4, o.y + 3.4, o.z + .4], f([o.x - 1.25, o.y + 2.4, o.z - 1.25, o.x + 1.25, o.y + 4.4, o.z + 1.25], P.look === 'cotton' ? {} : { soft: true, see: true })];   /* 솜사탕은 꽉 차서 속에 숨을 수 없다 (위엔 올라선다) */
    if (P.igloo) {   // 둥근 벽을 스물네 토막으로 두르고 네 방향은 굴(입구)로 비운다
      const B = (x0, y0, z0, x1, y1, z1) => [o.x + x0, o.y + y0, o.z + z0, o.x + x1, o.y + y1, o.z + z1], out = [], R = 1.72, h = .27, W = .62;
      for (let k = 0; k < 24; k++) { if (k % 6 === 0 || k % 6 === 1 || k % 6 === 5) continue; const a = k / 24 * Math.PI * 2, x = Math.sin(a) * R, z = Math.cos(a) * R; out.push(B(x - h, 0, z - h, x + h, 1.95, z + h)); }
      for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (const sd of [-1, 1]) { const q = (u0, u1, y0, y1, r0, r1) => nz ? B(u0, y0, Math.min(r0 * nz, r1 * nz), u1, y1, Math.max(r0 * nz, r1 * nz)) : B(Math.min(r0 * nx, r1 * nx), y0, u0, Math.max(r0 * nx, r1 * nx), y1, u1);
        out.push(sd < 0 ? q(-W - .22, -W, 0, 1.95, 1.25, 2.12) : q(W, W + .22, 0, 1.95, 1.25, 2.12)); if (sd > 0) out.push(q(-W - .2, W + .2, 1.95, 2.2, 1.25, 2.12)); }
      out.push(B(-1.4, 1.95, -1.4, 1.4, 2.75, 1.4));
      return out;
    }
    if (P.lake) { const m = f([o.x - w / 2, o.y, o.z - d / 2, o.x + w / 2, o.y + h, o.z + d / 2], { lake: true, soft: true, see: true }); if (!P.crack) return [m]; m.water = true; const out = [m];
      if (!o.broken) for (const s of lakeStrips(m)) out.push(f([s[0], o.y - .15, s[1], s[2], o.y, s[3]], { crack: true, ice: true, slick: true }));   // 깨지기 전엔 얼음판이 구멍을 덮는다
      return out; }
    if (P.oak) { const q = (...a) => turn(o, ...a); return [q(-1.3, 0, -1.2, -.55, 2, 1.2), q(.55, 0, -1.2, 1.3, 2, 1.2), q(-1, 2, -1, 1, 5.2, 1), q(1, 3.6, -.35, 2, 3.9, .35), q(-2, 4.3, -.35, -1, 4.6, .35), f(q(-2, 4.9, -2, 2, 7, 2), { soft: true, see: true })]; }
    if (P.hill) { const out = []; for (let i = 1; i <= 8; i++) { const t = .3 * i, R = 4.1 * Math.sqrt(1 - t / 2.45); for (let x = -R; x < R - 1e-6; x += .5) { const m = Math.abs(x + .25), hh = Math.sqrt(Math.max(0, R * R - m * m)); if (hh > .05) out.push([o.x + x, o.y, o.z - hh, o.x + x + .5, o.y + t, o.z + hh]); } } return out; }   // 부딪히지 않는다. 바닥만 파낸다
    if (P.cane) return [turn(o, -.14, 0, -.14, .14, 2.75, .14), turn(o, -.14, 2.75, -.14, .14, 3.16, .78), turn(o, -.14, 2.4, .5, .14, 2.75, .78)];
    if (P.cookieMan) { const q = (...a) => turn(o, ...a); return [q(-.75, 0, -.3, -.15, 1.1, .3), q(.15, 0, -.3, .75, 1.1, .3), q(-.7, 1, -.3, .7, 2.1, .3), q(-1.2, 1.5, -.3, -.7, 2.05, .3), q(.7, 1.5, -.3, 1.2, 2.05, .3), q(-.55, 2.1, -.3, .55, 3.2, .3)]; }   // 다리 둘, 몸, 팔 둘, 머리
    if (P.car) return [f([o.x - .8, o.y, o.z - .8, o.x + .8, o.y + 1.3, o.z + .8], { soft: true, car: true })];   // 몸은 지나가지만 치인다. 총알은 막는다
    if (P.xmas) return [[o.x - .35, o.y, o.z - .35, o.x + .35, o.y + 7, o.z + .35], f([o.x - 1.8, o.y + 1, o.z - 1.8, o.x + 1.8, o.y + 3.4, o.z + 1.8], { soft: true, see: true }), f([o.x - 1.25, o.y + 3.4, o.z - 1.25, o.x + 1.25, o.y + 5.4, o.z + 1.25], { soft: true, see: true }), f([o.x - .7, o.y + 5.4, o.z - .7, o.x + .7, o.y + 7.3, o.z + .7], { soft: true, see: true })];
    if (P.icetower) { const q = (...a) => turn(o, ...a), ice = b => f(b, { ice: true }), L = ICETOWER;
      return [ice(q(-1.6, 0, -1.6, -1.3, L.top, 1.6)), ice(q(1.3, 0, -1.6, 1.6, L.top, 1.6)), ice(q(-1.3, 0, 1.3, 1.3, L.top, 1.6)),   // 양옆과 뒤 벽 (바깥으로 기어오를 수 있다)
        ice(q(-1.3, 0, -1.6, -.55, L.top, -1.3)), ice(q(.55, 0, -1.6, 1.3, L.top, -1.3)), ice(q(-.55, L.door, -1.6, .55, L.top, -1.3)),   // 앞벽에 문
        f(q(-.35, 0, 1.1, .35, L.top + .3, 1.3), { ladder: true }),   // 뒤벽 안쪽 사다리
        f(q(-1.6, L.top, -1.6, 1.6, L.top + .3, .5)), f(q(-1.6, L.top, .5, -.45, L.top + .3, 1.6)), f(q(.45, L.top, .5, 1.6, L.top + .3, 1.6)),   // 꼭대기 발판 (사다리 위만 뚫림)
        ice(q(-1.6, L.top + .3, -1.6, 1.6, L.top + 1, -1.35)), ice(q(-1.6, L.top + .3, 1.35, 1.6, L.top + 1, 1.6)), ice(q(-1.6, L.top + .3, -1.35, -1.35, L.top + 1, 1.35)), ice(q(1.35, L.top + .3, -1.35, 1.6, L.top + 1, 1.35))]; }   // 난간 (벽과 한 면이라 타고 넘는다)
    if (P.bigball) { const R0 = 1.75, C = 2.35, T = .35, out = [], ring = (y0, y1, r) => { for (const [a, b] of [[.93, .38], [.38, .93], [.71, .71]]) out.push([o.x - r * a, o.y + y0, o.z - r * b, o.x + r * a, o.y + y1, o.z + r * b]); }; ring(0, 1, 1.7); for (let y = 1; y < C + R0 - 1e-6; y += T) { const y1 = Math.min(C + R0, y + T), c = y < C && y1 > C ? 0 : Math.min(Math.abs(y - C), Math.abs(y1 - C)); ring(y, y1, Math.sqrt(R0 * R0 - c * c)); } return out; }   // 받침대 + 유리 구슬
    if (P.trap) return [f([o.x - .25, o.y, o.z - .25, o.x + .25, o.y + .8, o.z + .25], { soft: true })];   // 몸은 지나간다
    if (P.lamp) return [[o.x - .16, o.y, o.z - .16, o.x + .16, o.y + 4.6, o.z + .16]];
    if (P.pipe) { const v = o.r & 1, L = 1.5, T = .14, W = .75, H = 1.4, q = (a, b, y0, y1, c, d) => v ? [o.x + c, o.y + y0, o.z + a, o.x + d, o.y + y1, o.z + b] : [o.x + a, o.y + y0, o.z + c, o.x + b, o.y + y1, o.z + d];
      return [q(-W, W, H - T, H, -L, L), q(-W, -W + T, 0, H, -L, L), q(W - T, W, 0, H, -L, L)]; }   // 속은 앉은 키만큼 비었다
    if (P.stump) { const [fx, fz] = FACE[o.r]; return [0, 1, 2].map(i => { const x = o.x + fx * (i - 1), z = o.z + fz * (i - 1); return [x - .5, o.y, z - .5, x + .5, o.y + .5 * (i + 1), z + .5]; }); }
    if (!P.stair) { const b = [o.x - w / 2, o.y, o.z - d / 2, o.x + w / 2, o.y + h, o.z + d / 2]; return [P.soft ? f(b, { soft: true, see: !!P.see, slow: P.slow && (P.slow === true ? .45 : P.slow) }) : b]; }
    return [0, 1, 2, 3].map(i => {             // r 방향으로 갈수록 높아진다
      const a = -1 + i * .5, b = a + .5, t = o.y + (i + 1) * .5;
      const q = [[-1, a, 1, b], [a, -1, b, 1], [-1, -b, 1, -a], [-b, -1, -a, 1]][o.r];
      return [o.x + q[0], o.y, o.z + q[1], o.x + q[2], t, o.z + q[3]];
    });
  }
  // 모서리가 격자에 맞도록
  function snap(o) {
    const [w, , d] = dims(o.k, o.r), s = (v, n) => Math.round((v - n / 2) / GRID) * GRID + n / 2;
    return { k: o.k, r: o.r, x: s(o.x, w), y: PIECES[o.k] && PIECES[o.k].car ? Math.max(0, Math.round(o.y * 100) / 100) : Math.max(0, Math.round(o.y / GRID) * GRID), z: s(o.z, d) };   // 자동차는 도로 높이에 그대로
  }
  const over = (a, b, e = .001) => a[0] < b[3] - e && a[3] > b[0] + e && a[1] < b[4] - e && a[4] > b[1] + e && a[2] < b[5] - e && a[5] > b[2] + e;
  const bodyBox = p => { const s = SZ(p), w = HALF * s; return [p.x - w, p.y, p.z - w, p.x + w, p.y + (p.h || H) * s, p.z + w]; };

  // 떠 있는 섬. 밖으로 나가면 떨어진다. 둥근 섬은 가는 띠를 이어 붙여 만든다
  function floorOf(name) {
    const R = (MAPS[name] || MAPS.white).round, f = b => { b.id = 0; b.slick = true; return b; };   // 섬 가장자리는 아래가 안쪽으로 깎여 있어 손이 걸리지 않는다
    if (!R) {
      if (!(MAPS[name] || {}).wall) return [f([-ROOM, -DEEP, -ROOM, ROOM, 0, ROOM])];
      // 도시: 둘레를 빌딩이 벽처럼 막는다 (떨어질 데가 없다)
      const E = ROOM + 4; return [f([-E, -DEEP, -E, E, 0, E]), f([ROOM, 0, -E, E, 40, E]), f([-E, 0, -E, -ROOM, 40, E]), f([-ROOM, 0, ROOM, ROOM, 40, E]), f([-ROOM, 0, -E, ROOM, 40, -ROOM])];
    }
    const M = MAPS[name], F = M.wall ? R + 4 : R, out = [], W = .5; for (let x = -F; x < F - 1e-6; x += W) { const m = Math.abs(x + W / 2), h = Math.sqrt(Math.max(0, F * F - m * m)); if (h > .05) out.push(f([x, -DEEP, -h, x + W, 0, h])); }
    if (M.ice) for (const b of out) b.ice = true;
    if (M.solid) for (const b of M.solid) { const q = f(b.slice()); q.slick = false; out.push(q); }   /* 대기실 동상: 기어오를 수 있다 */
    // 둘레를 빽빽한 나무가 막고 있다 (가지가 빽빽해 타고 오를 데가 없다)
    if (M.wall) for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, x = Math.sin(a) * (R + 1.8), z = Math.cos(a) * (R + 1.8); out.push(f([x - 1.3, 0, z - 1.3, x + 1.3, 40, z + 1.3])); }
    return out;
  }
  // 바닥에서 사각형 [x0,z0,x1,z1] 을 도려낸다 (초코 호수)
  function carveFloor(list, [x0, z0, x1, z1]) {
    const out = [];
    for (const b of list) {
      if (b[3] <= x0 || b[0] >= x1 || b[5] <= z0 || b[2] >= z1) { out.push(b); continue; }
      const f = q => { q.id = 0; q.slick = true; if (b.ice) q.ice = true; return q; }, a = Math.max(b[0], x0), c = Math.min(b[3], x1);
      if (b[0] < x0) out.push(f([b[0], b[1], b[2], x0, b[4], b[5]])); if (b[3] > x1) out.push(f([x1, b[1], b[2], b[3], b[4], b[5]]));
      if (b[2] < z0) out.push(f([a, b[1], b[2], c, b[4], z0])); if (b[5] > z1) out.push(f([a, b[1], z1, c, b[4], b[5]]));
    }
    return out;
  }
  // solid = 몸이 부딪히는 것, shot = 총알을 막는 것, view = 눈을 가리는 것
  function makeSpace(map = 'forest') {
    const objs = new Map(); let floor = floorOf(map), solid, shot, view, slow, snow, jelly, lakes = [];
    /* 칸 색인: 블록이 많아도 근처 칸에 걸친 것만 검사한다 (s=몸이 부딪힘 h=총알 v=눈 n=눈더미 j=젤리). 아주 큰 바닥은 big 에 따로 */
    const GC = 2, grid = new Map(), kinds = 'shvnj', cellOf = v => Math.floor(v / GC), key = (i, k) => (i + 4096) * 8192 + (k + 4096);
    let big, stamp = 0, order = 0;
    const index = (b, ks) => {
      b._o = order++;   /* 놓인 순서: 같은 거리면 예전처럼 먼저 놓인 것 */
      if (b[3] - b[0] > 8 * GC || b[5] - b[2] > 8 * GC) { for (const k of ks) big[k].push(b); return; }
      for (let i = cellOf(b[0]), i1 = cellOf(b[3]); i <= i1; i++) for (let k = cellOf(b[2]), k1 = cellOf(b[5]); k <= k1; k++) { const id = key(i, k); let c = grid.get(id); if (!c) grid.set(id, c = { s: [], h: [], v: [], n: [], j: [] }); for (const q of ks) c[q].push(b); }
    };
    const put = b => { if (b.lake) return; let ks = 'v'; if (b.jelly) { jelly.push(b); ks += 'j'; } if (b.snow) { snow.push(b); ks += 'n'; } if (!b.soft) { solid.push(b); ks += 's'; } if (!b.soft || !b.see) { shot.push(b); ks += 'h'; } view.push(b); if (b.slow) slow.push(b); index(b, ks); };
    /* 상자 [x0,z0]~[x1,z1] 에 걸칠 수 있는 k 종류 블록들 */
    const near = (k, x0, z0, x1, z1) => {
      const out = big[k].slice(), s = ++stamp;
      for (let i = cellOf(x0), i1 = cellOf(x1); i <= i1; i++) for (let j = cellOf(z0), j1 = cellOf(z1); j <= j1; j++) { const c = grid.get(key(i, j)); if (c) for (const b of c[k]) if (b._q !== s) { b._q = s; out.push(b); } }
      return out;
    };
    /* 광선이 지나는 칸을 가까운 순서로 훑는다. visit(b) 는 지금까지 가장 가까운 거리를 돌려준다 */
    const walk = (k, o, d, max, visit) => {
      let best = max; for (const b of big[k]) best = visit(b);
      const s = ++stamp, ax = Math.abs(d[0]), az = Math.abs(d[2]), sx = d[0] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1;
      let i = cellOf(o[0]), j = cellOf(o[2]), t = 0;
      const dx = ax > 1e-12 ? GC / ax : Infinity, dz = az > 1e-12 ? GC / az : Infinity;
      let tx = ax > 1e-12 ? (sx > 0 ? (i + 1) * GC - o[0] : o[0] - i * GC) / ax : Infinity, tz = az > 1e-12 ? (sz > 0 ? (j + 1) * GC - o[2] : o[2] - j * GC) / az : Infinity;
      for (let n = 0; n < 4000 && t <= best; n++) {
        const c = grid.get(key(i, j)); if (c) for (const b of c[k]) if (b._q !== s) { b._q = s; best = visit(b); }
        if (tx === Infinity && tz === Infinity) break;
        if (tx < tz) { t = tx; tx += dx; i += sx; } else { t = tz; tz += dz; j += sz; }
      }
    };
    const mark = o => { for (const b of o.boxes) { b.id = o.id; b.pad = PIECES[o.k].pad; b.boost = PIECES[o.k].boost && FACE[o.r]; b.belt = PIECES[o.k].belt && FACE[o.r]; } };
    const rebuild = () => {
      lakes = []; for (const o of objs.values()) for (const b of o.boxes) if (b.lake) lakes.push(b);
      let fl = floor; const pits = []; for (const b of lakes) for (const s of lakeStrips(b)) fl = carveFloor(fl, s);   // 둥글게 판다 (밑은 초코)
      for (const b of lakes) if (b.water) for (const s of lakeStrips(b)) pits.push(Object.assign([s[0], -DEEP, s[1], s[2], WATER.bottom, s[3]], { id: 0, slick: true }));   // 물 밑바닥
      fl = fl.concat(pits); solid = [...fl]; shot = [...fl]; view = [...fl]; slow = []; snow = []; jelly = []; grid.clear(); order = 0; big = {}; for (const k of kinds) big[k] = [];
      for (const b of fl) index(b, 'shv'); for (const o of objs.values()) o.boxes.forEach(put);
    };
    rebuild();
    return {
      objs, map, near, walk, get solid() { return solid; }, get snow() { return snow; }, get jelly() { return jelly; }, get lakes() { return lakes; }, get shot() { return shot; }, get view() { return view; },
      add(o) { o.boxes = boxesOf(o); mark(o); objs.set(o.id, o); if (PIECES[o.k].lake) rebuild(); else o.boxes.forEach(put); },
      reshape(o) { if (!objs.has(o.id)) return; o.boxes = boxesOf(o); mark(o); rebuild(); },   // 케이크가 깎였을 때
      remove(id) { if (objs.delete(id)) rebuild(); },
      clear() { objs.clear(); rebuild(); },
      setMap(name) { if (!MAPS[name]) return; this.map = name; floor = floorOf(name); objs.clear(); rebuild(); },
      hits(box, sink = 0) { return near('s', box[0], box[2], box[3], box[5]).some(b => sink && b.snow ? over(box, [b[0], b[1], b[2], b[3], Math.max(b[1], b[4] - sink), b[5]]) : over(box, b)); },
      taken(box) { return near('v', box[0], box[2], box[3], box[5]).some(b => over(box, b)); },
      slowAt(box) { let m = 1; if (slow.length) for (const b of near('v', box[0], box[2], box[3], box[5])) if (b.slow && over(box, b)) m = Math.min(m, b.slow); return m; }   // 가장 느린 것을 따른다
    };
  }
  const inRoom = (s, b) => (b[1] >= -.001 || b.crack) && b[4] <= TALL + .001 && (mapOf(s).round ? [[b[0], b[2]], [b[3], b[2]], [b[0], b[5]], [b[3], b[5]]].every(([x, z]) => Math.hypot(x, z) <= mapOf(s).round - .3) : b[0] >= -ROOM - .001 && b[3] <= ROOM + .001 && b[2] >= -ROOM - .001 && b[5] <= ROOM + .001);
  // 놓을 수 없는 이유 ('' 이면 놓을 수 있음)
  function whyNot(space, o, people) {
    const boxes = boxesOf(o);
    if (!boxes.every(b => inRoom(space, b))) return '여기엔 못 지어요';
    if (!kinds(space).includes(o.k)) return '이 맵에선 못 지어요';
    if (PIECES[o.k].car && !roadAt(space, o.x, o.z, o.y)) return '자동차는 도로 위에만';
    if (PIECES[o.k].lake && o.y > .01) return PIECES[o.k].crack ? '금간 얼음은 바닥에만' : '초코 호수는 바닥에만';
    if (boxes.some(b => people.some(p => over(b, bodyBox(p))))) return '사람이 있어요';
    const hull = boxes.reduce((h, b) => [Math.min(h[0], b[0]), Math.min(h[1], b[1]), Math.min(h[2], b[2]), Math.max(h[3], b[3]), Math.max(h[4], b[4]), Math.max(h[5], b[5])], [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);   /* 속이 빈 조각(얼음탑 등)으로 시작 자리를 감싸 가두지 못하게 전체 둘레로 본다 */
    if (seatsOf(space).some(([x, z]) => over(hull, [x - 1.25, 0, z - 1.25, x + 1.25, 8, z + 1.25]))) return '시작 자리예요';
    return '';
  }

  // (x,z) 바로 밑, 높이 y 에 깔린 도로
  function roadAt(space, x, z, y) { for (const b of space.near('s', x - .02, z - .02, x + .02, z + .02)) if (b.belt && Math.abs(b[4] - y) < .03 && x > b[0] - .01 && x < b[3] + .01 && z > b[2] - .01 && z < b[5] + .01) return b; return null; }
  // 자동차 한 대를 dt 만큼 달린다. 도로가 끝나면 false
  function drive(space, c, dt) {
    const b = roadAt(space, c.x, c.z, c.y); if (!b) return false;
    c.dx = b.belt[0]; c.dz = b.belt[1]; c.x += c.dx * CAR.speed * dt; c.z += c.dz * CAR.speed * dt;
    // 옆으로 꺾이면 도로 가운데로 붙는다
    if (c.dx) c.z += ((b[2] + b[5]) / 2 - c.z) * Math.min(1, dt * 6); else c.x += ((b[0] + b[3]) / 2 - c.x) * Math.min(1, dt * 6);
    return !!roadAt(space, c.x, c.z, c.y);
  }
  // 자동차가 차지하는 칸 (달리는 쪽으로 길다)
  const carBox = c => { const a = c.dx ? CAR.len / 2 : .8, b = c.dz ? CAR.len / 2 : .8; return [c.x - a, c.y, c.z - b, c.x + a, c.y + 1.3, c.z + b]; };
  // 한 축으로 움직일 수 있는 만큼만 움직인다
  function slide(space, p, a, d) {
    if (!d) return 0;
    const me = bodyBox(p), q = (a + 1) % 3, w = (a + 2) % 3, e = 1e-4, sink = p.sink || 0, m = .1, lo = [me[0] - m, me[2] - m], hi = [me[3] + m, me[5] + m];
    if (a !== 1) { const k = a === 0 ? 0 : 1; if (d > 0) hi[k] += d; else lo[k] += d; }   /* 움직이는 쪽으로 늘린 범위 안의 블록만 */
    for (let b of space.near('s', lo[0], lo[1], hi[0], hi[1])) {
      if (sink && b.snow) b = [b[0], b[1], b[2], b[3], Math.max(b[1], b[4] - sink), b[5]];
      if (me[q] >= b[q + 3] - e || me[q + 3] <= b[q] + e || me[w] >= b[w + 3] - e || me[w + 3] <= b[w] + e) continue;
      if (d > 0) { const g = b[a] - me[a + 3]; if (g > -.06 && g < d) d = Math.max(0, g); }
      else { const g = b[a + 3] - me[a]; if (g < .06 && g > d) d = Math.min(0, g); }
    }
    p[a === 0 ? 'x' : a === 1 ? 'y' : 'z'] += d;
    return d;
  }
  const stuck = (space, p) => space.hits(bodyBox(p));
  // (nx,nz) 쪽에 바로 붙은 벽이 높이 y0~y1 에 있는가
  function wall(space, p, nx, nz, y0, y1) {
    const r = .16, x = p.x + nx * r, z = p.z + nz * r, w = HALF - .03;
    const box = [x - w, p.y + y0, z - w, x + w, p.y + y1, z + w]; return space.near('s', box[0], box[2], box[3], box[5]).some(b => !b.slick && over(box, b));
  }
  const ladderAt = (space, p, nx, nz) => { const r = .16, x = p.x + nx * r, z = p.z + nz * r, w = HALF - .03, box = [x - w, p.y + .2, z - w, x + w, p.y + 1.2, z + w]; return space.near('s', box[0], box[2], box[3], box[5]).some(b => b.ladder && over(box, b)); };
  // (nx,nz) 쪽 턱이 손 닿는 높이면 얼마나 올라가야 넘는지 (못 넘으면 0)
  const LEDGE = 1.3;
  function ledge(space, p, nx, nz, max = LEDGE) {
    const x = p.x + nx * .16, z = p.z + nz * .16;
    if (!space.hits(bodyBox({ x, y: p.y, z }))) return 0;
    const t = { x: p.x, y: p.y, z: p.z }, up = slide(space, t, 1, max);
    for (let h = .1; h <= up + 1e-6; h += .1) if (!space.hits(bodyBox({ x, y: p.y + h, z }))) return h;
    return 0;
  }
  const beltUnder = (space, p) => { const me = bodyBox(p); for (const b of space.near('s', me[0], me[2], me[3], me[5])) if (b.belt && Math.abs(me[1] - b[4]) < .03 && me[0] < b[3] && me[3] > b[0] && me[2] < b[5] && me[5] > b[2]) return b.belt; return null; };
  // 발밑이 얼음인가
  const onIce = (space, p) => { const me = bodyBox(p); for (const b of space.near('s', me[0], me[2], me[3], me[5])) if (b.ice && Math.abs(me[1] - b[4]) < .03 && me[0] < b[3] && me[3] > b[0] && me[2] < b[5] && me[5] > b[2]) return true; return false; };
  // 눈: 위에 서 있으면 조금씩 꺼지고, 몸이 눈 속에 있으면 그만큼은 막히지 않는다
  function sinkIn(space, p, dt) {
    const me = bodyBox(p); let inside = 0, on = null;
    for (const b of space.near('n', me[0], me[2], me[3], me[5])) { if (!(me[0] < b[3] && me[3] > b[0] && me[2] < b[5] && me[5] > b[2]) || b[1] > p.y + .01) continue; inside = Math.max(inside, b[4] - p.y); if (p.ground && Math.abs(p.y - Math.max(b[1], b[4] - (p.sink || 0))) < .03 && b[4] > p.y - .01) on = b; }
    p.sink = on ? Math.min(on[4] - on[1], Math.max(inside, p.sink || 0) + SINK * dt) : Math.max(0, inside);
    if (on) { const to = Math.max(on[1], on[4] - p.sink); if (to < p.y) { slide(space, p, 1, to - p.y); p.ground = true; } }   // 꺼진 만큼 몸도 내려간다
  }
  const hop = h => Math.sqrt(2 * GRAV * (h + .12));
  // 젤리: 닿은 면의 반대쪽으로 튕겨 낸다. 위에 서면 높이 튀어 오른다
  const JELLY = { up: 17, side: 14, lift: 6 };   // 가속패드만큼 세게
  function jellyHit(space, p) {
    const s = SZ(p), w = HALF * s + .05, h = (p.h || H) * s, me = [p.x - w, p.y - .05, p.z - w, p.x + w, p.y + h + .05, p.z + w];
    for (const b of space.near('j', me[0], me[2], me[3], me[5])) {
      if (!over(me, b, 0)) continue;
      if (p.y >= b[4] - .08) return { n: [0, 1, 0], id: b.id };
      if (p.y + h <= b[1] + .08) return { n: [0, -1, 0], id: b.id };
      let nx = p.x - Math.max(b[0], Math.min(b[3], p.x)), nz = p.z - Math.max(b[2], Math.min(b[5], p.z)); if (Math.hypot(nx, nz) < 1e-4) { nx = p.x - (b[0] + b[3]) / 2; nz = p.z - (b[2] + b[5]) / 2; }
      const l = Math.hypot(nx, nz) || 1; return { n: [nx / l, 0, nz / l], id: b.id };
    }
    return null;
  }
  const makeBody = (x, y, z) => ({ gust: 0, sink: 0, x, y, z, vx: 0, vy: 0, vz: 0, kx: 0, kz: 0, ground: true, h: H, sl: 0, rest: 0, sx: 0, sz: 0, duckHeld: false, wantSlide: false, climb: null, noClimb: 0, jumpHeld: false, climbing: 0 });
  // i: { f 앞, s 오른쪽 (-1~1), yaw, jump, run, slow, duck 앉기, mul 빠르기 배율, grip 벽 타는 빠르기 배율 }
  function step(space, p, i, dt) {
    const press = i.jump && !p.jumpHeld; p.jumpHeld = !!i.jump; const was = p.ground;
    if (i.duck && !p.duckHeld) p.wantSlide = true; if (!i.duck) p.wantSlide = false; p.duckHeld = !!i.duck; p.rest = Math.max(0, p.rest - dt);
    p.noClimb = Math.max(0, p.noClimb - dt); p.climbing = 0;
    const sy = Math.sin(i.yaw), cy = Math.cos(i.yaw), sea = seaOf(space), goo = sea !== undefined && p.y < sea - .02; p.goo = goo; p.wetY = goo ? sea : undefined; if (goo) p.climb = null; const cold = !!(space.lakes && space.lakes.length) && inWater(space, p); p.cold = cold;   // 초코에 빠지면 아무것도 못 붙잡는다
    if (p.climb) {
      const [nx, nz] = p.climb;
      p.vx = p.vy = p.vz = 0; p.ground = false;
      if (press) {                             // 벽을 차고 뒤로 뛰기
        p.climb = null; p.noClimb = .3; p.vx = -nx * 6.5; p.vz = -nz * 6.5; p.vy = JUMP; return;
      }
      const h = i.f > 0 && ledge(space, p, nx, nz, .6);
      if (h) { p.climb = null; p.noClimb = .45; p.vx = nx * 2.4; p.vz = nz * 2.4; p.vy = hop(h); return; }   // 꼭대기가 손에 닿으면 바로 올라선다
      const y0 = p.y, x0 = p.x, z0 = p.z;
      const C = CLIMB * (i.grip || 1);
      slide(space, p, 1, i.f * C * dt);
      slide(space, p, 0, -nz * i.s * C * .7 * dt); slide(space, p, 2, nx * i.s * C * .7 * dt);
      slide(space, p, 0, nx * .1); slide(space, p, 2, nz * .1);
      p.climbing = Math.hypot(p.x - x0, p.y - y0, p.z - z0) / dt;
      if (i.f < 0 && p.y === y0) { p.climb = null; p.noClimb = .2; return; }   // 바닥에 닿음
      if (!wall(space, p, nx, nz, 0, .35) && !wall(space, p, nx, nz, .9, 1.25)) {
        p.climb = null;
        if (i.f > 0) { p.vx = nx * 2.4; p.vz = nz * 2.4; p.vy = 1.2; p.noClimb = .15; }   // 턱을 넘어 올라서기
      }
      return;
    }
    // 달리다가 앉으면 미끄러진다. 공중에서 눌렀으면 땅에 닿을 때
    if (p.ground && p.wantSlide) {   // 미끄러지는 중에 다시 눌러도 늘어나지 않는다. 끝난 뒤 잠깐 쉬어야 다시
      const v = Math.hypot(p.vx, p.vz); p.wantSlide = false;
      if (p.sl <= 0 && i.run && !i.slow && v > WALK * 1.1 && p.rest <= 0) { p.sl = SLIDE.time; p.rest = SLIDE.time + SLIDE.rest; p.sx = p.vx / v; p.sz = p.vz / v; }
    }
    if (p.sl > 0 && (!p.ground || press || i.slow)) { p.sl = 0; p.rest = SLIDE.rest; }
    if (i.duck || p.sl > 0) p.h = LOW; else if (isLow(p) && !space.hits(bodyBox({ x: p.x, y: p.y, z: p.z, big: p.big }), p.sink)) p.h = H;   // 머리 위가 막혀 있으면 못 일어난다
    const thick = space.slowAt ? space.slowAt(bodyBox(p)) : 1;   // 낮은나무·눈 속에선 느리다
    const top = (goo ? SEA.slow : 1) * (cold ? WATER.slow : 1) * thick * (i.slow || (isLow(p) && p.ground ? DUCK : i.run ? RUN : WALK) * (i.mul || 1)), slip = !!mapOf(space).ice, iced = p.ground && onIce(space, p), skate = iced || (slip && !p.ground && Math.hypot(p.vx, p.vz) > top + .5), k = 1 - Math.exp(-dt * (p.ground ? 16 : slip ? 1.2 : 6)), fade = Math.exp(-dt * (iced ? 1 : 6));   // 설산은 공중에서도 방향을 거의 못 튼다
    let mx = sy * i.f - cy * i.s, mz = cy * i.f + sy * i.s; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    if (p.gust > 0) { p.gust -= dt; mx *= .1; mz *= .1; p.sl = 0; }   // 바람에 휘말리면 거의 못 버틴다
    if (skate) { const a = (p.ground ? ICE.acc : ICE.acc * .25) * top / RUN * dt, d = Math.exp(-dt * ICE.drag); p.vx = (p.vx + mx * a) * d; p.vz = (p.vz + mz * a) * d; const v = Math.hypot(p.vx, p.vz); if (v > ICE.max) { p.vx *= ICE.max / v; p.vz *= ICE.max / v; } }   // 얼음 위: 속도가 쌓이기만 한다
    else { p.vx += (mx * top - p.vx) * k; p.vz += (mz * top - p.vz) * k; } p.kx *= fade; p.kz *= fade;
    if (p.sl > 0) { p.sl = Math.max(0, p.sl - dt); const v = SLIDE.slow + (SLIDE.fast - SLIDE.slow) * p.sl / SLIDE.time; p.vx = p.sx * v; p.vz = p.sz * v; if (!p.sl) p.rest = SLIDE.rest; }
    if (p.ground && !goo) p.gooHop = 0; if (press && !p.ground && goo && sea - p.y < .5 && !p.gooHop) { p.vy = JUMP; p.sink = 0; p.gooHop = 1; }   /* 빠져나오는 점프는 땅을 밟기 전까지 한 번만 (연타로 버티기 막기) */   // 막 빠졌을 땐 뛰어서 빠져나올 수 있다
    if (press && p.ground) { p.vy = Math.max(JUMP * (SZ(p) > 1 ? 1.3 : 1) * (p.hopK || 1), p.sink ? hop(p.sink + .1) : 0, cold ? hop(WATER.out) : 0); p.ground = false; }   // 눈 속에서 뛰면 눈 위로 올라선다
    const bo = p.bt > 0 ? BOOST * Math.min(1, p.bt / .5) : 0; if (bo) p.bt -= dt;   // 가속패드가 밀어 주는 빠르기 (차츰 사라진다)
    const belt = p.ground && p.sl <= 0 ? beltUnder(space, p) : null;   // 도로 위에선 실려 간다
    const dx = (p.vx + p.kx + (bo && p.bd[0] * bo) + (belt ? belt[0] * BELT : 0)) * dt, dz = (p.vz + p.kz + (bo && p.bd[1] * bo) + (belt ? belt[1] * BELT : 0)) * dt, from = { x: p.x, y: p.y, z: p.z, h: p.h };
    const ax = slide(space, p, 0, dx), az = slide(space, p, 2, dz);
    if (p.ground && (Math.abs(ax - dx) > 1e-5 || Math.abs(az - dz) > 1e-5)) {
      // 낮은 턱은 걸어서 올라간다
      const t = { ...from, big: p.big }, up = STEP * Math.max(1, SZ(p)); slide(space, t, 1, up); const bx = slide(space, t, 0, dx), bz = slide(space, t, 2, dz); slide(space, t, 1, -up);
      if (Math.hypot(bx, bz) > Math.hypot(ax, az) + 1e-4) { p.x = t.x; p.y = t.y; p.z = t.z; }
    }
    if (p.sl > 0 && Math.hypot(p.x - from.x, p.z - from.z) < Math.hypot(dx, dz) * .3) { p.sl = 0; p.rest = SLIDE.rest; }   // 벽에 부딪히면 멈춘다
    if (bo && Math.hypot(p.x - from.x, p.z - from.z) < Math.hypot(dx, dz) * .2) p.bt = 0;
    if (Math.abs(p.kx) + Math.abs(p.kz) < .1) { p.kx = p.kz = 0; if (dt > 0) { if (p.x === from.x) p.vx = 0; if (p.z === from.z) p.vz = 0; } }
    p.vy -= GRAV * dt * (goo ? .1 : 1);
    if (goo && p.vy < -SEA.sink) p.vy += (-SEA.sink - p.vy) * (1 - Math.exp(-dt * 16));   // 초코 속에선 천천히 가라앉는다
    const want = p.vy * dt, got = slide(space, p, 1, want);
    p.ground = want < 0 && got > want + 1e-7;
    if (got !== want) p.vy = 0;
    // 땅에 붙어 걷다가 낮은 턱을 내려가면 떨어지지 않고 바로 내려선다 (언덕·계단을 내려갈 때 몸이 뜨지 않게)
    if (was && !p.ground && !press && p.vy <= 0 && !goo && !p.climb && !(p.bt > 0)) { const t = { x: p.x, y: p.y, z: p.z, h: p.h, big: p.big }, d = slide(space, t, 1, -STEP); if (d > -STEP + 1e-6) { p.y = t.y; p.ground = true; p.vy = 0; } }
    if (space.snow.length || p.sink) sinkIn(space, p, dt);
    if (space.jelly.length) {
      p.jt = Math.max(0, (p.jt || 0) - dt); const j = !(p.jt > 0) && jellyHit(space, p);
      if (j) {
        p.jt = .2; p.jellied = j.id || -1; p.climb = null; p.noClimb = .3; p.sl = 0; const [nx, ny, nz] = j.n;
        if (ny > 0) { p.vy = JELLY.up; p.ground = false; } else if (ny < 0) p.vy = Math.min(p.vy, -3);
        else { p.bt = .9; p.bd = [nx, nz]; p.vx = nx * JELLY.side * .5; p.vz = nz * JELLY.side * .5; p.vy = Math.max(p.vy, JELLY.lift); p.ground = false; }   // 가속패드처럼 쭉 밀어 낸다
      }
    }
    // 점프패드를 밟으면 높이 튀어 오르고, 가속패드를 밟으면 화살표 쪽으로 쏜살같이 나간다
    if (p.ground) {
      const me = bodyBox(p), on = space.near('s', me[0], me[2], me[3], me[5]).filter(b => (b.pad || b.boost) && Math.abs(me[1] - b[4]) < .02 && me[0] < b[3] && me[3] > b[0] && me[2] < b[5] && me[5] > b[2]), go = on.find(b => b.boost);
      if (go) { if (!(p.bt > .5)) p.boosted = true; p.bt = .9; p.bd = go.boost; }
      if (on.some(b => b.pad)) { p.vy = PAD; p.ground = false; p.sl = 0; p.noClimb = .25; p.padded = true; }
    }
    // 공중에서 벽을 보고 앞으로 가면: 넘을 만한 높이면 손 짚고 넘고, 더 높으면 (다 뛰어오른 뒤) 달라붙는다
    if (!goo && i.f > 0 && p.noClimb <= 0 && (!p.ground || !isLow(p))) {
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (sy * nx + cy * nz <= .6) continue;
        if (ladderAt(space, p, nx, nz)) { p.climb = [nx, nz]; p.ground = false; p.vx = p.vy = p.vz = p.kx = p.kz = 0; break; }   // 사다리는 땅에서도 바로 탄다
        if (p.ground) continue;
        const h = ledge(space, p, nx, nz); if (h) { p.vy = Math.max(p.vy, hop(h)); p.noClimb = .45; break; }
        if (!i.slow && !isLow(p) && p.vy < 1 && wall(space, p, nx, nz, .9, 1.25)) { p.climb = [nx, nz]; p.vx = p.vy = p.vz = p.kx = p.kz = 0; break; }
      }
    }
  }

  const dir = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  function rayBox(o, d, b) {
    let t0 = 0, t1 = 1e9, ax = -1;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < b[a] || o[a] > b[a + 3]) return null; continue; }
      let n = (b[a] - o[a]) / d[a], f = (b[a + 3] - o[a]) / d[a]; if (n > f) [n, f] = [f, n];
      if (n > t0) { t0 = n; ax = a; } if (f < t1) t1 = f;
      if (t0 > t1) return null;
    }
    return { t: t0, ax };
  }
  // 건설물과 바닥에 닿는 곳 (안 닿으면 n 이 null)
  // see = 눈으로 보기 (수풀·나뭇잎도 가린다), move = 몸이 부딪히는 것만. 아니면 총알
  function ray(space, o, d, max, what) {
    let best = { t: max, n: null, id: 0 };
    space.walk(what === 'see' ? 'v' : what === 'move' ? 's' : 'h', o, d, max, b => {
      const h = rayBox(o, d, b);
      if (h && h.ax >= 0 && (h.t < best.t || (h.t === best.t && best.n && b._o < best.o))) { const n = [0, 0, 0]; n[h.ax] = d[h.ax] > 0 ? -1 : 1; best = { t: h.t, n, id: b.id, o: b._o }; }
      return best.t;
    });
    delete best.o; return best;
  }
  // 날아가는 무기: 어디서 어떤 속도로 나가는가. c = 모은 정도(0~1)
  function launch(space, p, yaw, pt, g, c = 1) {
    const P = g.proj, d = dir(yaw, pt), e = [p.x, p.y + eye(p), p.z], sp = P.min ? P.min + (P.speed - P.min) * c : P.speed;
    if (P.grav > 5) return { o: [e[0], e[1] - .1, e[2]], v: [d[0] * sp, d[1] * sp + (P.lift || 0), d[2] * sp] };
    const o = [p.x, p.y + gunAt(p), p.z], t = ray(space, e, d, 60).t, v = d.map((q, k) => e[k] + q * t - o[k]), l = Math.hypot(...v); return { o, v: v.map(q => q / l * sp) };
  }
  // 블랙홀이 몸을 끌어당긴다. f: { x, y, z, r }
  function pull(b, f, dt) {
    const v = [f.x - b.x, f.y - b.y - .9, f.z - b.z], d = Math.hypot(...v); if (d > f.r || d < .05) return; const k = 1 - d / f.r, a = (14 + 60 * k) * Math.min(1, d / .6);
    b.kx += v[0] / d * a * dt; b.kz += v[2] / d * a * dt;
    if (k > .35) { b.climb = null; b.noClimb = .2; b.sl = 0; b.vy = Math.max(-5, Math.min(6, b.vy + (GRAV + v[1] * 9 - b.vy * 3) * dt)); if (v[1] > .2) b.ground = false; }
  }
  const fly = (b, dt) => { b.vy -= b.grav * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; };
  // 튕기는 광선이 지나는 점들. stop(o, d, t) 이 거리를 주면 거기서 멈춘다
  function bounce(space, o, d, times, stop) {   // (총알처럼 막힌다)
    const pts = [o]; let left = 70;
    for (let i = 0; i <= times; i++) {
      const h = ray(space, o, d, left), s = stop && stop(o, d, h.t); const t = s ? s : h.t;
      o = o.map((q, k) => q + d[k] * t); pts.push(o); left -= t; if (s || !h.n || left <= 0) return { pts, id: s ? 0 : h.id };
      if (i === times) return { pts, id: h.id };
      const n = h.n; d = d.map((q, k) => n[k] ? -q : q); o = o.map((q, k) => q + n[k] * .002);
    }
  }
  // 사람 맞히기: 머리(공)와 몸통
  function rayBody(o, d, p) {
    const c = [p.x - o[0], p.y + eye(p) - o[1], p.z - o[2]], m = c[0] * d[0] + c[1] * d[1] + c[2] * d[2];
    const q = c[0] * c[0] + c[1] * c[1] + c[2] * c[2] - m * m; let head = null;
    const s = SZ(p), hr = .235 * s, bw = .25 * s; if (m > 0 && q < hr * hr) head = m - Math.sqrt(hr * hr - q);
    const b = rayBox(o, d, [p.x - bw, p.y, p.z - bw, p.x + bw, p.y + eye(p) - .22 * s, p.z + bw]);
    if (head !== null && (!b || head <= b.t)) return { t: head, head: true };
    return b && { t: b.t, head: false };
  }
  // 그 자리에서 떨어지면 닿는 높이
  function floorAt(space, x, z, y) {
    let f = -30; for (const b of space.near('s', x - .11, z - .11, x + .11, z + .11)) if (x > b[0] - .1 && x < b[3] + .1 && z > b[2] - .1 && z < b[5] + .1 && b[4] <= y + .01 && b[4] > f) f = b[4];
    return f;
  }
  // 몸이 들어가 있는 수풀 (롤처럼 수풀 안에 있으면 밖에서는 안 보인다). 없으면 0
  function bushOf(space, p) { const y = p.y + .6; for (const b of space.near('v', p.x, p.z, p.x, p.z)) if (b.soft && b.see && p.x > b[0] && p.x < b[3] && p.z > b[2] && p.z < b[5] && y > b[1] && y < b[4]) return b.id || -1; return 0; }
  // a 가 b 를 볼 수 있나 (수풀만 따진다): b 가 수풀에 있으면 같은 수풀 안이거나 바로 붙어 있어야 보인다
  const bushHides = (space, a, b) => { const q = bushOf(space, b); return !!q && bushOf(space, a) !== q && Math.hypot(a.x - b.x, a.z - b.z) > 1.2; };
  // 떨어진 사람이 돌아올 자리: (x,z) 에서 가까우면서, 발밑과 바로 옆에 패드·도로가 없고 몸이 끼지 않는 곳
  function safeSpot(space, x, z, L) {
    const ok = (px, pz) => {
      const f = floorAt(space, px, pz, 99); if (f < -1) return null; const y = Math.max(0, f), m = .45, me = [px - HALF - m, y - .05, pz - HALF - m, px + HALF + m, y + .05, pz + HALF + m];
      if (space.hits(bodyBox({ x: px, y: y + .001, z: pz }))) return null;
      if (space.near('s', me[0], me[2], me[3], me[5]).some(b => (b.pad || b.boost || b.belt || b.jelly) && over(me, b, 0))) return null;
      return y;
    };
    for (let d = 0; d <= 12; d += .75) for (let i = 0, n = d ? Math.ceil(d * 6) : 1; i < n; i++) {
      const a = i / n * Math.PI * 2, [px, pz] = clampIn(space, x + Math.sin(a) * d, z + Math.cos(a) * d, L), y = ok(px, pz);
      if (y !== null) return { x: px, y, z: pz };
    }
    return { x, y: Math.max(0, floorAt(space, x, z, 99)), z };
  }
  // 붙잡은 사람을 둘 자리 (벽 속으로 들어가지 않게)
  function front(space, p) {
    for (const d of [.62, .45, .3, .15]) {
      const q = { x: p.x + Math.sin(p.yaw) * d, y: p.y, z: p.z + Math.cos(p.yaw) * d };
      if (!stuck(space, q)) return q;
    }
    return { x: p.x, y: p.y, z: p.z };
  }
  // 꾸미기: [이름표, 이름, 값]
  const LOOKS = {
    hat: [['cone', '고깔모자', 200], ['cap', '야구모자', 300], ['beanie', '털모자', 300], ['santa', '산타 모자', 500], ['mohawk', '모히칸', 600], ['tophat', '실크햇', 800], ['alien', '외계인 더듬이', 1000], ['fox', '여우 가면', 1500], ['knight', '기사 투구', 2000], ['crown', '왕관', 2500]],
    top: [],
    cape: [['red', '빨간 망토', 800], ['dark', '검은 망토', 1000], ['royal', '왕의 망토', 2500], ['wings', '천사 날개', 3000]],
    win: [['cheer', '만세', 0], ['wave', '손 흔들기', 200], ['flex', '근육 자랑', 400], ['spin', '빙글빙글', 400], ['dance', '춤', 700], ['flip', '공중제비', 1200]],
  };
  const wearOf = w => { const o = {}; for (const k of ['hat', 'top', 'cape', 'win']) { const v = w && w[k]; o[k] = LOOKS[k].some(e => e[0] === v) ? v : k === 'win' ? 'cheer' : ''; } return o; };
  return { WATER, inWater, LOOKS, wearOf, SEA, LAKE, SWIM, liquidAt, lakeStrips, rayLake, cakeVoid, seaOf, drowned, CELL, cakeGrid, cakeAll, cakeLeft, cakeAt, cakeIn, cakeBall, touchCake, cutCake, JELLY, ROOMSET, bushOf, bushHides, safeSpot, CAR, TRAP, COLD, roadAt, drive, carBox, MAPS, kinds, seatsOf, edge, outside, clampIn, randomIn, HP, SHOVE, ROOM, TALL, HALF, H, LOW, EYE, eye, gunAt, isLow, WALK, RUN, GRID, PIECES, FACE, WEAPONS, power, SEATS, dims, boxesOf, snap, whyNot, makeSpace, makeBody, step, slide, stuck, dir, launch, fly, pull, bounce, bodyBox, ray, rayBody, floorAt, front };
})();
if (typeof module !== 'undefined') module.exports = World;
