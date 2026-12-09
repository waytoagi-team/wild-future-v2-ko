/* ============================================================
   第二幕 · 天亮之后：结伴、留路标、一群人、灯
   ============================================================ */
const DH = (o) => H(Object.assign({ color: INK }, o));
const DP = (o) => P(Object.assign({ color: INK2 }, o));
const DTAG = (o) => TAG(Object.assign({ color: INK3 }, o));
const DAYPOST = { bloom: 0.12, thr: 1.3, vig: 0.1, grain: 0.022, exp: 1, fade: [1, 1, 1, 0] };

/* ---------- 05 路：俯视一条环形的彩虹路，它就是 logo ---------- */
const RING = (() => {
  const k = ROAD_HW / 13.35, Rm = 31.15 * k, n = 257;
  const rb = ribbon(n, (i) => { const a = i / (n - 1) * Math.PI * 2; return { p: [Math.cos(a) * Rm, 0.03, Math.sin(a) * Rm], side: [-Math.cos(a), 0, -Math.sin(a)], n: [0, 1, 0] }; }, ROAD_HW);
  const tile = 50 * k, off = (51.5 - 25) * k;
  return { rb, k, Rm, tile, T: [off, 0, off] };
})();
const LOGO_BOX = { x: 422, y: 445, h: 190 };
const MASK = Pass('mask', `
uniform vec2 uRes,uOff; uniform float uS,uK,uStar; uniform vec4 uBox; uniform vec3 uBg;
float star(vec2 p,float r){ p=abs(p)/r; return pow(p.x,.62)+pow(p.y,.62)-1.; }
void main(){
  vec2 d=vec2(gl_FragCoord.x-uOff.x,(uRes.y-gl_FragCoord.y)-uOff.y)/uS;
  vec2 c=uBox.xy+uBox.z*.5; vec2 q=abs(d-c)-uBox.z*.5+uBox.w; float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-uBox.w;
  float outside=smoothstep(-.6,.6,sd)*uK; vec4 col=vec4(uBg*outside,outside);
  float u=uBox.z/50.; vec2 l=(d-uBox.xy)/u;
  float st=min(star(l-vec2(10.5,10.5),4.3),star(l-vec2(5.5,22.5),2.2)); float a=smoothstep(.06,-.06,st)*uStar*(1.-outside);
  col=col*(1.-a)+vec4(0.,0.,0.,a); o=col;
}`);
scene({
  id: 'way', title: '앞이 보이지 않을 때: 함께 걷고 이정표를 남기기', beats: 2, tx: { mode: TX.fade, dur: 1.4 },
  notes: [
    '앞이 보이지 않을 때, 인류는 언제나 가장 오래되고 확실한 선택을 해 왔습니다. 함께 걷고, 뒤에 오는 사람들을 위해 이정표를 남기는 것입니다. 누군가 끝을 미리 알 필요는 없습니다. 나보다 한 걸음 먼저 간 사람이 그 경험을 기꺼이 나눠 주기만 하면 됩니다.',
    '2023년 봄, AI는 모두의 것이어야 한다고 믿는 사람들이 모여 아주 직관적인 이름의 길을 닦기 시작했습니다. ‘AGI로 가는 길’, WaytoAGI입니다. 우리의 사명은 단 하나입니다. 더 많은 사람들이 AI로 더 강해지도록.',
  ],
  init(S) {
    const r = rng(21); S.crowd = Crowd(46, 4); const pts = [];
    for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, rad = RING.Rm + (r() - 0.5) * ROAD_HW * 1.7; pts.push([Math.cos(a) * rad, Math.sin(a) * rad]); }
    S.crowd.snap(pts);
    S.text('날이 밝은 뒤', DTAG({ x: 150, y: 150, on: 0 }));
    S.text('앞이 보이지 않을 때,\n사람은 아주 오래된\n일을 합니다.', DH({ x: 146, y: 196, size: 96, on: 0, delay: 1.2 }));
    S.text('함께 걷고, 뒤에 오는 사람들을 위해 이정표를 남기는 것.', DP({ x: 152, y: 620, size: 36, color: INK, on: 0, delay: 3.0 }));
    S.text('2023년 봄부터, 함께 닦아 온 하나의 길.', DP({ x: 960, y: 690, size: 36, align: 'c', on: 1, delay: 4.6 }));
    S.text('더 많은 사람들이 AI로 더 강해지도록.', DH({ x: 960, y: 766, size: 58, align: 'c', on: 1, delay: 5.2 }));
  },
  draw(S) {
    const L = LOOK.day, c = S.cam, k = E.io5((S.since(1) - 0.2) / 3.4), T = RING.T;
    const pxu = LOGO_BOX.h / RING.tile, H2 = RING.tile / (2 * Math.tan(10 * Math.PI / 180)) * 1080 / LOGO_BOX.h;
    const cx = T[0] - (960 - (LOGO_BOX.x + LOGO_BOX.h / 2)) / pxu, cz = T[2];
    const a = 0.5 + S.t * 0.02, low = [Math.sin(a) * 34, 8.5, -Math.cos(a) * 34];
    c.pos = V3.lerp(low, [cx, H2, cz], k); c.at = V3.lerp([-19, 0, -3], [cx, 0, cz], k); c.up = V3.norm(V3.lerp([0, 1, 0], [0, 0.02, 1], Math.pow(k, 0.6))); c.fov = lerp(40, 20, k); c.far = 20000;
    c.update(VIEW.w / VIEW.h);
    const Lk = mixLook(L, Object.assign({}, L, { fog: 0, gvar: 0, sunCol: [0, 0, 0], haze: [0, 0, 0, 5] }), k);
    drawSky(S, Lk);
    drawRoad(S, RING.rb, Lk, { pulse: 0 });
    S.crowd.draw(S, Lk, { count: k > 0.55 ? 0 : 46 });
    S.k = k;
    Object.assign(S.post, DAYPOST, { fade: [1, 1, 1, 1 - sat(S.t / 1.6)] });
  },
  over(S) {
    const k = S.k, m = sat((k - 0.82) / 0.18), f = E.io((S.since(1) - 3.9) / 1.2);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    MASK.run({ uRes: [VIEW.w, VIEW.h], uOff: [VIEW.ox, VIEW.oy], uS: VIEW.s, uK: m, uStar: E.back((S.since(1) - 3.5) / 0.7), uBox: [LOGO_BOX.x, LOGO_BOX.y, LOGO_BOX.h, LOGO_BOX.h * 8 / 50], uBg: hex('#F5F5F2') });
    drawImg(LOGO.big, LOGO_BOX.x, LOGO_BOX.y, LOGO_BOX.h, f, 0);
    cornerLogo(S, false, S.beat === 0 ? sat(S.t - 1.5) : 1 - sat(S.since(1) / 0.6));
  },
});

/* ---------- 06 起点：一页笔记，后来的人一页一页往前铺 ---------- */
scene({
  id: 'origin', title: '한 페이지의 노트가 길이 되기까지', beats: 2, tx: { mode: TX.slats, dur: 1.5 },
  notes: [
    '이 길의 시작은 아주 소박했습니다. 2023년 4월 26일, AI 자료를 정리한 한 페이지의 학습 노트가 모두에게 공개되었습니다. 곧 다양한 분야의 사람들이 자발적으로 참여하기 시작했습니다. 누군가는 입문 튜토리얼을 보태고, 누군가는 최신 도구를 정리하며, 또 누군가는 직접 겪은 시행착오를 가이드로 남겼습니다.',
    '3년 반이 지난 지금, 그 한 페이지들이 쌓여 아시아를 대표하는 오픈소스 AI 지식 커뮤니티로 성장했습니다. 누적 학습자 천만 명 이상, 지식베이스 방문 1억 회 돌파, 전 세계 8개국 52개 도시에서 600회 이상의 오프라인 밋업과 워크숍이 열렸습니다. 모든 한 페이지는 한 걸음 먼저 걸어간 사람이, 뒤따르는 사람에게 건네는 선물입니다.',
  ],
  init(S) {
    const r = rng(31), N = 6 * 96; S.bx = Boxes(N); S.cell = [];
    for (let i = 0; i < N; i++) { const ln = i % 6, row = Math.floor(i / 6); S.cell.push({ t: [(ln - 2.5) * 1.4, 0.03, row * 1.52], col: PALRGB[ln], d: row * 0.045 + r() * 0.5, from: [(r() - 0.5) * 26, 7 + r() * 12, (r() - 0.3) * 14], ax: V3.norm([r() - 0.5, r() - 0.5, r() - 0.5]), sp: (r() - 0.5) * 9 }); }
    S.first = 2;
    S.text('2023.04.26', DTAG({ x: 150, y: 150, on: 0 }));
    S.text('시작은,\n공개된 {a:한 페이지}의 노트.', DH({ x: 146, y: 196, size: 96, accent: '#E5343F', on: 0, delay: 0.6 }));
    S.text('뒤따라온 사람들이 한 페이지, 또 한 페이지를 채워 넣었습니다.', DP({ x: 152, y: 500, size: 34, on: 0, delay: 1.8 }));
    S.text('3년 반이 지난 지금', DTAG({ x: 150, y: 150, on: 1 }));
    S.text('그 노트들이 모여\n하나의 길이 되었습니다.', DH({ x: 146, y: 196, size: 92, on: 1, delay: 0.4 }));
    const nums = [['1,000만+', '학습자'], ['1억+', '지식베이스 방문'], ['600+', '온·오프라인 행사'], ['52개 도시 · 8개국', '함께 배우는 사람들']];
    nums.forEach((n, i) => { S.text(n[0], NUM({ x: 150, y: 458 + i * 98, size: 60, color: INK, on: 1, delay: 2.2 + i * 0.35 })); S.text(n[1], DP({ x: 690, y: 482 + i * 98, size: 30, on: 1, delay: 2.4 + i * 0.35 })); });
    S.text('모든 한 페이지는 먼저 한 걸음 걸어간 사람이, 뒤따르는 사람에게 남긴 기록입니다. (WaytoAGI 공식 집계, 2026년 기준)', NOTE({ x: 152, y: 990, color: INK3, on: 1, delay: 4.2 }));
  },
  draw(S) {
    const L = LOOK.day, c = S.cam, b = S.bx, t0 = S.since(0), t1 = S.since(1);
    for (let i = 0; i < b.n; i++) {
      const q = S.cell[i], isFirst = i === S.first, e = isFirst ? E.o5((t0 - 0.2) / 1.4) : E.o5((t1 - 0.3 - q.d) / 1.5), paint = isFirst ? E.io((t1 - 0.4) / 1) : E.io((t1 - 1.6 - q.d) / 0.9);
      const p = V3.lerp(V3.add(q.t, q.from), q.t, e), sc = e > 0 ? 1 : 0;
      b.set(i, p, [1.3 * sc, 0.05, 1.42 * sc], V3.lerp([0.985, 0.985, 0.975], q.col, paint), 0, quatAxis(q.ax, (1 - e) * q.sp));
    }
    b.flush();
    const k = E.io5(t1 / 4.2);
    c.pos = V3.lerp([7.5, 3.6, -6.5], [13, 12, -22], k); c.at = V3.lerp([3.4, 0, 1.2], [9, 0, 44], k); c.up = [0, 1, 0]; c.fov = lerp(36, 46, k); c.update(VIEW.w / VIEW.h);
    drawSky(S, L);
    b.draw(S, L, { edge: 9, fog: 1.2 });
    Object.assign(S.post, DAYPOST);
  },
  over(S) { cornerLogo(S, false, 1); },
});

/* ---------- 07 一群人：一千四百个小人，排出他们一起做过的事 ---------- */
scene({
  id: 'crowd', title: '걸어가는 사람이 많아지면', beats: 3, tx: { mode: TX.bands, dur: 1.7 },
  notes: [
    '원래 땅 위에는 길이 없었다. 걸어가는 사람이 많아지면, 그것이 곧 길이 된다. 루쉰의 이 말처럼, 화면 속 작은 사람 하나하나는 WaytoAGI 커뮤니티에서 함께 배우고 창작하는 실제 구성원들입니다.',
    '수백, 수천 명의 평범한 사람들이 AI로 함께 창작하면 어떤 일이 벌어질까요? 2024년, 서로 알지 못하던 300여 명의 커뮤니티 멤버가 모여 AI만으로 50여 개 프로그램의 ‘AI 춘완’, 즉 AI 설날 갈라쇼를 완성했습니다. 2025년에는 참여자가 천 명에 달했고, 2026년에는 국영 미디어 플랫폼과 공동 제작하는 무대까지 확장되었습니다.',
    '또 하나, ‘리푸촌’ 프로젝트가 있습니다. 900여 명의 크리에이터가 자발적으로 릴레이 창작에 참여해 만든 오리지널 AI 영상 세계관으로, MIT AI 영화 해커톤에서 최우수 작품상을 수상했습니다. 누구도 월급을 주지 않았습니다. 이 놀라운 결과를 만든 힘은 오직 열정과 호기심, 그리고 같은 길 위에서 주고받은 영감이었습니다.',
  ],
  init(S) {
    const N = 1500, r = rng(41); S.crowd = Crowd(N, 9); S.N = N;
    const g = (s, w) => glyphPoints(s, N, w, FONTS.sans, 5).map((p) => [-p[0] - 24, p[1] + 2]);
    S.forms = [g('길', 30), g('AI 춘완', 50), g('리푸촌', 50)];
    S.scatter = []; for (let i = 0; i < N; i++) S.scatter.push([(r() - 0.5) * 150, (r() - 0.35) * 110]);
    S.text('루쉰 《고향》', DTAG({ x: 150, y: 150, on: 0 }));
    S.text('걸어가는 사람이 많아지면,\n그것이 곧 {a:길}이 된다.', DH({ x: 146, y: 196, size: 90, accent: '#E5343F', on: 0, delay: 0.5 }));
    S.text('화면 속 작은 사람 하나하나는, 커뮤니티의 실제 구성원입니다.', DP({ x: 152, y: 500, size: 34, on: 0, delay: 2.4 }));
    S.text('AI 춘완 (AI 설날 갈라쇼)', DTAG({ x: 150, y: 150, on: 1 }));
    S.text('서로 모르던 사람들이 모여,\n{a:AI 춘완}을 만들었습니다.', DH({ x: 146, y: 196, size: 88, accent: '#E5343F', on: 1, delay: 0.4 }));
    S.text('2024년, 300여 명의 크리에이터, 50여 개 프로그램.\n2025년, 약 1,000명 참여.\n2026년, 국영 미디어 플랫폼 공동 제작.', DP({ x: 152, y: 495, size: 32, lead: 1.7, on: 1, delay: 1.8 }));
    S.text('리푸촌 (상식을 깨는 마을)', DTAG({ x: 150, y: 150, on: 2 }));
    S.text('900명이 함께,\n하나의 {a:마을}을 세웠습니다.', DH({ x: 146, y: 196, size: 88, accent: '#E5343F', on: 2, delay: 0.4 }));
    S.text('900명이 공동 창작한 오리지널 AI IP,\nMIT AI 영화 해커톤 Best Video 수상.\n누구도 월급을 주지 않았습니다. 그저 같은 길을 걸었을 뿐입니다.', DP({ x: 152, y: 495, size: 32, lead: 1.7, on: 2, delay: 1.8 }));
    S.text('WaytoAGI 공식 소개 및 3주년 기념 기록 기준 (2026).', NOTE({ x: 152, y: 990, color: INK3, on: [1, 2], delay: 3.4 }));
  },
  enter(S, settled) { S.crowd.snap(S.scatter); S.formed = -1; if (settled) { S.crowd.snap(S.forms[S.beat]); S.formed = S.beat; } },
  draw(S) {
    const L = LOOK.day, c = S.cam;
    if (S.formed !== S.beat) { S.crowd.form(S.forms[S.beat], S.beatAt[S.beat] + 0.5, 1.6); S.formed = S.beat; }
    c.pos = [0, 74 + Math.sin(S.t * 0.1) * 1.5, -56]; c.at = [0, 0, 3]; c.up = [0, 1, 0]; c.fov = 42; c.update(VIEW.w / VIEW.h);
    drawSky(S, L);
    S.crowd.draw(S, L, { dur: 2.6 });
    Object.assign(S.post, DAYPOST);
  },
  over(S) { cornerLogo(S, false, 1); },
});

/* ---------- 08 灯：黄昏，路上全是提灯的人，一直排到墙上 ---------- */
scene({
  id: 'lights', title: '누구도 혼자 갈 필요는 없습니다', beats: 2, tx: { mode: TX.burn, dur: 2.0, col: [1.6, 0.7, 0.3] },
  notes: [
    '다시 처음의 그 길로 돌아와 보겠습니다. 하늘로 치솟는 이 길은 여전히 가파르고 빠르지만, 이제 길 위에는 수천 개의 따뜻한 등불이 켜져 있습니다. 등불 하나하나가 당신보다 조금 먼저 출발한 동료입니다. 미래는 누구도 기다려 주지 않습니다. 하지만 누구도 혼자 갈 필요는 없습니다.',
    'WaytoAGI에 오신 것을 환영합니다! AI를 막 시작하셨든, 이미 AI로 새로운 가치를 만들고 계시든, 이곳에는 열려 있는 지식과 함께 달릴 글로벌 동료들이 기다리고 있습니다. 지금 화면의 QR 코드를 스캔해 우리와 함께 출발해 보세요. AGI로 가는 길, waytoagi.com.',
  ],
  init(S) {
    const r = rng(51), N = 5200; S.pc = PointCloud(N); S.seed = [];
    for (let i = 0; i < N; i++) {
      const u = r(); S.seed.push([u * u * 2300 + r() * 40, (r() - 0.5) * 7.4, 0.5 + r() * 0.9, 2.2 + r() * 2.6]);
      const warm = r() < 0.8, col = warm ? [1, 0.66 + r() * 0.12, 0.3] : PALRGB[Math.floor(r() * 6)], g = 1.5 + r() * 1.8;
      S.pc.col.set([col[0] * g, col[1] * g, col[2] * g, 0.34 + r() * 0.3], i * 4);
    }
    S.pc.flush('col');
    S.text('미래는 누구도 기다리지 않습니다.', H({ x: 146, y: 180, size: 94, on: 0, delay: 0.6 }));
    S.text('하지만 누구도\n{r:혼자 갈 필요는} 없습니다.', H({ x: 146, y: 180 + 115 * 1.25, size: 96, on: 0, delay: 2.2 }));
    S.text('등불 하나하나는, 당신보다 조금 먼저 출발한 동료입니다.', P({ x: 152, y: 710, size: 36, on: 0, delay: 3.6 }));
    S.text('WaytoAGI에 오신 것을 환영합니다', TAG({ x: 152, y: 196, color: PAPER, on: 1, delay: 0.3 }));
    S.text('함께 출발합시다.', H({ x: 146, y: 248, size: 120, on: 1, delay: 0.4 }));
    S.text('QR 코드를 스캔해 글로벌 AI 커뮤니티에 합류하세요.', P({ x: 152, y: 416, size: 32, color: DIM, on: 1, delay: 1.2 }));
    S.text('waytoagi.com/en', NUM({ x: 150, y: 640, size: 54, w: 500, track: 0.02, on: 1, delay: 1.6 }));
    S.text('감사합니다 · WaytoAGI', TAG({ x: 152, y: 972, on: 1, delay: 2.2 }));
    S.text('QR 스캔 · 지금 함께하기', TAG({ x: 1620, y: 626, size: 22, align: 'c', color: PAPER, on: 1, delay: 2.0 }));
    S.text('이 프레젠테이션의 모든 프레임은 실시간 WebGL로 렌더링됩니다 (' + ASSET.loc + '줄 코드).', NOTE({ x: 1770, y: 984, align: 'r', on: 1, delay: 3.0 }));
  },
  draw(S) {
    const L = mixLook(LOOK.dusk, LOOK.night, E.io(S.since(1) / 4) * 0.55), c = S.cam;
    const s = CURVE.sNow - 330 + S.t * 1.1;
    rideCam(c, s, 2.4, 0, 80, 9); c.pos[0] = 2.4; c.at[0] = 34; c.fov = 50; c.update(VIEW.w / VIEW.h);
    drawSky(S, L, { glow: [0.14, -1200, 262, ROAD_HW] });
    drawRoad(S, CURVE.rb, L, { fog: 0.3, pulse: 0.6, minPx: 2.6, dim: 0.8 });
    const pc = S.pc, on = sat((S.t - 0.6) / 5);
    for (let i = 0; i < pc.n; i++) { const q = S.seed[i], ss = s - 40 + (q[0] + S.t * q[3]) % 2340, f = CURVE.at(ss); pc.pos[i * 3] = f.p[0] + q[1]; pc.pos[i * 3 + 1] = f.p[1] + f.N[1] * q[2]; pc.pos[i * 3 + 2] = f.p[2] + f.N[2] * q[2]; }
    pc.flush('pos'); pc.draw(S, { gain: 1.1, min: 1.5, fog: 0.00035, count: Math.floor(pc.n * on) });
    Object.assign(S.post, { bloom: 1.25, thr: 0.8, vig: 0.5, grain: 0.04, exp: 1, fade: [0, 0, 0, 0] });
  },
  over(S) {
    const k = E.io((S.since(1) - 1.0) / 1.2);
    drawImg(LOGO.bigDark, 150, 500, 92, k, 0);
    if (LOGO.qr) drawImg(LOGO.qr, 1770, 300, 300, E.io((S.since(1) - 1.6) / 1.2), 1);
    cornerLogo(S, true, S.beat === 0 ? 1 : 1 - sat(S.since(1) / 0.6));
  },
});
