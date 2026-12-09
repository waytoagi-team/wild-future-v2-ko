/* ============================================================
   放映：场景的生命周期、翻页、转场调度、讲稿与目录
   每个场景都是「时间的函数」：S.t 是进入后过去的秒数，
   S.since(b) 是第 b 步触发后过去的秒数。没有任何状态靠墙上时钟。
   ============================================================ */
const SCENES = [];
const SCENE_RT = RT({ hdr: true, msaa: true });
const RT_A = RT({}), RT_B = RT({});

function scene(def) {
  const S = {
    def, id: def.id, title: def.title, beats: def.beats || 1, t: 0, dt: 0, beat: 0, beatAt: [0], texts: [], cam: Camera(),
    post: Object.assign({}, Post.DEF),
    since: (b) => S.t - (S.beatAt[b] == null ? Infinity : S.beatAt[b]),
    k: (b, delay, dur, ease) => (ease || E.io)(sat((S.since(b) - (delay || 0)) / (dur || 1))),
    /* 注册一段文字。on: 第几步出现（或 [起, 止]），delay: 出现前等几秒 */
    text: (str, o) => { const t = Txt(str, o); t.vis = false; t.tIn = 0; t.tOut = -1e9; S.texts.push(t); return t; },
    enter: (settled, beat) => {
      S.beat = beat || 0; S.t = settled ? 200 : 0; S.beatAt = [];
      for (let i = 0; i <= S.beat; i++) S.beatAt[i] = 0;
      for (const t of S.texts) { t.vis = false; t.tOut = -1e9; t.fresh = !settled; }
      if (def.enter) def.enter(S, settled);
    },
    setBeat: (b) => {
      if (b > S.beat) { for (let i = S.beat + 1; i <= b; i++) S.beatAt[i] = S.t; }
      else S.beatAt.length = b + 1;
      S.beat = b;
    },
    drawTexts: (glow) => {
      for (const t of S.texts) {
        if (!!t.o.glow !== !!glow) continue;
        const o = t.o, vis = S.beat >= o.on[0] && S.beat <= o.on[1] && !t.hide;
        // 入场和退场都按「那一步被触发的时刻」计时，和哪一帧第一次画到它无关
        if (vis && !t.vis) { t.vis = true; t.tIn = S.beat === o.on[0] ? S.beatAt[S.beat] + o.delay : -1e3; }
        if (!vis && t.vis) { t.vis = false; t.tOut = S.beat > o.on[1] ? S.beatAt[S.beat] : S.t; }
        const out = vis ? 1 : 1 - sat((S.t - t.tOut) / 0.32);
        if (out <= 0) continue;
        const time = S.t - t.tIn; if (time < 0) continue;
        const p = t.p || {};
        drawTxt(t, { x: p.x, y: p.y, scale: p.scale, alpha: (p.alpha == null ? 1 : p.alpha) * out, time, gain: p.gain });
      }
    },
  };
  SCENES.push(S);
  return S;
}

const Deck = (() => {
  let cur = null, idx = 0, tx = null, last = 0, started = false;
  const ui = { notes: $('#notes'), index: $('#index'), bar: $('#bar'), hint: $('#hint'), qrDock: $('#qr-dock') };
  let showNotes = false, numBuf = '';

  function renderScene(S, target) {
    SCENE_RT.resize(VIEW.w, VIEW.h); SCENE_RT.bind();
    gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    S.def.draw(S);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    S.drawTexts(true);
    gl.disable(gl.BLEND);
    SCENE_RT.resolve();
    Post.run(SCENE_RT, target, S.post, S.t);
    bindTarget(target);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (S.def.over) S.def.over(S);
    S.drawTexts(false);
    gl.disable(gl.BLEND);
  }
  function render() {
    if (!cur || !fitView()) return;
    if (tx) {
      RT_A.resize(VIEW.w, VIEW.h); RT_B.resize(VIEW.w, VIEW.h);
      renderScene(tx.from, RT_A); renderScene(cur, RT_B);
      bindTarget(null);
      TX.prog.run({ tA: RT_A, tB: RT_B, uP: sat(tx.p), uAsp: VIEW.w / VIEW.h, uMode: tx.mode, uCol: tx.col || [0, 0, 0], uC: tx.c || [0.5, 0.5] });
    } else renderScene(cur, null);
  }
  function step(dt) {
    if (!cur) return;
    cur.dt = dt; cur.t += dt;
    if (tx) { tx.from.dt = dt; tx.from.t += dt; tx.p += dt / tx.dur; if (tx.p >= 1) tx = null; }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (!fitView()) return;
    step(dt); render();
  }
  function sync() {
    const h = '#' + (idx + 1) + (cur.beat ? '.' + cur.beat : '');
    if (location.hash !== h) history.replaceState(null, '', h);
    ui.bar.style.transform = 'scaleX(' + ((idx + (cur.beat + 1) / cur.beats) / SCENES.length) + ')';
    const n = cur.def.notes || [];
    ui.notes.querySelector('p').textContent = n[Math.min(cur.beat, n.length - 1)] || '';
    ui.notes.querySelector('span').textContent = (idx + 1) + ' / ' + SCENES.length + ' · ' + cur.title + (cur.beats > 1 ? ' · ' + (cur.beat + 1) + '/' + cur.beats : '');
    if (ui.qrDock) {
      const isLight = (cur.id === 'way' || cur.id === 'origin' || cur.id === 'crowd' || (cur.id === 'climb' && cur.beat >= 5));
      const isEndingBigQR = (cur.id === 'lights' && cur.beat >= 1);
      ui.qrDock.classList.toggle('light', isLight);
      ui.qrDock.classList.toggle('off', isEndingBigQR);
    }
  }
  /* 跳到第 i 个场景。how: 'next' 带转场从头进，其余直接落在稳定状态 */
  function go(i, beat, how) {
    i = Math.max(0, Math.min(SCENES.length - 1, i));
    const S = SCENES[i], from = cur;
    if (how === 'next' && from && from !== S) {
      const d = S.def.tx || { mode: TX.fade, dur: 1 };
      tx = { from, mode: d.mode, dur: d.dur || 1.2, col: d.col, c: d.c, p: 0 };
      S.enter(false, 0);
    } else { tx = null; S.enter(true, beat == null ? 0 : Math.min(beat, S.beats - 1)); }
    cur = S; idx = i; sync();
  }
  function next() {
    if (tx) { tx = null; return; }
    if (cur.beat < cur.beats - 1) { cur.setBeat(cur.beat + 1); sync(); }
    else if (idx < SCENES.length - 1) go(idx + 1, 0, 'next');
  }
  function prev() {
    if (tx) { tx = null; }
    if (cur.beat > 0) { cur.setBeat(cur.beat - 1); sync(); }
    else if (idx > 0) go(idx - 1, SCENES[idx - 1].beats - 1);
  }
  function toggle(el, on) { el.hidden = on == null ? !el.hidden : !on; }
  function buildIndex() {
    const ol = ui.index.querySelector('ol'); ol.innerHTML = '';
    SCENES.forEach((S, i) => { const li = document.createElement('li'); li.textContent = S.title; li.onclick = () => { go(i, 0); toggle(ui.index, false); }; ol.appendChild(li); });
  }
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (!ui.index.hidden && k !== 'Escape' && k !== 'o' && k !== 'O') return;
    if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'ArrowDown') { next(); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp' || k === 'Backspace') { prev(); e.preventDefault(); }
    else if (k === 'Home') go(0, 0);
    else if (k === 'End') go(SCENES.length - 1, 0);
    else if (k === 'f' || k === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); }
    else if (k === 'n' || k === 'N') { showNotes = !showNotes; toggle(ui.notes, showNotes); }
    else if (k === 'o' || k === 'O') toggle(ui.index);
    else if (k === 'Escape') { toggle(ui.index, false); }
    else if (/^[0-9]$/.test(k)) { numBuf += k; }
    else if (k === 'Enter') { if (numBuf) { go(parseInt(numBuf, 10) - 1, 0); numBuf = ''; } else next(); }
  }
  function start() {
    fitView();
    if (ui.qrDock && ASSET.qr) ui.qrDock.querySelector('img').src = ASSET.qr;
    else if (ui.qrDock) ui.qrDock.hidden = true;
    for (const S of SCENES) { if (S.def.init) S.def.init(S); }
    buildIndex();
    const m = /^#(\d+)(?:\.(\d+))?/.exec(location.hash);
    go(m ? parseInt(m[1], 10) - 1 : 0, m && m[2] ? parseInt(m[2], 10) : 0, m ? 'jump' : 'first');
    if (!m) cur.enter(false, 0);
    addEventListener('keydown', key);
    let idle = 0;
    const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2200); };
    addEventListener('mousemove', wake); wake();
    cv.addEventListener('click', (e) => { const x = e.clientX / innerWidth; if (x > 0.38) next(); else if (x < 0.22) prev(); });
    let tx0 = null;
    cv.addEventListener('touchstart', (e) => { tx0 = e.touches[0].clientX; }, { passive: true });
    cv.addEventListener('touchend', (e) => { if (tx0 == null) return; const dx = e.changedTouches[0].clientX - tx0; tx0 = null; if (dx < -40) next(); else if (dx > 40) prev(); }, { passive: true });
    addEventListener('hashchange', () => { const q = /^#(\d+)(?:\.(\d+))?/.exec(location.hash); if (q) { const i = parseInt(q[1], 10) - 1, b = q[2] ? parseInt(q[2], 10) : 0; if (i !== idx || b !== cur.beat) go(i, b); } });
    $('#load').remove();
    setTimeout(() => ui.hint.classList.add('off'), 5000);
    started = true; last = performance.now(); requestAnimationFrame(loop);
  }
  /* 给验证用：不依赖 rAF，手动把时间往前推再画一帧 */
  function advance(sec) { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) step(1 / 60); render(); return info(); }
  function info() { return { scene: idx + 1, id: cur.id, beat: cur.beat, beats: cur.beats, t: +cur.t.toFixed(2), tx: tx ? +tx.p.toFixed(2) : null, w: VIEW.w, h: VIEW.h }; }
  return { start, go, next, prev, advance, info, render, get cur() { return cur; }, get tx() { return tx; } };
})();
