// ---------- 무기 표 (서버와 화면이 함께 쓴다). 숫자를 바꾸면 바로 반영된다 ----------
// dmg 데미지, gap 공격 간격(ms), ammo 쓸 수 있는 횟수(없으면 무한), auto 누르고 있으면 계속, n 나올 확률 무게
// 근접: melee 닿는 거리, sweep 앞의 모두, push 밀치는 힘, wall 건설물 데미지, fuel 휘두를 때 횟수가 준다
// 총: spread 퍼짐, pellets 한 번에 몇 발, fall [그대로인 거리, 최저가 되는 거리, 최저 배율], kick 쏜 사람이 밀리는 힘
// proj 가 없는 총·활은 모두 쏘는 순간 맞는다 (날아가는 모습은 보여 주기용)
// 날아가는 것: proj { speed, grav, lift }, boom { radius, smash, push } 터지는 범위. hand 손에 들고 던지는 것
// unit 남은 횟수를 부르는 이름 (없으면 탄환)
// summon 꼬마 소환, sleep 재우는 시간, open 이만큼 날면 저절로 열림, steal 준 데미지로 회복하는 비율
// paint 화면에 묻은 페인트가 남는 시간
// move 들고 있을 때 빠르기, charge 다 모으는 시간, spin 돌기 시작하는 시간, pose 'aim' 총처럼 겨누는 자세
const WEAPONS = {
  fist: { name: '맨손', dmg: 8, gap: 360, melee: 1.15, push: 5.5, wall: 12 },
  knife: { n: 5, name: '칼', dmg: 50, gap: 380, melee: 2.3, move: 1.15, push: 2.5, wall: 34, tip: '빠르고 아픈 근접 무기' },
  katana: { n: 4, name: '일본도', dmg: 70, gap: 560, melee: 3, move: 1.1, push: 2, wall: 50, tip: '길고 한 방이 아픈 칼' },
  bat: { n: 4, name: '야구 방망이', dmg: 40, gap: 750, melee: 2.8, move: 1.05, sweep: true, push: 20, lift: 6, wall: 60, tip: '앞에 있는 모두를 멀리 날려요. 맵 밖으로도!' },
  claws: { n: 4, name: '울버린 발톱', dmg: 24, gap: 170, melee: 2.1, move: 1.15, auto: true, wall: 22, climb: 1.8, two: true, tip: '누르고 있으면 마구 할퀴고, 벽도 빨리 타요' },
  saw: { n: 4, name: '전기톱', dmg: 15, gap: 90, melee: 2.3, auto: true, fuel: true, ammo: 110, unit: '내구도', wall: 34, move: .9, pose: 'aim', tip: '대고 있으면 계속 갈려요. 건설물도 금방 부숴요' },
  duck: { n: 3, name: '러버덕', dmg: 4, gap: 45, melee: 1.9, move: 1.1, auto: true, wall: 2, tip: '약하지만 엄청나게 빨라요. 꽥꽥꽥꽥' },
  shield: { n: 4, name: '방패', dmg: 20, gap: 700, melee: 2, push: 13, wall: 30, ammo: 180, unit: '내구도', guard: true, move: .85, pose: 'aim', tip: '앞에서 오는 공격을 막아요. 좌클릭은 방패치기' },
  bayonet: { n: 4, name: '총검', dmg: 32, gap: 420, ammo: 12, spread: .006, alt: { dmg: 62, gap: 600, melee: 2.9, push: 3, wall: 40 }, tip: '좌클릭 사격, 우클릭 찌르기' },
  pistol: { n: 5, name: '권총', dmg: 24, gap: 220, ammo: 14, spread: .008, tip: '무난하고 정확해요' },
  dual: { n: 4, name: '쌍권총', dmg: 17, gap: 115, ammo: 28, spread: .025, two: true, auto: true, tip: '두 손으로 번갈아 쏴요' },
  smg: { n: 5, name: '기관총', dmg: 11, gap: 90, ammo: 40, spread: .03, auto: true, tip: '누르고 있으면 계속 나가요' },
  vector: { n: 4, name: '벡터', dmg: 8, gap: 45, ammo: 45, spread: .035, auto: true, tip: '엄청난 연사. 대신 금방 부서져요' },
  rifle: { n: 5, name: '소총', dmg: 19, gap: 130, ammo: 30, spread: .012, auto: true, tip: '멀리서도 정확한 연사총' },
  heavy: { n: 4, name: '기관단총', dmg: 18, gap: 85, ammo: 50, spread: .028, auto: true, move: .65, tip: '아주 강하지만 들면 느려져요' },
  minigun: { n: 2, name: '미니건', dmg: 10, gap: 40, ammo: 170, spread: .045, auto: true, move: .45, spin: 700, tip: '잠깐 돌다가 쏟아부어요. 많이 느려져요' },
  shotgun: { n: 5, name: '산탄총', dmg: 11, gap: 800, ammo: 7, spread: .08, pellets: 8, fall: [4, 12, .15], tip: '가까울수록 강해요' },
  sniper: { n: 3, name: '저격총', dmg: 75, gap: 1200, ammo: 5, spread: 0, zoom: 20, tip: '우클릭으로 조준경을 봐요' },
  giant: { n: 1.5, name: '한방포', dmg: 999, gap: 10000, ammo: 3, spread: 0, zoom: 30, move: .7, kick: 9, tip: '맞으면 무조건 한 방. 다시 쏘는 데 10초' },
  laser: { n: 4, name: '레이저총', dmg: 30, gap: 420, ammo: 14, spread: 0, bounce: 4, tip: '건설물과 바닥에 네 번까지 튕겨요' },
  rocket: { n: 3, name: '로켓런처', dmg: 110, gap: 1400, ammo: 3, kick: 14, proj: { speed: 24, grav: 0 }, boom: { radius: 5, smash: 3.4, push: 11 }, move: .8, tip: '크게 터져요. 반동이 아주 세니 맵 끝에선 조심!' },
  cannon: { n: 3, name: '차지캐논', dmg: 105, gap: 400, ammo: 6, charge: 1600, spread: 0, boom: { radius: 4, smash: 3, push: 11 }, tip: '꾹 눌러 모을수록 강해요. 모으는 중엔 못 달려요' },
  bow: { n: 4, name: '활', dmg: 65, gap: 450, ammo: 12, charge: 900, spread: 0, tip: '꾹 눌러 당겼다 놓으세요' },
  staff: { n: 3, name: '마법사 지팡이', dmg: 38, gap: 750, ammo: 12, proj: { speed: 14, grav: 0, home: 16 }, boom: { radius: 2.2, smash: 0, push: 6 }, tip: '마법 구슬이 상대를 쫓아가요' },
  ice: { n: 3, name: '얼음 발사기', dmg: 10, gap: 800, ammo: 8, spread: .004, freeze: 1600, tip: '맞으면 잠깐 꽁꽁 얼어요' },
  flame: { n: 3, name: '화염 방사기', dmg: 3, gap: 100, ammo: 100, unit: '연료', auto: true, cone: 7, burn: 2600, tip: '가까이서 불을 뿜어요. 불이 붙으면 계속 다쳐요' },
  shuriken: { n: 4, name: '수리검', dmg: 24, gap: 260, ammo: 16, auto: true, hand: true, spread: .012, tip: '빠르게 던져요' },
  axe: { n: 4, name: '투척 도끼', dmg: 85, gap: 500, ammo: 1, hand: true, back: true, proj: { speed: 22, lift: 1.5, grav: 12 }, tip: '던진 뒤 주우러 가세요. 남이 주울 수도 있어요' },
  bomb: { n: 4, name: '폭탄', dmg: 130, gap: 500, ammo: 1, hand: true, proj: { speed: 15, lift: 3, grav: 17 }, boom: { radius: 6, smash: 4, push: 10 }, tip: '닿으면 크게 터져요. 나도 다쳐요' },
  molotov: { n: 4, name: '화염병', dmg: 9, gap: 500, ammo: 1, hand: true, proj: { speed: 15, lift: 3, grav: 17 }, field: { kind: 'fire', ms: 7000, r: 2.8 }, tip: '떨어진 곳이 한동안 불타요' },
  flash: { n: 3, name: '섬광탄', dmg: 0, gap: 500, ammo: 1, hand: true, proj: { speed: 17, lift: 3, grav: 17 }, tip: '터질 때 보고 있으면 눈이 멀어요. 나도요!' },
  smoke: { n: 3, name: '연막탄', dmg: 0, gap: 500, ammo: 1, hand: true, proj: { speed: 15, lift: 3, grav: 17 }, field: { kind: 'smoke', ms: 11000, r: 4.2 }, tip: '연기로 시야를 가려요' },
  portal: { n: 3, name: '포탈건', dmg: 0, gap: 450, ammo: 2, tip: '두 곳에 쏘면 서로 이어져요. 두 번 쏘면 부러져요' },
  grenade: { n: 4, name: '유탄 발사기', dmg: 80, gap: 700, ammo: 6, proj: { speed: 22, lift: 2, grav: 14 }, boom: { radius: 4.5, smash: 2.6, push: 9 }, tip: '폭탄을 여섯 번 쏴요. 가까이 쏘면 나도 다쳐요' },
  finger: { n: 3, name: '손가락총', dmg: 14, gap: 260, spread: .012, tip: '빵야! 약하지만 끝없이 쏠 수 있어요' },
  summon: { n: 3, name: '소환술 지팡이', dmg: 9, gap: 1200, ammo: 3, summon: { hp: 45, ms: 20000, max: 3 }, tip: '꼬마 점토인간을 불러요. 알아서 쫓아가 싸워요' },
  sleep: { n: 3, name: '수면총', dmg: 5, gap: 900, ammo: 6, spread: .004, sleep: 4000, tip: '맞으면 4초 동안 잠들어요. 때리면 깨요' },
  hole: { n: 1.5, name: '블랙홀', dmg: 15, gap: 1000, ammo: 1, proj: { speed: 16, grav: 0 }, field: { kind: 'hole', ms: 6000, r: 9 }, open: 1500, tip: '딱 한 발! 주변을 모두 빨아들여요. 나도 조심' },
  blood: { n: 3, name: '피바라기', dmg: 46, gap: 480, melee: 2.7, move: 1.1, push: 2, wall: 40, steal: .6, tip: '준 데미지의 60%만큼 체력이 차요' },
  card: { n: 5, name: '트럼프 카드', dmg: 20, gap: 420, ammo: 13, hand: true, spread: .006, tip: '던질 때마다 무늬가 바뀌어요. ♠강타 ♥회복 ♦폭발 ♣얼음 ★한방',
    suits: [{ mark: '♠ 강타', dmg: 55, n: 5 }, { mark: '♥ 회복', dmg: 25, mend: 35, n: 5 }, { mark: '♦ 폭발', dmg: 55, boom: { radius: 3.2, smash: 2, push: 8 }, n: 5 }, { mark: '♣ 얼음', dmg: 15, freeze: 1400, n: 5 }, { mark: '★ 조커', dmg: 150, n: 1 }] },
  paint: { n: 4, name: '페인트탄', dmg: 9, gap: 240, ammo: 18, spread: .014, auto: true, paint: 5000, tip: '맞은 사람의 화면에 페인트가 튀어요. 여러 번 맞힐수록 안 보여요' },
  // 새 무기
  cane: { n: 4, name: '캔디케인', dmg: 22, gap: 460, melee: 2.5, move: 1.1, push: 3, wall: 30, ammo: 30, unit: '내구도', fuel: true, sharpen: 2.5, tip: '휘두를수록 부서지며 날카로워져요. 데미지가 점점 세져요' },
  glove: { n: 4, name: '글러브', dmg: 28, gap: 360, melee: 1.6, move: 1.15, push: 7.5, wall: 20, two: true, tip: '주먹과 똑같지만 훨씬 아파요' },
  snowball: { n: 4, name: '눈덩이', dmg: 4, gap: 350, ammo: 10, hand: true, proj: { speed: 24, lift: 2, grav: 12 }, knock: 20, tip: '약하지만 맞으면 엄청 멀리 날아가요' },
  mallet: { n: 3, name: '거대 해머', dmg: 85, gap: 1400, melee: 3.2, sweep: true, push: 10, wall: 400, crush: 2.2, move: .8, tip: '느리지만 앞의 모두를 내리쳐요. 건설물은 둘레까지 한 번에 철거' },
  crossbow: { n: 4, name: '석궁', dmg: 55, gap: 950, ammo: 10, spread: 0, knock: 6, tip: '맞으면 조금 밀려나요' },
  revolver: { n: 4, name: '롱배럴 리볼버', dmg: 30, gap: 300, ammo: 12, spread: .002, tip: '총신이 길어서 아주 멀리까지 정확해요' },
  glaive: { n: 4, name: '언월도', dmg: 55, gap: 760, melee: 4.6, sweep: true, push: 6, wall: 45, tip: '긴 날로 크게 휘둘러 앞의 모두를 베요' },
  spear: { n: 4, name: '창', dmg: 60, gap: 620, melee: 5.2, push: 4, wall: 40, tip: '멀리까지 찔러요' },
  pencil: { n: 3, name: '초거대 연필', dmg: 85, gap: 1150, melee: 3.1, push: 3, wall: 90, move: .9, tip: '사람만 한 연필로 내려찍어요' },
  yoyo: { n: 4, name: '요요', dmg: 20, gap: 950, swing: true, proj: { speed: 22, grav: 0, lift: 0 }, yoyo: 10, tip: '던지면 끝까지 갔다가 다시 손으로 돌아와요. 가고 올 때 다 맞아요' },
  lance: { n: 3, name: '랜스', dmg: 30, gap: 300, melee: 3, push: 9, wall: 40, rush: { ms: 1000, cd: 5000 }, tip: '좌클릭을 꾹 누르면 1초 동안 돌진하며 들이받아요 (돌진은 5초에 한 번)' },
  fan: { n: 3, name: '부채', dmg: 22, gap: 1600, ammo: 5, swing: true, proj: { speed: 8, grav: 0, lift: 0 }, twister: { ms: 3200, r: 1.4, lift: 13, push: 8 }, tip: '부채질로 토네이도를 날려요. 휘말리면 하늘로 붕' },
  gauntlet: { n: 1.5, name: '건틀릿', dmg: 0, gap: 2500, ammo: 1, snap: true, pose: 'fist', tip: '손가락을 튕겨 동전을 던져요. 앞면 👍 이면 가장 가까운 사람이, 뒷면 👎 이면 내가 탈락!' },
  greatsword: { n: 3, name: '대검', dmg: 80, gap: 1150, melee: 3.4, sweep: true, push: 9, lift: 3, wall: 90, move: .78, tip: '앞의 모두를 크게 베요. 무거워서 느려요' },
  lasso: { n: 3, name: '올가미', dmg: 6, gap: 900, ammo: 3, unit: '횟수', hand: true, proj: { speed: 21, lift: 1.2, grav: 9 }, yank: true, tip: '맞히면 상대 무기를 빼앗아요' },
  recorder: { n: 3, name: '리코더', dmg: 20, gap: 400, melee: 2, move: 1.1, push: 3, wall: 14, tip: '때릴 때마다 고운 소리가 나요' },
  trip: { n: 3, name: '환각탄', dmg: 0, gap: 500, ammo: 1, hand: true, proj: { speed: 16, lift: 3, grav: 17 }, trip: { ms: 6000, r: 3.2 }, tip: '맞은 사람은 한동안 방향키가 거꾸로 돼요' },
  scythe: { n: 3, name: '낫', dmg: 62, gap: 1250, melee: 4, sweep: true, push: 5, wall: 50, move: .95, tip: '길게 휘둘러 앞의 모두를 베요' },
  flail: { n: 3, name: '철퇴', dmg: 70, gap: 900, swing: true, proj: { speed: 17, lift: 3.5, grav: 20 }, flail: { len: 10 }, move: .8, push: 9, lift: 2.5, wall: 80, tip: '가시 쇠공을 던져 때려요. 던진 쇠공은 다시 주워야 해요' },
  wisp: { n: 3, name: '도깨비불', dmg: 32, gap: 650, swing: true, proj: { speed: 24, grav: 0, lift: 0 }, yoyo: 26, wisp: true, tip: '던져서 맞히면 손으로 돌아와요. 빗나가면 사라져요' },
  santa: { n: 3, name: '산타 폭격', dmg: 45, gap: 1000, ammo: 1, swing: true, santa: { bombs: 14, len: 26, fly: 3600, fall: 16 }, boom: { radius: 3.5, smash: 2.2, push: 9 }, tip: '조준한 곳 위로 산타가 날아와 선물 폭탄을 줄줄이 떨궈요' },
  meteor: { n: 1.5, name: '메테오', dmg: 170, gap: 1000, ammo: 1, swing: true, meteor: 1800, boom: { radius: 9, smash: 6, push: 16 }, tip: '조준한 곳에 거대한 운석이 떨어져요. 나도 조심' },
  blower: { n: 3, name: '선풍기', dmg: 0, gap: 100, ammo: 80, unit: '내구도', auto: true, pose: 'aim', move: .9, wind: { range: 8, push: 12 }, tip: '누르고 있으면 바람으로 밀어내요' },
  vacuum: { n: 3, name: '청소기', dmg: 0, gap: 100, ammo: 80, unit: '내구도', auto: true, pose: 'aim', move: .9, wind: { range: 8, push: 9, pull: true }, tip: '누르고 있으면 앞사람을 빨아들여요' },
  mine: { n: 3, name: '지뢰', dmg: 110, gap: 600, ammo: 1, swing: true, mine: { arm: 1200 }, boom: { radius: 3.6, smash: 2.4, push: 11 }, tip: '놓아 두면 밟은 사람이 터져요. 나도요!' },
  crowbar: { n: 4, name: '지렛대', dmg: 36, gap: 480, melee: 2.3, move: 1.1, push: 4, wall: 80, tip: '건설물을 잘 뜯어내요' },
  lamp: { n: 3, name: '가로등', dmg: 90, gap: 1300, melee: 4.2, narrow: .75, push: 7, lift: 3, wall: 120, move: .75, tip: '사람보다 큰 가로등으로 내리찍어요' },
  rock: { n: 3, name: '짱돌', dmg: 120, gap: 800, ammo: 1, hand: true, proj: { speed: 15, lift: 4.5, grav: 16, fat: .55 }, knock: 12, tip: '엄청 크고 무거운 돌을 던져요' },
  aura: { n: 3, name: '마검', dmg: 35, gap: 750, swing: true, move: 1.05, wall: 30, proj: { speed: 24, grav: 0, lift: 0 }, wave: { len: 16, w: 1.6 }, tip: '휘두르면 검기가 날아가 앞의 모두를 베어요' },
  flip: { n: 4, name: '뒤집개', dmg: 18, gap: 650, melee: 2.4, push: 3, lift: 7, wall: 20, flip: 1700, tip: '맞은 사람이 홀라당 뒤집혀 넘어져요' },
  cat: { n: 3, name: '고양이총', dmg: 5, gap: 55, ammo: 100, unit: '레이저', spread: 0, auto: true, rainbow: true, stream: true, tip: '꾹 누르면 고양이 입에서 무지개 레이저가 지잉 뿜어져 나와요' },
  // 도시의 드럼통·자동차 (떨어지지 않는 무기. 탈락 알림의 이름으로 쓴다)
  barrel: { n: 0, name: '드럼통', dmg: 75, gap: 1, item: true, boom: { radius: 4, smash: 0, push: 10 } },
  car: { n: 0, name: '자동차', dmg: 35, gap: 1, item: true },
  potion: { n: 11, name: '회복약', heal: 50, item: true, gap: 1 }
};
// 맞았을 때 나는 소리의 종류 (칼날·나무 둔기·쇠 둔기·주먹·총알·부드러운 것·얼음·마법)
const thud = (v, y) => { const t = performance.now(); if (t - (v.thudT || 0) < 80) return; v.thudT = t; sound.play('hit_punch', v.x, y, v.z); };   /* 맞을 때 퍽 (한 번에 한 번만) */
const HITSND = (() => { const o = {}, put = (k, l) => l.split(' ').forEach(w => o[w] = k);
  put('blade', 'knife katana claws saw bayonet blood glaive spear greatsword scythe lance shuriken axe card aura'); put('wood', 'bat cane mallet pencil recorder duck yoyo'); put('metal', 'flip crowbar lamp flail shield gauntlet rock');
  put('punch', 'fist glove'); put('bullet', 'pistol dual smg vector rifle heavy minigun shotgun sniper giant revolver crossbow bow finger'); put('soft', 'snowball paint fan car barrel'); put('ice', 'ice cold'); put('magic', 'cat staff laser wisp flame summon sleep');
  return w => o[w] || 'soft'; })();
if (typeof module !== 'undefined') module.exports = WEAPONS;
