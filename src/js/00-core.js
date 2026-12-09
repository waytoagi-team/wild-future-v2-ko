'use strict';
/* ============================================================
   核心：WebGL2 上下文、着色器、网格、渲染目标、数学
   整份演示只有一块画布，所有画面都从这里画出来。
   ============================================================ */
const $ = (s) => document.querySelector(s);
const cv = $('#stage');
const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
if (!gl) { $('#load').textContent = 'WebGL2 is required. Please use the latest Chrome or Safari.'; throw new Error('no webgl2'); }
const HAS_F16 = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
gl.getExtension('OES_texture_float_linear');
const ANISO = gl.getExtension('EXT_texture_filter_anisotropic');
const MAX_SAMPLES = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);

const VS_HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const FS_HEAD = VS_HEAD + 'out vec4 o;\n';

/* 所有着色器共用的一小段：哈希、噪声、logo 的六个颜色 */
const GLSL = `
#define PI 3.14159265
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 h13(float n){ return fract(sin(vec3(n*127.1,n*269.5,n*419.2))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }
const vec3 PAL[6]=vec3[6](vec3(.988,.290,.333),vec3(1.,.690,.271),vec3(1.,.980,.427),vec3(.188,.992,.184),vec3(.231,.663,.996),vec3(.588,.365,.929));
vec3 lane(float i){ return PAL[int(clamp(i,0.,5.))]; }
vec3 rainbow(float t){ t=clamp(t,0.,1.)*5.; int i=int(floor(t)); return mix(PAL[min(i,5)],PAL[min(i+1,5)],fract(t)); }
float sat(float x){ return clamp(x,0.,1.); }
float eo(float x){ x=sat(x); return 1.-pow(1.-x,3.); }
float eio(float x){ x=sat(x); return x*x*(3.-2.*x); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
`;

function numbered(src) { return src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'); }
function shader(type, src, name) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error('[shader ' + name + '] ' + log + '\n' + numbered(src));
    throw new Error('shader ' + name + ': ' + log);
  }
  return s;
}
let _pid = 0;
function Prog(name, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, VS_HEAD + GLSL + vs, name + '.vs'));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FS_HEAD + GLSL + fs, name + '.fs'));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link ' + name + ': ' + gl.getProgramInfoLog(p));
  const u = {}, a = {}; let unit = 0;
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const inf = gl.getActiveUniform(p, i);
    const d = { loc: gl.getUniformLocation(p, inf.name), type: inf.type, size: inf.size };
    if (inf.type === gl.SAMPLER_2D) d.unit = unit++;
    u[inf.name.replace(/\[0\]$/, '')] = d;
  }
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) {
    const inf = gl.getActiveAttrib(p, i); const loc = gl.getAttribLocation(p, inf.name);
    if (loc >= 0) a[inf.name] = loc;
  }
  const P = {
    id: ++_pid, p, u, a, name,
    use() { gl.useProgram(p); return P; },
    set(o) {
      for (const k in o) {
        const d = u[k]; if (!d) continue; const v = o[k];
        switch (d.type) {
          case gl.FLOAT: d.size > 1 ? gl.uniform1fv(d.loc, v) : gl.uniform1f(d.loc, v); break;
          case gl.FLOAT_VEC2: gl.uniform2fv(d.loc, v); break;
          case gl.FLOAT_VEC3: gl.uniform3fv(d.loc, v); break;
          case gl.FLOAT_VEC4: gl.uniform4fv(d.loc, v); break;
          case gl.INT: case gl.BOOL: gl.uniform1i(d.loc, v); break;
          case gl.FLOAT_MAT4: gl.uniformMatrix4fv(d.loc, false, v); break;
          case gl.FLOAT_MAT3: gl.uniformMatrix3fv(d.loc, false, v); break;
          case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + d.unit); gl.bindTexture(gl.TEXTURE_2D, v && v.tex ? v.tex : v); gl.uniform1i(d.loc, d.unit); break;
        }
      }
      return P;
    },
  };
  return P;
}

function Mesh(o) {
  const m = { bufs: {}, vaos: new Map(), mode: o.mode == null ? gl.TRIANGLES : o.mode, count: o.count, inst: o.instances || 0 };
  for (const k in o.attrs) {
    const A = o.attrs[k], b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, A.data, A.dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    m.bufs[k] = { b, size: A.size, div: A.div || 0 };
  }
  if (o.index) {
    m.ib = gl.createBuffer(); gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, o.index, gl.STATIC_DRAW);
    m.itype = o.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    if (m.count == null) m.count = o.index.length;
  }
  m.update = (k, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.bufs[k].b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); };
  m.draw = (prog, inst, count) => {
    let v = m.vaos.get(prog.id);
    if (!v) {
      v = gl.createVertexArray(); gl.bindVertexArray(v);
      for (const k in m.bufs) {
        const loc = prog.a[k]; if (loc == null) continue; const B = m.bufs[k];
        gl.bindBuffer(gl.ARRAY_BUFFER, B.b); gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, B.size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(loc, B.div);
      }
      if (m.ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      m.vaos.set(prog.id, v);
    } else gl.bindVertexArray(v);
    const n = count == null ? m.count : count, ins = inst == null ? m.inst : inst;
    if (m.ib) { ins ? gl.drawElementsInstanced(m.mode, n, m.itype, 0, ins) : gl.drawElements(m.mode, n, m.itype, 0); }
    else { ins ? gl.drawArraysInstanced(m.mode, 0, n, ins) : gl.drawArrays(m.mode, 0, n); }
    gl.bindVertexArray(null);
  };
  return m;
}

/* 渲染目标。msaa 的那一个专门给三维场景用，画完 resolve 到贴图。 */
function RT(o) {
  o = o || {};
  const r = { w: 0, h: 0, tex: null };
  r.resize = (w, h) => {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0);
    if (r.w === w && r.h === h) return r;
    r.w = w; r.h = h;
    if (!r.tex) { r.tex = gl.createTexture(); r.fb = gl.createFramebuffer(); }
    const hdr = o.hdr && HAS_F16;
    gl.bindTexture(gl.TEXTURE_2D, r.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.tex, 0);
    if (o.msaa && MAX_SAMPLES > 1) {
      if (!r.fbM) { r.fbM = gl.createFramebuffer(); r.rbC = gl.createRenderbuffer(); r.rbD = gl.createRenderbuffer(); }
      gl.bindRenderbuffer(gl.RENDERBUFFER, r.rbC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, MAX_SAMPLES, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r.rbD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, MAX_SAMPLES, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbM);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r.rbC);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r.rbD);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { console.warn('msaa 不可用，退回普通目标'); r.fbM = null; o.msaa = false; o.depth = true; }
    }
    if (!r.fbM && (o.depth || o.msaa)) {
      if (!r.rbD) r.rbD = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r.rbD); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r.rbD);
    }
    return r;
  };
  r.bind = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbM || r.fb); gl.viewport(0, 0, r.w, r.h); };
  r.resolve = () => {
    if (!r.fbM) return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r.fbM); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.fb);
    gl.blitFramebuffer(0, 0, r.w, r.h, 0, 0, r.w, r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  };
  return r;
}
function bindTarget(rt) { if (rt) { gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fb); gl.viewport(0, 0, rt.w, rt.h); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); } }

/* 全屏三角形 */
const FSQ_VS = 'out vec2 vUv; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }';
const _fsqVao = gl.createVertexArray();
function fsq() { gl.bindVertexArray(_fsqVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
function Pass(name, fs) { const p = Prog(name, FSQ_VS, 'in vec2 vUv;\n' + fs); p.run = (u) => { p.use().set(u || {}); fsq(); }; return p; }

function texFromCanvas(c, o) {
  o = o || {};
  const t = o.tex || gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  if (o.mips) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (ANISO) gl.texParameterf(gl.TEXTURE_2D, ANISO.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

/* ---------- 数学 ---------- */
const sat = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
const lerp = (a, b, t) => a + (b - a) * t;
const remap = (x, a, b) => sat((x - a) / (b - a));
const E = {
  o3: (x) => 1 - Math.pow(1 - sat(x), 3), o5: (x) => 1 - Math.pow(1 - sat(x), 5),
  i2: (x) => sat(x) * sat(x), i3: (x) => Math.pow(sat(x), 3),
  io: (x) => { x = sat(x); return x * x * (3 - 2 * x); },
  io5: (x) => { x = sat(x); return x * x * x * (x * (x * 6 - 15) + 10); },
  back: (x) => { x = sat(x); const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
};
const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  ma: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
};
const hex = (h, mul) => { const n = parseInt(h.slice(1), 16), m = mul == null ? 1 : mul; return [((n >> 16) & 255) / 255 * m, ((n >> 8) & 255) / 255 * m, (n & 255) / 255 * m]; };
const PALHEX = ['#FC4A55', '#FFB045', '#FFFA6D', '#30FD2F', '#3BA9FE', '#965DED'];
const PALRGB = PALHEX.map((h) => hex(h));
/* 确定性随机，保证每次放映画面一样 */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

function perspective(fovy, asp, n, f) {
  const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m;
}
function mul4(a, b) {
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return m;
}
/* 相机：pos / at / up / fov（竖直视角，度）。update 之后可取 vp 矩阵和三根基向量。 */
function Camera() {
  const c = { pos: [0, 2, -8], at: [0, 1, 0], up: [0, 1, 0], fov: 45, near: 0.1, far: 9000, roll: 0 };
  c.update = (asp) => {
    const f = V3.norm(V3.sub(c.at, c.pos));
    let r = V3.norm(V3.cross(f, c.up)), u = V3.cross(r, f);
    if (c.roll) { const cs = Math.cos(c.roll), sn = Math.sin(c.roll); const r2 = V3.add(V3.mul(r, cs), V3.mul(u, sn)); u = V3.sub(V3.mul(u, cs), V3.mul(r, sn)); r = r2; }
    const v = new Float32Array(16);
    v[0] = r[0]; v[4] = r[1]; v[8] = r[2]; v[12] = -V3.dot(r, c.pos);
    v[1] = u[0]; v[5] = u[1]; v[9] = u[2]; v[13] = -V3.dot(u, c.pos);
    v[2] = -f[0]; v[6] = -f[1]; v[10] = -f[2]; v[14] = V3.dot(f, c.pos); v[15] = 1;
    c.asp = asp; c.tan = Math.tan(c.fov * Math.PI / 360);
    c.view = v; c.proj = perspective(c.fov * Math.PI / 180, asp, c.near, c.far); c.vp = mul4(c.proj, v);
    c.R = r; c.U = u; c.F = f;
    return c;
  };
  /* 世界坐标 → 设计稿坐标（1920×1080），顺带给出深度，背后的点 w<0 */
  c.project = (p) => {
    const m = c.vp, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    const nx = x / w, ny = y / w;
    return { x: ((nx * 0.5 + 0.5) * VIEW.w - VIEW.ox) / VIEW.s, y: ((0.5 - ny * 0.5) * VIEW.h - VIEW.oy) / VIEW.s, w, nx, ny };
  };
  c.uniforms = () => ({ uVP: c.vp, uCamPos: c.pos, uR: c.R, uU: c.U, uF: c.F, uTan: [c.tan * c.asp, c.tan] });
  return c;
}

/* 视口：画布铺满窗口；文字排在居中的 1920×1080 设计框里 */
const VIEW = { w: 1, h: 1, s: 1, ox: 0, oy: 0, dpr: 1, ver: 0 };
function fitView() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
  if (w < 2 || h < 2) return false;
  const cap = 2880; if (w > cap) { h = Math.round(h * cap / w); w = cap; }
  if (w !== VIEW.w || h !== VIEW.h) {
    VIEW.w = w; VIEW.h = h; cv.width = w; cv.height = h;
    VIEW.s = Math.min(w / 1920, h / 1080); VIEW.ox = (w - 1920 * VIEW.s) / 2; VIEW.oy = (h - 1080 * VIEW.s) / 2; VIEW.dpr = dpr; VIEW.ver++;
  }
  return true;
}
/* 设计稿坐标 → NDC 的线性变换，给二维着色器用 */
function viewUniform() { return [2 * VIEW.s / VIEW.w, -2 * VIEW.s / VIEW.h, 2 * VIEW.ox / VIEW.w - 1, 1 - 2 * VIEW.oy / VIEW.h]; }

const UNIT_QUAD = new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]);
