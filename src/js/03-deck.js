/* ============================================================
   放映：场景的生命周期、翻页、转场调度、讲稿 + 展会自动循环、全英文悬停控制面板（8章节直点）、暂停续播、防息屏
   每个场景都是「时间的函数」：S.t 是进入后过去的秒数，
   S.since(b) 是第 b 步触发后过去的秒数。没有任何状态靠墙上时钟。
   ============================================================ */
const SCENES = [];
const SCENE_RT = RT({ hdr: true, msaa: true });
const RT_A = RT({}), RT_B = RT({});

const CHAPTER_EN = {
  cover:  'Wild Future',
  curve:  'The Curve',
  double: '15 Doublings',
  climb:  'Four Forces',
  way:    'The Way',
  origin: 'One Page',
  crowd:  'Community',
  lights: 'Join Us',
};

function scene(def) {
  const S = {
    def, id: def.id, title: def.title, beats: def.beats || 1, t: 0, dt: 0, beat: 0, beatAt: [0], texts: [], cam: Camera(),
    post: Object.assign({}, Post.DEF),
    since: (b) => S.t - (S.beatAt[b] == null ? Infinity : S.beatAt[b]),
    k: (b, delay, dur, ease) => (ease || E.io)(sat((S.since(b) - (delay || 0)) / (dur || 1))),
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
    notes: $('#notes'), bar: $('#bar'), qrDock: $('#qr-dock'), sub: $('#sub'),
    panel: $('#ctrl-panel'), chapRow: $('#chap-row'),
    statusRow: $('#ctrl-status'), statusText: $('#ctrl-status-text'),
    startOverlay: $('#start-overlay'), unmuteBanner: $('#unmute-banner'),
    btnPrevCh: $('#btn-prev-ch'), btnPrev: $('#btn-prev'),
    btnAuto: $('#btn-auto'), btnNext: $('#btn-next'), btnNextCh: $('#btn-next-ch'),
    btnRestart: $('#btn-restart'), btnReplay: $('#btn-replay'),
    btnMute: $('#btn-mute'), btnSub: $('#btn-sub'),
    btnSubDec: $('#btn-sub-dec'), btnSubInc: $('#btn-sub-inc'),
    btnQrJump: $('#btn-qr-jump'), btnFs: $('#btn-fs'),
    btnResumeInline: $('#btn-resume-inline'), idlePill: $('#idle-pill'),
  };
  const SUB_SIZES = [
    { key: 's',  label: 'S',  maxLen: 56 },
    { key: 'm',  label: 'M',  maxLen: 46 },
    { key: 'l',  label: 'L',  maxLen: 36 },
    { key: 'xl', label: 'XL', maxLen: 28 },
  ];
  let subSizeIdx = (() => {
    try { const v = parseInt(localStorage.getItem('w2a_sub_sz'), 10); return (v >= 0 && v < 4) ? v : 1; } catch (_) { return 1; }
  })();
  let lastSubText = '', lastSubProg = 0;
  let showNotes = false, showSub = true, hasStarted = false;
  let autoMode = false, muted = false, audioUnlocked = false, qrHoldMode = false;
  let pausedClipKey = null, wakeLock = null;
  let playToken = 0, leadTimer = 0, holdTimer = 0, safetyTimer = 0, cdInterval = 0, subInterval = 0;

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (_) {}
  }

  function splitSentences(text) {
    if (!text) return [''];
    const maxLen = SUB_SIZES[subSizeIdx].maxLen;
    const parts = text.match(/[^.!?,]+[.!?,]*/g) || [text];
    const out = [];
    for (const raw of parts) {
      const s = raw.trim();
      if (!s) continue;
      if (out.length && out[out.length - 1].length + s.length + 1 <= maxLen) out[out.length - 1] += ' ' + s;
      else out.push(s);
    }
    return out.length ? out : [text];
  }
  function setSyncedSub(text, progress) {
    lastSubText = text || '';
    lastSubProg = progress || 0;
    if (!ui.sub) return;
    const chunks = splitSentences(text);
    const total = chunks.reduce((a, c) => a + c.length, 0) || 1;
    let target = sat(progress) * total, acc = 0, pick = chunks[0];
    for (const c of chunks) { acc += c.length; pick = c; if (target <= acc) break; }
    if (ui.sub.textContent !== pick) ui.sub.textContent = pick;
  }
  function applySubSize() {
    if (!ui.sub) return;
    SUB_SIZES.forEach((s, i) => ui.sub.classList.toggle('sz-' + s.key, i === subSizeIdx));
    try { localStorage.setItem('w2a_sub_sz', String(subSizeIdx)); } catch (_) {}
    if (lastSubText) setSyncedSub(lastSubText, lastSubProg);
    updateCtrlUI();
  }
  function changeSubSize(delta) {
    subSizeIdx = Math.max(0, Math.min(SUB_SIZES.length - 1, subSizeIdx + delta));
    if (!showSub) showSub = true;
    applySubSize();
  }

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

  function stopAudio(preservePosition) {
    clearTimers();
    playToken++;
    player.onloadedmetadata = null;
    player.onended = null;
    player.onerror = null;
    try {
      player.pause();
      if (!preservePosition) {
        player.currentTime = 0;
        pausedClipKey = null;
      }
    } catch (_) {}
  }

  function isLightScene() {
    return cur && (cur.id === 'way' || cur.id === 'origin' || cur.id === 'crowd' || (cur.id === 'climb' && cur.beat >= 5));
  }

  function buildChapters() {
    if (!ui.chapRow) return;
    ui.chapRow.innerHTML = '';
    SCENES.forEach((S, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chap';
      btn.dataset.idx = String(i);
      const num = String(i + 1).padStart(2, '0');
      const en = CHAPTER_EN[S.id] || S.id;
      btn.innerHTML = num + ' ' + en + '<span class="chap-step"></span>';
      btn.onclick = () => { hasStarted = true; jumpChapter(i); };
      ui.chapRow.appendChild(btn);
    });
  }

  function updateCtrlUI() {
    const overlayOpen = ui.startOverlay && !ui.startOverlay.classList.contains('off');
    document.body.classList.toggle('paused', hasStarted && !autoMode && !overlayOpen);
    if (ui.panel) {
      ui.panel.classList.toggle('off', !!overlayOpen);
      ui.panel.classList.toggle('light', !!isLightScene());
    }
    if (ui.btnAuto) {
      ui.btnAuto.textContent = autoMode ? '⏸ Pause' : '▶ Resume';
    }
    if (ui.btnMute) {
      ui.btnMute.textContent = muted ? '🔇 Muted' : '🔊 Voice';
      ui.btnMute.classList.toggle('on', !muted);
      ui.btnMute.classList.toggle('warn', muted);
    }
    if (ui.btnSub) {
      ui.btnSub.textContent = showSub ? 'CC ' + SUB_SIZES[subSizeIdx].label : 'CC Off';
      ui.btnSub.classList.toggle('on', showSub);
    }
    if (ui.btnSubDec) ui.btnSubDec.disabled = subSizeIdx <= 0;
    if (ui.btnSubInc) ui.btnSubInc.disabled = subSizeIdx >= SUB_SIZES.length - 1;
    if (ui.btnQrJump) {
      ui.btnQrJump.textContent = qrHoldMode ? '✓ QR Mode' : 'QR Mode';
      ui.btnQrJump.classList.toggle('on', qrHoldMode);
    }
    if (ui.btnFs) {
      ui.btnFs.textContent = document.fullscreenElement ? '⛶ Exit' : '⛶ Full';
    }
    if (ui.idlePill) {
      ui.idlePill.classList.toggle('light', !!isLightScene());
      ui.idlePill.textContent = qrHoldMode ? 'QR Mode · Click to Resume' : '⏸ Paused · Click to Resume';
    }
    if (ui.statusRow && ui.statusText) {
      const showPause = hasStarted && !autoMode && !overlayOpen;
      ui.statusRow.hidden = !showPause;
      if (showPause) {
        const chLabel = cur ? (String(idx + 1).padStart(2, '0') + ' ' + (CHAPTER_EN[cur.id] || cur.id) + (cur.beats > 1 ? ' (Step ' + (cur.beat + 1) + '/' + cur.beats + ')' : '')) : '';
        ui.statusText.textContent = qrHoldMode
          ? 'QR Hold Mode — Fullscreen QR stays visible for visitors to scan'
          : '⏸ Paused at ' + chLabel + ' — Click Resume or pick any chapter above';
      }
    }
    if (ui.chapRow && cur) {
      ui.chapRow.querySelectorAll('button.chap').forEach((btn, i) => {
        const active = i === idx;
        btn.classList.toggle('cur', active);
        const sp = btn.querySelector('.chap-step');
        if (sp) sp.textContent = active && cur.beats > 1 ? ' · ' + (cur.beat + 1) + '/' + cur.beats : '';
      });
    }
    if (ui.sub) {
      const hasNote = cur && cur.def.notes && cur.def.notes[Math.min(cur.beat, cur.def.notes.length - 1)];
      ui.sub.classList.toggle('off', !showSub || !hasNote || overlayOpen || qrHoldMode);
    }
  }

  function scheduleCurrentBeat(immediate, resumePaused) {
    const key = cur ? clipKey(cur, cur.beat) : '';
    const canResume = !!(resumePaused && pausedClipKey === key && !muted && player.src && !player.ended && player.currentTime > 0);
    stopAudio(canResume);
    if (!autoMode || !cur) return;
    const tok = ++playToken;
    const S = cur, b = S.beat;
    const cfg = timingOf(S, b);
    const beatStartMs = performance.now();
    const noteTxt = (S.def.notes && S.def.notes[Math.min(b, S.def.notes.length - 1)]) || '';
    if (!canResume) setSyncedSub(noteTxt, 0);
    preloadNext();

    const finishBeat = () => {
      if (tok !== playToken || !autoMode) return;
      pausedClipKey = null;
      clearTimeout(safetyTimer); safetyTimer = 0;
      clearInterval(subInterval); subInterval = 0;
      const elapsed = (performance.now() - beatStartMs) / 1000;
      const waitMin = canResume ? 0 : Math.max(0, cfg.min - elapsed);
      const totalHold = waitMin + cfg.hold;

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

    const armSafety = (sec) => {
      clearTimeout(safetyTimer);
      safetyTimer = setTimeout(() => {
        if (tok === playToken && autoMode) finishBeat();
      }, sec * 1000);
    };
    const leadDelay = (immediate || canResume) ? 0 : cfg.lead;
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
      player.muted = false;
      player.volume = 1.0;
      player.playbackRate = 1.05;
      if (!canResume) player.src = clipUrl(S, b);
      pausedClipKey = null;
      player.onloadedmetadata = () => {
        if (tok === playToken && isFinite(player.duration) && player.duration > 0) {
          armSafety(Math.max(cfg.min, (player.duration - player.currentTime) / player.playbackRate) + 8);
        }
      };
      if (canResume && isFinite(player.duration) && player.duration > 0) {
        armSafety(Math.max(2, (player.duration - player.currentTime) / player.playbackRate) + 8);
      }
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

    if (immediate || canResume) startPlayback();
    else leadTimer = setTimeout(startPlayback, leadDelay * 1000);
  }

  function advanceLoop() {
    if (!cur) return;
    if (cur.beat < cur.beats - 1) {
      cur.setBeat(cur.beat + 1);
      sync();
      scheduleCurrentBeat(false, false);
    } else if (idx < SCENES.length - 1) {
      go(idx + 1, 0, 'next');
    } else {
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
    ui.notes.querySelector('span').textContent = (idx + 1) + ' / ' + SCENES.length + ' · ' + (CHAPTER_EN[cur.id] || cur.title) + (cur.beats > 1 ? ' · ' + (cur.beat + 1) + '/' + cur.beats : '');
    const isLight = isLightScene();
    const isEndingBigQR = (cur.id === 'lights' && cur.beat >= 1);
    if (ui.qrDock) {
      ui.qrDock.classList.toggle('light', isLight);
      ui.qrDock.classList.toggle('off', isEndingBigQR);
    }
    if (ui.sub) {
      setSyncedSub(noteText, 0);
      ui.sub.classList.toggle('light', isLight);
    }
    updateCtrlUI();
  }

  function go(i, beat, how, immediateAudio) {
    i = ((i % SCENES.length) + SCENES.length) % SCENES.length;
    const S = SCENES[i], from = cur;
    if (S.id !== 'lights' || (beat || 0) < 1) qrHoldMode = false;
    pausedClipKey = null;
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
    if (autoMode) scheduleCurrentBeat(!!immediateAudio, false);
    else stopAudio(false);
  }

  function next() {
    if (tx) { tx = null; return; }
    qrHoldMode = false;
    if (cur.beat < cur.beats - 1) { cur.setBeat(cur.beat + 1); sync(); if (autoMode) scheduleCurrentBeat(true, false); else stopAudio(false); }
    else if (idx < SCENES.length - 1) go(idx + 1, 0, 'next', true);
    else go(0, 0, 'loop', true);
  }
  function prev() {
    if (tx) { tx = null; }
    qrHoldMode = false;
    if (cur.beat > 0) { cur.setBeat(cur.beat - 1); sync(); if (autoMode) scheduleCurrentBeat(true, false); else stopAudio(false); }
    else {
      const pi = idx > 0 ? idx - 1 : SCENES.length - 1;
      go(pi, SCENES[pi].beats - 1, 'jump', true);
    }
  }
  function prevChapter() { qrHoldMode = false; go(idx - 1, 0, 'restart', true); }
  function nextChapter() { qrHoldMode = false; go(idx + 1, 0, 'next', true); }
  function jumpChapter(i) { qrHoldMode = false; go(i, 0, 'restart', true); }
  function showQrHold() {
    qrHoldMode = true;
    autoMode = false;
    stopAudio(false);
    go(SCENES.length - 1, SCENES[SCENES.length - 1].beats - 1, 'jump', false);
    updateCtrlUI();
  }
  function replayCurrentVoice() {
    if (!cur) return;
    qrHoldMode = false;
    muted = false;
    if (!autoMode) {
      stopAudio(false);
      player.muted = false;
      player.volume = 1.0;
      player.playbackRate = 1.05;
      player.src = clipUrl(cur, cur.beat);
      player.play().catch(() => {});
    } else {
      scheduleCurrentBeat(true, false);
    }
    updateCtrlUI();
  }

  function toggle(el, on) { el.hidden = on == null ? !el.hidden : !on; }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
  }
  function startExhibition(wantFullscreen) {
    hasStarted = true;
    qrHoldMode = false;
    if (ui.startOverlay) ui.startOverlay.classList.add('off');
    if (ui.unmuteBanner) ui.unmuteBanner.hidden = true;
    if (wantFullscreen) toggleFullscreen();
    requestWakeLock();
    muted = false;
    autoMode = true;
    updateCtrlUI();
    go(0, 0, 'restart', true);
  }
  function setAutoMode(on) {
    hasStarted = true;
    autoMode = !!on;
    if (autoMode) {
      qrHoldMode = false;
      requestWakeLock();
      updateCtrlUI();
      scheduleCurrentBeat(true, true);
    } else {
      if (cur && player.src && !player.ended && player.currentTime > 0) {
        pausedClipKey = clipKey(cur, cur.beat);
        stopAudio(true);
      } else {
        stopAudio(false);
      }
      updateCtrlUI();
    }
  }
  function setMuted(m) {
    muted = !!m;
    if (ui.unmuteBanner) ui.unmuteBanner.hidden = true;
    updateCtrlUI();
    if (muted) {
      try { player.pause(); } catch (_) {}
      if (autoMode) scheduleCurrentBeat(false, false);
    } else if (autoMode) {
      scheduleCurrentBeat(true, false);
    }
  }
  function key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (ui.startOverlay && !ui.startOverlay.classList.contains('off')) {
      if (k === 'Enter' || k === ' ') { startExhibition(false); e.preventDefault(); }
      return;
    }
    if (k === ' ' || k === 'p' || k === 'P' || k === 'a' || k === 'A') { setAutoMode(!autoMode); e.preventDefault(); }
    else if ((k === 'ArrowRight' && e.shiftKey) || k === ']') { nextChapter(); e.preventDefault(); }
    else if ((k === 'ArrowLeft' && e.shiftKey) || k === '[') { prevChapter(); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'PageDown' || k === 'ArrowDown' || k === 'Enter') { next(); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp' || k === 'Backspace') { prev(); e.preventDefault(); }
    else if (k === 'Home') { jumpChapter(0); e.preventDefault(); }
    else if (k === 'End') { jumpChapter(SCENES.length - 1); e.preventDefault(); }
    else if (k === 'q' || k === 'Q') { qrHoldMode ? setAutoMode(true) : showQrHold(); e.preventDefault(); }
    else if (k === 'r' || k === 'R') { replayCurrentVoice(); e.preventDefault(); }
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (k === 'm' || k === 'M') setMuted(!muted);
    else if (k === 'c' || k === 'C') { showSub = !showSub; updateCtrlUI(); }
    else if (k === 'n' || k === 'N') { showNotes = !showNotes; toggle(ui.notes, showNotes); }
    else if (/^[1-8]$/.test(k)) { jumpChapter(parseInt(k, 10) - 1); }
  }
  function start() {
    fitView();
    if (ui.qrDock && ASSET.qr) ui.qrDock.querySelector('img').src = ASSET.qr;
    else if (ui.qrDock) ui.qrDock.hidden = true;
    const sl = $('#start-logo');
    if (sl && ASSET.logoDark) sl.src = ASSET.logoDark;
    for (const S of SCENES) { if (S.def.init) S.def.init(S); }
    buildChapters();
    const params = new URLSearchParams(location.search);
    const m = /^#(\d+)(?:\.(\d+))?/.exec(location.hash);
    go(m ? parseInt(m[1], 10) - 1 : 0, m && m[2] ? parseInt(m[2], 10) : 0, m ? 'jump' : 'first');
    if (!m) cur.enter(false, 0);

    const bFs = $('#btn-start-fs'), bWin = $('#btn-start-win');
    if (bFs) bFs.onclick = () => startExhibition(true);
    if (bWin) bWin.onclick = () => startExhibition(false);
    if (ui.btnPrevCh) ui.btnPrevCh.onclick = () => { hasStarted = true; prevChapter(); };
    if (ui.btnPrev) ui.btnPrev.onclick = () => { hasStarted = true; prev(); };
    if (ui.btnAuto) ui.btnAuto.onclick = () => setAutoMode(!autoMode);
    if (ui.btnNext) ui.btnNext.onclick = () => { hasStarted = true; next(); };
    if (ui.btnNextCh) ui.btnNextCh.onclick = () => { hasStarted = true; nextChapter(); };
    if (ui.btnRestart) ui.btnRestart.onclick = () => { hasStarted = true; jumpChapter(0); };
    if (ui.btnReplay) ui.btnReplay.onclick = () => { hasStarted = true; replayCurrentVoice(); };
    if (ui.btnMute) ui.btnMute.onclick = () => setMuted(!muted);
    if (ui.btnSub) ui.btnSub.onclick = () => { showSub = !showSub; updateCtrlUI(); };
    if (ui.btnSubDec) ui.btnSubDec.onclick = () => changeSubSize(-1);
    if (ui.btnSubInc) ui.btnSubInc.onclick = () => changeSubSize(1);
    applySubSize();
    if (ui.btnQrJump) ui.btnQrJump.onclick = () => { hasStarted = true; qrHoldMode ? setAutoMode(true) : showQrHold(); };
    if (ui.btnFs) ui.btnFs.onclick = () => toggleFullscreen();
    if (ui.btnResumeInline) ui.btnResumeInline.onclick = () => setAutoMode(true);
    if (ui.idlePill) ui.idlePill.onclick = () => setAutoMode(true);
    if (ui.unmuteBanner) ui.unmuteBanner.onclick = () => setMuted(false);

    document.addEventListener('fullscreenchange', updateCtrlUI);

    if (params.get('autostart') === '1' || params.get('kiosk') === '1') {
      hasStarted = true;
      if (ui.startOverlay) ui.startOverlay.classList.add('off');
      requestWakeLock();
      autoMode = true;
      muted = false;
      updateCtrlUI();
      scheduleCurrentBeat(true, false);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && autoMode) requestWakeLock();
    });

    addEventListener('keydown', key);
    let idle = 0;
    const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2800); };
    addEventListener('mousemove', wake);
    addEventListener('touchstart', wake, { passive: true });
    wake();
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
    started = true; last = performance.now(); requestAnimationFrame(loop);
  }
  function advance(sec) { const n = Math.max(1, Math.round(sec * 60)); for (let i = 0; i < n; i++) step(1 / 60); render(); return info(); }
  function info() { return { scene: idx + 1, id: cur.id, beat: cur.beat, beats: cur.beats, t: +cur.t.toFixed(2), tx: tx ? +tx.p.toFixed(2) : null, w: VIEW.w, h: VIEW.h, autoMode, muted, qrHoldMode }; }
  return { start, go, next, prev, prevChapter, nextChapter, jumpChapter, showQrHold, replayCurrentVoice, advance, info, render, startExhibition, setAutoMode, setMuted, get cur() { return cur; }, get tx() { return tx; } };
})();
