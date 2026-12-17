// =========================================================================
// 《수칙 제7호: 한빛 제4병동》 — 구역 1(당직실) + 구역 2(중앙 복도 · 302호 병실)
// 풀블리드 시네마틱 UI · 느긋한 서스펜스 페이싱 · 멀티 엔딩 분기
// =========================================================================

const WALLS_S1 = ['north', 'east', 'south', 'west'];
const SCENE_META = {
  north:    { loc: '한빛 제4병동 · 야간 당직실', dir: '북쪽 · 출입구', sector: 1 },
  east:     { loc: '한빛 제4병동 · 야간 당직실', dir: '동쪽 · 당직 책상', sector: 1 },
  south:    { loc: '한빛 제4병동 · 야간 당직실', dir: '남쪽 · 보관 구역', sector: 1 },
  west:     { loc: '한빛 제4병동 · 야간 당직실', dir: '서쪽 · 보안 통제', sector: 1 },
  corridor: { loc: '한빛 제4병동 · 중앙 복도',   dir: '접수처 · 승강기', sector: 2 },
  ward302:  { loc: '한빛 제4병동 · 302호 병실',  dir: '격리 병실 내부', sector: 2 },
  basement: { loc: '한빛 제4병동 · 지하 중앙 방송실', dir: 'B1 기록 보관소', sector: 3 }
};

function loadSavedEndings() {
  try {
    return new Set(JSON.parse(localStorage.getItem('hanbit_ward04_endings') || '[]'));
  } catch {
    return new Set();
  }
}
function saveEnding(code) {
  metaState.endings.add(code);
  try {
    localStorage.setItem('hanbit_ward04_endings', JSON.stringify([...metaState.endings]));
  } catch {}
  renderTitleEndings();
}
function renderTitleEndings() {
  const el = $('title-endings');
  if (!el) return;
  const defs = [
    {
      code: 'A',
      label: 'A · 제1조로',
      cls: 'unlocked-a',
      unlockedNote: '기록 A · 비상 승강기 1층의 문은 다시 당직실로 이어졌다.',
      lockedNote: '단서 A · 104.2MHz의 안내를 따라 복도 끝 승강기 버튼을 눌러볼 것.'
    },
    {
      code: 'B',
      label: 'B · 근무 종료',
      cls: 'unlocked-b',
      unlockedNote: '기록 B · 지하 릴 테이프를 멈추고 새벽빛 속으로 제4병동을 벗어났다.',
      lockedNote: '단서 B · 302호 약장 너머 지하에서 릴 테이프의 잠금을 풀고 멈출 것.'
    },
    {
      code: 'C',
      label: 'C · 개정 8판',
      cls: 'unlocked-c',
      unlockedNote: '기록 C · 여성 안내 방송의 지시에 따랐고, 새 수칙서가 작성되었다.',
      lockedNote: '단서 C · 지하 중앙 방송반에서 안내 방송의 지시 그대로 실행할 것.'
    }
  ];
  let html = defs.map((d) => {
    const has = metaState.endings.has(d.code);
    return `<button type="button" class="ending-stamp ${has ? d.cls : ''}" data-ending="${d.code}">${has ? d.label : `${d.code} · ???`}</button>`;
  }).join('');
  if (metaState.endings.size >= 3) {
    html += `<span class="ending-stamp all-clear">기록 완료 · 제4병동 폐쇄</span>`;
  }
  el.innerHTML = html;

  const noteEl = $('title-ending-note');
  if (noteEl) {
    noteEl.textContent = metaState.endings.size > 0 && metaState.endings.size < 3
      ? '각 기록 배지를 눌러 단서를 확인할 수 있습니다.'
      : '';
  }
  el.querySelectorAll('button.ending-stamp').forEach((btn) => {
    btn.onclick = () => {
      const def = defs.find((d) => d.code === btn.dataset.ending);
      if (!def || !noteEl) return;
      el.querySelectorAll('button.ending-stamp').forEach((b) => b.classList.toggle('selected', b === btn));
      noteEl.textContent = metaState.endings.has(def.code) ? def.unlockedNote : def.lockedNote;
      window.horrorAudio.init();
      window.horrorAudio.playClick(metaState.endings.has(def.code) ? 540 : 320);
    };
  });

  const quoteEm = document.querySelector('.title-quote em');
  if (quoteEm) {
    if (metaState.endings.has('B')) {
      quoteEm.textContent = '"새벽빛 너머에도, 제4병동의 기록은 남아 있습니다."';
    } else if (metaState.endings.size > 0) {
      quoteEm.textContent = '"…또 돌아오셨군요. 이번엔 수칙의 빈틈을 보십시오."';
    } else {
      quoteEm.textContent = '"이곳의 수칙을 어기지 마십시오."';
    }
  }
}

const metaState = {
  loopCount: 1,
  notebook: [],
  knownTruths: new Set(),
  endings: loadSavedEndings()
};

let state = {};
let timers = {
  clockInterval: null,
  anomalyScheduler: null,
  heartbeatInterval: null,
  mirrorTimers: [],
  cctvSeqInterval: null,
  subtitleTimer: null,
  sceneFadeTimer: null,
  sceneFadeOutTimer: null,
  wakeTimer: null,
  dossierEruptTimer: null,
  microScareTimer: null,
  shakeTimer: null,
  deathBlackoutTimer: null,
  deathRevealTimer: null,
  activeAnomalyTimers: []
};

const SAFE_CODE = '4819';
// 302호 거울에는 좌→우로 [파랑, 노랑, 빨강]이 반전되어 비침 → 실제 약장 정답은 [빨강, 노랑, 파랑]
const BOTTLE_SOLUTION = ['red', 'amber', 'blue'];

const ENTITY_ASSETS = {
  patrol: 'assets/entity_patrol.jpg',
  wraith: 'assets/entity_wraith.jpg',
  knock: 'assets/entity_knock.jpg',
  corruption: 'assets/entity_crowd.jpg',
  mirror: 'assets/entity_mirror.jpg',
  cctv4: 'assets/entity_cctv4.jpg'
};

function createInitialRunState() {
  return {
    running: false,
    scene: 'north', // 'north'|'east'|'south'|'west'|'corridor'|'ward302'
    wallIdx: 0,
    elapsedSec: 0,
    corruption: 0,
    eyesClosed: false,
    hasFlashlight: false,
    flashlightOn: false,
    uvMode: false,
    hasUVFilter: false,
    fuseInserted: false,
    power: {
      light: true,
      cctv: false,
      corridor: false,
      door: false
    },
    inventory: [],
    // 구역 1 진행
    frame2Flipped: false,
    cabinetUnlocked: false,
    fuseTaken: false,
    drawer2Seen: false,
    safeOpened: false,
    doorUnlocked: false,
    radioFreq: 88.5,
    kimContacted: false,
    // 구역 2 진행
    ward302KeyTaken: false,
    ward302Unlocked: false,
    curtainOpened: false,
    cabinetSolved: false,
    traySlots: ['blue', 'red', 'amber'],
    payphoneRinging: false,
    // 구역 3 진행
    kimTapeHeard: false,
    consoleSwitches: [false, false, false], // false=내림, true=올림
    reelUnlocked: false,
    reelStopped: false,
    // 이상 현상 상태
    clockStopped: false,
    clockStillnessActive: false,
    clockStillnessFailed: false,
    clockAngle: 0,
    emergencyActive: false,
    emergencyWindowActive: false,
    rule9Active: false,
    intercomState: 'idle',
    intercomRings: 0,
    knockActive: false,
    anomaliesSurvived: 0,
    rule9Triggered: false,
    inspectingMirror: false
  };
}

// =========================================================================
// DOM 헬퍼 & UI 갱신
// =========================================================================
const $ = (id) => document.getElementById(id);

function showSubtitle(text, type = 'normal', duration = 3800) {
  const box = $('subtitle-box');
  box.innerHTML = `<div class="sub-msg ${type}">${text}</div>`;
  clearTimeout(timers.subtitleTimer);
  timers.subtitleTimer = setTimeout(() => {
    box.innerHTML = '';
  }, duration);
}

let activeModalKeyHandler = null;

function addNotebookEntry(key, text, isTruth = false) {
  if (metaState.knownTruths.has(key)) return;
  metaState.knownTruths.add(key);
  metaState.notebook.push({ text, truth: isTruth });
  const dot = $('nb-unread-dot');
  if (dot && $('modal-notebook').classList.contains('hidden')) dot.classList.remove('hidden');
  const nbBtn = $('btn-notebook');
  if (nbBtn) {
    nbBtn.classList.add('nb-flash');
    setTimeout(() => nbBtn.classList.remove('nb-flash'), 1200);
  }
  renderNotebook();
}

function renderNotebook() {
  const list = $('notebook-list');
  list.innerHTML = '';
  if (metaState.notebook.length === 0) {
    list.innerHTML = '<li style="color:#5f706c; border-left-color:#2b3633;">아직 적힌 내용이 없다.</li>';
    return;
  }
  metaState.notebook.forEach((entry) => {
    const li = document.createElement('li');
    if (entry.truth) li.classList.add('truth');
    li.textContent = entry.text;
    list.appendChild(li);
  });
}

function hasItem(id) {
  return state.inventory.some((it) => it.id === id);
}

function addItem(id, name, silent = false) {
  if (hasItem(id)) return false;
  if (state.inventory.length >= 5) {
    showSubtitle('주머니가 가득 찼다.', 'warn', 2400);
    return false;
  }
  state.inventory.push({ id, name });
  if (!silent) {
    if (id === 'cab_key' || id === 'ward302_key') window.horrorAudio.playKeyJingle();
    else if (id === 'flashlight') window.horrorAudio.playFlashlightClick();
    else if (id === 'fuse') window.horrorAudio.playGlassClink();
    else window.horrorAudio.playWoodTap();
  }
  renderInventory();
  const newSlot = document.querySelector(`.inv-slot[data-slot="${state.inventory.length - 1}"]`);
  if (newSlot) {
    newSlot.classList.remove('just-added');
    void newSlot.offsetWidth;
    newSlot.classList.add('just-added');
  }
  return true;
}

function removeItem(id) {
  state.inventory = state.inventory.filter((it) => it.id !== id);
  renderInventory();
}

// 아이템별 100% 투명 PNG 누끼 실사 아트워크 (네모난 배경 박스 완전 제거)
function getItemArtSVG(id) {
  if (id === 'flashlight') {
    const cls = state.flashlightOn
      ? (state.uvMode ? 'cutout-png fl-cutout lit-uv' : 'cutout-png fl-cutout lit-normal')
      : 'cutout-png fl-cutout';
    return `<img src="assets/item_flashlight.png" alt="휴대용 UV 손전등" class="${cls}" draggable="false" />`;
  }
  if (id === 'cab_key') {
    return `<img src="assets/item_key_ward302.png" alt="황동 열쇠" class="cutout-png key-brass" draggable="false" />`;
  }
  if (id === 'ward302_key') {
    return `<img src="assets/item_key_ward302.png" alt="302호 열쇠" class="cutout-png key-iron" draggable="false" />`;
  }
  if (id === 'fuse') {
    return `<img src="assets/item_fuse.png" alt="250V 유리관 퓨즈" class="cutout-png fuse-cutout" draggable="false" />`;
  }
  if (id === 'keycard') {
    return `<div class="inv-keycard-thumb"><img src="assets/prop_keycard.jpg" alt="출입 카드키" draggable="false" /></div>`;
  }
  return '';
}

function renderInventory() {
  const slots = document.querySelectorAll('.inv-slot');
  slots.forEach((slot, idx) => {
    const item = state.inventory[idx];
    slot.classList.remove('is-active-light', 'is-active-uv');
    if (item) {
      slot.innerHTML = `
        <div class="inv-slot-art">${getItemArtSVG(item.id)}</div>
        <div class="inv-slot-name">${item.name}</div>
      `;
      slot.classList.remove('empty');
      slot.classList.add('filled');
      if (item.id === 'flashlight' && state.flashlightOn) {
        slot.classList.add(state.uvMode ? 'is-active-uv' : 'is-active-light');
      }
      slot.onclick = () => inspectInventoryItem(item.id);
    } else {
      slot.innerHTML = '';
      slot.classList.add('empty');
      slot.classList.remove('filled');
      slot.onclick = null;
    }
  });
}

function inspectInventoryItem(id, silent = false) {
  if (!state.running || state.eyesClosed) return;
  if (!silent) {
    if (id === 'flashlight') window.horrorAudio.playFlashlightClick();
    else if (id === 'cab_key' || id === 'ward302_key') window.horrorAudio.playKeyJingle();
    else if (id === 'fuse') window.horrorAudio.playGlassClink();
    else window.horrorAudio.playWoodTap();
  }

  if (id === 'flashlight') {
    openInspectModal('휴대용 UV 손전등', `
      <div class="item-inspect-stage">
        <button type="button" class="tactile-prop-btn" id="btn-fl-toggle-body" style="padding:4px;">
          <div class="item-inspect-art" id="fl-inspect-art">${getItemArtSVG('flashlight')}</div>
          <div id="fl-inspect-status" style="font-family:var(--font-serif); font-size:0.8rem; color:#9eb0a8;"></div>
        </button>
      </div>
    `);
    const syncFL = () => {
      const artImg = document.querySelector('#fl-inspect-art img');
      if (artImg) {
        artImg.className = state.flashlightOn
          ? (state.uvMode ? 'cutout-png fl-cutout lit-uv' : 'cutout-png fl-cutout lit-normal')
          : 'cutout-png fl-cutout';
      }
      const st = $('fl-inspect-status');
      if (st) {
        st.textContent = state.flashlightOn
          ? (state.uvMode ? '자외선 점등 중 · 클릭해 전환' : '점등 중 · 클릭해 전환')
          : '꺼짐 · 클릭해 켜기';
      }
    };
    syncFL();
    $('btn-fl-toggle-body').onclick = () => {
      if (!state.flashlightOn) {
        state.flashlightOn = true;
        state.uvMode = false;
      } else if (!state.uvMode) {
        state.uvMode = true;
      } else {
        state.flashlightOn = false;
        state.uvMode = false;
      }
      window.horrorAudio.playFlashlightClick();
      updateLightingAndHUD();
      syncFL();
    };
    return;
  }

  if (id === 'cab_key' || id === 'ward302_key') {
    const isWard = id === 'ward302_key';
    openInspectModal(isWard ? '302호 병실 열쇠' : '황동 열쇠', `
      <div class="item-inspect-stage">
        <div class="item-inspect-art">${getItemArtSVG(id)}</div>
        <div style="font-family:var(--font-serif); font-size:0.8rem; color:#8fa19c;">${isWard ? '302호 격리 병실' : '캐비닛 하단'}</div>
      </div>
    `);
  } else if (id === 'fuse') {
    openInspectModal('250V 유리관 퓨즈', `
      <div class="item-inspect-stage">
        <div class="item-inspect-art">${getItemArtSVG('fuse')}</div>
        <div style="font-family:var(--font-mono); font-size:0.78rem; color:#8fa19c;">250V 15A</div>
      </div>
    `);
  } else if (id === 'keycard') {
    openInspectModal('제4병동 출입 카드키', `
      <div class="photo-calm-wrap">
        <img src="assets/prop_keycard.jpg" alt="한빛 제4병동 출입 카드키" class="inspect-photo" />
      </div>
    `);
  }
}

function getActivePowerCount() {
  return Object.values(state.power).filter(Boolean).length;
}

function goToScene(sceneId, withFade = true, motion = 'step-in') {
  stopMirrorWatch();
  closeAllModals(true);
  clearTimeout(timers.sceneFadeTimer);
  clearTimeout(timers.sceneFadeOutTimer);
  const apply = () => {
    state.scene = sceneId;
    if (WALLS_S1.includes(sceneId)) {
      state.wallIdx = WALLS_S1.indexOf(sceneId);
    }
    document.querySelectorAll('.wall').forEach((w) => w.classList.remove('active'));
    const target = $(`wall-${sceneId}`);
    if (target) target.classList.add('active');
    const stage = $('room-stage');
    if (stage && withFade && state.running) {
      stage.classList.remove('cam-turn-left', 'cam-turn-right', 'cam-step-in');
      void stage.offsetWidth;
      stage.classList.add(`cam-${motion}`);
    }
    updateLightingAndHUD();
  };
  const fade = $('scene-fade-layer');
  if (withFade && fade && state.running) {
    fade.classList.add('fading');
    timers.sceneFadeTimer = setTimeout(() => {
      apply();
      timers.sceneFadeOutTimer = setTimeout(() => fade.classList.remove('fading'), 40);
    }, 105);
  } else {
    if (fade) fade.classList.remove('fading');
    apply();
  }
}

function updateLightingAndHUD() {
  const vp = $('room-viewport');
  const meta = SCENE_META[state.scene] || SCENE_META.north;
  const inSector1 = meta.sector === 1;

  // 구역 1은 당직실 조명, 구역 2는 복도등 연동, 구역 3(지하 통제실)은 콘솔 스탠드 조명
  const lightsOn = inSector1 ? state.power.light : (meta.sector === 3 ? true : state.power.corridor);
  vp.classList.toggle('lights-off', !lightsOn);
  vp.classList.toggle('flashlight-on', state.flashlightOn);
  vp.classList.toggle('uv-active', state.uvMode);
  vp.classList.toggle('sector-1', meta.sector === 1);
  vp.classList.toggle('sector-2', meta.sector === 2);
  vp.classList.toggle('sector-3', meta.sector === 3);

  window.horrorAudio.setHumLevel(state.reelStopped ? false : lightsOn);
  window.horrorAudio.setSectorAmbience(meta.sector);
  window.horrorAudio.setFacingWall(state.wallIdx);
  window.horrorAudio.setCorruptionTinnitus(state.running ? state.corruption : 0);
  window.horrorAudio.setBasementReelLoop(state.running && state.scene === 'basement' && !state.reelStopped);

  $('hud-location').textContent = meta.loc;
  $('hud-direction').textContent = meta.dir;
  $('hud-loop').textContent = `LOOP ${String(metaState.loopCount).padStart(2, '0')}`;
  $('power-count').textContent = `${getActivePowerCount()}`;
  $('power-indicator').classList.toggle('hidden', !inSector1);

  // 구역 1에서만 좌우 4면 회전 화살표 표시
  $('btn-turn-left').classList.toggle('hidden-nav', !inSector1);
  $('btn-turn-right').classList.toggle('hidden-nav', !inSector1);
  $('btn-room-light').classList.toggle('hidden', !inSector1);

  $('light-state').textContent = state.power.light ? 'ON' : 'OFF';
  $('btn-room-light').classList.toggle('active-toggle', state.power.light);

  if (state.hasFlashlight) {
    $('btn-flashlight').classList.remove('hidden');
    $('flash-state').textContent = state.flashlightOn ? 'ON' : 'OFF';
    $('btn-flashlight').classList.toggle('active-toggle', state.flashlightOn);
  } else {
    $('btn-flashlight').classList.add('hidden');
  }

  if (state.hasUVFilter) {
    $('btn-uv-mode').classList.remove('hidden');
    $('btn-rulebook-uv').classList.remove('hidden');
    $('uv-state').textContent = state.uvMode ? 'ON' : 'OFF';
    $('btn-uv-mode').classList.toggle('active-toggle', state.uvMode);
  } else {
    $('btn-uv-mode').classList.add('hidden');
    $('btn-rulebook-uv').classList.add('hidden');
  }

  renderInventory();

  $('bled-light').classList.toggle('on', state.power.light);
  $('bled-cctv').classList.toggle('on', state.power.cctv);
  $('bled-corridor').classList.toggle('on', state.power.corridor);
  $('bled-door').classList.toggle('on', state.power.door);

  const cctvMini = $('cctv-mini-screen');
  const cctvText = $('cctv-mini-text');
  if (state.power.cctv) {
    cctvMini.classList.remove('off');
    cctvText.textContent = 'REC ●';
  } else {
    cctvMini.classList.add('off');
    cctvText.textContent = '';
  }

  const rLed = $('reader-led');
  rLed.classList.remove('powered', 'unlocked');
  if (state.doorUnlocked) rLed.classList.add('unlocked');
  else if (state.power.door) rLed.classList.add('powered');

  $('exit-door-label').textContent = state.doorUnlocked ? '중앙 복도로 나가기' : '철제 출입문';
  const doorSlit = $('door-unlatched-slit');
  if (doorSlit) doorSlit.classList.toggle('open', !!state.doorUnlocked);
  $('ward302-door-label').textContent = state.ward302Unlocked ? '302호 병실로 들어가기' : '302호 격리 병실 (잠김)';
  $('cab-bottom-label').textContent = state.fuseTaken ? '캐비닛 하단 (비어 있음)' : (state.cabinetUnlocked ? '캐비닛 하단 (열림)' : '캐비닛 하단');
  const d3Lbl = document.querySelector('#obj-drawer-3 .obj-label');
  if (d3Lbl) d3Lbl.textContent = state.hasFlashlight ? '3번 서랍 (비어 있음)' : '3번 서랍';
  const f2Lbl = document.querySelector('#obj-frame-2 .obj-label');
  if (f2Lbl) f2Lbl.textContent = state.frame2Flipped ? '의료진 단체 액자 (확인함)' : '의료진 단체 액자';
  const rDrawerLbl = document.querySelector('#obj-reception-drawer .obj-label');
  if (rDrawerLbl) rDrawerLbl.textContent = state.ward302KeyTaken ? '접수처 서랍 (비어 있음)' : '접수처 서랍';
  const clockStatus = $('clock-status');
  if (clockStatus) clockStatus.classList.toggle('stopped', !!state.clockStopped);
  $('b1-ladder-label').textContent = state.reelStopped ? '지상 비상구로 올라가기' : '지상 비상 사다리 (잠김)';
  $('b1-reel-label').textContent = state.reelStopped ? '중앙 릴 테이프 (정지됨)' : (state.reelUnlocked ? '중앙 릴 테이프 (잠금 해제)' : '중앙 릴 테이프 (송출 중)');
  $('reel-led').classList.toggle('stopped', state.reelStopped);
  $('reel-led').classList.toggle('unlocked', state.reelUnlocked && !state.reelStopped);
  const b1Glow = $('b1-console-glow');
  if (b1Glow) b1Glow.classList.toggle('stopped', state.reelStopped);
  const b1SpinL = $('b1-reel-spin-l');
  if (b1SpinL) b1SpinL.classList.toggle('stopped', state.reelStopped);
  const b1SpinR = $('b1-reel-spin-r');
  if (b1SpinR) b1SpinR.classList.toggle('stopped', state.reelStopped);
  $('dawn-light-beam').classList.toggle('open', state.reelStopped);
  const rbPaper = $('rulebook-paper');
  if (rbPaper) rbPaper.classList.toggle('high-corruption', state.corruption >= 65);
  $('loop-pencil-echo').classList.toggle('hidden', metaState.loopCount < 2);
  const loopR1 = $('loop-rule1-note');
  if (loopR1) loopR1.classList.toggle('hidden', metaState.loopCount < 2);
  const uvLoop = $('uv-loop-scrawl');
  if (uvLoop) uvLoop.classList.toggle('hidden', metaState.loopCount < 2);
  const clockObj = $('obj-clock');
  if (clockObj) clockObj.classList.toggle('stopped', !!state.clockStopped);

  if (state.clockStillnessActive && (state.power.light || state.flashlightOn)) {
    state.clockStillnessFailed = true;
  }

  const safeLed = $('safe-mini-led');
  if (safeLed) safeLed.classList.toggle('open', state.safeOpened);
  const safeLbl = $('safe-wall-label');
  if (safeLbl) safeLbl.textContent = state.safeOpened ? '벽면 금고 (열림)' : '벽면 금고';
  const radioLbl = $('radio-wall-label');
  if (radioLbl) radioLbl.textContent = `무전기 · ${state.radioFreq.toFixed(1)} MHz`;
  const deskGlow = $('radio-desk-glow');
  if (deskGlow) deskGlow.classList.toggle('tuned', Math.abs(state.radioFreq - 104.2) <= 0.25);

  const uvPaperBtn = $('btn-rulebook-uv');
  if (uvPaperBtn) {
    uvPaperBtn.textContent = $('rulebook-paper').classList.contains('uv-lit') ? 'UV 끄기' : 'UV 비추기';
  }

  const hhFl = $('handheld-flashlight');
  if (hhFl) hhFl.classList.toggle('tremor', state.corruption >= 45);

  $('corruption-fill').style.width = `${state.corruption}%`;
  $('corruption-pct').textContent = `${state.corruption}%`;

  const vig = $('corruption-vignette');
  vig.classList.toggle('critical', state.corruption >= 75);
  if (state.corruption >= 60) {
    vig.style.boxShadow = `inset 0 0 ${Math.floor(state.corruption * 1.45)}px rgba(130, 10, 20, 0.74)`;
  } else if (state.corruption >= 30) {
    vig.style.boxShadow = `inset 0 0 65px rgba(40, 5, 10, 0.45)`;
  } else {
    vig.style.boxShadow = `inset 0 0 0px rgba(0, 0, 0, 0)`;
  }

  const showCornerEntity = state.running && (state.corruption >= 55 || state.clockStopped);
  $('corner-entity').classList.toggle('visible', showCornerEntity);
}

function switchWall(delta) {
  if (!state.running || state.eyesClosed || isAnyModalOpen()) return;
  if (SCENE_META[state.scene].sector !== 1) return;
  stopMirrorWatch();
  if (state.clockStillnessActive) state.clockStillnessFailed = true;
  state.wallIdx = (state.wallIdx + delta + WALLS_S1.length) % WALLS_S1.length;
  window.horrorAudio.playTurnRustle();
  goToScene(WALLS_S1[state.wallIdx], true, delta < 0 ? 'turn-left' : 'turn-right');
}

function isAnyModalOpen() {
  return (
    !$('modal-rulebook').classList.contains('hidden') ||
    !$('modal-notebook').classList.contains('hidden') ||
    !$('modal-inspect').classList.contains('hidden')
  );
}

function closeAllModals(silent = false) {
  const wasOpen = isAnyModalOpen();
  const dossierPage = $('cursed-dossier-page');
  const wasCursedDossier = !!dossierPage && !$('modal-inspect').classList.contains('hidden');
  const closedBeforeErupt = wasCursedDossier && !dossierPage.classList.contains('corrupting') && !!timers.dossierEruptTimer;
  clearTimeout(timers.dossierEruptTimer);
  timers.dossierEruptTimer = null;
  clearTimeout(timers.microScareTimer);
  clearTimeout(timers.shakeTimer);
  clearTimeout(timers.deathBlackoutTimer);
  clearTimeout(timers.deathRevealTimer);
  const lungeEl = $('entity-lunge');
  if (lungeEl) lungeEl.classList.remove('active', 'micro-scare', 'subliminal');
  const gcEl = $('game-container');
  if (gcEl) gcEl.classList.remove('scare-shake', 'scare-shake-fatal');
  $('modal-rulebook').classList.add('hidden');
  $('modal-notebook').classList.add('hidden');
  $('modal-inspect').classList.add('hidden');
  clearInterval(timers.cctvSeqInterval);
  activeModalKeyHandler = null;
  window.horrorAudio.stopRadioNoise();
  stopMirrorWatch();
  if (wasOpen && !silent && state.running) {
    if (wasCursedDossier) {
      window.horrorAudio.playFolderSlam();
      if (closedBeforeErupt) showSubtitle('서둘러 파일철을 덮었다.', 'good', 2200);
    } else {
      window.horrorAudio.playPutDown();
    }
  }
}

function openInspectModal(title, htmlContent) {
  clearInterval(timers.cctvSeqInterval);
  activeModalKeyHandler = null;
  window.horrorAudio.stopRadioNoise();
  $('inspect-title').textContent = title;
  $('inspect-body').innerHTML = htmlContent;
  $('modal-inspect').classList.remove('hidden');
}

function addCorruption(amount, monologue = '', deathEntity = 'corruption', silentSting = false) {
  if (!state.running) return;
  state.corruption = Math.min(100, state.corruption + amount);
  if (state.corruption < 100 && !silentSting) window.horrorAudio.playHorrorSting(false, deathEntity);
  updateLightingAndHUD();

  if (state.corruption >= 100) {
    if (deathEntity === 'mirror') {
      triggerDeath('거울 속의 내가 먼저 눈을 깜빡였다.', '유리 너머의 그림자가 천천히 고개를 기울였다.', 'mirror');
    } else {
      triggerDeath('어둠이 눈을 떴다.', '벽면의 그림자들이 일제히 고개를 돌렸다.', 'corruption');
    }
  } else if (monologue) {
    showSubtitle(monologue, 'warn', 4200);
  }
}

function shakeCamera(fatal = false) {
  const gc = $('game-container');
  if (!gc) return;
  gc.classList.remove('scare-shake', 'scare-shake-fatal');
  void gc.offsetWidth;
  gc.classList.add(fatal ? 'scare-shake-fatal' : 'scare-shake');
  clearTimeout(timers.shakeTimer);
  timers.shakeTimer = setTimeout(() => {
    gc.classList.remove('scare-shake', 'scare-shake-fatal');
  }, fatal ? 780 : 360);
}

// 인게임 풀스크린 마이크로 점프스퀘어 & 고침식 서브리미널(0.11초) 원령 플래시
function triggerMicroScare(entityType = 'patrol', durationMs = 300, isSubliminal = false) {
  if (!state.running) return;
  const lunge = $('entity-lunge');
  const lungeImg = $('lunge-photo');
  const glitch = $('glitch-burst-layer');
  if (!lunge) return;

  clearTimeout(timers.microScareTimer);
  lunge.classList.remove('active', 'micro-scare', 'subliminal');
  lunge.dataset.entity = entityType;
  if (lungeImg) lungeImg.src = ENTITY_ASSETS[entityType] || ENTITY_ASSETS.patrol;
  void lunge.offsetWidth;
  lunge.classList.add('active', isSubliminal ? 'subliminal' : 'micro-scare');

  if (!isSubliminal) {
    shakeCamera(false);
    if (glitch) {
      glitch.classList.remove('active');
      void glitch.offsetWidth;
      glitch.classList.add('active');
    }
  }

  timers.microScareTimer = setTimeout(() => {
    lunge.classList.remove('active', 'micro-scare', 'subliminal');
    if (glitch && state.running) glitch.classList.remove('active');
  }, durationMs);
}

function triggerDeath(title, reason, entityType = 'patrol') {
  if (!state.running) return;
  state.running = false;
  clearAllTimers();
  setEyesClosed(false);
  closeAllModals(true);
  window.horrorAudio.playHorrorSting(true, entityType);
  shakeCamera(true);

  const lunge = $('entity-lunge');
  const lungeImg = $('lunge-photo');
  const glitch = $('glitch-burst-layer');
  const fade = $('scene-fade-layer');
  lunge.classList.remove('active', 'micro-scare', 'subliminal');
  if (lunge) lunge.dataset.entity = entityType;
  if (lungeImg) lungeImg.src = ENTITY_ASSETS[entityType] || ENTITY_ASSETS.patrol;
  void lunge.offsetWidth;
  lunge.classList.add('active');
  if (glitch) {
    glitch.classList.remove('active');
    void glitch.offsetWidth;
    glitch.classList.add('active');
  }
  // 760ms 격렬한 얼굴 밀착 돌진 → 140ms 완전 암전(블랙아웃) → 900ms SIGNAL LOST 사망 화면
  timers.deathBlackoutTimer = setTimeout(() => {
    lunge.classList.remove('active', 'micro-scare', 'subliminal');
    if (glitch) glitch.classList.remove('active');
    if (fade) fade.classList.add('fading');
  }, 760);

  timers.deathRevealTimer = setTimeout(() => {
    if (fade) fade.classList.remove('fading');
    const ds = $('death-screen');
    if (ds) ds.dataset.entity = entityType;
    const bgPhoto = $('death-bg-photo');
    if (bgPhoto) bgPhoto.src = ENTITY_ASSETS[entityType] || ENTITY_ASSETS.patrol;
    const recCorner = $('death-rec-corner');
    if (recCorner) {
      const mm = String(Math.floor(state.elapsedSec / 60)).padStart(2, '0');
      const ss = String(state.elapsedSec % 60).padStart(2, '0');
      recCorner.textContent = `00:${mm}:${ss} · SIGNAL LOST`;
    }
    $('death-title').textContent = title;
    $('death-reason').textContent = reason;
    if (ds) ds.classList.add('active');
  }, 900);
}

// 멀티 엔딩 3종 분기: A(루프) · B(진엔딩: 근무 종료) · C(배드: 개정 8판)
function triggerEnding(type) {
  if (!state.running) return;
  state.running = false;
  clearAllTimers();
  setEyesClosed(false);
  closeAllModals(true);

  const mins = String(Math.floor(state.elapsedSec / 60)).padStart(2, '0');
  const secs = String(state.elapsedSec % 60).padStart(2, '0');
  const truthCount = ['under_desk', 'rule8_uv', 'kim_death_cert', 'kim_tape'].filter((k) => metaState.knownTruths.has(k)).length;

  const ws = $('win-screen');
  ws.classList.remove('ending-true', 'ending-bad');
  const stamp = $('win-stamp-badge');
  if (stamp) {
    stamp.classList.remove('stamp-loop', 'stamp-true', 'stamp-bad');
    stamp.classList.add('hidden');
  }

  if (type === 'loop_elevator') {
    saveEnding('A');
    window.horrorAudio.playHorrorSting(false);
    $('win-tag').textContent = 'ENDING A · 제1조로 돌아가십시오';
    $('win-title').textContent = '승강기 문이 열렸다.';
    if (stamp) {
      stamp.textContent = '제1조 회귀 · 기록 초기화';
      stamp.classList.remove('hidden');
      stamp.classList.add('stamp-loop');
    }
    $('win-desc').innerHTML =
      '1층에 도착한 철문이 스르륵 열렸다.<br>' +
      '하지만 눈앞에 펼쳐진 것은 새벽빛이 아니었다.<br>' +
      '익숙한 당직실 책상, 그리고 방금 인쇄된 듯 따끈한 <strong>근무 수칙서</strong> 한 장이 놓여 있었다.';
  } else if (type === 'bad_revision8') {
    saveEnding('C');
    ws.classList.add('ending-bad');
    window.horrorAudio.playUncannyDread();
    $('win-tag').textContent = 'ENDING C · 개정 8판';
    $('win-title').textContent = '새로운 당직자가 배정되었습니다.';
    if (stamp) {
      stamp.textContent = '개정 8판 · 신규 당직자 등록 완료';
      stamp.classList.remove('hidden');
      stamp.classList.add('stamp-bad');
    }
    $('win-desc').innerHTML =
      '안내 방송의 부드러운 목소리가 나지막이 웃으며 뚝 끊겼다.<br>' +
      '정신을 차렸을 때, 당신은 당직실 의자에 앉아 볼펜을 쥐고 있었다.<br>' +
      '누런 종이 맨 위에는 당신의 필체로 <strong>「야간 당직 근무 수칙 (개정 8판)」</strong>이 또박또박 적혀 있었다.';
  } else {
    saveEnding('B');
    ws.classList.add('ending-true');
    window.horrorAudio.playUnlock();
    window.horrorAudio.playDawnWind();
    $('win-tag').textContent = 'TRUE ENDING B · 근무 종료';
    $('win-title').textContent = '차가운 새벽 공기가 밀려왔다.';
    if (stamp) {
      stamp.textContent = '제4병동 당직 종료 · 생존 확인';
      stamp.classList.remove('hidden');
      stamp.classList.add('stamp-true');
    }
    $('win-desc').innerHTML =
      '무한히 되감기던 릴 테이프가 멈추자, 제4병동의 모든 소음이 거짓말처럼 잦아들었다.<br>' +
      '철제 사다리를 올라 녹슨 해치를 밀어 올리자, 희미한 푸른 새벽빛이 눈앞으로 쏟아졌다.<br>' +
      '손에 쥔 <strong>김 대리의 사망 진단서와 근무 수칙서</strong>를 내려다보며, 당신은 비로소 병동을 빠져나왔다.';
  }

  const contBtn = $('btn-continue-loop');
  if (contBtn) contBtn.classList.toggle('hidden', type === 'true_dawn');

  const rem = 3 - metaState.endings.size;
  $('win-stats').innerHTML = `
    <div>소요 시간 · ${mins}분 ${secs}초 (${metaState.loopCount}회차)</div>
    <div>최종 침식도 · ${state.corruption}%</div>
    <div>수집한 결말 · ${metaState.endings.size} / 3</div>
    <div>발견한 진실 · ${truthCount} / 4</div>
    ${rem > 0 ? `<div class="win-remaining-hint">미수집 결말 ${rem}종 남음 · 타이틀 배지에서 단서 확인 가능</div>` : ''}
  `;
  ws.classList.add('active');
}

// =========================================================================
// 눈 감기 & 숨 참기 (Space)
// =========================================================================
function setEyesClosed(closed) {
  if (!state.running && closed) return;
  if (state.eyesClosed === closed) return;
  state.eyesClosed = closed;
  $('eyes-closed-overlay').classList.toggle('active', closed);
  window.horrorAudio.setEyesMuffle(closed);

  if (closed) {
    if (isAnyModalOpen()) closeAllModals(true);
    stopMirrorWatch();
    window.horrorAudio.playHeartbeat();
    timers.heartbeatInterval = setInterval(() => {
      if (state.eyesClosed) window.horrorAudio.playHeartbeat();
    }, 1050);
  } else {
    clearInterval(timers.heartbeatInterval);
    if (state.running && state.emergencyWindowActive) {
      state.emergencyActive = false;
      state.emergencyWindowActive = false;
      state.rule9Active = false;
      $('red-strobe-layer').classList.remove('strobing');
      $('obj-emergency-light').classList.remove('alert');
      $('patrol-window-entity').classList.remove('active');
      $('eyes-audio-hint').textContent = '…';
      const patrolEntity = SCENE_META[state.scene]?.sector === 1 ? 'patrol' : 'wraith';
      triggerDeath('너무 일찍 눈을 떴다.', '발소리가 채 멀어지기 전이었다.', patrolEntity);
    }
  }
}

// =========================================================================
// 거울 3초 응시 인월드 연출 (당직실 거울 + 302호 대형 거울 공용)
// =========================================================================
function startMirrorWatch(layerId = 'mirror-inworld') {
  if (!state.running || state.inspectingMirror || state.eyesClosed || isAnyModalOpen()) return;
  stopMirrorWatch();
  state.inspectingMirror = true;
  const layer = $(layerId);
  if (!layer) return;
  if (layerId === 'w302-mirror-layer') {
    const m302 = $('obj-w302-mirror');
    if (m302) m302.classList.add('clue-lit');
  }

  timers.mirrorTimers.push(setTimeout(() => {
    if (state.inspectingMirror && state.running) {
      layer.classList.add('stage-1');
      window.horrorAudio.playMirrorChill();
    }
  }, 450));

  timers.mirrorTimers.push(setTimeout(() => {
    if (state.inspectingMirror && state.running) {
      layer.classList.add('stage-2');
      showSubtitle('…거울 속 그림자가 나보다 반 박자 늦게 움직였다.', 'warn', 2200);
    }
  }, 1600));

  timers.mirrorTimers.push(setTimeout(() => {
    if (state.inspectingMirror && state.running) {
      layer.classList.add('stage-3');
      window.horrorAudio.playWhisperBreath();
    }
  }, 2600));

  timers.mirrorTimers.push(setTimeout(() => {
    if (state.inspectingMirror && state.running) {
      stopMirrorWatch();
      triggerMicroScare('mirror', 320);
      window.horrorAudio.playMicroScareSting(true);
      addCorruption(25, '거울 속의 내가 먼저 눈을 깜빡였다.', 'mirror', true);
    }
  }, 3400));
}

function stopMirrorWatch() {
  state.inspectingMirror = false;
  timers.mirrorTimers.forEach((t) => clearTimeout(t));
  timers.mirrorTimers = [];
  ['mirror-inworld', 'w302-mirror-layer'].forEach((id) => {
    const el = $(id);
    if (el) el.classList.remove('stage-1', 'stage-2', 'stage-3');
  });
  const m302 = $('obj-w302-mirror');
  if (m302) m302.classList.remove('clue-lit');
}

// =========================================================================
// 실시간 이상 현상 엔진 (여유로운 서스펜스 페이싱 & 넉넉한 딜레이)
// =========================================================================
function addAnomalyTimer(id) {
  timers.activeAnomalyTimers.push(id);
}

function clearAllTimers() {
  clearInterval(timers.clockInterval);
  clearTimeout(timers.anomalyScheduler);
  clearInterval(timers.heartbeatInterval);
  clearInterval(timers.cctvSeqInterval);
  clearTimeout(timers.subtitleTimer);
  clearTimeout(timers.sceneFadeTimer);
  clearTimeout(timers.sceneFadeOutTimer);
  clearTimeout(timers.wakeTimer);
  clearTimeout(timers.dossierEruptTimer);
  timers.dossierEruptTimer = null;
  clearTimeout(timers.microScareTimer);
  clearTimeout(timers.shakeTimer);
  clearTimeout(timers.deathBlackoutTimer);
  clearTimeout(timers.deathRevealTimer);
  const lungeEl = $('entity-lunge');
  if (lungeEl) lungeEl.classList.remove('active', 'micro-scare', 'subliminal');
  const gcEl = $('game-container');
  if (gcEl) gcEl.classList.remove('scare-shake', 'scare-shake-fatal');
  const sub = $('subtitle-box');
  if (sub) sub.innerHTML = '';
  const fade = $('scene-fade-layer');
  if (fade) fade.classList.remove('fading');
  const dark = $('darkness-layer');
  if (dark) dark.classList.remove('stillness-hold');
  const eyesOv = $('eyes-closed-overlay');
  if (eyesOv) eyesOv.classList.remove('patrol-near');
  window.horrorAudio.stopRadioNoise();
  window.horrorAudio.stopVoice();
  window.horrorAudio.stopDeathAmbience();
  window.horrorAudio.setBasementReelLoop(false);
  window.horrorAudio.setCorruptionTinnitus(0);
  window.horrorAudio.setStillnessPressure(false);
  window.horrorAudio.setEyesMuffle(false);
  stopMirrorWatch();
  timers.activeAnomalyTimers.forEach((t) => {
    clearTimeout(t);
    clearInterval(t);
  });
  timers.activeAnomalyTimers = [];
}

function scheduleNextAnomaly(isFirst = false) {
  if (!state.running) return;
  let minMs, maxMs;
  if (isFirst) {
    // 첫 이상 현상은 충분히 탐색할 수 있도록 32~40초 여유 부여
    minMs = 32000;
    maxMs = 40000;
  } else if (state.corruption >= 50) {
    minMs = 32000;
    maxMs = 45000;
  } else {
    minMs = 42000;
    maxMs = 58000;
  }
  const delay = minMs + Math.random() * (maxMs - minMs);

  timers.anomalyScheduler = setTimeout(() => {
    if (!state.running) return;
    triggerRandomAnomaly();
  }, delay);
}

function triggerRandomAnomaly() {
  if (state.reelStopped) return; // 릴 테이프 정지 후엔 모든 변칙 종료!
  const sector = SCENE_META[state.scene].sector;

  if (sector === 3) {
    triggerRedEmergencyAnomaly(false);
    return;
  }

  // 구역 2(복도/302호)에서는 순찰자 비상등 또는 복도 공중전화 발동
  if (sector === 2) {
    if (Math.random() < 0.6) triggerRedEmergencyAnomaly(false);
    else triggerPayphoneAnomaly();
    return;
  }

  if (state.anomaliesSurvived >= 2 && !state.rule9Triggered && Math.random() < 0.35) {
    state.rule9Triggered = true;
    triggerRule9Conflict();
    return;
  }

  const pool = ['clock_stop', 'red_emergency', 'intercom_2', 'intercom_3', 'door_knock'];
  const pick = pool[Math.floor(Math.random() * pool.length)];

  if (pick === 'clock_stop') triggerClockStopAnomaly();
  else if (pick === 'red_emergency') triggerRedEmergencyAnomaly(false);
  else if (pick === 'intercom_2') triggerIntercomAnomaly(2);
  else if (pick === 'intercom_3') triggerIntercomAnomaly(3);
  else triggerDoorKnockAnomaly();
}

// 벽시계 초침 정지 (반응 여유 14초 → 정지 유지 6초)
function triggerClockStopAnomaly() {
  state.clockStopped = true;
  state.clockStillnessActive = false;
  state.clockStillnessFailed = false;
  window.horrorAudio.playDistantCreak();
  window.horrorAudio.setStillnessPressure(true);
  updateLightingAndHUD();
  showSubtitle('……초침 소리가 멈췄다.', 'warn', 5200);

  const checkLightT = setTimeout(() => {
    if (!state.running) return;
    if (SCENE_META[state.scene]?.sector !== 1) {
      state.clockStopped = false;
      window.horrorAudio.setStillnessPressure(false);
      updateLightingAndHUD();
      scheduleNextAnomaly();
      return;
    }
    if (state.power.light || state.flashlightOn) {
      state.clockStopped = false;
      window.horrorAudio.setStillnessPressure(false);
      updateLightingAndHUD();
      addCorruption(35, '어둠 구석의 무언가가 불빛 쪽으로 고개를 돌렸다.');
      scheduleNextAnomaly();
      return;
    }

    state.clockStillnessActive = true;
    $('darkness-layer')?.classList.add('stillness-hold');
    window.horrorAudio.playDistantCreak();
    showSubtitle('…움직이지 마…', 'warn', 5800);

    const checkStillT = setTimeout(() => {
      if (!state.running) return;
      const stillDark = !state.power.light && !state.flashlightOn;
      state.clockStillnessActive = false;
      state.clockStopped = false;
      $('darkness-layer')?.classList.remove('stillness-hold');
      window.horrorAudio.setStillnessPressure(false);
      updateLightingAndHUD();

      if (!stillDark || state.clockStillnessFailed) {
        addCorruption(30, '정적이 끝나기 전에 움직이고 말았다.');
      } else {
        state.anomaliesSurvived++;
        window.horrorAudio.playTick(true);
        showSubtitle('…초침이 다시 움직인다.', 'good', 2600);
      }
      scheduleNextAnomaly();
    }, 6000);
    addAnomalyTimer(checkStillT);
  }, 14000);
  addAnomalyTimer(checkLightT);
}

// 붉은 비상등 + 순찰자 발소리 (반응 여유 5.5초 → 유지 5.5초)
function triggerRedEmergencyAnomaly(isConflict = false) {
  state.emergencyActive = true;
  $('red-strobe-layer').classList.add('strobing');
  $('obj-emergency-light').classList.add('alert');
  $('patrol-window-entity').classList.add('active');
  $('eyes-audio-hint').textContent = '발소리가 가까워지고 있다…';

  let stepCount = 0;
  // 좌측(-0.9) → 문 앞 정지(0) → 우측(+0.9) 3D 입체 스테레오 발소리
  const patrolProfile = [
    { vol: 0.09, pan: -0.9 },
    { vol: 0.14, pan: -0.6 },
    { vol: 0.19, pan: -0.25 },
    { vol: 0.23, pan: 0.0 },
    { vol: 0.0,  pan: 0.0 },   // 문 앞에서 잠시 멈춤
    { vol: 0.0,  pan: 0.0 },   // 숨소리만 감도는 정적
    { vol: 0.21, pan: 0.15 },
    { vol: 0.16, pan: 0.48 },
    { vol: 0.11, pan: 0.78 },
    { vol: 0.07, pan: 0.95 }
  ];
  const pulseInt = setInterval(() => {
    if (!state.running || !state.emergencyActive) {
      clearInterval(pulseInt);
      return;
    }
    const p = patrolProfile[Math.min(stepCount, patrolProfile.length - 1)];
    stepCount++;
    window.horrorAudio.playEmergencyPulse();
    if (p.vol > 0) {
      window.horrorAudio.playFootstep(p.vol, p.pan);
      if (stepCount === 8 && state.eyesClosed) {
        $('eyes-audio-hint').textContent = '발소리가 멀어지고 있다…';
      }
    } else if (stepCount === 5) {
      window.horrorAudio.playWhisperBreath();
    }
  }, 1100);
  addAnomalyTimer(pulseInt);

  const check1 = setTimeout(() => {
    if (!state.running) return;
    if (!state.eyesClosed) {
      clearInterval(pulseInt);
      state.emergencyActive = false;
      state.emergencyWindowActive = false;
      state.rule9Active = false;
      $('red-strobe-layer').classList.remove('strobing');
      $('obj-emergency-light').classList.remove('alert');
      $('patrol-window-entity').classList.remove('active');
      const patrolEntity = SCENE_META[state.scene]?.sector === 1 ? 'patrol' : 'wraith';
      triggerDeath(
        '눈이 마주쳤다.',
        '붉은 빛 속에서 멈춰 선 그림자가 당신을 내려다보았다.',
        patrolEntity
      );
      return;
    }

    state.emergencyWindowActive = true;
    $('eyes-closed-overlay')?.classList.add('patrol-near');
    $('eyes-audio-hint').textContent = '발소리가 바로 앞에서 멈췄다… 숨을 참아…';

    const check2 = setTimeout(() => {
      clearInterval(pulseInt);
      if (!state.running) return;
      const survived = state.eyesClosed;
      state.emergencyActive = false;
      state.emergencyWindowActive = false;
      state.rule9Active = false;
      $('red-strobe-layer').classList.remove('strobing');
      $('obj-emergency-light').classList.remove('alert');
      $('patrol-window-entity').classList.remove('active');
      $('eyes-closed-overlay')?.classList.remove('patrol-near');
      $('eyes-audio-hint').textContent = '…';

      if (!survived) {
        const patrolEntity = SCENE_META[state.scene]?.sector === 1 ? 'patrol' : 'wraith';
        triggerDeath('너무 일찍 눈을 떴다.', '발소리가 채 멀어지기 전이었다.', patrolEntity);
      } else {
        state.anomaliesSurvived++;
        if (isConflict) {
          addNotebookEntry('rule9_ok', '비상등과 인터폰이 겹쳤을 때 눈을 감았다.', true);
        }
        scheduleNextAnomaly();
      }
    }, 5500);
    addAnomalyTimer(check2);
  }, 5500);
  addAnomalyTimer(check1);
}

// 인터폰 (정확한 벨 횟수 카운트 + 반응 여유 8.5초)
function triggerIntercomAnomaly(ringTarget) {
  state.intercomState = ringTarget === 2 ? 'ringing_2' : 'ringing_3plus';
  state.intercomRings = 0;
  $('obj-intercom').classList.add('ringing');

  const ringInt = setInterval(() => {
    if (!state.running || state.intercomState === 'idle') {
      clearInterval(ringInt);
      return;
    }
    state.intercomRings++;
    if (SCENE_META[state.scene]?.sector === 1) window.horrorAudio.playPhoneRing();
    if (state.intercomRings >= ringTarget) {
      clearInterval(ringInt);
      if (ringTarget === 2) {
        state.intercomState = 'waiting_answer';
        const missT = setTimeout(() => {
          if (!state.running) return;
          if (state.intercomState === 'waiting_answer') {
            state.intercomState = 'idle';
            state.intercomRings = 0;
            $('obj-intercom').classList.remove('ringing');
            if (SCENE_META[state.scene]?.sector === 1) {
              addCorruption(25, '수화기 쪽에서 기분 나쁜 잡음이 길게 새어 나왔다.');
            }
            scheduleNextAnomaly();
          }
        }, 8500);
        addAnomalyTimer(missT);
      } else {
        const endT = setTimeout(() => {
          if (!state.running) return;
          if (state.intercomState === 'ringing_3plus') {
            state.intercomState = 'idle';
            state.intercomRings = 0;
            $('obj-intercom').classList.remove('ringing');
            state.anomaliesSurvived++;
            scheduleNextAnomaly();
          }
        }, 4500);
        addAnomalyTimer(endT);
      }
    }
  }, 1300);
  addAnomalyTimer(ringInt);
}

// 철문 노크 (10초간 서서히 맴돎 + 철문 너머 실제 한국어 음성)
function triggerDoorKnockAnomaly() {
  state.knockActive = true;
  $('knock-window-entity').classList.add('active');
  $('obj-exit-door').classList.add('knocking');
  showSubtitle('"저기요… 야간 교대원입니다. 문 좀 열어주시겠어요?"', 'normal', 5800);

  addAnomalyTimer(setTimeout(() => {
    if (state.running && state.knockActive && SCENE_META[state.scene]?.sector === 1) {
      window.horrorAudio.playKnockVoice();
    }
  }, 420));

  [0, 750, 1500, 5200, 5950].forEach((d) => {
    addAnomalyTimer(setTimeout(() => {
      if (state.running && state.knockActive && SCENE_META[state.scene]?.sector === 1) {
        window.horrorAudio.playKnock();
      }
    }, d));
  });

  const endT = setTimeout(() => {
    if (!state.running) return;
    if (state.knockActive) {
      state.knockActive = false;
      $('knock-window-entity').classList.remove('active');
      $('obj-exit-door').classList.remove('knocking');
      state.anomaliesSurvived++;
      scheduleNextAnomaly();
    }
  }, 10000);
  addAnomalyTimer(endT);
}

// 구역 2 복도 공중전화 (교환원의 유인)
function triggerPayphoneAnomaly() {
  state.payphoneRinging = true;
  $('obj-payphone').classList.add('ringing');
  [0, 1400, 2800].forEach((d) => {
    addAnomalyTimer(setTimeout(() => {
      if (state.running && state.payphoneRinging && SCENE_META[state.scene]?.sector === 2) {
        window.horrorAudio.playPhoneRing(true);
      }
    }, d));
  });
  const endT = setTimeout(() => {
    if (!state.running || !state.payphoneRinging) return;
    state.payphoneRinging = false;
    $('obj-payphone').classList.remove('ringing');
    scheduleNextAnomaly();
  }, 9500);
  addAnomalyTimer(endT);
}

function triggerRule9Conflict() {
  state.rule9Active = true;
  $('obj-intercom').classList.add('ringing');
  [300, 1600].forEach((d) => {
    addAnomalyTimer(setTimeout(() => {
      if (state.running && SCENE_META[state.scene]?.sector === 1) window.horrorAudio.playPhoneRing();
    }, d));
  });
  addAnomalyTimer(setTimeout(() => {
    state.rule9Active = false;
    $('obj-intercom').classList.remove('ringing');
  }, 6500));

  triggerRedEmergencyAnomaly(true);
}

// =========================================================================
// 구역 1 & 구역 2 오브젝트 인터랙션 바인딩
// =========================================================================
function bindRoomInteractions() {
  // ---------- 구역 1: 북쪽 ----------
  $('obj-exit-door').addEventListener('click', () => {
    if (state.knockActive) {
      triggerDeath('교대원은 없었다.', '문을 여는 순간, 어둠 속의 얼굴이 문틈으로 밀고 들어왔다.', 'knock');
      return;
    }
    if (state.doorUnlocked) {
      window.horrorAudio.playMetalDoor();
      goToScene('corridor', true);
      showSubtitle('서늘한 소독약 냄새가 복도 끝에서 밀려온다.', 'normal', 3600);
      return;
    }
    window.horrorAudio.playLockedRattle();
    showSubtitle('잠겨 있다.', 'normal', 2000);
  });

  $('obj-card-reader').addEventListener('click', () => {
    if (state.doorUnlocked) {
      window.horrorAudio.playMetalTap();
      showSubtitle('잠금이 풀려 있다.', 'good', 2000);
      return;
    }
    if (!state.power.door) {
      window.horrorAudio.playMetalTap();
      showSubtitle('전원이 들어와 있지 않다.', 'warn', 2400);
      return;
    }
    if (!hasItem('keycard')) {
      window.horrorAudio.playKeypadBeep(true);
      showSubtitle('카드키가 없다.', 'normal', 2200);
      return;
    }
    state.doorUnlocked = true;
    removeItem('keycard');
    window.horrorAudio.playCardSwipeUnlock();
    updateLightingAndHUD();
    const rLed = $('reader-led');
    if (rLed) {
      rLed.classList.add('flash-ok');
      setTimeout(() => rLed.classList.remove('flash-ok'), 700);
    }
    showSubtitle('철컥— 잠금이 풀렸다.', 'good', 3200);
  });

  $('obj-clock').addEventListener('click', () => {
    if (state.clockStopped) window.horrorAudio.playMetalTap();
    else window.horrorAudio.playTick(true);
    showSubtitle(state.clockStopped ? '초침이 멈춰 있다.' : '째깍, 째깍…', state.clockStopped ? 'warn' : 'normal', 2000);
  });

  $('obj-emergency-light').addEventListener('click', () => {
    window.horrorAudio.playMetalTap();
    showSubtitle(state.emergencyActive ? '붉게 점멸하고 있다.' : '꺼져 있다.', state.emergencyActive ? 'warn' : 'normal', 2000);
  });

  // ---------- 구역 1: 동쪽 ----------
  $('obj-rulebook-wall').addEventListener('click', () => openRulebook());

  $('obj-intercom').addEventListener('click', () => {
    if (state.rule9Active) {
      window.horrorAudio.playHandsetPickup();
      window.horrorAudio.playWhisperBreath();
      showSubtitle('지금은 수화기를 들 때가 아니다…', 'warn', 2400);
      return;
    }
    if (state.intercomState === 'waiting_answer' || (state.intercomState === 'ringing_2' && state.intercomRings >= 2)) {
      state.intercomState = 'idle';
      state.intercomRings = 0;
      $('obj-intercom').classList.remove('ringing');
      window.horrorAudio.playHandsetPickup();
      setTimeout(() => { if (state.running) window.horrorAudio.playIntercomVoice(false); }, 180);
      state.anomaliesSurvived++;
      showSubtitle('"…CCTV… 2번… 30초 전을 봐…"', 'normal', 4600);
      addNotebookEntry('intercom_hint', '내선 속삭임: CCTV 2번, 30초 전.', false);
      scheduleNextAnomaly();
    } else if (state.intercomState === 'ringing_3plus' && state.intercomRings >= 3) {
      state.intercomState = 'idle';
      state.intercomRings = 0;
      $('obj-intercom').classList.remove('ringing');
      window.horrorAudio.playHandsetPickup();
      setTimeout(() => { if (state.running) window.horrorAudio.playIntercomVoice(true); }, 140);
      addCorruption(35, '수화기 너머에서 축축한 숨소리만 길게 들려왔다.');
      scheduleNextAnomaly();
    } else if (state.intercomState !== 'idle') {
      showSubtitle('아직 벨이 다 울리지 않았다…', 'normal', 1600);
    } else {
      window.horrorAudio.playHandsetPickup();
    }
  });

  $('obj-radio').addEventListener('click', () => {
    window.horrorAudio.playRadioSquelch(false);
    openRadioModal();
  });

  $('obj-drawer-1').addEventListener('click', () => {
    window.horrorAudio.playDrawerSlide();
    setTimeout(() => window.horrorAudio.playPaper(), 140);
    openInspectModal('1번 서랍', `
      <div class="drawer-memo-stage">
        <div class="drawer-memo-text">
          <div class="memo-header"><span>제4병동 당직 메모</span><span>인수인계</span></div>
          예비 퓨즈 — 남쪽 캐비닛 하단.<br>
          열쇠는 혹시 몰라 <strong>단체 액자 뒤편</strong>에 테이프로 붙여 둠.<br><br>
          무전기 주파수는 <strong>104.2 MHz</strong>.<br>
          김 대리가 거기서 응답한다.
        </div>
      </div>
    `);
    addNotebookEntry('drawer1_note', '메모: 단체 액자 뒤 열쇠 / 무전기 104.2MHz', false);
  });

  $('obj-drawer-2').addEventListener('click', () => {
    window.horrorAudio.playDrawerSlide();
    if (!state.drawer2Seen) {
      state.drawer2Seen = true;
      if (metaState.loopCount >= 2) window.horrorAudio.playWhisperBreath();
      openInspectModal('2번 서랍', `
        <div class="photo-calm-wrap">
          <img src="assets/prop_photo_scratched.jpg" alt="" class="inspect-photo" />
        </div>
      `);
    } else {
      window.horrorAudio.playMicroScareSting(true);
      triggerMicroScare('knock', 300);
      openInspectModal('2번 서랍', `
        <div class="cursed-photo-wrap">
          <img src="assets/prop_photo_scratched.jpg" alt="" class="cursed-photo-base" />
          <div class="photo-void-face"></div>
          <div class="photo-scratch-flash"></div>
          <div class="photo-whisper-cap">…찾았다.</div>
        </div>
      `);
      addCorruption(25, '', 'corruption', true);
    }
  });

  $('obj-drawer-3').addEventListener('click', () => {
    window.horrorAudio.playDrawerSlide();
    if (!state.hasFlashlight) {
      openInspectModal('3번 서랍', `
        <div class="drawer-interior">
          <button class="tactile-prop-btn" id="btn-pick-uv">
            <div style="width:220px; height:94px; display:flex; align-items:center; justify-content:center;">${getItemArtSVG('flashlight')}</div>
            <span style="font-family:var(--font-serif); font-size:0.82rem; color:#d8d4e8;">손전등 집기</span>
          </button>
        </div>
      `);
      $('btn-pick-uv').onclick = () => {
        state.hasFlashlight = true;
        state.hasUVFilter = true;
        addItem('flashlight', '손전등');
        updateLightingAndHUD();
        closeAllModals(true);
        showSubtitle('손전등을 챙겼다.', 'good', 2400);
      };
    } else {
      openInspectModal('3번 서랍', `<div class="drawer-interior" style="color:#4b5552; font-size:0.84rem;">비어 있다.</div>`);
    }
  });

  $('obj-under-desk').addEventListener('click', () => {
    window.horrorAudio.playDeskCrouch();
    addNotebookEntry('under_desk', '책상 밑 낙서: 6번은 가짜다. 교대원은 없다.', true);
    openInspectModal('책상 밑바닥', `
      <div class="wood-scratch-board">
        <div class="wood-scratch-text">
          6번은 놈들이 고쳐 쓴 거다.<br>
          교대원은 없다.<br>
          절대 열지 마.
        </div>
      </div>
    `);
  });

  // ---------- 구역 1: 남쪽 ----------
  $('obj-frame-1').addEventListener('click', () => {
    window.horrorAudio.playFrameFlip();
    openInspectModal('준공 기념 액자 뒤편', `<div class="frame-back-board empty-frame" style="color:#786a5a; font-size:0.84rem;">먼지만 쌓여 있다.</div>`);
  });

  $('obj-frame-2').addEventListener('click', () => {
    window.horrorAudio.playFrameFlip();
    if (!state.frame2Flipped) {
      openInspectModal('단체 사진 액자 뒤편', `
        <div class="frame-back-board">
          <div class="masking-tape-strip">
            <button class="tactile-prop-btn" id="btn-pick-key">
              <div style="width:200px; height:86px; display:flex; align-items:center; justify-content:center;">${getItemArtSVG('cab_key')}</div>
              <span style="font-size:0.76rem; color:#e5d5b0;">떼어내기</span>
            </button>
          </div>
        </div>
      `);
      $('btn-pick-key').onclick = () => {
        state.frame2Flipped = true;
        window.horrorAudio.playTapePeel();
        addItem('cab_key', '황동 열쇠');
        updateLightingAndHUD();
        closeAllModals(true);
        showSubtitle('작은 열쇠를 떼어냈다.', 'good', 2200);
      };
    } else {
      openInspectModal('단체 사진 액자 뒤편', `<div class="frame-back-board" style="color:#786a5a; font-size:0.84rem;">테이프 자국만 남아 있다.</div>`);
    }
  });

  $('obj-cabinet-top').addEventListener('click', () => {
    window.horrorAudio.playLockerOpen();
    openInspectModal('캐비닛 상단', `
      <button class="dossier-shelf-btn" id="btn-read-red-file">
        <img src="assets/prop_red_dossier.jpg" alt="붉은 표지의 기밀 파일철" class="dossier-shelf-photo" />
        <div class="dossier-shelf-caption">붉은 표지의 파일철 꺼내 보기</div>
      </button>
    `);
    $('btn-read-red-file').onclick = () => {
      window.horrorAudio.playFolderOpen();
      const today = new Date().toISOString().slice(0, 10);
      // 사방팔방 무작위 각도·크기·번짐으로 폭발하는 광기 어린 손글씨 낙서
      const chaosEntries = [
        { t: '나가지마나가지마나가지마', x: -4, y: 8,  r: -24, s: 1.95, c: '#6e040c', op: 0.9,  bl: '0px',   d: 0.04 },
        { t: '왜펼쳤어왜펼쳤어',         x: 42, y: 4,  r: 18,  s: 1.65, c: '#1a0406', op: 0.88, bl: '0px',   d: 0.09 },
        { t: '보지마',                   x: 78, y: 14, r: -46, s: 2.3,  c: '#8a050f', op: 0.92, bl: '0.4px', d: 0.13 },
        { t: '뒤에있어뒤에있어',         x: 12, y: 24, r: 9,   s: 1.7,  c: '#180507', op: 0.85, bl: '0px',   d: 0.16 },
        { t: '고개돌리지마',             x: 62, y: 28, r: -14, s: 1.9,  c: '#7a040c', op: 0.88, bl: '0px',   d: 0.20 },
        { t: '제7조제7조제7조',          x: -2, y: 46, r: -82, s: 1.85, c: '#5c030a', op: 0.82, bl: '0.5px', d: 0.24 },
        { t: '봤구나봤구나봤구나',       x: 24, y: 40, r: -31, s: 2.1,  c: '#1f0305', op: 0.9,  bl: '0px',   d: 0.27 },
        { t: '네가다음당직자야',         x: 54, y: 44, r: 34,  s: 1.75, c: '#78040c', op: 0.86, bl: '0px',   d: 0.31 },
        { t: '나가지마',                 x: 84, y: 52, r: 87,  s: 2.6,  c: '#8f050f', op: 0.88, bl: '0.4px', d: 0.34 },
        { t: '오늘도돌아왔다',           x: 6,  y: 62, r: 22,  s: 1.8,  c: '#210406', op: 0.86, bl: '0px',   d: 0.38 },
        { t: '교대원은없어',             x: 34, y: 66, r: -12, s: 1.9,  c: '#6e050d', op: 0.84, bl: '0.3px', d: 0.42 },
        { t: '문을열지마문을열지마',     x: 50, y: 74, r: -29, s: 1.65, c: '#170406', op: 0.9,  bl: '0px',   d: 0.46 },
        { t: '눈감아감아감아감아',       x: 10, y: 80, r: -8,  s: 2.05, c: '#82060e', op: 0.88, bl: '0px',   d: 0.50 },
        { t: '네차례야',                 x: 68, y: 86, r: 162, s: 2.25, c: '#66030a', op: 0.84, bl: '0.5px', d: 0.54 },
        { t: '살려줘살려줘',             x: 2,  y: 90, r: 14,  s: 1.55, c: '#260608', op: 0.8,  bl: '0px',   d: 0.57 },
        { t: '안끝나안끝나안끝나',       x: 32, y: 88, r: -19, s: 1.85, c: '#7a040c', op: 0.86, bl: '0.3px', d: 0.61 },
        { t: '왜읽었어',                 x: 48, y: 18, r: 171, s: 1.9,  c: '#240507', op: 0.78, bl: '0.5px', d: 0.64 },
        { t: '거기서있어',               x: 16, y: 50, r: 42,  s: 1.75, c: '#8f0710', op: 0.84, bl: '0px',   d: 0.68 },
        { t: '나가지마나가지마',         x: 28, y: 12, r: -7,  s: 1.45, c: '#1c0406', op: 0.82, bl: '0px',   d: 0.71 },
        { t: '뒤를보지마',               x: 64, y: 60, r: 58,  s: 1.95, c: '#70040c', op: 0.85, bl: '0.4px', d: 0.75 },
        { t: '벌써늦었어',               x: 8,  y: 34, r: -54, s: 1.65, c: '#240406', op: 0.82, bl: '0px',   d: 0.79 },
        { t: '덮어덮어덮어',             x: 42, y: 52, r: 19,  s: 1.7,  c: '#8c050f', op: 0.88, bl: '0.5px', d: 0.82 },
        { t: '나가지마',                 x: 18, y: 72, r: -148,s: 2.2,  c: '#590309', op: 0.78, bl: '0.6px', d: 0.86 },
        { t: '웃고있어',                 x: 72, y: 38, r: -22, s: 1.75, c: '#190305', op: 0.86, bl: '0px',   d: 0.89 },
        { t: '4번켜지마',                x: 4,  y: 16, r: 74,  s: 1.5,  c: '#75040b', op: 0.76, bl: '0.3px', d: 0.93 },
        { t: '나가지마나가지마나가지마', x: 36, y: 94, r: 6,   s: 1.6,  c: '#210305', op: 0.84, bl: '0px',   d: 0.96 }
      ].map((e) => (
        `<span class="chaos-scrawl" style="left:${e.x}%; top:${e.y}%; transform:rotate(${e.r}deg); font-size:${e.s}rem; color:${e.c}; --op:${e.op}; --bl:${e.bl}; animation-delay:${e.d}s;">${e.t}</span>`
      )).join('');

      openInspectModal('기밀 · 제4병동', `
        <div class="cursed-dossier" id="cursed-dossier-page">
          <div class="dossier-ghost-stain"></div>
          <div class="dossier-blood-bleed"></div>
          <div class="dossier-head">
            <span>한빛 의료재단 · 야간 격리 보고서</span>
            <span>${today}</span>
          </div>
          <div class="dossier-base-record">
            <strong>대상자</strong> : 제4병동 야간 당직자 (현 시간 재실 중)<br>
            <strong>격리 사유</strong> : 금지 서류 무단 열람 (제7조 위반)<br>
            <strong>특이 사항</strong> : 지금 이 문서를 읽고 있는 동안, 등 뒤에서 발소리가 멈췄음.<br>
            <strong>생존 가능성</strong> : 0%
          </div>
          <div class="dossier-chaos-layer">${chaosEntries}</div>
          <div class="dossier-slash-layer">
            <div class="slash-big slash-1">나가지 마</div>
            <div class="slash-big slash-2">왜 펼쳤어</div>
            <div class="slash-big slash-3">봤구나</div>
            <div class="slash-big slash-4">뒤에 서 있어</div>
            <div class="slash-big slash-5">돌아보지 마</div>
          </div>
        </div>
      `);
      clearTimeout(timers.dossierEruptTimer);
      timers.dossierEruptTimer = setTimeout(() => {
        timers.dossierEruptTimer = null;
        const page = $('cursed-dossier-page');
        if (page && !$('modal-inspect').classList.contains('hidden')) {
          page.classList.add('corrupting');
          triggerMicroScare('corruption', 280);
          window.horrorAudio.playMicroScareSting(true);
          window.horrorAudio.playFrenziedScratch();
          addCorruption(30, '', 'corruption', true);
        }
      }, 650);
    };
  });

  const openCabinetBottomModal = () => {
    if (!state.fuseTaken) {
      openInspectModal('캐비닛 하단', `
        <div class="locker-interior">
          <button class="tactile-prop-btn" id="btn-pick-fuse" style="margin-bottom:14px;">
            <div style="width:190px; height:76px; display:flex; align-items:center; justify-content:center;">${getItemArtSVG('fuse')}</div>
            <span style="font-family:var(--font-serif); font-size:0.82rem; color:#e6dcc0;">예비 퓨즈 집기</span>
          </button>
        </div>
      `);
      $('btn-pick-fuse').onclick = () => {
        state.fuseTaken = true;
        addItem('fuse', '예비 퓨즈');
        updateLightingAndHUD();
        closeAllModals(true);
        showSubtitle('예비 퓨즈를 챙겼다.', 'good', 2400);
      };
    } else {
      openInspectModal('캐비닛 하단', `<div class="locker-interior" style="justify-content:center; padding-top:24px; color:#7b8580; font-size:0.84rem;">비어 있다.</div>`);
    }
  };

  $('obj-cabinet-bottom').addEventListener('click', () => {
    if (!state.cabinetUnlocked) {
      if (hasItem('cab_key')) {
        state.cabinetUnlocked = true;
        removeItem('cab_key');
        window.horrorAudio.playPadlockUnlock();
        setTimeout(() => window.horrorAudio.playLockerOpen(), 220);
        updateLightingAndHUD();
        openCabinetBottomModal();
      } else {
        window.horrorAudio.playLockedRattle();
        showSubtitle('자물쇠가 채워져 있다.', 'normal', 2000);
      }
    } else {
      window.horrorAudio.playLockerOpen();
      openCabinetBottomModal();
    }
  });

  $('obj-safe').addEventListener('click', () => {
    window.horrorAudio.playMetalCabinetLatch();
    if (state.safeOpened) {
      showSubtitle('비어 있다.', 'normal', 1800);
      return;
    }
    openSafeModal();
  });

  // ---------- 구역 1: 서쪽 ----------
  $('obj-breaker').addEventListener('click', () => {
    window.horrorAudio.playMetalCabinetLatch();
    openBreakerModal();
  });

  $('obj-cctv').addEventListener('click', () => {
    if (!state.power.cctv) {
      window.horrorAudio.playMetalTap();
      showSubtitle('전원이 꺼져 있다.', 'warn', 2000);
      return;
    }
    window.horrorAudio.playCRTPower();
    openCCTVModal();
  });

  const mirrorEl = $('obj-mirror');
  mirrorEl.addEventListener('mouseenter', () => startMirrorWatch('mirror-inworld'));
  mirrorEl.addEventListener('mouseleave', () => stopMirrorWatch());
  mirrorEl.addEventListener('click', (e) => {
    e.stopPropagation();
    window.horrorAudio.playMirrorChill();
    if (state.inspectingMirror) stopMirrorWatch();
    else startMirrorWatch('mirror-inworld');
  });

  // =========================================================================
  // 구역 2A: 중앙 복도 & 접수처 인터랙션
  // =========================================================================
  $('obj-return-duty').addEventListener('click', () => {
    window.horrorAudio.playMetalDoor();
    goToScene('north', true);
  });

  $('obj-reception-chart').addEventListener('click', () => {
    window.horrorAudio.playPaper();
    openInspectModal('입원 환자 기록부', `
      <div class="clipboard-chart">
        <div class="memo-header"><span>한빛 제4병동 격리 기록</span><span>병실: 302호</span></div>
        <strong>특수 처방 약품 목록</strong><br>
        · 적색 병 — 염화칼륨 (KCl)<br>
        · 황색 병 — 진정제 (Sedative)<br>
        · 청색 병 — 포르말린 (Formalin)<br><br>
        <span style="color:#7f1d1d;">※ 약장 진열 순서는 302호 내부 기록과 대조할 것.</span>
      </div>
    `);
    addNotebookEntry('ward302_chart', '302호 차트: 약품 3종(적·황·청). 약장 순서와 연결됨.', false);
  });

  $('obj-reception-drawer').addEventListener('click', () => {
    window.horrorAudio.playDrawerSlide();
    if (!state.ward302KeyTaken) {
      openInspectModal('접수처 서랍', `
        <div class="reception-drawer-interior">
          <button class="tactile-prop-btn" id="btn-pick-w302-key" style="margin-right:11%;">
            <div style="width:158px; height:68px; display:flex; align-items:center; justify-content:center;">${getItemArtSVG('ward302_key')}</div>
            <span style="font-family:var(--font-serif); font-size:0.8rem; color:#cbd5e1;">302호 열쇠</span>
          </button>
        </div>
      `);
      $('btn-pick-w302-key').onclick = () => {
        state.ward302KeyTaken = true;
        addItem('ward302_key', '302호 열쇠');
        updateLightingAndHUD();
        closeAllModals(true);
        showSubtitle('302호 열쇠를 챙겼다.', 'good', 2400);
      };
    } else {
      openInspectModal('접수처 서랍', `<div class="reception-drawer-interior" style="color:#7b847e; font-size:0.84rem;">비어 있다.</div>`);
    }
  });

  $('obj-payphone').addEventListener('click', () => {
    window.horrorAudio.playHandsetPickup();
    if (state.payphoneRinging) {
      state.payphoneRinging = false;
      $('obj-payphone').classList.remove('ringing');
      setTimeout(() => { if (state.running) window.horrorAudio.playPayphoneVoice(); }, 180);
      showSubtitle('"대피 안내입니다. 즉시 비상 승강기 1층으로 이동하십시오."', 'warn', 5400);
      scheduleNextAnomaly();
    } else {
      showSubtitle('발신음이 들리지 않는다.', 'normal', 2000);
    }
  });

  $('obj-ward302-door').addEventListener('click', () => {
    if (!state.ward302Unlocked) {
      if (hasItem('ward302_key')) {
        state.ward302Unlocked = true;
        removeItem('ward302_key');
        window.horrorAudio.playPadlockUnlock();
        setTimeout(() => window.horrorAudio.playMetalDoor(), 200);
        updateLightingAndHUD();
        goToScene('ward302');
        showSubtitle('302호의 낡은 문이 끼익 열렸다.', 'normal', 3200);
      } else {
        window.horrorAudio.playLockedRattle();
        showSubtitle('잠겨 있다.', 'normal', 2000);
      }
      return;
    }
    window.horrorAudio.playMetalDoor();
    goToScene('ward302', true);
  });

  $('obj-elevator').addEventListener('click', () => {
    window.horrorAudio.playMetalCabinetLatch();
    openInspectModal('비상 승강기 호출반', `
      <div class="elevator-photo-stage">
        <img src="assets/prop_elevator_panel.jpg" alt="비상용 승강기 호출반" class="elevator-photo" />
        <button class="elev-photo-btn" id="btn-press-1f" aria-label="1층 호출 버튼 누르기"></button>
        <div class="elev-photo-hint">호출 버튼 누르기</div>
      </div>
    `);
    $('btn-press-1f').onclick = () => {
      window.horrorAudio.playElevatorDing();
      closeAllModals();
      triggerEnding('loop_elevator');
    };
  });

  // =========================================================================
  // 구역 2B: 302호 격리 병실 (커튼 · 반전 거울 · 약장 비밀 계단)
  // =========================================================================
  $('obj-exit-ward302').addEventListener('click', () => {
    window.horrorAudio.playMetalDoor();
    goToScene('corridor', true);
  });

  // 302호 좌측 벗겨진 벽지 틈새 (실사 벗겨진 콘크리트 벽면 위 긁힌 낙서)
  $('obj-w302-curtain').addEventListener('click', () => {
    window.horrorAudio.playWallpaperPeel();
    state.curtainOpened = true;
    addNotebookEntry('w302_curtain', '302호 벽면 낙서: "거울은 반대로 비춘다. 약병 셋의 순서를 맞추면 벽이 열린다."', false);
    openInspectModal('벗겨진 벽지 아래', `
      <div class="wall-peel-board">
        <div class="wood-scratch-text">
          거울은 반대로 비춘다.<br>
          약병 셋의 순서를 맞추면<br>
          약장 뒤 벽이 열린다.
        </div>
      </div>
    `);
  });

  const w302Mirror = $('obj-w302-mirror');
  w302Mirror.addEventListener('mouseenter', () => startMirrorWatch('w302-mirror-layer'));
  w302Mirror.addEventListener('mouseleave', () => stopMirrorWatch());
  w302Mirror.addEventListener('click', (e) => {
    e.stopPropagation();
    window.horrorAudio.playMirrorChill();
    if (state.inspectingMirror) stopMirrorWatch();
    else startMirrorWatch('w302-mirror-layer');
  });

  $('obj-w302-cabinet').addEventListener('click', () => {
    if (state.cabinetSolved) return;
    window.horrorAudio.playLockerOpen();
    setTimeout(() => window.horrorAudio.playGlassClink(), 150);
    openMedicineCabinetModal();
  });

  $('obj-secret-stairs').addEventListener('click', () => {
    window.horrorAudio.playStairFootsteps();
    goToScene('basement', true);
    setTimeout(() => {
      if (!state.running || state.scene !== 'basement') return;
      showSubtitle(
        state.reelStopped
          ? '릴 테이프가 멈춘 지하실에는 서늘한 정적만 감돈다.'
          : '어둠 아래에서 낡은 릴 테이프가 끊임없이 돌아가는 소리가 들려온다…',
        'normal',
        4400
      );
    }, 350);
  });

  // =========================================================================
  // 구역 3: 지하 1층 기록 보관소 & 중앙 방송실 인터랙션
  // =========================================================================
  $('obj-b1-return').addEventListener('click', () => {
    window.horrorAudio.playStairFootsteps();
    goToScene('ward302', true);
  });

  // 김 대리의 사망 진단서(실사 클립보드) + 실사 카세트 레코더 나란히 배치
  $('obj-b1-kim-log').addEventListener('click', () => {
    window.horrorAudio.playPaper();
    addNotebookEntry('kim_death_cert', '지하 기록실: 김 대리는 2023년 이곳에서 사망. 방송실 릴 테이프가 수칙을 되감고 있다.', true);
    openInspectModal('김 대리의 유품', `
      <div class="kim-desk-duo">
        <div class="clipboard-chart">
          <div class="memo-header"><span>한빛 의료재단 · 사망 진단서</span><span>2023.11.04</span></div>
          <strong>성명</strong> : 김 민 수<br>
          <strong>소속</strong> : 제4병동 야간 당직 대리<br>
          <strong>발견 장소</strong> : 지하 1층 기록 보관소<br><br>
          <strong>비고</strong> : 실종 4일 차 발견.<br>무전기(104.2MHz) 회수 불가.
        </div>
        <div class="kim-cassette-col">
          <div class="photo-hw-stage">
            <img src="assets/prop_cassette_deck.jpg" alt="김 대리의 휴대용 카세트 레코더" class="photo-hw-img" draggable="false" />
            <div class="pcas-spool ${state.kimTapeHeard ? 'spinning' : ''}" id="spool-l" style="left:40.2%;"></div>
            <div class="pcas-spool ${state.kimTapeHeard ? 'spinning' : ''}" id="spool-r" style="left:59.8%;"></div>
            <button type="button" class="pcas-play-hit ${state.kimTapeHeard ? 'playing' : 'invite'}" id="btn-play-kim-tape" aria-label="재생 버튼"></button>
          </div>
          <div class="radio-audio-subtitle" id="kim-tape-out" style="margin-top:10px; min-height:36px;">
            ${state.kimTapeHeard
              ? '"…104.2에서 들리는 거, 나 아니야… 저 테이프가 돌아가는 한 여긴 안 끝나. <strong>10조</strong>… 여자 목소리가 시키는 거랑 <strong>정반대</strong>로 맞춰야 멈출 수 있어…"'
              : '<span style="color:#7d8c86; font-size:0.84rem;">카세트의 재생(▶) 버튼을 눌러 녹음을 확인하자.</span>'}
          </div>
        </div>
      </div>
    `);
    let lastTapePlay = 0;
    $('btn-play-kim-tape').onclick = () => {
      const nowMs = Date.now();
      if (nowMs - lastTapePlay < 4500) return;
      lastTapePlay = nowMs;
      state.kimTapeHeard = true;
      window.horrorAudio.playCassetteDeck();
      setTimeout(() => {
        if (state.running) window.horrorAudio.playKimTapeVoice();
      }, 240);
      const playBtn = $('btn-play-kim-tape');
      if (playBtn) {
        playBtn.classList.remove('invite');
        playBtn.classList.add('playing');
      }
      const sl = $('spool-l');
      const sr = $('spool-r');
      if (sl) sl.classList.add('spinning');
      if (sr) sr.classList.add('spinning');
      const out = $('kim-tape-out');
      if (out) {
        out.innerHTML = '"…치직— 누가 이걸 들을지 모르겠지만… 104.2에서 들리는 거, 나 아니야… 저 테이프가 돌아가는 한 여긴 안 끝나. <strong>10조</strong>… 여자 목소리가 시키는 거랑 <strong>정반대</strong>로 맞춰야 멈출 수 있어…"';
      }
      addNotebookEntry('kim_tape', '김 대리 유언: 여성 안내 방송과 정반대로 제어반 스위치를 맞춰 릴 테이프를 멈춰라.', true);
    };
  });

  // 중앙 방송 제어반 (3단 스위치 — 제10조 반전 퍼즐!)
  $('obj-b1-console').addEventListener('click', () => {
    window.horrorAudio.playMetalCabinetLatch();
    openBroadcastConsoleModal();
  });

  // 중앙 방송 릴 테이프 (수칙 생성 코어)
  $('obj-b1-reel').addEventListener('click', () => {
    window.horrorAudio.playMetalCabinetLatch();
    openReelTapeModal();
  });

  // 지상 비상구 사다리 (진엔딩 탈출구)
  $('obj-b1-ladder').addEventListener('click', () => {
    if (!state.reelStopped) {
      window.horrorAudio.playLockedRattle();
      showSubtitle('상단 철제 해치가 굳게 잠겨 있다.', 'normal', 2600);
      return;
    }
    window.horrorAudio.playLadderClimb();
    triggerEnding('true_dawn');
  });
}

// 구역 3: 중앙 방송반 (실사 prop_pa_console.jpg 위 직접 조작 — 이미지 재생성 없이 상태만 부분 갱신)
function openBroadcastConsoleModal() {
  const swPositions = ['25.5%', '50.0%', '74.2%'];
  openInspectModal('', `
    <div class="photo-hw-stage">
      <img src="assets/prop_pa_console.jpg" alt="제4병동 중앙 방송반" class="photo-hw-img" draggable="false" />
      <div class="ppa-plate-text">제4병동 중앙 방송반</div>
      <div class="ppa-vu-box" style="left:51.3%;"></div>
      <div class="ppa-vu-box v2" style="left:71.1%;"></div>
      ${[0, 1, 2].map((i) => `
        <button type="button" class="ppa-sw-btn console-sw" data-idx="${i}" style="left:${swPositions[i]};">
          <div class="ppa-sw-bat"></div>
          <span class="ppa-sw-label" id="ppa-sw-lbl-${i}"></span>
        </button>
      `).join('')}
      <button type="button" class="ppa-exec-hit" id="btn-exec-console" aria-label="송출 전환"></button>
      <div class="ppa-exec-caption">송출 전환</div>
    </div>
    <div class="radio-audio-subtitle">
      <span style="color:#e6cf9e;">(구내 안내 방송)</span><br>
      "출구 개방을 위해 스위치를 <strong>1번 올림, 2번 내림, 3번 올림</strong>으로 맞춘 뒤 전환 버튼을 눌러 주십시오."
    </div>
  `);

  const syncConsole = () => {
    document.querySelectorAll('.console-sw').forEach((btn) => {
      const i = Number(btn.dataset.idx);
      const isUp = state.consoleSwitches[i];
      btn.classList.toggle('up', isUp);
      const lbl = $(`ppa-sw-lbl-${i}`);
      if (lbl) lbl.textContent = `${i + 1}번 ${isUp ? '올림' : '내림'}`;
    });
  };
  syncConsole();

  const toggleSw = (i) => {
    state.consoleSwitches[i] = !state.consoleSwitches[i];
    window.horrorAudio.playMetalToggle(state.consoleSwitches[i]);
    syncConsole();
  };
  const execConsole = () => {
    const [s1, s2, s3] = state.consoleSwitches;
    // 여성 안내 방송 지시 그대로(올림-내림-올림) → 배드 엔딩 C: 개정 8판!
    if (s1 === true && s2 === false && s3 === true) {
      closeAllModals();
      triggerEnding('bad_revision8');
      return;
    }
    // 제10조 정반대(내림-올림-내림) → 릴 테이프 잠금 해제!
    if (s1 === false && s2 === true && s3 === false) {
      state.reelUnlocked = true;
      window.horrorAudio.playUnlock();
      closeAllModals();
      updateLightingAndHUD();
      showSubtitle('우측 송출 장치의 전자 잠금이 풀렸다. 이제 릴 테이프를 멈출 수 있다.', 'good', 4800);
      return;
    }
    window.horrorAudio.playKeypadBeep(true);
    showSubtitle('짧은 경고음만 울렸다.', 'warn', 2400);
  };

  document.querySelectorAll('.console-sw').forEach((btn) => {
    btn.onclick = () => toggleSw(Number(btn.dataset.idx));
  });
  $('btn-exec-console').onclick = execConsole;

  activeModalKeyHandler = (e) => {
    if (['1', '2', '3'].includes(e.key)) toggleSw(Number(e.key) - 1);
    else if (e.key === 'Enter') execConsole();
  };
}

// 구역 3: 실사 릴 테이프 송출 장치 모달 (prop_reel_tape.jpg 위 실제 STOP 버튼 조작)
function openReelTapeModal() {
  const renderReel = () => {
    openInspectModal('', `
      <div class="photo-hw-stage">
        <img src="assets/prop_reel_tape.jpg" alt="중앙 수칙 송출 릴 테이프" class="photo-hw-img" draggable="false" />
        <div class="preel-hub-spin ${state.reelStopped ? 'stopped' : ''}" style="left:32.8%;"></div>
        <div class="preel-hub-spin right ${state.reelStopped ? 'stopped' : ''}" style="left:67.2%;"></div>
        <div class="preel-vu-glow ${state.reelStopped ? 'stopped' : ''}" style="left:28.6%;"></div>
        <div class="preel-vu-glow v2 ${state.reelStopped ? 'stopped' : ''}" style="left:38.2%;"></div>
        <div class="preel-led-glow ${state.reelStopped ? 'stopped' : ''}"></div>
        ${!state.reelStopped && state.reelUnlocked
          ? '<button type="button" class="preel-stop-hit" id="btn-stop-reel" aria-label="릴 테이프 정지"></button>'
          : ''}
      </div>
      <div class="preel-caption ${state.reelStopped ? 'done' : ''}">
        ${state.reelStopped
          ? '테이프가 완전히 멈췄다. 지상 비상 해치가 열렸다.'
          : (state.reelUnlocked
              ? '잠금이 풀렸다. 하단의 STOP 버튼을 눌러 송출을 멈추자.'
              : '보호 장치가 잠겨 있다. 중앙 방송반에서 먼저 잠금을 풀어야 한다.')}
      </div>
    `);

    const stopBtn = $('btn-stop-reel');
    if (stopBtn) {
      stopBtn.onclick = () => {
        state.reelStopped = true;
        clearTimeout(timers.anomalyScheduler);
        window.horrorAudio.playReelStop();
        closeAllModals();
        updateLightingAndHUD();
        showSubtitle('릴 테이프가 멎자, 머리 위 비상 해치가 열리며 차가운 새벽빛이 쏟아져 내렸다.', 'good', 5500);
      };
    }
  };
  renderReel();
}

// 302호 철제 약장 3병 실사 배치 퍼즐 (prop_medicine_bottles.jpg 실물 병 직접 자리 바꾸기 — 부분 갱신)
function openMedicineCabinetModal() {
  const BOTTLE_INFO = {
    red:   { code: 'KCl', name: '염화칼륨' },
    amber: { code: 'SED', name: '진정제' },
    blue:  { code: 'FRM', name: '포르말린' }
  };
  let selectedIdx = null;

  openInspectModal('302호 철제 약장', `
    <div class="med-photo-stage">
      <div class="med-shelf-row">
        ${[0, 1, 2].map((i) => `
          <button type="button" class="med-bottle-slot" data-slot="${i}">
            <span class="med-bottle-paper-code" id="med-code-${i}"></span>
          </button>
        `).join('')}
      </div>
      <div class="med-shelf-lip">
        ${['I', 'II', 'III'].map((num, i) => `<div class="med-slot-num" id="med-num-${i}">${num}</div>`).join('')}
      </div>
    </div>
    <div class="med-photo-hint" id="med-shelf-hint"></div>
  `);

  const syncShelf = () => {
    document.querySelectorAll('.med-bottle-slot').forEach((btn) => {
      const i = Number(btn.dataset.slot);
      const b = state.traySlots[i];
      btn.classList.remove('b-red', 'b-amber', 'b-blue', 'selected');
      btn.classList.add(`b-${b}`);
      if (selectedIdx === i) btn.classList.add('selected');
      const codeEl = $(`med-code-${i}`);
      if (codeEl) codeEl.innerHTML = `${BOTTLE_INFO[b].code}<small>${BOTTLE_INFO[b].name}</small>`;
      const numEl = $(`med-num-${i}`);
      if (numEl) numEl.classList.toggle('active', selectedIdx === i);
    });
    const hint = $('med-shelf-hint');
    if (hint) hint.textContent = selectedIdx === null ? '병을 클릭해 서로 자리를 바꿀 수 있다.' : '바꿀 위치의 병을 클릭하자.';
  };
  syncShelf();

  const handleBottleSelect = (idx) => {
    if (selectedIdx === null) {
      selectedIdx = idx;
      window.horrorAudio.playGlassClink();
      syncShelf();
      return;
    }
    if (selectedIdx === idx) {
      selectedIdx = null;
      window.horrorAudio.playGlassClink();
      syncShelf();
      return;
    }
    const prevIdx = selectedIdx;
    const tmp = state.traySlots[prevIdx];
    state.traySlots[prevIdx] = state.traySlots[idx];
    state.traySlots[idx] = tmp;
    selectedIdx = null;
    window.horrorAudio.playBottleLock();

    const ok = BOTTLE_SOLUTION.every((val, i) => state.traySlots[i] === val);
    if (ok) {
      state.cabinetSolved = true;
      closeAllModals();
      window.horrorAudio.playSecretDoorRumble();
      const stage = $('room-stage');
      if (stage) {
        stage.classList.add('stage-rumble');
        setTimeout(() => stage.classList.remove('stage-rumble'), 1750);
      }
      $('ward302-open-art')?.classList.add('revealed');
      $('obj-secret-stairs').classList.remove('hidden');
      $('obj-w302-cabinet').classList.add('slid-open');
      showSubtitle('덜컹— 철제 약장이 옆으로 밀리며 어두운 지하 계단이 드러났다.', 'good', 5200);
    } else {
      syncShelf();
      [prevIdx, idx].forEach((s) => {
        const el = document.querySelector(`.med-bottle-slot[data-slot="${s}"]`);
        if (el) {
          el.classList.remove('just-swapped');
          void el.offsetWidth;
          el.classList.add('just-swapped');
        }
      });
    }
  };

  document.querySelectorAll('.med-bottle-slot').forEach((btn) => {
    btn.onclick = () => handleBottleSelect(Number(btn.dataset.slot));
  });

  activeModalKeyHandler = (e) => {
    if (['1', '2', '3'].includes(e.key)) handleBottleSelect(Number(e.key) - 1);
  };
}

// =========================================================================
// 구역 1 상세 실사 사진 기반 하드웨어 조작 (분전반 · CRT CCTV · 벽면 금고 · 아날로그 무전기)
// =========================================================================
function openBreakerModal() {
  const breakerCols = [
    { key: 'light',    label: '실내등', left: '22.8%' },
    { key: 'cctv',     label: 'CCTV',   left: '36.8%' },
    { key: 'corridor', label: '복도등', left: '50.8%' },
    { key: 'door',     label: '출입문', left: '64.6%' }
  ];
  openInspectModal('', `
    <div class="photo-hw-stage">
      <img src="assets/prop_breaker_panel.jpg" alt="제4병동 분전반" class="photo-hw-img" draggable="false" />
      <button type="button" class="pb-fuse-socket" id="btn-insert-fuse"></button>
      ${breakerCols.map((b) => `
        <button type="button" class="pb-breaker-btn phys-breaker" data-key="${b.key}" style="left:${b.left};">
          <span class="pb-jewel"></span>
          <span class="pb-lever-slot"></span>
          <span class="pb-strip-text">${b.label}</span>
        </button>
      `).join('')}
    </div>
  `);

  const syncBreaker = () => {
    const canInsert = !state.fuseInserted && hasItem('fuse');
    const fuseBtn = $('btn-insert-fuse');
    if (fuseBtn) {
      fuseBtn.classList.toggle('can-insert', canInsert);
      fuseBtn.disabled = !canInsert;
      fuseBtn.innerHTML = state.fuseInserted
        ? '<img src="assets/item_fuse.png" alt="예비 퓨즈" class="pb-fuse-img" draggable="false" />'
        : (canInsert ? '<span class="pb-fuse-hint">퓨즈 끼우기</span>' : '');
    }
    document.querySelectorAll('.phys-breaker').forEach((btn) => {
      btn.classList.toggle('on', !!state.power[btn.dataset.key]);
    });
  };
  syncBreaker();

  const fuseBtn = $('btn-insert-fuse');
  const insertFuse = () => {
    if (state.fuseInserted || !hasItem('fuse')) return;
    state.fuseInserted = true;
    removeItem('fuse');
    window.horrorAudio.playFuseSnap();
    if (fuseBtn) {
      fuseBtn.classList.add('spark-arc');
      setTimeout(() => fuseBtn.classList.remove('spark-arc'), 210);
    }
    updateLightingAndHUD();
    syncBreaker();
  };
  if (fuseBtn) fuseBtn.onclick = insertFuse;

  const toggleBreaker = (key) => {
    const limit = state.fuseInserted ? 2 : 1;
    if (state.power[key]) {
      state.power[key] = false;
      window.horrorAudio.playBreakerClunk(false);
    } else {
      if (getActivePowerCount() >= limit) {
        window.horrorAudio.playKeypadBeep(true);
        showSubtitle('전력이 부족하다.', 'warn', 2000);
        return;
      }
      state.power[key] = true;
      window.horrorAudio.playBreakerClunk(true);
    }
    updateLightingAndHUD();
    syncBreaker();
  };

  document.querySelectorAll('.phys-breaker').forEach((btn) => {
    btn.onclick = () => toggleBreaker(btn.dataset.key);
  });

  activeModalKeyHandler = (e) => {
    const idx = ['1', '2', '3', '4'].indexOf(e.key);
    if (idx >= 0) toggleBreaker(breakerCols[idx].key);
    else if (e.key === 'f' || e.key === 'F') insertFuse();
  };
}

function openCCTVModal() {
  let currentCh = 1;
  const chButtons = [
    { ch: 1, left: '44.6%', cls: '' },
    { ch: 2, left: '52.8%', cls: '' },
    { ch: 3, left: '61.1%', cls: '' },
    { ch: 4, left: '69.5%', cls: 'ch4' }
  ];

  openInspectModal('', `
    <div class="photo-hw-stage">
      <img src="assets/prop_cctv_monitor.jpg" alt="CCTV 모니터" class="photo-hw-img" draggable="false" />
      <div class="pc-screen-hole" id="pc-screen-hole" style="padding:0; margin:0; border:none;"></div>
      <div class="pc-static-burst" id="pc-static-burst"></div>
      <div class="pc-pwr-glow"></div>
      ${chButtons.map((b) => `
        <button type="button" class="pc-ch-hit cctv-ch-btn ${b.cls}" data-ch="${b.ch}" style="left:${b.left};" aria-label="채널 ${b.ch}">
          <span class="pc-ch-tag">${b.ch}</span>
        </button>
      `).join('')}
    </div>
  `);

  const syncCh = () => {
    clearInterval(timers.cctvSeqInterval);
    let feedHTML = '';
    let isDanger = false;

    if (currentCh === 1) {
      feedHTML = `
        <div class="cctv-photo-wrap">
          <img src="assets/cctv_ch1.jpg" alt="" class="cctv-lofi-feed" />
          <div class="cctv-scanbar"></div>
          <div class="cctv-overlay-stamp"><span class="cctv-rec-dot"></span>CAM 01 &nbsp;-00:30</div>
        </div>`;
    } else if (currentCh === 2) {
      const cells = [1, 2, 3, 4, 5, 6, 7, 8, 9, '*', 0, '#'];
      feedHTML = `
        <div class="cctv-photo-wrap">
          <img src="assets/cctv_ch2.jpg" alt="" class="cctv-lofi-feed" />
          <div class="cctv-scanbar"></div>
          <div class="cctv-overlay-stamp"><span class="cctv-rec-dot"></span>CAM 02 &nbsp;-00:30</div>
          <div class="cctv-keypad-inset" id="cctv-kp-inset">
            ${cells.map((c) => `<div class="ck-cell" data-k="${c}">${c}</div>`).join('')}
          </div>
        </div>`;
    } else if (currentCh === 3) {
      feedHTML = `
        <div class="cctv-photo-wrap">
          <img src="assets/cctv_ch3.jpg" alt="" class="cctv-lofi-feed" />
          <div class="cctv-scanbar"></div>
          <div class="cctv-overlay-stamp"><span class="cctv-rec-dot"></span>CAM 03 &nbsp;-00:30</div>
        </div>`;
    } else if (currentCh === 4) {
      isDanger = true;
      feedHTML = `
        <div class="cctv-photo-wrap">
          <img src="assets/entity_cctv4.jpg" alt="" class="cctv-lofi-feed" />
          <div class="cctv-scanbar"></div>
          <div class="cctv-overlay-stamp" style="color:#ff6b75;"><span class="cctv-rec-dot"></span>CAM 04 &nbsp;LIVE</div>
        </div>`;
    }

    const screen = $('pc-screen-hole');
    if (screen) {
      screen.classList.toggle('cctv-big-screen', isDanger);
      screen.classList.toggle('danger', isDanger);
      screen.innerHTML = feedHTML;
    }
    document.querySelectorAll('.cctv-ch-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.ch) === currentCh);
    });

    if (currentCh === 2) {
      const seq = ['4', '8', '1', '9', null];
      let step = 0;
      const tickSeq = () => {
        const inset = $('cctv-kp-inset');
        if (!inset) return;
        inset.querySelectorAll('.ck-cell').forEach((el) => el.classList.remove('lit'));
        const k = seq[step];
        if (k !== null) {
          const target = inset.querySelector(`.ck-cell[data-k="${k}"]`);
          if (target) target.classList.add('lit');
          window.horrorAudio.playDistantBeep();
        }
        step = (step + 1) % seq.length;
      };
      tickSeq();
      timers.cctvSeqInterval = setInterval(tickSeq, 820);
    }
  };

  const switchChannel = (ch) => {
    if (ch === currentCh) return;
    window.horrorAudio.playCCTVSwitch(ch === 4);
    const burst = $('pc-static-burst');
    if (burst) {
      burst.classList.remove('flashing', 'danger');
      if (ch === 4) burst.classList.add('danger');
      void burst.offsetWidth;
      burst.classList.add('flashing');
    }
    currentCh = ch;
    syncCh();
    if (ch === 4) {
      setTimeout(() => {
        if (state.running && !$('modal-inspect').classList.contains('hidden')) {
          triggerMicroScare('cctv4', 340);
          window.horrorAudio.playMicroScareSting(true);
        }
      }, 120);
      addCorruption(40, '목덜미 뒤로 얼음처럼 차가운 숨결이 스쳤다.', 'corruption', true);
    }
  };

  document.querySelectorAll('.cctv-ch-btn').forEach((btn) => {
    btn.onclick = () => switchChannel(Number(btn.dataset.ch));
  });

  activeModalKeyHandler = (e) => {
    if (['1', '2', '3', '4'].includes(e.key)) switchChannel(Number(e.key));
  };

  syncCh();
}

function openSafeModal() {
  let input = '';
  openInspectModal('', `
    <div class="photo-hw-stage" id="safe-chassis">
      <img src="assets/prop_safe_keypad.jpg" alt="벽면 금고" class="photo-hw-img" draggable="false" />
      <div class="ps-lcd-overlay" id="safe-lcd-text">····</div>
      <div class="ps-keypad-grid">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, 'OK']
          .map((k) => `<button type="button" class="ps-key-hit key-btn" data-k="${k}" aria-label="${k}"></button>`)
          .join('')}
      </div>
    </div>
  `);

  const syncSafe = (isError = false) => {
    const lcd = $('safe-lcd-text');
    if (lcd) lcd.textContent = input.padEnd(4, '·');
    const chassis = $('safe-chassis');
    if (chassis) {
      chassis.classList.remove('error-shake');
      if (isError) {
        void chassis.offsetWidth;
        chassis.classList.add('error-shake');
      }
    }
  };

  const flashSafeKey = (k) => {
    const keyBtn = document.querySelector(`.key-btn[data-k="${k}"]`);
    if (keyBtn) {
      keyBtn.classList.add('pressed');
      setTimeout(() => keyBtn.classList.remove('pressed'), 120);
    }
  };

  const pressKey = (k) => {
    flashSafeKey(k);
    if (k === 'C') {
      input = '';
      window.horrorAudio.playKeypadBeep(false);
      syncSafe(false);
    } else if (k === 'OK') {
      if (input === SAFE_CODE) {
        state.safeOpened = true;
        window.horrorAudio.playSafeUnlock();
        addItem('keycard', '출입 카드키', true);
        updateLightingAndHUD();
        inspectInventoryItem('keycard', true);
        showSubtitle('금고 안에서 출입 카드키를 꺼냈다.', 'good', 2800);
      } else {
        input = '';
        window.horrorAudio.playKeypadBeep(true);
        syncSafe(true);
      }
    } else if (input.length < 4) {
      input += k;
      window.horrorAudio.playKeypadBeep(false);
      syncSafe(false);
    }
  };

  document.querySelectorAll('.key-btn').forEach((btn) => {
    btn.onclick = () => pressKey(btn.dataset.k);
  });

  activeModalKeyHandler = (e) => {
    if (e.key >= '0' && e.key <= '9') pressKey(e.key);
    else if (e.key === 'Backspace') pressKey('C');
    else if (e.key === 'Enter') pressKey('OK');
  };
}

function openRadioModal() {
  const MIN_F = 88.0;
  const MAX_F = 108.0;

  const getClarity = (f) => {
    const dist = Math.abs(f - 104.2);
    if (dist <= 0.25) return 1;
    if (dist <= 1.2) return 0.55;
    if (dist <= 2.8) return 0.25;
    return 0;
  };

  const getTranscript = (f) => {
    const c = getClarity(f);
    if (c === 1) {
      state.kimContacted = true;
      addNotebookEntry('kim_radio', '104.2MHz — 김 대리. "비상 승강기 1층으로 오라"고 했다.', false);
      return `"…여보세요? 들려요? 김 대립니다. 거기 아직 있죠…?"<br>"나오시면 딴 데 가지 말고 바로 <strong>비상 승강기 1층</strong>으로 내려오세요. 기다릴게요…"`;
    }
    if (c >= 0.5) return `<span style="color:#9eb5ad;">"…치직— …들려요…? …김 대리… 치지직—"</span>`;
    return `<span style="color:#697a75;">치지직…</span>`;
  };

  openInspectModal('', `
    <div class="photo-hw-stage">
      <img src="assets/prop_radio_front.jpg" alt="아날로그 무전기" class="photo-hw-img" draggable="false" />
      <div class="pr-speaker-pulse" id="radio-speaker"></div>
      <div class="pr-scale-drag" id="radio-scale-glass" title="드래그하여 주파수 조절"></div>
      <div class="pr-needle-track"><div class="pr-needle" id="radio-needle"></div></div>
      <div class="pr-smeter-box"><div class="pr-vu-needle" id="radio-vu-needle"></div></div>
      <div class="pr-readout" id="radio-readout">88.5</div>
      <div class="pr-knob-drag" id="radio-rotary-knob" title="드래그 또는 휠로 미세 조절">
        <div class="pr-knob-dot"></div>
      </div>
    </div>
    <div class="pr-fine-bar">
      <button type="button" class="pr-nudge-btn dial-step-btn" data-d="-0.5">« -0.5</button>
      <button type="button" class="pr-nudge-btn dial-step-btn" data-d="-0.1">‹ -0.1</button>
      <button type="button" class="pr-nudge-btn dial-step-btn" data-d="0.1">+0.1 ›</button>
      <button type="button" class="pr-nudge-btn dial-step-btn" data-d="0.5">+0.5 »</button>
    </div>
    <div class="radio-audio-subtitle" id="radio-transcript"></div>
  `);

  let lastVoiceMurmurAt = 0;
  const syncRadioUI = (playNoise = false) => {
    state.radioFreq = Math.max(MIN_F, Math.min(MAX_F, Math.round(state.radioFreq * 10) / 10));
    const ratio = (state.radioFreq - MIN_F) / (MAX_F - MIN_F);
    const pct = ratio * 100;
    const needle = $('radio-needle');
    if (needle) needle.style.left = `${pct}%`;
    const knob = $('radio-rotary-knob');
    if (knob) knob.style.transform = `rotate(${Math.round(ratio * 540 - 135)}deg)`;
    const readout = $('radio-readout');
    if (readout) readout.textContent = `${state.radioFreq.toFixed(1)} MHz`;
    const clarity = getClarity(state.radioFreq);
    const vuNeedle = $('radio-vu-needle');
    if (vuNeedle) {
      const deg = -42 + clarity * 78 + (clarity === 0 ? (Math.random() * 6 - 3) : 0);
      vuNeedle.style.transform = `translateX(-50%) rotate(${deg.toFixed(1)}deg)`;
    }
    const spk = $('radio-speaker');
    if (spk) spk.classList.toggle('receiving', clarity >= 0.5);
    const tr = $('radio-transcript');
    if (tr) tr.innerHTML = getTranscript(state.radioFreq);
    if (playNoise) {
      window.horrorAudio.updateRadioNoise(state.radioFreq, true);
      if (clarity === 1 && Date.now() - lastVoiceMurmurAt > 7800) {
        lastVoiceMurmurAt = Date.now();
        window.horrorAudio.playKimRadioVoice();
      }
    }
    updateLightingAndHUD();
  };

  window.horrorAudio.startRadioNoise(state.radioFreq);
  syncRadioUI(false);
  if (getClarity(state.radioFreq) === 1) {
    setTimeout(() => {
      if (!$('modal-inspect').classList.contains('hidden') && $('radio-transcript')) {
        window.horrorAudio.playRadioVoiceMurmur(false);
      }
    }, 320);
  }

  const glass = $('radio-scale-glass');
  const track = document.querySelector('.pr-needle-track');
  const setFromPointer = (clientX) => {
    const rect = (track || glass).getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    state.radioFreq = MIN_F + ratio * (MAX_F - MIN_F);
    syncRadioUI(true);
  };
  glass.onmousedown = (e) => {
    setFromPointer(e.clientX);
    const onMove = (ev) => setFromPointer(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  glass.ontouchstart = (e) => {
    if (e.touches[0]) setFromPointer(e.touches[0].clientX);
  };
  glass.ontouchmove = (e) => {
    if (e.touches[0]) { e.preventDefault(); setFromPointer(e.touches[0].clientX); }
  };

  const knobEl = $('radio-rotary-knob');
  if (knobEl) {
    knobEl.onmousedown = (e) => {
      let lastX = e.clientX;
      const onMove = (ev) => {
        const dx = ev.clientX - lastX;
        if (Math.abs(dx) >= 4) {
          state.radioFreq += Math.sign(dx) * 0.1;
          lastX = ev.clientX;
          syncRadioUI(true);
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };
    knobEl.onwheel = (e) => {
      e.preventDefault();
      state.radioFreq += e.deltaY < 0 ? 0.1 : -0.1;
      syncRadioUI(true);
    };
    let knobTouchX = 0;
    knobEl.ontouchstart = (e) => {
      if (e.touches[0]) knobTouchX = e.touches[0].clientX;
    };
    knobEl.ontouchmove = (e) => {
      if (!e.touches[0]) return;
      e.preventDefault();
      const dx = e.touches[0].clientX - knobTouchX;
      if (Math.abs(dx) >= 5) {
        state.radioFreq += Math.sign(dx) * 0.1;
        knobTouchX = e.touches[0].clientX;
        syncRadioUI(true);
      }
    };
  }

  document.querySelectorAll('.dial-step-btn').forEach((btn) => {
    btn.onclick = () => {
      state.radioFreq += parseFloat(btn.dataset.d);
      syncRadioUI(true);
    };
  });

  // 키보드 좌우 방향키(Shift 시 ±0.5) 미세 주파수 조절 지원
  activeModalKeyHandler = (e) => {
    const step = e.shiftKey ? 0.5 : 0.1;
    if (e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      state.radioFreq -= step;
      syncRadioUI(true);
    } else if (e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      state.radioFreq += step;
      syncRadioUI(true);
    }
  };
}

function openRulebook() {
  window.horrorAudio.playPaper();
  const paper = $('rulebook-paper');
  if (state.hasUVFilter && state.flashlightOn && state.uvMode) {
    paper.classList.add('uv-lit');
    addNotebookEntry('rule8_uv', 'UV 제8조: 김 대리는 3년 전 지하 기록실에서 사망했다.', true);
  }
  $('modal-rulebook').classList.remove('hidden');
  updateLightingAndHUD();
}

// =========================================================================
// 게임 시작 / 타임루프
// =========================================================================
function startRun(isLoopRetry = false) {
  window.horrorAudio.init();
  clearAllTimers();

  if (isLoopRetry) metaState.loopCount++;
  state = createInitialRunState();
  state.running = true;

  $('title-screen').classList.remove('active');
  $('death-screen').classList.remove('active');
  $('win-screen').classList.remove('active', 'ending-true', 'ending-bad');
  $('game-container').classList.remove('hidden');
  closeAllModals(true);

  $('patrol-window-entity').classList.remove('active');
  $('knock-window-entity').classList.remove('active');
  $('obj-exit-door').classList.remove('knocking');
  $('red-strobe-layer').classList.remove('strobing');
  $('obj-emergency-light').classList.remove('alert');
  $('obj-payphone').classList.remove('ringing');
  $('obj-intercom').classList.remove('ringing');
  $('eyes-audio-hint').textContent = '…';
  const nbDot = $('nb-unread-dot');
  if (nbDot) nbDot.classList.add('hidden');
  $('obj-w302-curtain').classList.remove('opened');
  $('ward302-open-art')?.classList.remove('revealed');
  $('obj-secret-stairs').classList.add('hidden');
  $('obj-w302-cabinet').classList.remove('slid-open');
  $('dawn-light-beam').classList.remove('open');
  $('reel-led').classList.remove('stopped', 'unlocked');
  $('rulebook-paper').classList.remove('uv-lit', 'high-corruption');
  $('clock-text').textContent = '00:00';
  $('clock-second-hand').style.transform = 'translateX(-50%) rotate(0deg)';
  const ckSt = $('clock-status');
  if (ckSt) ckSt.classList.remove('stopped');

  renderInventory();
  renderNotebook();
  goToScene('north', false);

  // 기상 시 1인칭 눈꺼풀 서서히 뜨이는 연출 + 형광등 안정기 점등 사운드
  const wakeEl = $('wake-eyelid-layer');
  if (wakeEl) {
    wakeEl.classList.remove('opening');
    void wakeEl.offsetWidth;
    wakeEl.classList.add('opening');
    timers.wakeTimer = setTimeout(() => wakeEl.classList.remove('opening'), 1350);
  }
  window.horrorAudio.playFluorescentWake();

  const openMsg = !isLoopRetry
    ? '…자정이 넘었다.'
    : (metaState.loopCount === 2 ? '…또 자정이다.' : `…벌써 ${metaState.loopCount}번째 자정이다.`);
  showSubtitle(openMsg, 'normal', 3600);

  timers.clockInterval = setInterval(() => {
    if (!state.running) return;
    state.elapsedSec++;
    const mm = String(Math.floor(state.elapsedSec / 60)).padStart(2, '0');
    const ss = String(state.elapsedSec % 60).padStart(2, '0');
    $('clock-text').textContent = `${mm}:${ss}`;

    if (!state.clockStopped) {
      state.clockAngle = (state.clockAngle + 6) % 360;
      $('clock-second-hand').style.transform = `translateX(-50%) rotate(${state.clockAngle}deg)`;
      if (SCENE_META[state.scene].sector === 1) {
        window.horrorAudio.playTick(state.elapsedSec % 2 === 0);
      }
    }
    // 고침식 시 간헐적 손전등 미세 점멸 & 귓가 속삭임 환청
    if (state.corruption >= 60 && state.flashlightOn && state.elapsedSec % 11 === 0 && Math.random() < 0.5) {
      const hh = $('handheld-flashlight');
      if (hh) {
        hh.classList.add('sputter');
        setTimeout(() => hh.classList.remove('sputter'), 95);
      }
    }
    if (state.corruption >= 55 && !state.eyesClosed && state.elapsedSec % 23 === 0 && Math.random() < 0.45) {
      window.horrorAudio.playWhisperBreath();
    }
    // 복도/지하 또는 고침식 상태에서 아주 가끔 멀리 어딘가에서 어렴풋이 들리는 여자 비명·울음 잔향
    const secNow = SCENE_META[state.scene]?.sector || 1;
    if ((secNow >= 2 || state.corruption >= 45) && !state.eyesClosed && !isAnyModalOpen() && state.elapsedSec % 43 === 0 && Math.random() < 0.32) {
      window.horrorAudio.playDistantPhantomScream();
    }
    // 고침식 시 찰나의 HUD 시계 환각 & 서쪽 CCTV 모니터 미세 노이즈
    if (state.corruption >= 55 && !state.eyesClosed && state.elapsedSec % 17 === 0 && Math.random() < 0.45) {
      const ck = $('clock-text');
      if (ck) {
        const realText = `${mm}:${ss}`;
        ck.textContent = Math.random() < 0.5 ? '04:04' : '뒤를 봐';
        setTimeout(() => { if (state.running && ck) ck.textContent = realText; }, 230);
      }
    }
    if (state.corruption >= 65 && state.power.cctv && state.scene === 'west' && state.elapsedSec % 14 === 0 && Math.random() < 0.5) {
      const mini = $('cctv-mini-screen');
      if (mini) {
        mini.classList.add('glitch-flash');
        setTimeout(() => mini.classList.remove('glitch-flash'), 140);
      }
    }
    if (state.corruption >= 70 && !state.eyesClosed && !isAnyModalOpen() && state.elapsedSec % 16 === 0 && Math.random() < 0.45) {
      const stage = $('room-stage');
      if (stage) {
        stage.classList.remove('vhs-twitch');
        void stage.offsetWidth;
        stage.classList.add('vhs-twitch');
        setTimeout(() => stage.classList.remove('vhs-twitch'), 160);
      }
    }
    // 고침식(65%+) 서브리미널 원령 찰나 플래시 (0.11초 — "어?! 방금 뭐 지나갔어?!")
    if (state.corruption >= 65 && !state.eyesClosed && !isAnyModalOpen() && state.elapsedSec > 20 && state.elapsedSec % 53 === 0 && Math.random() < 0.55) {
      const ghostPick = Math.random() < 0.5 ? 'wraith' : 'patrol';
      triggerMicroScare(ghostPick, 115, true);
      window.horrorAudio.playWhisperBreath();
    }
    // 중앙 복도 끝을 찰나 스쳐 지나가는 정체불명의 원거리 그림자
    if (state.scene === 'corridor' && state.power.corridor && !state.eyesClosed && !isAnyModalOpen() && state.elapsedSec % 21 === 0 && Math.random() < 0.55) {
      const shad = $('corridor-distant-shadow');
      if (shad) {
        shad.classList.remove('passing');
        void shad.offsetWidth;
        shad.classList.add('passing');
      }
    }
    // 가끔 멀리서 들리는 폐병원 삐걱임 / 복도 물방울 / 노후 형광등 깜빡임
    if (state.elapsedSec % 29 === 0 && Math.random() < 0.65) {
      window.horrorAudio.playDistantCreak();
    }
    const sec = SCENE_META[state.scene]?.sector || 1;
    if ((sec === 2 || sec === 3) && state.elapsedSec % 13 === 0 && Math.random() < 0.55) {
      window.horrorAudio.playWaterDrip();
    }
    const lightsLive = sec === 1 ? state.power.light : (sec === 2 ? state.power.corridor : true);
    if (lightsLive && !state.emergencyActive && !state.eyesClosed && state.elapsedSec > 5 && state.elapsedSec % 19 === 0 && Math.random() < 0.65) {
      const fl = $('flicker-layer');
      if (fl) {
        fl.classList.remove('flickering');
        void fl.offsetWidth;
        fl.classList.add('flickering');
        window.horrorAudio.playFluorescentFlicker();
      }
    }
  }, 1000);

  // 첫 이상 현상은 여유롭게 시작
  scheduleNextAnomaly(true);
}

// =========================================================================
// 전역 입력 & 바깥 클릭 닫기
// =========================================================================
function initGlobalEvents() {
  $('btn-start').addEventListener('click', () => startRun(false));
  $('btn-retry-loop').addEventListener('click', () => startRun(true));
  $('btn-continue-loop').addEventListener('click', () => startRun(true));
  $('btn-play-again').addEventListener('click', () => {
    metaState.loopCount = 1;
    metaState.knownTruths.clear();
    metaState.notebook = [];
    startRun(false);
  });
  $('btn-to-title').addEventListener('click', () => {
    clearAllTimers();
    state.running = false;
    $('win-screen').classList.remove('active', 'ending-true', 'ending-bad');
    $('death-screen').classList.remove('active');
    $('game-container').classList.add('hidden');
    $('title-screen').classList.add('active');
    renderTitleEndings();
  });

  $('btn-turn-left').addEventListener('click', () => switchWall(-1));
  $('btn-turn-right').addEventListener('click', () => switchWall(1));

  $('btn-rulebook').addEventListener('click', () => {
    if (!state.running || state.eyesClosed) return;
    if ($('modal-rulebook').classList.contains('hidden')) {
      closeAllModals(true);
      openRulebook();
    } else {
      closeAllModals();
    }
  });

  $('btn-notebook').addEventListener('click', () => {
    if (!state.running || state.eyesClosed) return;
    if ($('modal-notebook').classList.contains('hidden')) {
      closeAllModals(true);
      window.horrorAudio.playPaper();
      const dot = $('nb-unread-dot');
      if (dot) dot.classList.add('hidden');
      renderNotebook();
      $('modal-notebook').classList.remove('hidden');
    } else {
      closeAllModals();
    }
  });

  const toggleMute = () => {
    const next = !window.horrorAudio.muted;
    window.horrorAudio.setMuted(next);
    const mBtn = $('btn-mute');
    if (mBtn) mBtn.classList.toggle('active-toggle', !next);
    try { localStorage.setItem('hanbit_ward04_muted', next ? '1' : '0'); } catch {}
  };
  $('btn-mute').addEventListener('click', toggleMute);
  try {
    if (localStorage.getItem('hanbit_ward04_muted') === '1') {
      window.horrorAudio.setMuted(true);
      const mBtn = $('btn-mute');
      if (mBtn) mBtn.classList.remove('active-toggle');
    }
  } catch {}

  // 수칙서 위에서 마우스/터치로 UV 빛줄기 추적
  const updatePaperUV = (clientX, clientY) => {
    const paper = $('rulebook-paper');
    if (!paper.classList.contains('uv-lit')) return;
    const rect = paper.getBoundingClientRect();
    paper.style.setProperty('--paper-mx', `${(clientX - rect.left).toFixed(1)}px`);
    paper.style.setProperty('--paper-my', `${(clientY - rect.top).toFixed(1)}px`);
  };
  $('rulebook-paper').addEventListener('mousemove', (e) => updatePaperUV(e.clientX, e.clientY));
  $('rulebook-paper').addEventListener('touchmove', (e) => {
    if (e.touches[0]) updatePaperUV(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  const toggleRoomLight = () => {
    if (!state.running || state.eyesClosed || SCENE_META[state.scene].sector !== 1) return;
    const limit = state.fuseInserted ? 2 : 1;
    if (state.power.light) {
      state.power.light = false;
      window.horrorAudio.playBreakerClunk(false);
    } else {
      if (getActivePowerCount() >= limit) {
        showSubtitle('전력이 부족하다.', 'warn', 2000);
        window.horrorAudio.playKeypadBeep(true);
        return;
      }
      state.power.light = true;
      window.horrorAudio.playBreakerClunk(true);
      window.horrorAudio.playFluorescentWake();
    }
    updateLightingAndHUD();
  };

  $('btn-room-light').addEventListener('click', toggleRoomLight);

  $('btn-flashlight').addEventListener('click', () => {
    if (!state.running || state.eyesClosed || !state.hasFlashlight) return;
    state.flashlightOn = !state.flashlightOn;
    window.horrorAudio.playFlashlightClick();
    updateLightingAndHUD();
  });

  $('btn-uv-mode').addEventListener('click', () => {
    if (!state.running || state.eyesClosed || !state.hasUVFilter) return;
    state.uvMode = !state.uvMode;
    if (state.uvMode) state.flashlightOn = true;
    window.horrorAudio.playFlashlightClick();
    updateLightingAndHUD();
  });

  const toggleRulebookUV = () => {
    if (!state.hasUVFilter) return;
    const paper = $('rulebook-paper');
    const lit = paper.classList.toggle('uv-lit');
    window.horrorAudio.playFlashlightClick();
    if (lit) {
      addNotebookEntry('rule8_uv', 'UV 제8조: 김 대리는 3년 전 지하 기록실에서 사망했다.', true);
    }
    updateLightingAndHUD();
  };
  $('btn-rulebook-uv').addEventListener('click', toggleRulebookUV);

  const eyeBtn = $('btn-close-eyes');
  let touchEyesActive = false;
  let mouseEyesActive = false;
  eyeBtn.addEventListener('mousedown', () => {
    mouseEyesActive = true;
    setEyesClosed(true);
  });
  window.addEventListener('mouseup', () => {
    if (mouseEyesActive) {
      mouseEyesActive = false;
      setEyesClosed(false);
    }
  });
  eyeBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    touchEyesActive = true;
    setEyesClosed(true);
  });
  eyeBtn.addEventListener('touchend', () => {
    touchEyesActive = false;
    setEyesClosed(false);
  });
  eyeBtn.addEventListener('touchcancel', () => {
    touchEyesActive = false;
    setEyesClosed(false);
  });
  window.addEventListener('touchend', () => {
    if (touchEyesActive) {
      touchEyesActive = false;
      setEyesClosed(false);
    }
  });
  window.addEventListener('touchcancel', () => {
    if (touchEyesActive) {
      touchEyesActive = false;
      setEyesClosed(false);
    }
  });

  // 프레임리스 모달: 바깥 어두운 영역 클릭 시 즉시 닫기
  ['modal-rulebook', 'modal-notebook', 'modal-inspect'].forEach((id) => {
    $(id).addEventListener('click', (e) => {
      if (e.target === $(id)) closeAllModals();
    });
  });

  let pointerX = window.innerWidth * 0.5;
  let pointerY = window.innerHeight * 0.5;

  const isCoarsePointer = typeof window.matchMedia === 'function'
    && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const dismissHint = document.querySelector('.inspect-dismiss-hint');
  if (dismissHint && isCoarsePointer) dismissHint.textContent = '바깥 영역을 눌러 닫기';

  const updatePointerAim = (clientX, clientY) => {
    pointerX = clientX;
    pointerY = clientY;
    const vp = $('room-viewport');
    const stage = $('room-stage');
    const stageRect = stage ? stage.getBoundingClientRect() : vp.getBoundingClientRect();

    // #darkness-layer는 #room-viewport 기준(100vw×100vh) → clientX/Y px 그대로 100% 정밀 고정
    vp.style.setProperty('--mx', `${clientX}px`);
    vp.style.setProperty('--my', `${clientY}px`);

    // .uv-wall-layer는 .room-stage 기준 → 스테이지 로컬 px 좌표로 정확히 일치
    vp.style.setProperty('--stage-mx', `${(clientX - stageRect.left).toFixed(1)}px`);
    vp.style.setProperty('--stage-my', `${(clientY - stageRect.top).toFixed(1)}px`);

    // 미세한 1인칭 시점 3D 입체 패럴랙스 + 대기 시차 (데스크톱 마우스 전용 — 모바일 성능 보호)
    const nx = clientX / window.innerWidth;
    const ny = clientY / window.innerHeight;
    if (stage && !isCoarsePointer) {
      stage.style.setProperty('--px', `${((0.5 - nx) * 16).toFixed(1)}px`);
      stage.style.setProperty('--py', `${((0.5 - ny) * 10).toFixed(1)}px`);
      stage.style.setProperty('--ry', `${((nx - 0.5) * 3.0).toFixed(2)}deg`);
      stage.style.setProperty('--rx', `${((0.5 - ny) * 2.0).toFixed(2)}deg`);
      vp.style.setProperty('--atmo-x', `${((0.5 - nx) * 28).toFixed(1)}px`);
      vp.style.setProperty('--atmo-y', `${((0.5 - ny) * 18).toFixed(1)}px`);
    }

    // 1인칭 손전등 손잡이 피벗(우하단)에서 커서 방향을 향해 정확히 조준 회전
    const pivotX = window.innerWidth - window.innerWidth * 0.11 - 44;
    const pivotY = window.innerHeight + 26;
    const dx = clientX - pivotX;
    const dy = clientY - pivotY;
    const rawDeg = Math.atan2(dx, -dy) * (180 / Math.PI);
    const clampedDeg = Math.max(-56, Math.min(20, rawDeg));
    vp.style.setProperty('--fl-aim', `${clampedDeg.toFixed(1)}deg`);
    vp.style.setProperty('--fl-shift-x', `${((nx - 0.5) * 18).toFixed(1)}px`);
    vp.style.setProperty('--fl-shift-y', `${((ny - 0.5) * 12).toFixed(1)}px`);
  };

  $('room-viewport').addEventListener('mousemove', (e) => updatePointerAim(e.clientX, e.clientY));

  // 모바일 터치 스와이프 시점 회전 + 빈 벽 탭 시 핫스팟 라벨 잠깐 표시 + 거울 시선 회피
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeTracking = false;
  let touchPeekTimer = null;

  $('room-viewport').addEventListener('touchstart', (e) => {
    if (window.horrorAudio && window.horrorAudio.ctx && window.horrorAudio.ctx.state === 'suspended') {
      window.horrorAudio.ctx.resume();
    }
    if (!e.touches[0]) return;
    const t = e.touches[0];
    updatePointerAim(t.clientX, t.clientY);
    if (state.inspectingMirror && e.target && typeof e.target.closest === 'function'
      && !e.target.closest('#obj-mirror') && !e.target.closest('#obj-w302-mirror')) {
      stopMirrorWatch();
    }
    if (state.running && !state.eyesClosed && !isAnyModalOpen()) {
      swipeStartX = t.clientX;
      swipeStartY = t.clientY;
      swipeTracking = true;
    }
  }, { passive: true });

  $('room-viewport').addEventListener('touchmove', (e) => {
    if (e.touches[0]) updatePointerAim(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  $('room-viewport').addEventListener('touchend', (e) => {
    if (!swipeTracking || !e.changedTouches || !e.changedTouches[0]) return;
    swipeTracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartX;
    const dy = t.clientY - swipeStartY;
    if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      if (SCENE_META[state.scene]?.sector === 1) {
        switchWall(dx < 0 ? 1 : -1);
      }
      return;
    }
    // 빈 벽을 짧게 탭하면 1.7초간 상호작용 오브젝트 이름만 은은하게 표시
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && e.target && typeof e.target.closest === 'function'
      && !e.target.closest('.room-obj') && !e.target.closest('button') && !e.target.closest('.inv-slot')) {
      const stage = $('room-stage');
      if (stage) {
        stage.classList.add('touch-peek');
        clearTimeout(touchPeekTimer);
        touchPeekTimer = setTimeout(() => stage.classList.remove('touch-peek'), 1700);
      }
    }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && window.horrorAudio?.ctx?.state === 'suspended') {
      window.horrorAudio.ctx.resume();
    }
  });

  // 실시간 부유 먼지 입자 엔진 (손전등 빛줄기·UV 빔을 통과할 때 입체적으로 반짝임)
  (function initDustParticles() {
    const canvas = $('dust-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const moteCount = window.innerWidth <= 900 ? 22 : 48;
    const motes = Array.from({ length: moteCount }, () => {
      const z = 0.45 + Math.random() * 1.25; // 3D 원근 깊이 (가까울수록 크고 빠르며 시차가 큼)
      return {
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        z,
        r: (0.65 + Math.random() * 1.25) * z,
        vx: (Math.random() - 0.5) * 0.22 * z,
        vy: (-0.05 - Math.random() * 0.16) * z,
        phase: Math.random() * Math.PI * 2
      };
    });

    const tick = (t) => {
      requestAnimationFrame(tick);
      if (!state.running || state.eyesClosed || isAnyModalOpen()) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const flOn = state.flashlightOn;
      const uvOn = state.uvMode;
      const baseAlpha = flOn ? 0.08 : 0.14;
      const camOffsetX = isCoarsePointer ? 0 : (0.5 - pointerX / Math.max(1, canvas.width)) * 22;
      const camOffsetY = isCoarsePointer ? 0 : (0.5 - pointerY / Math.max(1, canvas.height)) * 14;

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx + Math.sin(t * 0.0007 + m.phase) * 0.12 * m.z;
        m.y += m.vy;
        if (m.y < -12) { m.y = canvas.height + 12; m.x = Math.random() * canvas.width; }
        if (m.x < -12) m.x = canvas.width + 12;
        if (m.x > canvas.width + 12) m.x = -12;

        const drawX = m.x + camOffsetX * (m.z - 0.7);
        const drawY = m.y + camOffsetY * (m.z - 0.7);

        let alpha = baseAlpha * (0.45 + 0.4 * Math.sin(t * 0.0018 + m.phase)) * Math.min(1.1, m.z * 0.78);
        let col = '210, 224, 218';

        if (flOn) {
          const dist = Math.hypot(drawX - pointerX, drawY - pointerY);
          const radius = uvOn ? 215 : 265;
          if (dist < radius) {
            const boost = 1 - dist / radius;
            alpha = Math.min(0.66, alpha + boost * boost * 0.54);
            col = uvOn ? '216, 180, 254' : '255, 244, 212';
          }
        }

        ctx.fillStyle = `rgba(${col}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(drawX, drawY, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    requestAnimationFrame(tick);
  })();

  window.addEventListener('keydown', (e) => {
    if (!state.running) {
      if (e.key === 'Enter' && $('title-screen').classList.contains('active')) {
        startRun(false);
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      if (!e.repeat) setEyesClosed(true);
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      if (state.eyesClosed) return;
      if ($('modal-rulebook').classList.contains('hidden')) {
        closeAllModals(true);
        openRulebook();
      } else {
        closeAllModals();
      }
      return;
    }
    if (e.code === 'Escape') {
      if (state.eyesClosed) return;
      closeAllModals();
      return;
    }
    if (state.eyesClosed) return;
    if (e.key === 'm' || e.key === 'M') {
      toggleMute();
      return;
    }
    if (activeModalKeyHandler && !$('modal-inspect').classList.contains('hidden')) {
      activeModalKeyHandler(e);
      return;
    }
    if (e.key === 'a' || e.key === 'A' || e.code === 'ArrowLeft') {
      switchWall(-1);
    } else if (e.key === 'd' || e.key === 'D' || e.code === 'ArrowRight') {
      switchWall(1);
    } else if (e.key === 'l' || e.key === 'L') {
      toggleRoomLight();
    } else if (e.key === 'f' || e.key === 'F') {
      if (!state.hasFlashlight) {
        showSubtitle('손전등이 없다.', 'normal', 1800);
        return;
      }
      state.flashlightOn = !state.flashlightOn;
      window.horrorAudio.playFlashlightClick();
      updateLightingAndHUD();
    } else if (e.key === 'u' || e.key === 'U') {
      if (!state.hasUVFilter) return;
      if (!$('modal-rulebook').classList.contains('hidden')) {
        toggleRulebookUV();
        return;
      }
      state.uvMode = !state.uvMode;
      if (state.uvMode) state.flashlightOn = true;
      window.horrorAudio.playFlashlightClick();
      updateLightingAndHUD();
    } else if (e.key === 'n' || e.key === 'N') {
      if ($('modal-notebook').classList.contains('hidden')) {
        closeAllModals(true);
        window.horrorAudio.playPaper();
        const dot = $('nb-unread-dot');
        if (dot) dot.classList.add('hidden');
        renderNotebook();
        $('modal-notebook').classList.remove('hidden');
      } else {
        closeAllModals();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') setEyesClosed(false);
  });
  window.addEventListener('blur', () => setEyesClosed(false));

  bindRoomInteractions();
  renderTitleEndings();
  preloadGameAssets();
}

// 백그라운드 2단계 이미지 프리로드 + decode() 캐싱 (웹에서 팝업 클릭 시 0ms 즉각 표시)
const PRELOADED_IMAGE_CACHE = [];
function preloadGameAssets() {
  if (typeof Image !== 'function') return;
  const loadBatch = (list) => {
    list.forEach((file) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = `assets/${file}`;
      if (typeof img.decode === 'function') img.decode().catch(() => {});
      PRELOADED_IMAGE_CACHE.push(img);
    });
  };
  const tier1 = [
    'bg_title_hero.jpg',
    'wall_north.jpg', 'wall_east.jpg', 'wall_south.jpg', 'wall_west.jpg',
    'prop_hospital_paper.jpg', 'prop_notebook_open.jpg', 'prop_cabinet_bottom.jpg',
    'prop_breaker_panel.jpg', 'prop_radio_front.jpg', 'prop_safe_keypad.jpg',
    'prop_cctv_monitor.jpg', 'prop_drawer_open.jpg', 'prop_drawer_memo.jpg',
    'prop_frame_back.jpg', 'prop_frame1_back.jpg',
    'prop_under_desk.jpg', 'prop_red_dossier.jpg', 'prop_cursed_dossier.jpg',
    'prop_photo_scratched.jpg', 'prop_keycard.jpg',
    'cctv_ch1.jpg', 'cctv_ch2.jpg', 'cctv_ch3.jpg', 'entity_cctv4.jpg', 'entity_mirror.jpg',
    'item_flashlight.png', 'item_fuse.png', 'item_key_ward302.png'
  ];
  const tier2 = [
    'bg_corridor.jpg', 'bg_ward302.jpg', 'bg_ward302_open.jpg', 'bg_basement.jpg',
    'prop_elevator_panel.jpg', 'prop_reception_drawer.jpg', 'prop_medical_clipboard.jpg',
    'prop_wall_peel_302.jpg', 'prop_medicine_bottles.jpg',
    'prop_cassette_deck.jpg', 'prop_pa_console.jpg',
    'prop_reel_tape.jpg', 'entity_patrol.jpg', 'entity_wraith.jpg', 'entity_crowd.jpg', 'entity_knock.jpg',
    'bg_ending_loop.jpg', 'bg_ending_dawn.jpg', 'bg_ending_bad.jpg'
  ];
  loadBatch(tier1);
  setTimeout(() => loadBatch(tier2), 1400);
}

window.addEventListener('DOMContentLoaded', initGlobalEvents);
