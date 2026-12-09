/* ============================================================
   放映：场景的生命周期、翻页、转场调度、讲稿与目录 + 展会自动循环与韩语 TTS 音画同步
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

/* 每一步的最小视觉展示时长（保证动画展开完整）与播完后停留时长（结尾 08.2 静停 15 秒供扫码） */
const BEAT_TIMING = {
  'cover-0':  { min: 4.8, hold: 1.0, lead: 0.55 },
  'curve-0':  { min: 4.5, hold: 0.9, lead: 0.65 },
  'curve-1':  { min: 8.8, hold: 1.0, lead: 0.25 },
  'curve-2':  { min: 5.5, hold: 1.0, lead: 0.25 },
  'curve-3':  { min: 6.5, hold: 1.2, lead: 0.35 },
  'double-0': { min: 6.8, hold: 1.0, lead: 0.65 },
  'double-1': { min: 6.6, hold: 1.0, lead: 0.25 },
  'double-2': { min: 5.0, hold: 1.2, lead: 0.25 },
  'climb-0':  { min: 4.0, hold: 0.9, lead: 0.65 },
  'climb-1':  { min: 5.2, hold: 0.9, lead: 0.35 },
  'climb-2':  { min: 5.2, hold: 0.9, lead: 0.35 },
  'climb-3':  { min: 5.2, hold: 0.9, lead: 0.35 },
  'climb-4':  { min: 5.4, hold: 0.9, lead: 0.35 },
  'climb-5':  { min: 4.5, hold: 1.1, lead: 0.25 },
  'way-0':    { min: 6.5, hold: 1.1, lead: 0.65 },
  'way-1':    { min: 7.5, hold: 1.2, lead: 0.35 },
  'origin-0': { min: 5.5, hold: 1.0, lead: 0.65 },
  'origin-1': { min: 7.5, hold: 1.2, lead: 0.35 },
  'crowd-0':  { min: 5.5, hold: 1.0, lead: 0.65 },
  'crowd-1':  { min: 6.0, hold: 1.0, lead: 0.35 },
  'crowd-2':  { min: 6.0, hold: 1.2, lead: 0.35 },
  'lights-0': { min: 6.5, hold: 1.2, lead: 0.75 },
  'lights-1': { min: 6.5, hold: 15.0, lead: 0.35 },
};

const Deck = (() => {
  let cur = null, idx = 0, tx = null, last = 0, started = false;
  const ui = {
    notes: $('#notes'), index: $('#index'), bar: $('#bar'), hint: $('#hint'),
    qrDock: $('#qr-dock'), sub: $('#sub'), ctrl: $('#ctrl'),
    startOverlay: $('#start-overlay'), unmuteBanner: $('#unmute-banner'),
    btnAuto: $('#btn-auto'), btnMute: $('#btn-mute'), btnSub: $('#btn-sub'),
    btnFs: $('#btn-fs'), btnIdx: $('#btn-idx'),
  };
  let showNotes = false, showSub = true, numBuf = '';
  let autoMode = false, muted = false, audioUnlocked = false;
  let playToken = 0, leadTimer = 0, holdTimer = 0, safetyTimer = 0, cdInterval = 0, subInterval = 0;

  /* 按句子拆分长段讲解稿，随音频进度逐句展示，保持字幕永远只有 1~2 行、不遮挡主画面 */
  function splitSentences(text) {
    if (!text) return [''];
    const parts = text.match(/[^.!?]+[.!?]*/g) || [text];
    const out = [];
    for (const raw of parts) {
      const s = raw.trim();
      if (!s) continue;
      if (out.length && out[out.length - 1].length + s.length <= 54) out[out.length - 1] += ' ' + s;
      else out.push(s);
    }
    return out.length ? out : [text];
  }
  function setSyncedSub(text, progress) {
    if (!ui.sub) return;
    const chunks = splitSentences(text);
    const total = chunks.reduce((a, c) => a + c.length, 0) || 1;
    let target = sat(progress) * total, acc = 0, pick = chunks[0];
    for (const c of chunks) { acc += c.length; pick = c; if (target <= acc) break; }
    if (ui.sub.textContent !== pick) ui.sub.textContent = pick;
  }

  /* 单个持久化 Audio 实例 + 预加载实例，确保循环播放不丢失音频解锁状态 */
  const player = new Audio();
  player.preload = 'auto';
  const preloader = new Audio();
  preloader.preload = 'auto';

  function clipKey(S, b) { return S.id + '-' + b; }
  function clipUrl(S, b) { return './audio/' + clipKey(S, b) + '.mp3'; }
  function timingOf(S, b) { return BEAT_TIMING[clipKey(S, b)] || { min: 5.0, hold: 1.1, lead: 0.35 }; }

  function nextTarget() {
    if (!cur) return { i: 0, b: 0 };
    if (cur.beat < cur.beats - 1) return { i: idx, b: cur.beat + 1 };
    return { i: (idx + 1) % SCENES.length, b: 0 };
  }

  function preloadNext() {
    const nt = nextTarget();
    const S = SCENES[nt.i];
    if (!S) return;
    const url = clipUrl(S, nt.b);
    if (preloader.dataset.url !== url) {
      preloader.dataset.url = url;
      preloader.src = url;
      try { preloader.load(); } catch (_) {}
    }
  }

  function clearTimers() {
    clearTimeout(leadTimer); leadTimer = 0;
    clearTimeout(holdTimer); holdTimer = 0;
    clearTimeout(safetyTimer); safetyTimer = 0;
    clearInterval(cdInterval); cdInterval = 0;
    clearInterval(subInterval); subInterval = 0;
  }

  function stopAudio() {
    clearTimers();
    playToken++;
    player.onloadedmetadata = null;
    player.onended = null;
    player.onerror = null;
    try { player.pause(); player.currentTime = 0; } catch (_) {}
  }

  function updateCtrlUI() {
    if (ui.btnAuto) {
      ui.btnAuto.textContent = autoMode ? '⏸ 일시정지' : '▶ 자동재생';
      ui.btnAuto.classList.toggle('on', autoMode);
    }
    if (ui.btnMute) {
      ui.btnMute.textContent = muted ? '🔇 음소거' : '🔊 음성';
      ui.btnMute.classList.toggle('on', !muted);
    }
    if (ui.btnSub) {
      ui.btnSub.classList.toggle('on', showSub);
    }
    if (ui.sub) {
      const hasNote = cur && cur.def.notes && cur.def.notes[Math.min(cur.beat, cur.def.notes.length - 1)];
      ui.sub.classList.toggle('off', !showSub || !hasNote || (ui.startOverlay && !ui.startOverlay.classList.contains('off')));
    }
  }

  function scheduleCurrentBeat(immediate) {
    stopAudio();
    if (!autoMode || !cur) return;
    const tok = ++playToken;
    const S = cur, b = S.beat;
    const cfg = timingOf(S, b);
    const beatStartMs = performance.now();
    const noteTxt = (S.def.notes && S.def.notes[Math.min(b, S.def.notes.length - 1)]) || '';
    setSyncedSub(noteTxt, 0);
    preloadNext();

    const finishBeat = () => {
      if (tok !== playToken || !autoMode) return;
      clearTimeout(safetyTimer); safetyTimer = 0;
      clearInterval(subInterval); subInterval = 0;
      const elapsed = (performance.now() - beatStartMs) / 1000;
      const waitMin = Math.max(0, cfg.min - elapsed);
      const totalHold = waitMin + cfg.hold;

      /* 结尾页 lights-1：播完语音后静停 15 秒，底部字幕温柔倒计时提示扫码 */
      if (S.id === 'lights' && b === S.beats - 1 && cfg.hold >= 5) {
        const endAt = performance.now() + totalHold * 1000;
        const tick = () => {
          if (tok !== playToken || !autoMode) { clearInterval(cdInterval); return; }
          const rem = Math.max(1, Math.ceil((endAt - performance.now()) / 1000));
          if (ui.sub && showSub) {
            ui.sub.innerHTML = '<span class="sub-cd"><span class="sub-dot"></span>QR 코드를 스캔해 WaytoAGI에 합류하세요 · ' + rem + '초 후 처음부터 다시 재생</span>';
            ui.sub.classList.remove('off');
          }
        };
        setTimeout(() => { if (tok === playToken && autoMode) { tick(); cdInterval = setInterval(tick, 500); } }, waitMin * 1000);
      }

      holdTimer = setTimeout(() => {
        if (tok !== playToken || !autoMode) return;
        clearInterval(cdInterval); cdInterval = 0;
        advanceLoop();
      }, Math.max(200, totalHold * 1000));
    };

    /* 无论网络或音频状态如何，设置安全兜底定时器，绝不卡死在某一帧；音频元数据加载后按真实时长动态刷新 */
    const armSafety = (sec) => {
      clearTimeout(safetyTimer);
      safetyTimer = setTimeout(() => {
        if (tok === playToken && autoMode) finishBeat();
      }, sec * 1000);
    };
    const leadDelay = immediate ? 0 : cfg.lead;
    armSafety(Math.max(cfg.min + 10, 48) + leadDelay);

    const startPlayback = () => {
      if (tok !== playToken || !autoMode) return;
      if (muted) {
        const estDur = Math.max(cfg.min, Math.min(30, noteTxt.length * 0.145));
        armSafety(estDur + 6);
        const t0 = performance.now();
        subInterval = setInterval(() => {
          if (tok !== playToken || !autoMode) return;
          setSyncedSub(noteTxt, (performance.now() - t0) / (estDur * 1000));
        }, 180);
        holdTimer = setTimeout(() => finishBeat(), estDur * 1000);
        return;
      }
      const url = clipUrl(S, b);
      player.muted = false;
      player.volume = 1.0;
      player.playbackRate = 1.05;
      player.src = url;
      player.onloadedmetadata = () => {
        if (tok === playToken && isFinite(player.duration) && player.duration > 0) {
          armSafety(Math.max(cfg.min, player.duration / player.playbackRate) + 8);
        }
      };
      player.onended = () => finishBeat();
      player.onerror = () => {
        const estDur = Math.max(cfg.min, Math.min(24, noteTxt.length * 0.145));
        const t0 = performance.now();
        subInterval = setInterval(() => {
          if (tok !== playToken || !autoMode) return;
          setSyncedSub(noteTxt, (performance.now() - t0) / (estDur * 1000));
        }, 180);
        holdTimer = setTimeout(() => finishBeat(), estDur * 1000);
      };
      subInterval = setInterval(() => {
        if (tok !== playToken || !autoMode) return;
        if (isFinite(player.duration) && player.duration > 0) {
          setSyncedSub(noteTxt, player.currentTime / player.duration);
        }
      }, 150);
      const p = player.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audioUnlocked = true;
          if (ui.unmuteBanner) ui.unmuteBanner.hidden = true;
        }).catch(() => {
          muted = true;
          updateCtrlUI();
          if (ui.unmuteBanner) ui.unmuteBanner.hidden = false;
          clearInterval(subInterval);
          const estDur = Math.max(cfg.min, Math.min(24, noteTxt.length * 0.145));
          const t0 = performance.now();
          subInterval = setInterval(() => {
            if (tok !== playToken || !autoMode) return;
            setSyncedSub(noteTxt, (performance.now() - t0) / (estDur * 1000));
          }, 180);
          holdTimer = setTimeout(() => finishBeat(), estDur * 1000);
        });
      }
    };

    if (immediate) startPlayback();
    else leadTimer = setTimeout(startPlayback, leadDelay * 1000);
  }

  function advanceLoop() {
    if (!cur) return;
    if (cur.beat < cur.beats - 1) {
      cur.setBeat(cur.beat + 1);
      sync();
      scheduleCurrentBeat();
    } else if (idx < SCENES.length - 1) {
      go(idx + 1, 0, 'next');
    } else {
      /* 最后一幕结束 → 平滑淡出回到第 1 场，无限循环 */
      go(0, 0, 'loop');
    }
  }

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
    const noteText = n[Math.min(cur.beat, n.length - 1)] || '';
    ui.notes.querySelector('p').textContent = noteText;
    ui.notes.querySelector('span').textContent = (idx + 1) + ' / ' + SCENES.length + ' · ' + cur.title + (cur.beats > 1 ? ' · ' + (cur.beat + 1) + '/' + cur.beats : '');
    const isLight = (cur.id === 'way' || cur.id === 'origin' || cur.id === 'crowd' || (cur.id === 'climb' && cur.beat >= 5));
    const isEndingBigQR = (cur.id === 'lights' && cur.beat >= 1);
    if (ui.qrDock) {
      ui.qrDock.classList.toggle('light', isLight);
      ui.qrDock.classList.toggle('off', isEndingBigQR);
    }
    if (ui.ctrl) ui.ctrl.classList.toggle('light', isLight);
    if (ui.sub) {
      setSyncedSub(noteText, 0);
      ui.sub.classList.toggle('light', isLight);
    }
    updateCtrlUI();
  }
  /* 跳到第 i 个场景。how: 'next' / 'loop' 带转场从头进，其余直接落在稳定状态 */
  function go(i, beat, how, immediateAudio) {
    i = Math.max(0, Math.min(SCENES.length - 1, i));
    const S = SCENES[i], from = cur;
    if ((how === 'next' || how === 'loop') && from && from !== S) {
      const d = how === 'loop' ? { mode: TX.fade, dur: 1.6 } : (S.def.tx || { mode: TX.fade, dur: 1 });
      tx = { from, mode: d.mode, dur: d.dur || 1.2, col: d.col, c: d.c, p: 0 };
      S.enter(false, 0);
    } else if (how === 'restart') {
      tx = null;
      S.enter(false, beat || 0);
    } else {
      tx = null;
      S.enter(true, beat == null ? 0 : Math.min(beat, S.beats - 1));
    }
    cur = S; idx = i; sync();
    if (autoMode) scheduleCurrentBeat(!!immediateAudio);
  }
  function next() {
    if (tx) { tx = null; return; }
    if (cur.beat < cur.beats - 1) { cur.setBeat(cur.beat + 1); sync(); if (autoMode) scheduleCurrentBeat(); }
    else if (idx < SCENES.length - 1) go(idx + 1, 0, 'next');
    else go(0, 0, 'loop');
  }
  function prev() {
    if (tx) { tx = null; }
    if (cur.beat > 0) { cur.setBeat(cur.beat - 1); sync(); if (autoMode) scheduleCurrentBeat(); }
    else if (idx > 0) go(idx - 1, SCENES[idx - 1].beats - 1);
  }
  function toggle(el, on) { el.hidden = on == null ? !el.hidden : !on; }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
  }
  function startExhibition(wantFullscreen) {
    if (ui.startOverlay) ui.startOverlay.classList.add('off');
    if (ui.hint) ui.hint.classList.add('off');
    if (ui.unmuteBanner) ui.unmuteBanner.hidden = true;
    if (wantFullscreen) toggleFullscreen();
    muted = false;
    autoMode = true;
    updateCtrlUI();
    /* 在用户点击手势的同一同步调用栈内直接触发 player.play()，永久解锁 Safari/Chrome 音频策略 */
    go(0, 0, 'restart', true);
  }
  function setAutoMode(on) {
    autoMode = !!on;
    updateCtrlUI();
    if (autoMode) scheduleCurrentBeat(true);
    else stopAudio();
  }
  function setMuted(m) {
    muted = !!m;
    if (ui.unmuteBanner) ui.unmuteBanner.hidden = true;
    updateCtrlUI();
    if (muted) {
      try { player.pause(); } catch (_) {}
      if (autoMode) scheduleCurrentBeat(false);
    } else if (autoMode) {
      scheduleCurrentBeat(true);
    }
  }
  function buildIndex() {
    const ol = ui.index.querySelector('ol'); ol.innerHTML = '';
    SCENES.forEach((S, i) => { const li = document.createElement('li'); li.textContent = S.title; li.onclick = () => { go(i, 0, 'restart'); toggle(ui.index, false); }; ol.appendChild(li); });
  }
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (ui.startOverlay && !ui.startOverlay.classList.contains('off')) {
      if (k === 'Enter' || k === ' ') { startExhibition(false); e.preventDefault(); }
      return;
    }
    if (!ui.index.hidden && k !== 'Escape' && k !== 'o' && k !== 'O') return;
    if (k === 'ArrowRight' || k === 'PageDown' || k === 'ArrowDown') { next(); e.preventDefault(); }
    else if (k === ' ') { next(); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp' || k === 'Backspace') { prev(); e.preventDefault(); }
    else if (k === 'Home') go(0, 0, 'restart');
    else if (k === 'End') go(SCENES.length - 1, 0, 'restart');
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (k === 'a' || k === 'A') setAutoMode(!autoMode);
    else if (k === 'm' || k === 'M') setMuted(!muted);
    else if (k === 'c' || k === 'C') { showSub = !showSub; updateCtrlUI(); }
    else if (k === 'n' || k === 'N') { showNotes = !showNotes; toggle(ui.notes, showNotes); }
    else if (k === 'o' || k === 'O') toggle(ui.index);
    else if (k === 'Escape') { toggle(ui.index, false); }
    else if (/^[0-9]$/.test(k)) { numBuf += k; }
    else if (k === 'Enter') { if (numBuf) { go(parseInt(numBuf, 10) - 1, 0, 'restart'); numBuf = ''; } else next(); }
  }
  function start() {
    fitView();
    if (ui.qrDock && ASSET.qr) ui.qrDock.querySelector('img').src = ASSET.qr;
    else if (ui.qrDock) ui.qrDock.hidden = true;
    const sl = $('#start-logo');
    if (sl && ASSET.logoDark) sl.src = ASSET.logoDark;
    for (const S of SCENES) { if (S.def.init) S.def.init(S); }
    buildIndex();
    const params = new URLSearchParams(location.search);
    const m = /^#(\d+)(?:\.(\d+))?/.exec(location.hash);
    go(m ? parseInt(m[1], 10) - 1 : 0, m && m[2] ? parseInt(m[2], 10) : 0, m ? 'jump' : 'first');
    if (!m) cur.enter(false, 0);

    /* 启动入口与控制栏事件 */
    const bFs = $('#btn-start-fs'), bWin = $('#btn-start-win');
    if (bFs) bFs.onclick = () => startExhibition(true);
    if (bWin) bWin.onclick = () => startExhibition(false);
    if (ui.btnAuto) ui.btnAuto.onclick = () => setAutoMode(!autoMode);
    if (ui.btnMute) ui.btnMute.onclick = () => setMuted(!muted);
    if (ui.btnSub) ui.btnSub.onclick = () => { showSub = !showSub; updateCtrlUI(); };
    if (ui.btnFs) ui.btnFs.onclick = () => toggleFullscreen();
    if (ui.btnIdx) ui.btnIdx.onclick = () => toggle(ui.index);
    if (ui.unmuteBanner) ui.unmuteBanner.onclick = () => setMuted(false);

    /* 支持 ?autostart=1 或 ?kiosk=1 直接跳过遮罩自动循环播放 */
    if (params.get('autostart') === '1' || params.get('kiosk') === '1') {
      if (ui.startOverlay) ui.startOverlay.classList.add('off');
      autoMode = true;
      muted = false;
      updateCtrlUI();
      scheduleCurrentBeat();
    }

    addEventListener('keydown', key);
    let idle = 0;
    const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2200); };
    addEventListener('mousemove', wake); wake();
    cv.addEventListener('click', (e) => {
      if (ui.unmuteBanner && !ui.unmuteBanner.hidden) { setMuted(false); return; }
      const x = e.clientX / innerWidth;
      if (x > 0.38) next(); else if (x < 0.22) prev();
    });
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
  function info() { return { scene: idx + 1, id: cur.id, beat: cur.beat, beats: cur.beats, t: +cur.t.toFixed(2), tx: tx ? +tx.p.toFixed(2) : null, w: VIEW.w, h: VIEW.h, autoMode, muted }; }
  return { start, go, next, prev, advance, info, render, startExhibition, setAutoMode, setMuted, get cur() { return cur; }, get tx() { return tx; } };
})();
