/* ============================================================
   文字：用 Canvas2D 把每个字（或每个英文词）单独画进贴图，
   再由 WebGL 一个字一个四边形地画出来，于是每个字都能单独做动画。
   坐标一律是 1920×1080 的设计稿坐标。
   ============================================================ */
const FONTS = {
  song: '"AppleMyungjo","Noto Serif KR","Batang","Songti SC",serif',
  sans: '"Apple SD Gothic Neo","Pretendard","Noto Sans KR","Malgun Gothic","PingFang SC",system-ui,sans-serif',
  num: '"Avenir Next","Helvetica Neue","Apple SD Gothic Neo","Noto Sans KR","Segoe UI","Roboto",sans-serif',
  mono: '"SF Mono","JetBrains Mono",Menlo,Consolas,monospace',
};
const TXT_PROG = Prog('text', `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 aRect; layout(location=2) in vec4 aUV; layout(location=3) in vec4 aMeta;
uniform vec4 uView; uniform vec2 uOrigin; uniform float uScale,uT,uStagger,uDur,uRise,uMode,uAlpha;
out vec2 vUv; out float vA; out float vClip;
void main(){
  float k=clamp((uT-aMeta.x*uStagger)/uDur,0.,1.); k=1.-pow(1.-k,4.);
  vec2 p=aRect.xy+aQ*aRect.zw; float a=uAlpha; vClip=1.;
  if(uMode>1.5){ p.y+=(1.-k)*uRise; vClip=aMeta.y-p.y; a*=smoothstep(0.,.2,k); }
  else if(uMode>.5){ p.y+=(1.-k)*uRise*.3; a*=k; }
  vec2 d=uOrigin+p*uScale;
  gl_Position=vec4(d.x*uView.x+uView.z,d.y*uView.y+uView.w,0.,1.);
  vUv=mix(aUV.xy,aUV.zw,aQ); vA=a;
}`, `
in vec2 vUv; in float vA; in float vClip; uniform sampler2D uTex; uniform float uGain;
void main(){ if(vClip<0.) discard; vec4 c=texture(uTex,vUv); o=vec4(c.rgb*uGain,c.a)*vA; }`);

const _quadBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, _quadBuf); gl.bufferData(gl.ARRAY_BUFFER, UNIT_QUAD, gl.STATIC_DRAW);
const _mc = document.createElement('canvas').getContext('2d');
const HAS_LS = 'letterSpacing' in _mc;

function parseRuns(str) {
  const out = []; let last = 0, m; const re = /\{([rad]):([^}]*)\}/g;
  while ((m = re.exec(str))) { if (m.index > last) out.push({ s: str.slice(last, m.index), k: '' }); out.push({ s: m[2], k: m[1] }); last = re.lastIndex; }
  if (last < str.length) out.push({ s: str.slice(last), k: '' });
  return out;
}
const isCJK = (ch) => ch.codePointAt(0) >= 0x2E80;

/* Txt(文本, 选项)。文本里可以写 {r:彩虹字} {a:强调色} {d:变淡}，\n 换行。 */
function Txt(str, o) {
  const t = {
    str: String(str), ver: -1, n: 0, cap: 0, tex: null, vao: null, buf: null,
    o: Object.assign({ x: 0, y: 0, size: 40, font: 'sans', w: 400, color: '#F5F6F8', accent: '#FC4A55', align: 'l', valign: 'top', lead: 1.32, track: 0, mode: 'fade', stagger: 0.026, dur: 0.9, rs: 1, alpha: 1, gain: 1, on: [0, 99], delay: 0 }, o || {}),
  };
  if (typeof t.o.on === 'number') t.o.on = [t.o.on, t.o.on];
  t.set = (s) => { s = String(s); if (s !== t.str) { t.str = s; t.ver = -1; } return t; };
  return t;
}

function rasterTxt(t) {
  const o = t.o, R = VIEW.s * o.rs, px = o.size * R;
  const fontStr = o.w + ' ' + px.toFixed(2) + 'px ' + FONTS[o.font];
  _mc.font = fontStr; if (HAS_LS) _mc.letterSpacing = (o.track * px).toFixed(2) + 'px';
  // 拆行、拆单元
  const lines = [[]];
  let runId = 0;
  for (const run of parseRuns(t.str)) {
    runId++;
    const parts = run.s.split('\n');
    parts.forEach((part, pi) => { if (pi > 0) lines.push([]); if (part) lines[lines.length - 1].push({ s: part, k: run.k, id: runId + pi * 1000 }); });
  }
  const units = []; let widest = 0;
  lines.forEach((segs, li) => {
    const plain = segs.map((s) => s.s).join('');
    const lw = _mc.measureText(plain).width - (HAS_LS ? o.track * px : 0);
    widest = Math.max(widest, lw);
    let pos = 0; const lineUnits = [];
    for (const seg of segs) {
      const chars = Array.from(seg.s); let i = 0, local = 0; const runStart = pos;
      const segUnits = [];
      while (i < chars.length) {
        const ch = chars[i];
        if (ch === ' ' || ch === '　') { i++; local += ch.length; continue; }
        let text = ch, j = i + 1;
        if (!isCJK(ch)) { while (j < chars.length && !isCJK(chars[j]) && chars[j] !== ' ') { text += chars[j]; j++; } }
        const start = pos + local;
        segUnits.push({ text, k: seg.k, x: _mc.measureText(plain.slice(0, start)).width, w: _mc.measureText(text).width, li });
        local += text.length; i = j;
      }
      pos += seg.s.length;
      if (seg.k === 'r' && segUnits.length) {
        const x0 = segUnits[0].x, x1 = _mc.measureText(plain.slice(0, pos)).width;
        segUnits.forEach((u) => { u.gx = u.x - x0; u.gw = x1 - x0; });
      }
      lineUnits.push(...segUnits);
    }
    const off = o.align === 'c' ? -lw / 2 : o.align === 'r' ? -lw : 0;
    lineUnits.forEach((u) => { u.x += off; units.push(u); });
  });
  t.width = widest / R; t.height = o.size * (1 + (lines.length - 1) * o.lead);
  const n = units.length; t.n = n;
  if (!n) { t.ver = VIEW.ver; return; }
  // 排进贴图
  const pad = Math.ceil(px * 0.22) + 2, cellH = Math.ceil(px * 1.5) + pad * 2, base = pad + px * 1.08;
  const maxW = Math.min(4096, Math.max(512, Math.ceil(Math.sqrt(units.reduce((s, u) => s + u.w + pad * 2, 0) * cellH) * 1.6)));
  let cx = 0, cy = 0;
  for (const u of units) { const w = Math.ceil(u.w) + pad * 2; if (cx + w > maxW && cx > 0) { cx = 0; cy += cellH; } u.cx = cx; u.cy = cy; u.cw = w; cx += w; }
  const W = Math.min(4096, Math.max(...units.map((u) => u.cx + u.cw))), H = cy + cellH;
  const c = t.canvas || (t.canvas = document.createElement('canvas')); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.font = fontStr; if (HAS_LS) g.letterSpacing = (o.track * px).toFixed(2) + 'px';
  g.textBaseline = 'alphabetic';
  for (const u of units) {
    const x = u.cx + pad, y = u.cy + base;
    if (u.k === 'r') { const gr = g.createLinearGradient(x - u.gx, 0, x - u.gx + u.gw, 0); PALHEX.forEach((h, i) => gr.addColorStop(i / 5, h)); g.fillStyle = gr; g.globalAlpha = 1; }
    else if (u.k === 'a') { g.fillStyle = o.accent; g.globalAlpha = 1; }
    else { g.fillStyle = o.color; g.globalAlpha = u.k === 'd' ? 0.5 : 1; }
    g.fillText(u.text, x, y);
  }
  t.tex = texFromCanvas(c, { tex: t.tex });
  // 实例数据
  if (n > t.cap) { t.cap = Math.max(n, 16); t.data = new Float32Array(t.cap * 12); t.newBuf = true; }
  const d = t.data, vo = o.valign === 'mid' ? -t.height / 2 : o.valign === 'bot' ? -t.height : o.valign === 'base' ? -o.size * 0.88 : 0;
  units.forEach((u, i) => {
    const lineTop = u.li * o.size * o.lead + vo, k = i * 12;
    d[k] = (u.x - pad) / R; d[k + 1] = lineTop - o.size * 0.2 - pad / R; d[k + 2] = u.cw / R; d[k + 3] = cellH / R;
    d[k + 4] = u.cx / W; d[k + 5] = u.cy / H; d[k + 6] = (u.cx + u.cw) / W; d[k + 7] = (u.cy + cellH) / H;
    d[k + 8] = i; d[k + 9] = lineTop + o.size * 1.17; d[k + 10] = u.li; d[k + 11] = 0;
  });
  if (!t.vao) { t.vao = gl.createVertexArray(); t.buf = gl.createBuffer(); t.newBuf = true; }
  gl.bindVertexArray(t.vao); gl.bindBuffer(gl.ARRAY_BUFFER, t.buf);
  if (t.newBuf) {
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
    gl.bindBuffer(gl.ARRAY_BUFFER, _quadBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    t.newBuf = false;
  } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
  gl.bindVertexArray(null);
  t.ver = VIEW.ver;
}

/* p: { x, y, scale, alpha, time(入场已过秒数), gain } —— 不给就用文字自己的选项 */
function drawTxt(t, p) {
  if (t.ver !== VIEW.ver) rasterTxt(t);
  if (!t.n) return;
  p = p || {}; const o = t.o;
  const alpha = (p.alpha == null ? 1 : p.alpha) * o.alpha; if (alpha <= 0.002) return;
  TXT_PROG.use().set({
    uTex: t.tex, uView: viewUniform(), uOrigin: [p.x == null ? o.x : p.x, p.y == null ? o.y : p.y], uScale: p.scale == null ? 1 : p.scale,
    uT: p.time == null ? 99 : p.time, uStagger: o.stagger, uDur: o.dur, uRise: o.size * 1.25, uMode: o.mode === 'rise' ? 2 : o.mode === 'fade' ? 1 : 0, uAlpha: alpha, uGain: p.gain == null ? o.gain : p.gain,
  });
  gl.bindVertexArray(t.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, t.n); gl.bindVertexArray(null);
}

/* ---------- 图片（logo、二维码）：SVG 先画进 canvas 再变贴图 ---------- */
const IMG_PROG = Prog('img', `
layout(location=0) in vec2 aQ; uniform vec4 uView,uRect; out vec2 vUv;
void main(){ vec2 d=uRect.xy+aQ*uRect.zw; gl_Position=vec4(d.x*uView.x+uView.z,d.y*uView.y+uView.w,0.,1.); vUv=aQ; }`, `
in vec2 vUv; uniform sampler2D uTex; uniform float uAlpha;
void main(){ o=texture(uTex,vUv)*uAlpha; }`);
const _imgVao = gl.createVertexArray();
gl.bindVertexArray(_imgVao); gl.bindBuffer(gl.ARRAY_BUFFER, _quadBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
function Img(src, pxH) {
  const im = { ready: false, asp: 1, tex: null, ver: -1, pxH: pxH || 256 };
  const el = new Image();
  el.onload = () => { im.el = el; im.asp = (el.naturalWidth || 1) / (el.naturalHeight || 1); im.ready = true; };
  el.src = src;
  return im;
}
/* 按高度 h 画在 (x,y)，ax 是水平锚点 0 左 / .5 中 / 1 右 */
function drawImg(im, x, y, h, alpha, ax) {
  if (!im.ready || alpha <= 0.002) return;
  if (im.ver !== VIEW.ver) {
    const H = Math.min(2048, Math.ceil(Math.max(64, im.pxH * VIEW.s * 1.5))), W = Math.ceil(H * im.asp);
    const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(im.el, 0, 0, W, H);
    im.tex = texFromCanvas(c, { tex: im.tex }); im.ver = VIEW.ver;
  }
  const w = h * im.asp;
  IMG_PROG.use().set({ uTex: im.tex, uView: viewUniform(), uRect: [x - w * (ax || 0), y, w, h], uAlpha: alpha });
  gl.bindVertexArray(_imgVao); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.bindVertexArray(null);
}
