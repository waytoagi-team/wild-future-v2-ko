/* ---------- 04 爬升：沿着那面墙往上，穿过四道门（四个理由），直到白屏 ---------- */
const GATE = Prog('gate', `
layout(location=0) in vec2 aQ; uniform mat4 uVP; uniform vec3 uO,uX,uN; uniform vec2 uSize; out vec2 vP;
void main(){ vP=(aQ-.5)*uSize; vec3 w=uO+uX*vP.x+uN*(vP.y+uSize.y*.5+.4); gl_Position=uVP*vec4(w,1.); }`, `
in vec2 vP; uniform vec2 uSize; uniform vec3 uCol; uniform float uK;
void main(){ vec2 d=abs(vP)-uSize*.5+vec2(1.6); float sd=length(max(d,0.))+min(max(d.x,d.y),0.)-1.2; float a=exp(-abs(sd)*2.6)*.9+smoothstep(.12,.0,abs(sd))*2.4; o=vec4(mix(uCol,vec3(1.),smoothstep(.2,0.,abs(sd)))*a*uK,0.); }`);
const FORM = Prog('form', `
uniform mat4 uVP; uniform int uForm; uniform float uFT,uT,uPx,uK; uniform vec3 uO,uX,uN,uTn; out vec3 vCol;
void main(){
  float i=float(gl_VertexID); vec3 r=h13(i+1.), r2=h13(i*1.37+11.); vec3 p=vec3(0.); vec3 col=vec3(1.); float sz=.3, a=1.;
  if(uForm==0){ // 一个人，带着 1、10、100、1000 个 agent
    float nv=pow(10.,clamp((uFT-1.2)*.8,0.,3.)); a=i<.5?1.:smoothstep(0.,.6,nv-i+1.);
    float rad=i<.5?0.:.8+.4*sqrt(i); float th=i*2.39996+uT*.5/(1.+rad*.25); float y=1.-2.*fract(i*.61803); float rr=sqrt(max(1.-y*y,0.));
    p=vec3(cos(th)*rr,y*.8,sin(th)*rr)*rad+vec3(-8.,9.,0.); col=i<.5?vec3(3.):lane(floor(r.x*6.))*1.2; sz=i<.5?.8:.22+.2*r.y; }
  else if(uForm==1){ // 一个越转越快的圈
    float ph=uFT*.35+uFT*uFT*.09; float th=r.x*6.2832+ph*(.75+.5*r.y); float R=6.+ (r.z-.5)*(.4+2.4*r2.x*r2.x);
    p=vec3(cos(th)*R,sin(th)*R,(r2.y-.5)*1.4)+vec3(-8.,9.,0.); float head=pow(fract(th/6.2832*3.-ph*.15),6.);
    col=rainbow(fract(th/6.2832))*(.5+2.2*head); sz=.16+.3*r2.z*head+.1; a=smoothstep(0.,1.5,uFT-.4-r.x*1.2); }
  else if(uForm==2){ // 灯火铺到天边：每一点光是一个头脑
    float ix=mod(i,130.), iz=floor(i/130.); float lx=(ix-65.+r.x*.6)*1.5; lx+=sign(lx+.001)*6.5; float lz=iz*2.4+r.y*1.6-24.;
    float tall=step(.86,r2.x); p=vec3(lx,.5+tall*r2.y*r2.y*14.+r.z*.6,lz);
    float bl=.45+.55*sin(uT*(1.5+r2.z*7.)+r.z*50.); col=mix(vec3(1.,.82,.55),lane(floor(r.x*6.)),step(.72,r2.y))*(.6+1.3*bl); sz=.2+.16*r.z;
    a=smoothstep(0.,6.,(uFT-.6)*46.-length(vec2(lx*.5,lz))); }
  else { // 一百年的刻度，压成十年
    float j=floor(r.x*100.); float k=eio((uFT-2.2)/2.6); float W=mix(27.,2.7,k); float major=step(mod(j,10.),.5);
    W=mix(27.,4.2,k); p=vec3(-8.+(.5-j/100.)*W,6.+r.y*(2.4+2.6*major)+k*r.y*2.,0.);
    col=mix(vec3(.85,.9,1.),rainbow(j/100.),.25+.75*k)*(.8+k*1.6); sz=.15+.1*major; a=smoothstep(0.,.8,uFT-.5-j*.008); }
  vec3 w=uO+uX*p.x+uN*p.y+uTn*p.z; gl_Position=uVP*vec4(w,1.);
  float s=sz*uPx/max(gl_Position.w,.01); gl_PointSize=clamp(s,1.5,80.); vCol=col*a*uK*min(1.,s/1.5);
}`, `
in vec3 vCol; void main(){ vec2 d=gl_PointCoord-.5; float a=exp(-dot(d,d)*20.)*1.15-.008; if(a<=0.) discard; o=vec4(vCol*a,0.); }`);
const _gateVao = gl.createVertexArray();
gl.bindVertexArray(_gateVao); gl.bindBuffer(gl.ARRAY_BUFFER, _quadBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
const _noVao = gl.createVertexArray();
const GATES = [{ yr: '01', h: 700, col: PALRGB[1], n: 1001 }, { yr: '02', h: 1900, col: PALRGB[2], n: 7000 }, { yr: '03', h: 3700, col: PALRGB[4], n: 15600 }, { yr: '04', h: 6200, col: PALRGB[5], n: 5000 }];
GATES.forEach((g) => { g.s = CURVE.sOfHeight(g.h); });
scene({
  id: 'climb', title: '왜 미친 변화가 올까: 네 가지 이유', beats: 6, tx: { mode: TX.tilt, dur: 1.6 },
  notes: [
    '왜 이 벽이 현실이라고 말할까요? 이어지는 네 가지 사실은 하나씩 떼어 놓고 보면 모두 지극히 합리적입니다. 어떤 기적도 필요하지 않죠. 하지만 이 네 가지가 합쳐지면, 결론은 믿기 어려울 만큼 파격적으로 들립니다. 기억해 두세요. 믿기 어렵다고 해서 틀린 결론은 아닙니다.',
    '첫 번째 이유, AI는 복제할 수 있습니다. 아인슈타인은 한 명뿐이고, 또 한 명의 천재를 키우려면 20년이 걸립니다. 하지만 AI 모델이 어떤 능력을 한 번 배우면, 바로 다음 순간 천 개의 모델이 동시에 일할 수 있습니다. 이제 우리 곁에 있는 것은 한 명의 비서가 아니라, 퇴근하지 않는 팀입니다.',
    '두 번째 이유, AI가 스스로를 연구하기 시작합니다. 가장 똑똑한 모델을 어디에 쓰는 것이 가장 효율적일까요? 바로 다음 세대 모델을 만드는 일입니다. 주요 연구소들은 이미 완전 자동화된 AI 연구원을 공개 로드맵에 올렸습니다. 그 단계에 들어서면, 이 곡선은 스스로를 밀어 올리며 매 바퀴마다 더 빠르게 가속합니다.',
    '세 번째 이유, 앞의 두 가지를 곱해 보십시오. 하나의 데이터센터 안에 수백만 명의 최고 수준 두뇌가 인간보다 수십 배 빠른 속도로, 잠도 자지 않고 돌아갑니다. 앤스로픽의 CEO는 이를 ‘데이터센터 안의 천재들의 나라’라고 불렀습니다. 지금 화면 속 빛나는 점 하나하나가, 바로 한 명의 연구자입니다.',
    '네 번째 이유, 시간이 압축됩니다. 과학 발전의 속도는 얼마나 많은 뛰어난 인재가 실험을 하느냐에 크게 달려 있습니다. 연구 인력이 천 배 늘어나면, 원래 100년 걸릴 일이 10년 만에 끝날 수 있습니다. 암 치료, 노화, 에너지와 신소재처럼 다음 세기의 일이라 여겼던 변화가, 바로 우리 세대의 눈앞에서 일어날지도 모릅니다.',
    '그렇다면 그 너머에는 무엇이 있을까요? 아무도 선명하게 볼 수 없습니다. 모델을 직접 만드는 사람들조차 알지 못합니다. 이것이 오늘 가장 솔직하게 전해드리고 싶은 이야기입니다.',
  ],
  init(S) {
    S.text('왜 이 벽은 현실인가', TAG({ x: 150, y: 150, on: 0 }));
    S.text('아래 네 가지는,\n하나하나가 모두 {r:말이 됩니다}.', H({ x: 146, y: 196, size: 96, on: 0, delay: 0.5 }));
    S.text('하지만 합쳐지면, 믿기 어려울 만큼 파격적입니다.\n믿기 어렵다고 해서, 틀린 결론은 아닙니다.', P({ x: 152, y: 500, size: 34, on: 0, delay: 1.8 }));
    const body = [
      ['AI는 {r:복제}할 수\n있습니다.', '아인슈타인은 한 명뿐입니다.\nAI가 한 가지를 배우면, 다음 순간 1,000개가 동시에 일합니다.', ''],
      ['AI가 {r:스스로}를\n연구하기 시작합니다.', '가장 똑똑한 모델의 가장 효율적인 쓰임새는 다음 세대 모델을 만드는 일입니다.\n곡선이 스스로를 밀어 올립니다.', 'OpenAI는 2025년 10월 공개 로드맵에서 2028년 3월까지 완전 자동화 AI 연구원 구현을 목표로 제시했습니다.'],
      ['데이터센터 하나에,\n{r:한 나라의 천재들}.', '수백만 개의 최고 수준 두뇌가 인간보다 수십 배 빠르게, 잠도 없이 일합니다.\n빛나는 점 하나가 한 명의 연구자입니다.', '“a country of geniuses in a datacenter”: Dario Amodei, 《Machines of Loving Grace》, 2024.'],
      ['100년을,\n{r:10년}으로 압축.', '암 치료, 노화, 에너지, 신소재.\n‘다음 세기의 일’이 우리 세대의 눈앞에서 일어날 수 있습니다.', 'Amodei는 생물학 50~100년의 진전이 5~10년 안에 이뤄질 수 있다고 전망했습니다. 이는 확정 사실이 아닌 그의 판단입니다.'],
    ];
    GATES.forEach((g, i) => {
      S.text(g.yr, NUM({ x: 140, y: 124, size: 200, w: 200, track: -0.02, on: i + 1, delay: 1.9, stagger: 0.08, dur: 1.2 }));
      S.text('이유', TAG({ x: 420, y: 286, on: i + 1, delay: 2.4 }));
      S.text(body[i][0], H({ x: 146, y: 420, size: 84, on: i + 1, delay: 2.5 }));
      S.text(body[i][1], P({ x: 152, y: 690, size: 31, on: i + 1, delay: 3.6 }));
      if (body[i][2]) S.text(body[i][2], NOTE({ x: 152, y: 984, on: i + 1, delay: 4.6 }));
    });
    S.team = S.text('하나', P({ size: 28, color: PAPER, align: 'c', on: 1, delay: 2.6, mode: 'none' }));
    S.loop = ['더 강한 모델', '더 많은 실험', '더 빠른 연구'].map((s, i) => S.text(s, P({ size: 28, w: 600, color: PAPER, align: 'c', on: 2, delay: 3 + i * 0.5 })));
    S.cen = [S.text('100년', P({ size: 30, w: 600, color: PAPER, align: 'c', on: 4, delay: 2.6 })), S.text('10년', P({ size: 30, w: 600, color: PAPER, align: 'c', on: 4, delay: 5.2 }))];
    S.text('그 너머는——', H({ x: 960, y: 420, size: 118, align: 'c', on: 5, delay: 0.3 }));
    S.text('아무도 선명하게 볼 수 없습니다.', H({ x: 960, y: 420, size: 96, align: 'c', color: INK, on: 5, delay: 3.0 }));
    S.text('오늘 가장 솔직하게 전해드리고 싶은 이야기입니다.', P({ x: 960, y: 610, size: 38, align: 'c', color: INK2, on: 5, delay: 4.6 }));
    const r = rng(5); S.dust = PointCloud(700); S.dustSeed = [];
    for (let i = 0; i < 700; i++) { S.dustSeed.push([(r() - 0.5) * 150, r() * 70 - 14, r() * 520]); const c = 0.4 + r() * 0.9; S.dust.col.set([0.7 * c, 0.8 * c, 1.0 * c, 0.16 + r() * 0.3], i * 4); }
    S.dust.flush('col');
  },
  draw(S) {
    const L = LOOK.night, c = S.cam, sN = CURVE.sNow, b = S.beat;
    // 每一步飞到下一道门前停住；最后一步冲出去
    const stop = (i) => GATES[i].s - 52;
    let s = sN, fly = 0;
    for (let i = 1; i <= Math.min(b, 4); i++) { const k = E.io5(S.since(i) / 3.6), from = i === 1 ? sN + 60 : stop(i - 2); s = lerp(from, stop(i - 1), k); if (i === 1) fly = E.io5(S.since(1) / 2.4); }
    const t5 = S.since(5); if (b >= 5) s += Math.pow(Math.max(t5, 0), 3) * 260;
    rideCam(c, s, 9, 0, 90, 5.5); c.fov = 54; c.pos[0] = 3; c.at[0] = 36;
    if (fly < 1) { // 第 0 步：站在今天的位置仰头看墙，然后起飞
      const base = V3.ma(CURVE.at(sN).p, CURVE.at(sN).N, 2.1); base[0] = 0.9;
      const at0 = V3.lerp(CURVE.at(sN + 55).p, CURVE.at(sN + 520).p, 1), up0 = V3.norm(V3.lerp(CURVE.at(sN).N, [0, 1, 0], 0.3));
      c.pos = V3.lerp(base, c.pos, fly); c.at = V3.lerp(at0, c.at, fly); c.up = V3.norm(V3.lerp(up0, c.up, fly)); c.fov = lerp(58, 54, fly);
    }
    c.update(VIEW.w / VIEW.h);
    drawSky(S, L, { glow: [0.22, -1200, 262, ROAD_HW], stars: 1.3 });
    drawRoad(S, CURVE.rb, L, { fog: 0.25, pulse: 1.4, minPx: 3.2, dim: 1.15 });
    // 身边掠过的尘埃，给速度一个参照
    const fr = CURVE.at(s + 120), d = S.dust;
    for (let i = 0; i < 700; i++) { const q = S.dustSeed[i], z = ((q[2] - s) % 520 + 520) % 520 - 60; const w = V3.add(V3.ma(V3.ma(fr.p, fr.N, q[1]), fr.T, z - 120), [q[0], 0, 0]); d.pos.set(w, i * 3); }
    d.flush('pos'); d.draw(S, { gain: fly, min: 1.2 });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
    GATES.forEach((g, i) => {
      const q = CURVE.at(g.s), dist = g.s - s; if (dist < -40 || dist > 2600) return;
      const vis = remap(dist, 2600, 1500) * (dist < 0 ? remap(dist, -40, 0) : 1);
      GATE.use().set({ uVP: c.vp, uO: q.p, uX: [1, 0, 0], uN: q.N, uSize: [34, 19], uCol: g.col, uK: vis * 1.5 });
      gl.bindVertexArray(_gateVao); gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (b === i + 1 || (b === i + 2 && S.since(b) < 2)) {
        FORM.use().set({ uVP: c.vp, uForm: i, uFT: S.since(i + 1) - 2.6, uT: S.t, uPx: VIEW.h / (2 * c.tan), uK: b === i + 1 ? 1 : 1 - sat(S.since(b) / 1.2), uO: q.p, uX: [1, 0, 0], uN: q.N, uTn: q.T });
        gl.bindVertexArray(_noVao); gl.drawArrays(gl.POINTS, 0, g.n);
      }
    });
    gl.bindVertexArray(null); gl.disable(gl.BLEND);
    // 跟着图形走的小字
    const loc = (i, x, y) => { const q = CURVE.at(GATES[i].s); return c.project(V3.add(V3.ma(q.p, q.N, y), [x, 0, 0])); };
    if (b === 1) { const n = Math.pow(10, Math.max(0, Math.min(3, Math.floor((S.since(1) - 3.8) * 0.8 + 0.001)))), pr = loc(0, -8, 16.4); S.team.set(S.since(1) < 3.8 ? '하나' : n.toLocaleString('en-US') + '개가 동시에 일합니다'); S.team.p = { x: pr.x, y: pr.y }; }
    S.loop.forEach((t, i) => { const a = Math.PI / 2 + i * Math.PI * 2 / 3, pr = loc(1, -8 - Math.cos(a) * 8.6, 9 + Math.sin(a) * 8.4); t.p = { x: pr.x, y: pr.y - 20 }; });
    { const k = E.io((S.since(4) - 4.8) / 2.6), a = loc(3, -8, 13.2), z = loc(3, -8, 5.2); S.cen[0].p = { x: a.x, y: a.y - 30, alpha: 1 - k }; S.cen[1].p = { x: z.x, y: z.y }; }
    const w = b >= 5 ? E.i2((t5 - 0.9) / 1.9) : 0;
    Object.assign(S.post, { bloom: 1.0 + w * 3, thr: 0.8, vig: 0.5 * (1 - w), grain: 0.04, exp: 1 + w * 2, fade: [1, 1, 1, w] });
  },
  over(S) { cornerLogo(S, true, S.beat >= 5 ? 1 - sat(S.since(5) / 1.2) : 1); },
});
