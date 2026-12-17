// =========================================================================
// Web Audio API 기반 절차적 호러 사운드 & 사물 맞춤 폴리(Foley) 엔진 (v3.0)
// =========================================================================
class HorrorAudio {
  constructor() {
    this.ctx = null;
    this.humOsc = null;
    this.humGain = null;
    this.airSource = null;
    this.airGain = null;
    // 구역 3 지하 릴 테이프 연속 구동음
    this.reelOsc = null;
    this.reelGain = null;
    // 고침식 미세 이명(tinnitus)
    this.tinnitusOsc = null;
    this.tinnitusGain = null;
    // 무전기 실시간 연속 치지직 + 이종(헤테로다인) 튜닝 엔진
    this.radioNodes = null;
    this.currentSector = 1;
    this.facingWallIdx = 0; // 0:North, 1:East, 2:South, 3:West
    this.muted = false;
    this.reverbNode = null;
    this.reverbGain = null;
    // 실제 한국어 음성 & 여성 비명/호러 임팩트 샘플 뱅크
    this.samples = {};
    this.loadingSamples = false;
    this.activeVoiceSource = null;
    this.distCurve = null;
    // 게임오버 시네마틱 3단계 사운드(잔향 드론·타이머) 정리용
    this.deathNodes = null;
    this.deathTimers = [];
    // 원거리 여성 비명/울음 환청 최소 쿨다운 (너무 자주 나오지 않도록 75초 제한)
    this.lastDistantScreamAt = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);
    this.out = this.masterGain;
    this.initRoomReverb();
    this.startHum();
    this.startRoomAir();
    this.preloadAudioSamples();
  }

  // 실제 MP3 음성·비명·호러 SFX 백그라운드 프리로드 (모바일 iOS Safari 완벽 호환)
  preloadAudioSamples() {
    if (this.loadingSamples || !this.ctx || typeof fetch !== 'function') return;
    this.loadingSamples = true;
    const manifest = {
      scream_female: 'assets/sfx/sfx_scream_female.mp3',
      woman_cry:     'assets/sfx/sfx_woman_cry.mp3',
      horror_sting:  'assets/sfx/sfx_horror_sting.mp3',
      horror_impact: 'assets/sfx/sfx_horror_impact.mp3',
      horror_hit:    'assets/sfx/sfx_horror_hit.mp3'
    };
    Object.entries(manifest).forEach(([key, url]) => {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
        .then((buf) => { if (buf) this.samples[key] = buf; })
        .catch(() => {});
    });
  }

  getDistortionCurve(amount = 24) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  stopVoice() {
    if (this.activeVoiceSource) {
      try { this.activeVoiceSource.stop(); } catch {}
      this.activeVoiceSource = null;
    }
  }

  // 아날로그 전화기·무전기·카세트·철문 너머 실시간 DSP 필터를 거친 샘플 재생
  playSample(key, opts = {}) {
    if (!this.ctx || this.muted) return false;
    const buf = this.samples[key];
    if (!buf) return false;
    const {
      volume = 0.65,
      rate = 1.0,
      filter = 'raw',
      reverbSend = 0.35,
      sourceWallIdx = null,
      pan = null,
      isVoice = false,
      offset = 0,
      duration = null
    } = opts;

    if (isVoice) this.stopVoice();

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    let head = src;
    if (filter === 'telephone' || filter === 'intercom_whisper' || filter === 'radio' || filter === 'tape') {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = filter === 'intercom_whisper' ? 520 : (filter === 'radio' ? 440 : (filter === 'tape' ? 300 : 360));
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = filter === 'intercom_whisper' ? 1320 : (filter === 'radio' ? 1480 : (filter === 'tape' ? 1120 : 1240));
      bp.Q.value = filter === 'intercom_whisper' ? 2.1 : (filter === 'radio' ? 1.65 : 1.2);
      head.connect(hp);
      hp.connect(bp);
      head = bp;
      if (typeof this.ctx.createWaveShaper === 'function') {
        const ws = this.ctx.createWaveShaper();
        ws.curve = this.getDistortionCurve(filter === 'intercom_whisper' ? 38 : (filter === 'radio' ? 34 : 20));
        head.connect(ws);
        head = ws;
      }
      if (filter === 'tape' || filter === 'intercom_whisper') {
        // 카세트/구식 인터폰 미세 피치 떨림 (TTS 평탄함 제거)
        const lfo = this.ctx.createOscillator();
        const lfoG = this.ctx.createGain();
        lfo.frequency.value = filter === 'intercom_whisper' ? 4.2 : 2.1;
        lfoG.gain.value = filter === 'intercom_whisper' ? 0.012 : 0.018;
        lfo.connect(lfoG);
        lfoG.connect(src.playbackRate);
        lfo.start(now);
        lfo.stop(now + (buf.duration / Math.max(0.5, rate)) + 0.2);
      }
      // 인터폰/무전기 재생 중 얇은 아날로그 회선 잡음·숨결 레이어를 바닥에 깔아 실제 수화기 질감 부여
      if (filter === 'intercom_whisper' || filter === 'radio') {
        const hDur = Math.min(6.5, (buf.duration / Math.max(0.5, rate)) + 0.25);
        const hLen = Math.floor(this.ctx.sampleRate * hDur);
        const hBuf = this.ctx.createBuffer(1, hLen, this.ctx.sampleRate);
        const hd = hBuf.getChannelData(0);
        for (let i = 0; i < hLen; i++) {
          let s = (Math.random() * 2 - 1) * 0.45;
          if (Math.random() < 0.003) s += (Math.random() * 2 - 1) * 1.4;
          hd[i] = Math.max(-1, Math.min(1, s));
        }
        const hSrc = this.ctx.createBufferSource();
        hSrc.buffer = hBuf;
        const hBp = this.ctx.createBiquadFilter();
        hBp.type = 'bandpass';
        hBp.frequency.value = filter === 'intercom_whisper' ? 1650 : 1850;
        hBp.Q.value = 1.6;
        const hG = this.ctx.createGain();
        hG.gain.setValueAtTime(0.001, now);
        hG.gain.linearRampToValueAtTime(filter === 'intercom_whisper' ? 0.038 : 0.028, now + 0.08);
        hG.gain.setValueAtTime(filter === 'intercom_whisper' ? 0.038 : 0.028, now + Math.max(0.12, hDur - 0.18));
        hG.gain.exponentialRampToValueAtTime(0.0005, now + hDur);
        hSrc.connect(hBp);
        hBp.connect(hG);
        hG.connect(this.out);
        hSrc.start(now);
      }
    } else if (filter === 'behind_door') {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 720;
      lp.Q.value = 1.25;
      head.connect(lp);
      head = lp;
    } else if (filter === 'distant_cry') {
      // 벽 너머 먼 복도에서 어렴풋이 번져 들리는 거리 감쇠 필터
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 960;
      bp.Q.value = 1.35;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1780;
      head.connect(bp);
      bp.connect(lp);
      head = lp;
    }

    const sp = this.createSpatialTarget(sourceWallIdx, pan, reverbSend);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume * sp.gainScale, now);
    // 무전기/인터폰 신호가 미세하게 출렁이는 아날로그 페이딩
    if (filter === 'radio' || filter === 'intercom_whisper') {
      const durEst = Math.min(6.0, buf.duration / Math.max(0.5, rate));
      for (let t = 0.45; t < durEst - 0.25; t += 0.72) {
        if (Math.random() < 0.42) {
          gain.gain.setValueAtTime(volume * sp.gainScale * 0.48, now + t);
          gain.gain.linearRampToValueAtTime(volume * sp.gainScale, now + t + 0.14);
        }
      }
    }
    head.connect(gain);
    gain.connect(sp.input);

    if (isVoice) {
      this.activeVoiceSource = src;
      src.onended = () => {
        if (this.activeVoiceSource === src) this.activeVoiceSource = null;
      };
    }

    if (duration !== null) src.start(now, offset, duration);
    else src.start(now, offset);
    return true;
  }

  // 수화기·전화선 특유의 아날로그 회선 험 + 정전기 크래클 + 숨 죽인 속삭임 호흡 (TTS 기계음 완전 제거)
  playIntercomVoice(isTrap = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = isTrap ? 2.5 : 2.3;

    // 1) 낡은 병원 내선 전화 회선 험(60/180Hz) + 카본 마이크 정전기 히스
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.min(1, t * 14) * Math.min(1, (1 - t) * 10);
      let s = (Math.random() * 2 - 1) * 0.42;
      if (Math.random() < 0.004) s += (Math.random() * 2 - 1) * 1.6;
      d[i] = Math.max(-1, Math.min(1, s)) * env;
    }
    const lineSrc = this.ctx.createBufferSource();
    lineSrc.buffer = buf;
    const lineBp = this.ctx.createBiquadFilter();
    lineBp.type = 'bandpass';
    lineBp.frequency.value = isTrap ? 1350 : 1720;
    lineBp.Q.value = 1.9;
    const lineG = this.ctx.createGain();
    lineG.gain.setValueAtTime(0.055, now);
    lineSrc.connect(lineBp);
    lineBp.connect(lineG);
    lineG.connect(this.out);
    lineSrc.start(now);

    if (isTrap) {
      // 3회+ 함정: 수화기 바로 앞에서 길고 축축하게 내쉬는 호흡 + 서늘한 전화선 하울링 피드백
      [0.12, 1.05].forEach((offset, idx) => {
        const bDur = idx === 0 ? 0.78 : 1.1;
        const bLen = Math.floor(this.ctx.sampleRate * bDur);
        const bBuf = this.ctx.createBuffer(1, bLen, this.ctx.sampleRate);
        const bd = bBuf.getChannelData(0);
        for (let i = 0; i < bLen; i++) {
          const p = i / bLen;
          bd[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI);
        }
        const bSrc = this.ctx.createBufferSource();
        bSrc.buffer = bBuf;
        const bBp = this.ctx.createBiquadFilter();
        bBp.type = 'bandpass';
        bBp.frequency.setValueAtTime(idx === 0 ? 920 : 1180, now + offset);
        bBp.frequency.exponentialRampToValueAtTime(540, now + offset + bDur);
        bBp.Q.value = 4.2;
        const bG = this.ctx.createGain();
        bG.gain.setValueAtTime(idx === 0 ? 0.13 : 0.16, now + offset);
        bG.gain.exponentialRampToValueAtTime(0.0008, now + offset + bDur);
        bSrc.connect(bBp);
        bBp.connect(bG);
        bG.connect(this.out);
        bSrc.start(now + offset);
      });

      // 기분 나쁜 수화기 피드백 하울링
      const fb = this.ctx.createOscillator();
      const fbG = this.ctx.createGain();
      fb.type = 'sine';
      fb.frequency.setValueAtTime(1920, now + 0.55);
      fb.frequency.exponentialRampToValueAtTime(1640, now + 2.2);
      fbG.gain.setValueAtTime(0.0004, now + 0.55);
      fbG.gain.linearRampToValueAtTime(0.022, now + 1.25);
      fbG.gain.exponentialRampToValueAtTime(0.0004, now + 2.35);
      fb.connect(fbG);
      fbG.connect(this.out);
      fb.start(now + 0.55);
      fb.stop(now + 2.4);
      return;
    }

    // 2회 힌트 수신: 잡음 속에 묻혀 숨 죽여 다급히 속삭이는 비언어적 호흡 리듬 + 통화 종료 릴레이 뚝!
    const bursts = [
      { d: 0.14, dur: 0.28, f: 1620 },
      { d: 0.54, dur: 0.24, f: 1940 },
      { d: 0.92, dur: 0.34, f: 1480 },
      { d: 1.42, dur: 0.36, f: 1760 }
    ];
    bursts.forEach((b) => {
      const bLen = Math.floor(this.ctx.sampleRate * b.dur);
      const bBuf = this.ctx.createBuffer(1, bLen, this.ctx.sampleRate);
      const bd = bBuf.getChannelData(0);
      for (let i = 0; i < bLen; i++) {
        const p = i / bLen;
        bd[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI);
      }
      const bSrc = this.ctx.createBufferSource();
      bSrc.buffer = bBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(b.f, now + b.d);
      bp.frequency.linearRampToValueAtTime(b.f * 0.78, now + b.d + b.dur);
      bp.Q.value = 5.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, now + b.d);
      g.gain.exponentialRampToValueAtTime(0.0008, now + b.d + b.dur);
      bSrc.connect(bp);
      bp.connect(g);
      g.connect(this.out);
      bSrc.start(now + b.d);
    });
    // 통화 끊김 릴레이 '뚝'
    setTimeout(() => { if (this.ctx && !this.muted) this.playClick(320); }, 2050);
  }

  // 복도 공중전화: 음정이 미세하게 일그러져 내려앉는 병원 구내 안내 차임 + 공허한 스피커 잔향
  playPayphoneVoice() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, -0.35, 0.78);
    // 뒤틀린 병원 안내 차임 3음 (C5 → G4 → 서서히 처지는 E4)
    [
      { d: 0.05, f1: 523.2, f2: 512.0, dur: 0.55 },
      { d: 0.42, f1: 392.0, f2: 378.0, dur: 0.62 },
      { d: 0.82, f1: 329.6, f2: 304.0, dur: 1.15 }
    ].forEach((n) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f1, now + n.d);
      osc.frequency.linearRampToValueAtTime(n.f2, now + n.d + n.dur);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1050;
      bp.Q.value = 1.4;
      g.gain.setValueAtTime(0.001, now + n.d);
      g.gain.linearRampToValueAtTime(0.068, now + n.d + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0005, now + n.d + n.dur);
      osc.connect(bp);
      bp.connect(g);
      g.connect(sp.input);
      osc.start(now + n.d);
      osc.stop(now + n.d + n.dur + 0.05);
    });
    setTimeout(() => { if (this.ctx && !this.muted) this.playRadioVoiceMurmur(false); }, 650);
  }

  // 출입문 노크 시: 기계 음성 제거 → 철문 너머 문틈으로 스미는 낮은 숨결 & 옷깃 스침만 유지
  playKnockVoice() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(0, 0, 0.68);
    const dur = 0.85;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055 * sp.gainScale, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(lp);
    lp.connect(g);
    g.connect(sp.input);
    src.start(now);
  }

  // 김 대리 104.2MHz 무전기: 기계 낭독 제거 → 스퀠치 + 아날로그 전파 잡음 속 뭉개진 교신음
  playKimRadioVoice() {
    if (!this.ctx || this.muted) return;
    this.playRadioSquelch(true);
    setTimeout(() => {
      if (this.ctx && !this.muted) this.playRadioVoiceMurmur(false);
    }, 110);
  }

  // 지하 김 대리 유언 카세트: 기계 낭독 제거 → 낡은 테이프 히스 + 뭉개진 아날로그 녹음 웅얼거림
  playKimTapeVoice() {
    if (!this.ctx || this.muted) return;
    this.playRadioVoiceMurmur(true);
  }

  // 실제 여성 비명 / 단발 공포 비명 / 먼 복도 여자 울음소리 (미로드 시 절차적 포먼트 비명 폴백)
  playFemaleScream(mode = 'full') {
    if (!this.ctx || this.muted) return;
    if (mode === 'cry') {
      const pan = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.4);
      const ok = this.playSample('woman_cry', {
        volume: 0.24, rate: 0.92, filter: 'distant_cry', reverbSend: 0.88, pan
      });
      if (!ok) this.playWhisperBreath();
      return;
    }
    if (mode === 'short') {
      const ok = this.playSample('scream_short', {
        volume: 0.58, rate: 1.04, filter: 'raw', reverbSend: 0.52
      });
      if (ok) return;
    } else {
      const ok = this.playSample('scream_female', {
        volume: 0.68, rate: 0.98, filter: 'raw', reverbSend: 0.56
      });
      if (ok) return;
    }
    // 오프라인/로딩 전 절차적 여성 비명 포먼트 폴백
    const now = this.ctx.currentTime;
    const dur = mode === 'short' ? 0.55 : 1.15;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.linearRampToValueAtTime(1040, now + dur * 0.25);
    osc.frequency.exponentialRampToValueAtTime(520, now + dur);
    const vib = this.ctx.createOscillator();
    const vibG = this.ctx.createGain();
    vib.frequency.value = 26;
    vibG.gain.value = 34;
    vib.connect(vibG);
    vibG.connect(osc.frequency);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 2.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    const sp = this.createSpatialTarget(null, 0, 0.58);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(sp.input);
    osc.start(now);
    vib.start(now);
    osc.stop(now + dur + 0.04);
    vib.stop(now + dur + 0.04);
  }

  // 워터폰/활로 긁은 금속 불협화음 공포음 (기존 '뷩' 사운드 완전 대체)
  playBowedMetalScreech(intensity = 0.7, dur = 1.45) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, (Math.random() - 0.5) * 0.45, 0.78);
    const ratios = [1, 1.414, 2.31, 3.17];
    const base = 610 + Math.random() * 140;
    ratios.forEach((r, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const f0 = base * r;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * (idx % 2 === 0 ? 1.14 : 0.89), now + dur);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f0;
      bp.Q.value = 5.5;
      const peak = (0.042 * intensity) / (idx * 0.7 + 1);
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.08 + idx * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + dur);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(sp.input);
      osc.start(now);
      osc.stop(now + dur + 0.06);
    });
  }

  // 절차적 스테레오 공간 잔향(Convolver Reverb) — 병동 타일/복도/지하 콘크리트 울림 구현
  initRoomReverb() {
    if (!this.ctx || typeof this.ctx.createConvolver !== 'function') return;
    try {
      const dur = 1.85;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const decay = Math.pow(1 - t, 2.75);
          const white = Math.random() * 2 - 1;
          lp = lp * 0.62 + white * 0.38;
          // 초기 반사음(Early reflections) 미세 강조
          const early = (i === Math.floor(this.ctx.sampleRate * (0.018 + ch * 0.007)) || i === Math.floor(this.ctx.sampleRate * (0.041 + ch * 0.011))) ? 0.85 : 0;
          data[i] = (lp * decay * 0.55) + early * 0.25;
        }
      }
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = ir;
      const tone = this.ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 2200;
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.value = 0.16;
      this.reverbNode.connect(tone);
      tone.connect(this.reverbGain);
      this.reverbGain.connect(this.out);
    } catch {}
  }

  setFacingWall(wallIdx) {
    this.facingWallIdx = ((wallIdx % 4) + 4) % 4;
  }

  // 현재 바라보는 벽(facingWallIdx) 기준으로 특정 벽(sourceWallIdx) 소리의 좌/우/뒤 3D 위치 계산
  // diff: 0=정면, 1=오른쪽(+0.85), 2=등 뒤(0, 저역 먹먹함), 3=왼쪽(-0.85)
  createSpatialTarget(sourceWallIdx = null, explicitPan = null, reverbSend = 0.35) {
    if (!this.ctx) return { input: this.out, gainScale: 1 };
    let pan = explicitPan !== null ? explicitPan : 0;
    let isBehind = false;
    let gainScale = 1;

    if (sourceWallIdx !== null && this.currentSector === 1) {
      const diff = ((sourceWallIdx - this.facingWallIdx) % 4 + 4) % 4;
      if (diff === 1) { pan = 0.86; gainScale = 0.86; }
      else if (diff === 3) { pan = -0.86; gainScale = 0.86; }
      else if (diff === 2) { pan = (explicitPan || 0) * -0.4; isBehind = true; gainScale = 0.68; }
      else { pan = explicitPan || 0; gainScale = 1.0; }
    }

    let headNode = null;
    let tailNode = null;

    if (isBehind) {
      const rearLp = this.ctx.createBiquadFilter();
      rearLp.type = 'lowpass';
      rearLp.frequency.value = 1050;
      headNode = rearLp;
      tailNode = rearLp;
    }

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      if (tailNode) tailNode.connect(panner);
      else headNode = panner;
      tailNode = panner;
    }

    if (!headNode) {
      const pass = this.ctx.createGain();
      pass.gain.value = 1;
      headNode = pass;
      tailNode = pass;
    }

    tailNode.connect(this.out);
    if (this.reverbNode && reverbSend > 0) {
      const wet = this.ctx.createGain();
      wet.gain.value = isBehind ? Math.min(1, reverbSend * 1.4) : reverbSend;
      tailNode.connect(wet);
      wet.connect(this.reverbNode);
    }

    return { input: headNode, gainScale };
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.04);
    }
  }

  // CCTV 2번 30초 전 녹화 속 아득한 원거리 키패드 비프음
  playDistantBeep() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1120;
    bp.type = 'bandpass';
    bp.frequency.value = 1120;
    bp.Q.value = 3;
    gain.gain.setValueAtTime(0.016, now);
    gain.gain.exponentialRampToValueAtTime(0.0004, now + 0.05);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // 302호 약병 장착/교환 시: 유리 맑은 울림 + 액체 찰랑 + 철제 선반 착지 틱
  playBottleLock() {
    if (!this.ctx) return;
    this.playGlassClink();
    const now = this.ctx.currentTime;
    // 액체 찰랑임(bandpass sweep)
    const dur = 0.14;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now + 0.03);
    bp.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    bp.Q.value = 4.5;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.045, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now + 0.03);
    setTimeout(() => this.playMetalTap(), 55);
  }

  // 형광등 60Hz 미세 윙 소리
  startHum() {
    if (!this.ctx || this.humOsc) return;
    this.humOsc = this.ctx.createOscillator();
    this.humGain = this.ctx.createGain();
    this.humOsc.type = 'sawtooth';
    this.humOsc.frequency.value = 60;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 135;

    this.humGain.gain.value = 0.014;
    this.humOsc.connect(filter);
    filter.connect(this.humGain);
    this.humGain.connect(this.out);
    this.humOsc.start();
  }

  // 폐병원 특유의 멀리서 울리는 공조/바람 저주파 룸톤
  startRoomAir() {
    if (!this.ctx || this.airSource) return;
    const len = this.ctx.sampleRate * 4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      d[i] = last * 2.2;
    }
    this.airSource = this.ctx.createBufferSource();
    this.airSource.buffer = buf;
    this.airSource.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    this.airFilter = lp;

    this.airGain = this.ctx.createGain();
    this.airGain.gain.value = 0.032;

    this.airSource.connect(lp);
    lp.connect(this.airGain);
    this.airGain.connect(this.out);
    this.airSource.start();
  }

  // 눈 감기 시 부드러운 고요 전환 (귀 먹먹하게 막히는 저역 노이즈 제거)
  setEyesMuffle(closed) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.airFilter) {
      const targetFreq = closed ? 175 : ({ 1: 200, 2: 340, 3: 135 }[this.currentSector] || 200);
      this.airFilter.frequency.setTargetAtTime(targetFreq, now, 0.16);
    }
  }

  // 제1조 시계 멈춤 시 방 안 공기가 푹 가라앉는 듯한 진공 정적 압력
  setStillnessPressure(active) {
    if (!this.ctx || !this.airGain) return;
    const now = this.ctx.currentTime;
    const base = { 1: 0.030, 2: 0.044, 3: 0.052 }[this.currentSector] || 0.030;
    this.airGain.gain.setTargetAtTime(active ? 0.009 : base, now, 0.35);
  }

  // 형광등 안정기 점등 팅-찌직 워밍업 (기상 연출 / 실내등 재점등)
  playFluorescentWake() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.18, 0.31].forEach((d, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 2 ? 1480 : 2100, now + d);
      osc.frequency.exponentialRampToValueAtTime(340, now + d + 0.028);
      gain.gain.setValueAtTime(idx === 2 ? 0.035 : 0.022, now + d);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + d + 0.034);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now + d);
      osc.stop(now + d + 0.04);
    });
    this.playFluorescentFlicker();
  }

  // 붉은 기밀 서류 폭발 시 광기 어린 볼펜 긁힘 연타음
  playFrenziedScratch() {
    if (!this.ctx || this.muted) return;
    const offsets = [0, 0.09, 0.17, 0.28, 0.36, 0.45, 0.56, 0.66, 0.78, 0.90];
    offsets.forEach((d, idx) => {
      const now = this.ctx.currentTime + d;
      const dur = 0.055 + (idx % 3) * 0.015;
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100 + (idx % 4) * 420, now);
      bp.Q.value = 3.6;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.052, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.out);
      src.start(now);
    });
  }

  // 104.2MHz 무전기 / 카세트 테이프 너머 잡음 속에 파묻힌 아날로그 교신음 (버징 톱니파 제거)
  playRadioVoiceMurmur(isTape = false) {
    if (!this.ctx || this.muted) return;
    const syllables = isTape
      ? [
          { d: 0.0,  dur: 0.16, f1: 520, f2: 1420 },
          { d: 0.21, dur: 0.13, f1: 680, f2: 1780 },
          { d: 0.40, dur: 0.22, f1: 460, f2: 1260 },
          { d: 0.72, dur: 0.15, f1: 610, f2: 1620 },
          { d: 0.94, dur: 0.20, f1: 490, f2: 1340 },
          { d: 1.24, dur: 0.18, f1: 560, f2: 1510 }
        ]
      : [
          { d: 0.0,  dur: 0.15, f1: 580, f2: 1580 },
          { d: 0.22, dur: 0.19, f1: 490, f2: 1320 },
          { d: 0.50, dur: 0.14, f1: 660, f2: 1740 },
          { d: 0.74, dur: 0.21, f1: 520, f2: 1410 }
        ];
    syllables.forEach((s) => {
      const now = this.ctx.currentTime + s.d;
      const len = Math.floor(this.ctx.sampleRate * s.dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const p = i / len;
        const env = Math.sin(p * Math.PI);
        // 성대 떨림 + 아날로그 회선 크래클 혼합
        const glottal = 0.55 + 0.45 * Math.sin((i / this.ctx.sampleRate) * 2 * Math.PI * (isTape ? 118 : 134));
        const crackle = Math.random() < 0.008 ? 1.8 : 0.75;
        data[i] = (Math.random() * 2 - 1) * env * glottal * crackle;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      // 2중 포먼트 대역통과 (가사가 들리지 않되 사람 교신 억양만 감도는 아날로그 대역)
      const bp1 = this.ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(s.f1, now);
      bp1.frequency.linearRampToValueAtTime(s.f1 * 0.86, now + s.dur);
      bp1.Q.value = 3.8;

      const bp2 = this.ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.setValueAtTime(s.f2, now);
      bp2.frequency.linearRampToValueAtTime(s.f2 * 0.9, now + s.dur);
      bp2.Q.value = 4.6;

      const g1 = this.ctx.createGain();
      const g2 = this.ctx.createGain();
      g1.gain.setValueAtTime(isTape ? 0.085 : 0.068, now);
      g1.gain.exponentialRampToValueAtTime(0.0008, now + s.dur);
      g2.gain.setValueAtTime(isTape ? 0.055 : 0.048, now);
      g2.gain.exponentialRampToValueAtTime(0.0008, now + s.dur);

      src.connect(bp1);
      src.connect(bp2);
      bp1.connect(g1);
      bp2.connect(g2);
      g1.connect(this.out);
      g2.connect(this.out);
      src.start(now);
    });
  }

  // 진엔딩 B: 지상 해치 개방 시 실내 윙음/공조음 정지 + 차가운 새벽 바람 & 맑은 화음 여운
  playDawnWind() {
    if (!this.ctx) return;
    this.setHumLevel(false);
    if (this.airGain) {
      const t0 = this.ctx.currentTime;
      this.airGain.gain.cancelScheduledValues(t0);
      this.airGain.gain.setTargetAtTime(0.002, t0, 0.35);
    }
    if (this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 3.2;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
      data[i] = last * 2.4;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.linearRampToValueAtTime(760, now + 1.8);
    bp.Q.value = 1.4;
    const wGain = this.ctx.createGain();
    wGain.gain.setValueAtTime(0.001, now);
    wGain.gain.linearRampToValueAtTime(0.068, now + 0.9);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(wGain);
    wGain.connect(this.out);
    src.start(now);

    [261.63, 329.63, 392.0, 523.25].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0006, now + idx * 0.12);
      gain.gain.linearRampToValueAtTime(0.022 / (idx * 0.35 + 1), now + idx * 0.12 + 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + 3.4);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now + idx * 0.12);
      osc.stop(now + 3.5);
    });
  }

  // 구역별 공간 잔향/룸톤 자동 전환 (1: 좁은 당직실 · 2: 공허한 복도 · 3: 무거운 지하 기계실)
  setSectorAmbience(sector) {
    if (!this.ctx || !this.airFilter || !this.airGain) return;
    this.currentSector = sector;
    const now = this.ctx.currentTime;
    const cfg = {
      1: { freq: 200, gain: 0.030, rev: 0.16 },
      2: { freq: 340, gain: 0.044, rev: 0.38 },
      3: { freq: 135, gain: 0.052, rev: 0.48 }
    }[sector] || { freq: 200, gain: 0.030, rev: 0.16 };
    this.airFilter.frequency.setTargetAtTime(cfg.freq, now, 0.45);
    this.airGain.gain.setTargetAtTime(cfg.gain, now, 0.45);
    if (this.reverbGain) {
      this.reverbGain.gain.setTargetAtTime(cfg.rev, now, 0.45);
    }
  }

  // 고침식 시(65% 이상) 아주 미세하게 깔리는 불안한 고주파 이명
  setCorruptionTinnitus(pct) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (pct >= 65) {
      if (!this.tinnitusOsc) {
        this.tinnitusOsc = this.ctx.createOscillator();
        this.tinnitusGain = this.ctx.createGain();
        this.tinnitusOsc.type = 'sine';
        this.tinnitusOsc.frequency.value = 3980;
        this.tinnitusGain.gain.setValueAtTime(0.0001, now);
        this.tinnitusOsc.connect(this.tinnitusGain);
        this.tinnitusGain.connect(this.out);
        this.tinnitusOsc.start();
      }
      const level = Math.min(0.011, ((pct - 65) / 35) * 0.011);
      this.tinnitusGain.gain.setTargetAtTime(level, now, 0.5);
    } else if (this.tinnitusGain) {
      this.tinnitusGain.gain.setTargetAtTime(0.0001, now, 0.35);
    }
  }

  // 노후 형광등 안정기 찌직— 미세 깜빡임 사운드
  playFluorescentFlicker() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((d) => {
      const dur = 0.055;
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600;
      bp.Q.value = 3.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.022, now + d);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + d + dur);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.out);
      src.start(now + d);
    });
  }

  // 복도/지하 멀리서 떨어지는 차가운 물방울 소리 (좌우 입체 패닝 + 공간 잔향)
  playWaterDrip() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1150 + Math.random() * 420;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.68, now + 0.075);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.026, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0004, now + 0.14);
    const sp = this.createSpatialTarget(null, (Math.random() * 1.4) - 0.7, 0.72);
    osc.connect(gain);
    gain.connect(sp.input);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  setHumLevel(on) {
    if (!this.humGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.humGain.gain.cancelScheduledValues(now);
    this.humGain.gain.linearRampToValueAtTime(on ? 0.014 : 0.001, now + 0.2);
  }

  // 구역 3 지하 방송실 릴 테이프 연속 모터 회전음
  setBasementReelLoop(active) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (active) {
      if (!this.reelOsc) {
        this.reelOsc = this.ctx.createOscillator();
        this.reelGain = this.ctx.createGain();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        this.reelOsc.type = 'sawtooth';
        this.reelOsc.frequency.value = 84;
        lfo.frequency.value = 2.4;
        lfoGain.gain.value = 3.5;
        lfo.connect(lfoGain);
        lfoGain.connect(this.reelOsc.frequency);

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 185;
        bp.Q.value = 2.8;

        this.reelGain.gain.setValueAtTime(0.001, now);
        this.reelOsc.connect(bp);
        bp.connect(this.reelGain);
        this.reelGain.connect(this.out);
        this.reelOsc.start();
        lfo.start();
        this.reelLfo = lfo;
      }
      this.reelGain.gain.cancelScheduledValues(now);
      this.reelGain.gain.linearRampToValueAtTime(0.038, now + 0.4);
    } else if (this.reelGain) {
      this.reelGain.gain.cancelScheduledValues(now);
      this.reelGain.gain.linearRampToValueAtTime(0.0005, now + 0.35);
    }
  }

  // =========================================================================
  // 무전기 실시간 아날로그 노이즈(치지직) + 헤테로다인 튜닝 휘파람
  // =========================================================================
  startRadioNoise(initialFreq = 88.5) {
    if (!this.ctx || this.radioNodes) return;
    const now = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    // 실제 AM/FM 라디오처럼 화이트노이즈 + 불규칙한 미세 파열음(crackle) 합성
    for (let i = 0; i < len; i++) {
      let sample = (Math.random() * 2 - 1) * 0.55;
      if (Math.random() < 0.0045) sample += (Math.random() * 2 - 1) * 1.65;
      d[i] = Math.max(-1, Math.min(1, sample));
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1450;
    bp.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.068, now + 0.14);

    // 미세한 아날로그 반송파 휘파람(104.2MHz 근처에서 음정이 내려오며 동조됨)
    const carrier = this.ctx.createOscillator();
    const carrierGain = this.ctx.createGain();
    carrier.type = 'sine';
    carrier.frequency.value = 1800;
    carrierGain.gain.value = 0.0001;

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    carrier.connect(carrierGain);
    carrierGain.connect(this.out);

    src.start(now);
    carrier.start(now);
    this.radioNodes = { src, bp, gain, carrier, carrierGain };
    this.updateRadioNoise(initialFreq, false);
  }

  updateRadioNoise(freq, isTuning = true) {
    if (!this.ctx || !this.radioNodes) return;
    const now = this.ctx.currentTime;
    const { bp, gain, carrier, carrierGain } = this.radioNodes;
    const dist = Math.abs(freq - 104.2);

    // 104.2에 가까워질수록 잡음이 줄고, 동조 영역(0.3~3.0MHz)에서는 특유의 휘이잉 반송파 발생
    if (dist <= 0.25) {
      gain.gain.setTargetAtTime(0.022, now, 0.06);
      bp.frequency.setTargetAtTime(1050, now, 0.06);
      carrierGain.gain.setTargetAtTime(0.0001, now, 0.05);
      if (isTuning) this.playRadioSquelch(true);
    } else if (dist <= 3.2) {
      gain.gain.setTargetAtTime(0.056, now, 0.05);
      bp.frequency.setTargetAtTime(1350 + dist * 160, now, 0.05);
      carrier.frequency.setTargetAtTime(420 + dist * 580, now, 0.04);
      carrierGain.gain.setTargetAtTime(isTuning ? 0.014 : 0.005, now, 0.05);
    } else {
      gain.gain.setTargetAtTime(0.072, now, 0.05);
      bp.frequency.setTargetAtTime(1600 + (Math.sin(freq * 3.1) * 280), now, 0.05);
      carrierGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }

    if (isTuning) this.playRadioDialTick();
  }

  stopRadioNoise() {
    if (!this.ctx || !this.radioNodes) return;
    const now = this.ctx.currentTime;
    const { src, gain, carrier, carrierGain } = this.radioNodes;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.09);
      carrierGain.gain.cancelScheduledValues(now);
      carrierGain.gain.linearRampToValueAtTime(0.0001, now + 0.09);
      src.stop(now + 0.11);
      carrier.stop(now + 0.11);
    } catch {}
    this.radioNodes = null;
  }

  // 무전기 다이얼 미세 눈금 걸림틱 + 스퀠치 "칙—"
  playRadioDialTick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.014);
    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.02);
  }

  playRadioSquelch(locked = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = locked ? 0.11 : 0.075;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.45));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = locked ? 1900 : 2500;
    bp.Q.value = 2.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(locked ? 0.07 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 실제 벽시계 기계식 째깍-째깍 소리 (초단기 탈진기 임펄스 + 목재/플라스틱 케이스 공명)
  playTick(isTock = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(0, -0.34, 0.24);

    // 1) 탈진기 날카로운 기계 클릭 임펄스 (9ms 필터드 노이즈 — 실제 시계 '틱/딱' 질감)
    const dur = 0.011;
    const len = Math.max(32, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (len * 0.19));
      d[i] = (Math.random() * 2 - 1) * env;
    }

    const src1 = this.ctx.createBufferSource();
    src1.buffer = buf;
    const bp1 = this.ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.value = isTock ? 1720 : 2340;
    bp1.Q.value = 3.6;
    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.16 * sp.gainScale, now);
    g1.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src1.connect(bp1);
    bp1.connect(g1);
    g1.connect(sp.input);
    src1.start(now);

    // 2) 고역 톱니바퀴 금속 탄성 클릭 (4ms)
    const src2 = this.ctx.createBufferSource();
    src2.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = isTock ? 3600 : 4500;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.068 * sp.gainScale, now);
    g2.gain.exponentialRampToValueAtTime(0.0006, now + 0.007);
    src2.connect(hp);
    hp.connect(g2);
    g2.connect(sp.input);
    src2.start(now);

    // 3) 속 빈 벽시계 몸통의 짧은 2차 반동 톡 (12ms 뒤)
    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(isTock ? 540 : 690, now + 0.002);
    body.frequency.exponentialRampToValueAtTime(220, now + 0.014);
    bGain.gain.setValueAtTime(0.028 * sp.gainScale, now + 0.002);
    bGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.016);
    body.connect(bGain);
    bGain.connect(sp.input);
    body.start(now + 0.002);
    body.stop(now + 0.018);
  }

  // 기본 미세 클릭
  playClick(pitch = 420) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.035);
    gain.gain.setValueAtTime(0.042, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  // 손전등 고무 테일스위치 기계식 딸깍 (2중 물리 클릭 임펄스)
  playFlashlightClick() {
    if (!this.ctx || this.muted) return;
    const tap = (delay, bpFreq, vol) => {
      const now = this.ctx.currentTime + delay;
      const dur = 0.008;
      const len = Math.max(24, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = bpFreq;
      bp.Q.value = 2.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.out);
      src.start(now);

      const body = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(bpFreq * 0.45, now);
      body.frequency.exponentialRampToValueAtTime(160, now + 0.014);
      bg.gain.setValueAtTime(vol * 0.35, now);
      bg.gain.exponentialRampToValueAtTime(0.0006, now + 0.016);
      body.connect(bg);
      bg.connect(this.out);
      body.start(now);
      body.stop(now + 0.018);
    };
    tap(0, 2600, 0.14);
    tap(0.036, 1750, 0.11);
  }

  // 나무 서랍 열기 (손잡이 덜컥 + 낡은 나무 레일 2중 마찰 드르르륵 + 끝 걸림 툭!)
  playDrawerSlide() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.28);

    // 1) 낡은 황동 손잡이 잡으며 딸깍
    const hOsc = this.ctx.createOscillator();
    const hGain = this.ctx.createGain();
    hOsc.type = 'triangle';
    hOsc.frequency.setValueAtTime(760, now);
    hOsc.frequency.exponentialRampToValueAtTime(210, now + 0.025);
    hGain.gain.setValueAtTime(0.065, now);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    hOsc.connect(hGain);
    hGain.connect(sp.input);
    hOsc.start(now);
    hOsc.stop(now + 0.035);

    // 2) 나무 레일 긁히는 2중 대역 마찰음 (속 빈 나무통 저음 공명 + 거친 목재 슬라이드)
    const dur = 0.40;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.sin(t * Math.PI);
      // 낡은 서랍 특유의 미세한 덜컹/걸림(stick-slip) 텍스처
      const stutter = 0.65 + 0.35 * Math.sin(t * 58) * Math.sin(t * 17);
      d[i] = (Math.random() * 2 - 1) * env * stutter;
    }

    // 저역 나무통 공명
    const srcLow = this.ctx.createBufferSource();
    srcLow.buffer = buf;
    const bpLow = this.ctx.createBiquadFilter();
    bpLow.type = 'bandpass';
    bpLow.frequency.setValueAtTime(165, now + 0.02);
    bpLow.frequency.linearRampToValueAtTime(235, now + 0.22);
    bpLow.frequency.linearRampToValueAtTime(135, now + dur);
    bpLow.Q.value = 3.2;
    const gLow = this.ctx.createGain();
    gLow.gain.setValueAtTime(0.26, now + 0.02);
    gLow.gain.exponentialRampToValueAtTime(0.002, now + dur + 0.02);
    srcLow.connect(bpLow);
    bpLow.connect(gLow);
    gLow.connect(sp.input);
    srcLow.start(now + 0.02);

    // 중역 목재 마찰 결
    const srcMid = this.ctx.createBufferSource();
    srcMid.buffer = buf;
    const bpMid = this.ctx.createBiquadFilter();
    bpMid.type = 'bandpass';
    bpMid.frequency.setValueAtTime(840, now + 0.02);
    bpMid.frequency.linearRampToValueAtTime(520, now + dur);
    bpMid.Q.value = 1.9;
    const gMid = this.ctx.createGain();
    gMid.gain.setValueAtTime(0.11, now + 0.02);
    gMid.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);
    srcMid.connect(bpMid);
    bpMid.connect(gMid);
    gMid.connect(sp.input);
    srcMid.start(now + 0.02);

    // 3) 서랍 끝 스토퍼에 툭! 부딪히는 둔탁한 목재 타격
    const stopAt = now + 0.36;
    const thud = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(142, stopAt);
    thud.frequency.exponentialRampToValueAtTime(54, stopAt + 0.075);
    tGain.gain.setValueAtTime(0.17, stopAt);
    tGain.gain.exponentialRampToValueAtTime(0.001, stopAt + 0.09);
    thud.connect(tGain);
    tGain.connect(sp.input);
    thud.start(stopAt);
    thud.stop(stopAt + 0.095);
  }

  // 속 빈 나무 두드림 / 사물 터치
  playWoodTap() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.22);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.07);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(sp.input);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // 금속 겉면 가볍게 두드림 (전원 꺼진 기기 / 비상등 / 선반)
  playMetalTap() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.3);
    [410, 920].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.055);
      gain.gain.setValueAtTime(i === 0 ? 0.075 : 0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
      osc.connect(gain);
      gain.connect(sp.input);
      osc.start(now);
      osc.stop(now + 0.075);
    });
  }

  // 액자 떼어내어 뒤집는 소리 (벽면 못에서 떨어지는 나무 마찰 + 얇은 유리 덜컹)
  playFrameFlip() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.26);
    this.playWoodTap();
    const dur = 0.19;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now + 0.04);
    bp.frequency.linearRampToValueAtTime(310, now + 0.22);
    bp.Q.value = 2.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(sp.input);
    src.start(now + 0.04);
    // 얇은 액자 유리 미세 덜그럭
    setTimeout(() => this.playClick(1680), 95);
  }

  // 마스킹테이프 찌익— 떼어내는 소리 (액자 뒤 황동 열쇠 획득)
  playTapePeel() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = 0.26;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const crackle = Math.random() < 0.08 ? 1.8 : 0.7;
      d[i] = (Math.random() * 2 - 1) * Math.sin(t * Math.PI) * crackle;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1900, now);
    hp.frequency.exponentialRampToValueAtTime(4200, now + dur);
    hp.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 책상 밑으로 몸을 숙이는 소리 (옷 스침 + 낡은 바닥 삐걱)
  playDeskCrouch() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.playTurnRustle();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(168, now + 0.07);
    osc.frequency.exponentialRampToValueAtTime(94, now + 0.34);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    bp.Q.value = 4.5;
    gain.gain.setValueAtTime(0.001, now + 0.07);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    osc.start(now + 0.07);
    osc.stop(now + 0.38);
  }

  // 302호 벗겨진 마른 벽지 틈새 젖히기 (바삭한 벽지 찢김 + 석고 부스러기)
  playWallpaperPeel() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = 0.32;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const grit = Math.random() < 0.06 ? 2.1 : 0.65;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 0.7) * grit;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.linearRampToValueAtTime(1250, now + dur);
    bp.Q.value = 1.3;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 철제 캐비닛 / 양철 약장 문 열기 (선명하고 트인 금속 걸쇠 '철컥' + 얇은 철판 공명, 먹먹한 공기압 제거)
  playLockerOpen() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.36);

    [
      { d: 0,     dur: 0.015, f: 2450, q: 1.5, v: 0.52 },
      { d: 0.044, dur: 0.022, f: 1350, q: 1.4, v: 0.48 },
      { d: 0.048, dur: 0.014, f: 3600, q: 1.8, v: 0.32 }
    ].forEach((k) => {
      const len = Math.max(24, Math.floor(this.ctx.sampleRate * k.dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = k.f;
      bp.Q.value = k.q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(k.v, now + k.d);
      g.gain.exponentialRampToValueAtTime(0.0008, now + k.d + k.dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(sp.input);
      src.start(now + k.d);
    });

    // 얇은 양철 문짝의 맑고 짧은 금속 공명 (먹먹함 없이 130ms에 깔끔하게 멎음)
    [
      { f: 390, v: 0.14, dur: 0.13 },
      { f: 740, v: 0.08, dur: 0.10 }
    ].forEach((m) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = m.f;
      g.gain.setValueAtTime(m.v, now + 0.044);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.044 + m.dur);
      osc.connect(g);
      g.connect(sp.input);
      osc.start(now + 0.044);
      osc.stop(now + 0.044 + m.dur + 0.02);
    });
  }

  // 자물쇠 / 방문 열쇠로 잠금 풀기 (열쇠 삽입 + 실린더 철컥 + 고리 튕김)
  playPadlockUnlock() {
    if (!this.ctx) return;
    this.playKeyJingle();
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.45);
    // 실린더 회전 + 고리 팝!
    [0.14, 0.24].forEach((d, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 980 : 1640, now + d);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 280 : 420, now + d + 0.032);
      gain.gain.setValueAtTime(0.075, now + d);
      gain.gain.exponentialRampToValueAtTime(0.001, now + d + 0.045);
      osc.connect(gain);
      gain.connect(sp.input);
      osc.start(now + d);
      osc.stop(now + d + 0.05);
    });
  }

  // 두꺼운 기밀 파일철 펼치는 소리 (마닐라지 접힘 + 속지 바스락)
  playFolderOpen() {
    if (!this.ctx) return;
    this.playWoodTap();
    setTimeout(() => this.playPaper(), 70);
  }

  // 금지된 붉은 파일철을 황급히 덮어버리는 묵직한 퍽! 소리
  playFolderSlam() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.34);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.12);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(sp.input);
    osc.start(now);
    osc.stop(now + 0.15);
    this.playPaper();
  }

  // 거울 응시 시작 시 서늘한 유리 하모니카 공명 + 차가운 공기 빨림
  playMirrorChill() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.72);
    [622.2, 626.8, 1868].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 0.972, now + 0.85);
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.linearRampToValueAtTime(idx === 2 ? 0.006 : 0.016, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0003, now + 0.92);
      osc.connect(gain);
      gain.connect(sp.input);
      osc.start(now);
      osc.stop(now + 0.95);
    });
    const dur = 0.45;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.linearRampToValueAtTime(1650, now + dur);
    bp.Q.value = 4.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.028, now);
    ng.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(sp.input);
    src.start(now);
  }

  // 지하 콘크리트 계단 오르내리는 발소리 3보 (깊은 공간 잔향)
  playStairFootsteps() {
    if (!this.ctx) return;
    [0, 0.24, 0.49].forEach((d, idx) => {
      setTimeout(() => {
        if (!this.ctx) return;
        this.playFootstep(0.15 - idx * 0.015, idx % 2 === 0 ? -0.18 : 0.18);
      }, d * 1000);
    });
  }

  // 지상 비상 철제 사다리 오르기 (먹먹함·통통거림 제거 → 선명한 신발 밑창+강철 발판 3보)
  playLadderClimb() {
    if (!this.ctx || this.muted) return;
    const sp = this.createSpatialTarget(null, 0, 0.52);
    [0, 0.27, 0.55].forEach((d, idx) => {
      const now = this.ctx.currentTime + d;
      // 1) 선명한 밑창·강철 접촉 클릭 (1150Hz + 2600Hz)
      [
        { f: 1120 + (idx % 2) * 140, q: 1.8, v: 0.26, dur: 0.026 },
        { f: 2650 + (idx % 2) * 220, q: 2.2, v: 0.16, dur: 0.016 }
      ].forEach((k) => {
        const len = Math.max(24, Math.floor(this.ctx.sampleRate * k.dur));
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = k.f;
        bp.Q.value = k.q;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(k.v, now);
        g.gain.exponentialRampToValueAtTime(0.0006, now + k.dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(sp.input);
        src.start(now);
      });

      // 2) 짧고 단단한 체중 실린 발판 타격 (55ms로 깔끔하게 멎음)
      const thud = this.ctx.createOscillator();
      const tG = this.ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(165, now);
      thud.frequency.exponentialRampToValueAtTime(82, now + 0.048);
      tG.gain.setValueAtTime(0.16, now);
      tG.gain.exponentialRampToValueAtTime(0.0008, now + 0.058);
      thud.connect(tG);
      tG.connect(sp.input);
      thud.start(now);
      thud.stop(now + 0.065);
    });
  }

  // 모달 닫을 때 가볍게 내려놓는 소리
  playPutDown() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.045);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // 무거운 철제 출입문 열기 (귀 먹히는 저역 바람 제거 → 선명하고 묵직한 2단 금속 래치 '철—컥' + 밝고 건조한 경첩 스침)
  playMetalDoor() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.52);

    // 1) 손잡이 레버 눌림(0ms) → 묵직한 금속 데드볼트 해제(62ms) — 선명하고 트인 음색
    [
      { d: 0,     dur: 0.018, f: 1850, q: 1.5, v: 0.54 },
      { d: 0.062, dur: 0.032, f: 920,  q: 1.3, v: 0.62 },
      { d: 0.066, dur: 0.018, f: 2800, q: 1.6, v: 0.44 }
    ].forEach((k) => {
      const len = Math.max(24, Math.floor(this.ctx.sampleRate * k.dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = k.f;
      bp.Q.value = k.q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(k.v, now + k.d);
      g.gain.exponentialRampToValueAtTime(0.0008, now + k.d + k.dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(sp.input);
      src.start(now + k.d);
    });

    // 2) 철문 몸체 단단한 쇳덩이 충격감 (110ms 깔끔 감쇠)
    const body = this.ctx.createOscillator();
    const bG = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(165, now + 0.062);
    body.frequency.exponentialRampToValueAtTime(86, now + 0.14);
    bG.gain.setValueAtTime(0.22, now + 0.062);
    bG.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
    body.connect(bG);
    bG.connect(sp.input);
    body.start(now + 0.062);
    body.stop(now + 0.17);

    // 3) 문이 열리며 스치는 밝고 가벼운 철제 경첩 결 (1600Hz 고역 — 귀가 먹먹하지 않음)
    const sDur = 0.26;
    const sLen = Math.floor(this.ctx.sampleRate * sDur);
    const sBuf = this.ctx.createBuffer(1, sLen, this.ctx.sampleRate);
    const sd = sBuf.getChannelData(0);
    for (let i = 0; i < sLen; i++) sd[i] = (Math.random() * 2 - 1) * Math.sin((i / sLen) * Math.PI);
    const sSrc = this.ctx.createBufferSource();
    sSrc.buffer = sBuf;
    const sBp = this.ctx.createBiquadFilter();
    sBp.type = 'bandpass';
    sBp.frequency.setValueAtTime(1950, now + 0.09);
    sBp.frequency.linearRampToValueAtTime(1350, now + 0.09 + sDur);
    sBp.Q.value = 2.4;
    const sG = this.ctx.createGain();
    sG.gain.setValueAtTime(0.11, now + 0.09);
    sG.gain.exponentialRampToValueAtTime(0.0008, now + 0.09 + sDur);
    sSrc.connect(sBp);
    sBp.connect(sG);
    sG.connect(sp.input);
    sSrc.start(now + 0.09);
  }

  // 철제 함(분전반/금고) 걸쇠 열림 소리
  playMetalCabinetLatch() {
    if (!this.ctx) return;
    const hit = (delay, f1, f2, vol) => {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.exponentialRampToValueAtTime(f2, now + 0.06);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now);
      osc.stop(now + 0.08);
    };
    hit(0, 680, 210, 0.09);
    hit(0.065, 310, 95, 0.13);
  }

  // 잠긴 문/자물쇠 묵직하게 덜컹덜컹 흔들리는 소리 (공간 잔향 포함)
  playLockedRattle() {
    if (!this.ctx) return;
    const sp = this.createSpatialTarget(null, 0, 0.45);
    [0, 0.11, 0.20].forEach((d, idx) => {
      const now = this.ctx.currentTime + d;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 2 ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 220 : (idx === 1 ? 165 : 310), now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.06);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 620;
      gain.gain.setValueAtTime(idx === 2 ? 0.075 : 0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(sp.input);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  // 실제 황동·철제 열쇠 달그락 부딪히는 소리 (비조화 금속 배음 + 초단기 접촉 클릭)
  playKeyJingle() {
    if (!this.ctx || this.muted) return;
    const sp = this.createSpatialTarget(null, 0, 0.24);
    const hits = [
      { d: 0,     partials: [2480, 3690, 5240, 6810], v: 0.042 },
      { d: 0.042, partials: [2920, 4180, 5890, 7420], v: 0.034 },
      { d: 0.088, partials: [2640, 3910, 5520],       v: 0.028 }
    ];
    hits.forEach((h) => {
      const now = this.ctx.currentTime + h.d;
      h.partials.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f + (Math.random() * 45 - 22);
        const dur = 0.095 + (idx === 0 ? 0.05 : 0);
        gain.gain.setValueAtTime(h.v / (idx * 0.75 + 1), now);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
        osc.connect(gain);
        gain.connect(sp.input);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      });
      // 금속끼리 맞닿는 4ms 날카로운 클릭
      const cLen = Math.max(24, Math.floor(this.ctx.sampleRate * 0.005));
      const cBuf = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
      const cd = cBuf.getChannelData(0);
      for (let i = 0; i < cLen; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cLen * 0.25));
      const cSrc = this.ctx.createBufferSource();
      cSrc.buffer = cBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;
      const cG = this.ctx.createGain();
      cG.gain.setValueAtTime(0.045, now);
      cG.gain.exponentialRampToValueAtTime(0.0006, now + 0.006);
      cSrc.connect(hp);
      hp.connect(cG);
      cG.connect(sp.input);
      cSrc.start(now);
    });
  }

  // 퓨즈 황동 클립에 딱 끼워지는 소리 + 미세 전기 스파크
  // 퓨즈 황동 클립에 딱 끼워지는 소리 + 미세 고압 전기 아크 스파크 + 60Hz 변압 웅—
  playFuseSnap() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // 1) 황동 클립 물리 체결 클릭
    const cLen = Math.max(24, Math.floor(this.ctx.sampleRate * 0.01));
    const cBuf = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
    const cd = cBuf.getChannelData(0);
    for (let i = 0; i < cLen; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cLen * 0.25));
    const cSrc = this.ctx.createBufferSource();
    cSrc.buffer = cBuf;
    const cBp = this.ctx.createBiquadFilter();
    cBp.type = 'bandpass';
    cBp.frequency.value = 2900;
    cBp.Q.value = 2.4;
    const cG = this.ctx.createGain();
    cG.gain.setValueAtTime(0.18, now);
    cG.gain.exponentialRampToValueAtTime(0.0008, now + 0.012);
    cSrc.connect(cBp);
    cBp.connect(cG);
    cG.connect(this.out);
    cSrc.start(now);

    // 2) 짧은 고압 아크 스파크 지직! (25ms 뒤)
    const sDur = 0.095;
    const sLen = Math.floor(this.ctx.sampleRate * sDur);
    const sBuf = this.ctx.createBuffer(1, sLen, this.ctx.sampleRate);
    const sd = sBuf.getChannelData(0);
    for (let i = 0; i < sLen; i++) {
      const spike = Math.random() < 0.14 ? 2.0 : 0.45;
      sd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sLen * 0.35)) * spike;
    }
    const sSrc = this.ctx.createBufferSource();
    sSrc.buffer = sBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const sG = this.ctx.createGain();
    sG.gain.setValueAtTime(0.11, now + 0.025);
    sG.gain.exponentialRampToValueAtTime(0.0006, now + 0.025 + sDur);
    sSrc.connect(hp);
    hp.connect(sG);
    sG.connect(this.out);
    sSrc.start(now + 0.025);

    // 3) 60/120Hz 전기 투입 웅—
    const hum = this.ctx.createOscillator();
    const hGain = this.ctx.createGain();
    hum.type = 'sawtooth';
    hum.frequency.value = 120;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 250;
    hGain.gain.setValueAtTime(0.001, now + 0.03);
    hGain.gain.linearRampToValueAtTime(0.06, now + 0.08);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    hum.connect(lp);
    lp.connect(hGain);
    hGain.connect(this.out);
    hum.start(now + 0.03);
    hum.stop(now + 0.38);
  }

  // 배전반 차단기 철컥 릴레이 소리 (금속 스프링 임펄스 + 묵직한 베이클라이트 하우징 타격)
  playBreakerClunk(on = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const cLen = Math.max(24, Math.floor(this.ctx.sampleRate * 0.01));
    const cBuf = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
    const cd = cBuf.getChannelData(0);
    for (let i = 0; i < cLen; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cLen * 0.24));
    const cSrc = this.ctx.createBufferSource();
    cSrc.buffer = cBuf;
    const cBp = this.ctx.createBiquadFilter();
    cBp.type = 'bandpass';
    cBp.frequency.value = on ? 2450 : 1850;
    cBp.Q.value = 2.6;
    const cG = this.ctx.createGain();
    cG.gain.setValueAtTime(0.18, now);
    cG.gain.exponentialRampToValueAtTime(0.0008, now + 0.012);
    cSrc.connect(cBp);
    cBp.connect(cG);
    cG.connect(this.out);
    cSrc.start(now);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 225 : 155, now + 0.012);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.095);
    gain.gain.setValueAtTime(0.21, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now + 0.012);
    osc.stop(now + 0.12);
  }

  // 방송반 크롬 배트 토글 스위치 딸깍!
  playMetalToggle(up = true) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(up ? 1950 : 1420, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.024);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  // CRT CCTV 모니터 전원 켜짐(고주파 삐— + 릴레이) & 채널 전환 노이즈
  playCRTPower() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(9400, now);
    osc.frequency.exponentialRampToValueAtTime(6200, now + 0.25);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.018, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0004, now + 0.28);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.3);
    this.playRadioSquelch(false);
  }

  playCCTVSwitch(isDanger = false) {
    if (!this.ctx) return;
    this.playClick(isDanger ? 140 : 620);
    const now = this.ctx.currentTime;
    const dur = isDanger ? 0.28 : 0.09;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isDanger ? 680 : 1850;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isDanger ? 0.11 : 0.048, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 금고/리더기 전자 키패드 비프음
  playKeypadBeep(error = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = error ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(error ? 190 : 920, now);
    gain.gain.setValueAtTime(error ? 0.075 : 0.042, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (error ? 0.22 : 0.06));
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + (error ? 0.24 : 0.065));
  }

  // 금고 전자 잠금 해제: 삐빅 + 솔레노이드 볼트 철컥!
  playSafeUnlock() {
    if (!this.ctx) return;
    const beep = (delay, freq) => {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now);
      osc.stop(now + 0.08);
    };
    beep(0, 880);
    beep(0.09, 1320);
    setTimeout(() => this.playBreakerClunk(true), 190);
  }

  // 카드키 리더기 자기 띠 스와이프(스윽!) + 인식 비프 + 출입문 전자 볼트 해제
  playCardSwipeUnlock() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = 0.09;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.linearRampToValueAtTime(3400, now + dur);
    bp.Q.value = 2.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now);
    setTimeout(() => this.playSafeUnlock(), 95);
  }

  // 수화기 드는 베이클라이트 덜컥 + 통화선 잡음
  playHandsetPickup() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.055].forEach((d, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 480 : 320, now + d);
      osc.frequency.exponentialRampToValueAtTime(110, now + d + 0.045);
      gain.gain.setValueAtTime(idx === 0 ? 0.13 : 0.09, now + d);
      gain.gain.exponentialRampToValueAtTime(0.001, now + d + 0.055);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now + d);
      osc.stop(now + d + 0.06);
    });
    setTimeout(() => this.playRadioSquelch(false), 95);
  }

  // 비상 승강기 버튼 눌림 + 복도에 공허하게 울리는 2음 구식 병원 승강기 차임(딩—동—) + 권상기 저음
  playElevatorDing() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.78);
    this.playClick(380);
    // 2음 놋쇠 실로폰 차임 (G5 → E5) + 비조화 배음
    [
      { d: 0.08, base: 784.0, dur: 1.25 },
      { d: 0.56, base: 659.2, dur: 1.65 }
    ].forEach((n) => {
      [1, 2.01, 3.92].forEach((r, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = n.base * r;
        gain.gain.setValueAtTime(0.001, now + n.d);
        gain.gain.linearRampToValueAtTime(0.075 / (idx * 1.4 + 1), now + n.d + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0004, now + n.d + n.dur / (idx * 0.6 + 1));
        osc.connect(gain);
        gain.connect(sp.input);
        osc.start(now + n.d);
        osc.stop(now + n.d + n.dur + 0.06);
      });
    });
    // 승강기 샤프트 저역 와이어 권상기 진동
    const winch = this.ctx.createOscillator();
    const wG = this.ctx.createGain();
    winch.type = 'triangle';
    winch.frequency.setValueAtTime(62, now + 0.2);
    winch.frequency.linearRampToValueAtTime(48, now + 1.9);
    wG.gain.setValueAtTime(0.001, now + 0.2);
    wG.gain.linearRampToValueAtTime(0.055, now + 0.6);
    wG.gain.exponentialRampToValueAtTime(0.0006, now + 2.0);
    winch.connect(wG);
    wG.connect(sp.input);
    winch.start(now + 0.2);
    winch.stop(now + 2.05);
  }

  // 카세트 데크 PLAY 버튼 철컥 + 테이프 히스
  playCassetteDeck() {
    if (!this.ctx) return;
    this.playBreakerClunk(true);
    const now = this.ctx.currentTime + 0.09;
    const dur = 0.65;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * (0.65 + 0.35 * Math.sin(i / 400));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1750;
    bp.Q.value = 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 릴 테이프 감속 정지음 (솔레노이드 브레이크 철컥 + 테이프 릴 감속 마찰음 + 상단 해치 해제)
  playReelStop() {
    if (!this.ctx || this.muted) return;
    this.setBasementReelLoop(false);
    this.playBreakerClunk(false);
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0.2, 0.55);

    // 릴 회전 마찰 감속 (노이즈 대역 하강)
    const dur = 1.05;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const flutter = 0.65 + 0.35 * Math.sin(t * t * 42);
      d[i] = (Math.random() * 2 - 1) * (1 - t * 0.7) * flutter;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, now);
    bp.frequency.exponentialRampToValueAtTime(140, now + dur);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.095, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(sp.input);
    src.start(now);

    // 모터 저음 피치 다운
    const osc = this.ctx.createOscillator();
    const oG = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.95);
    oG.gain.setValueAtTime(0.085, now);
    oG.gain.exponentialRampToValueAtTime(0.0008, now + 1.0);
    osc.connect(oG);
    oG.connect(sp.input);
    osc.start(now);
    osc.stop(now + 1.04);
    setTimeout(() => this.playSecretDoorRumble(), 460);
  }

  // 두꺼운 유리 약병 달그락 부딪히는 소리 (비조화 유리 공명 배음 + 접촉 임펄스)
  playGlassClink() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.28);
    const base = 1920 + (Math.random() * 160 - 80);
    [1, 1.54, 2.38, 3.31].forEach((r, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = base * r;
      const dur = 0.16 / (i * 0.45 + 1);
      gain.gain.setValueAtTime(0.046 / (i * 0.9 + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
      osc.connect(gain);
      gain.connect(sp.input);
      osc.start(now);
      osc.stop(now + dur + 0.015);
    });
    const cLen = Math.max(20, Math.floor(this.ctx.sampleRate * 0.004));
    const cBuf = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
    const cd = cBuf.getChannelData(0);
    for (let i = 0; i < cLen; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cLen * 0.22));
    const cSrc = this.ctx.createBufferSource();
    cSrc.buffer = cBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3800;
    const cG = this.ctx.createGain();
    cG.gain.setValueAtTime(0.038, now);
    cG.gain.exponentialRampToValueAtTime(0.0006, now + 0.005);
    cSrc.connect(hp);
    hp.connect(cG);
    cG.connect(sp.input);
    cSrc.start(now);
  }

  // 시점 회전 시 아주 미세한 옷깃 스침/턴 사운드
  playTurnRustle() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = 0.09;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 멀리서 들리는 녹슨 경첩/마루 스틱-슬립 삐걱임 (단순 사인파 제거 → 3D 좌우 스테레오 + 공간 잔향)
  playDistantCreak() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, (Math.random() * 1.5) - 0.75, 0.84);
    const dur = 0.72 + Math.random() * 0.25;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    // 녹슨 경첩 특유의 불규칙한 스틱-슬립 마찰 펄스 열 생성
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const rateHz = 28 + 34 * Math.sin(t * Math.PI * 0.85) * (1 - t * 0.45);
      phase += rateHz / this.ctx.sampleRate;
      const pulse = phase >= 1 ? ((phase -= 1), 1.0) : Math.exp(-phase * 14);
      const env = Math.sin(t * Math.PI);
      d[i] = ((Math.random() * 2 - 1) * 0.65 + 0.35) * pulse * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const bp1 = this.ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    const fStart = 460 + Math.random() * 240;
    bp1.frequency.setValueAtTime(fStart, now);
    bp1.frequency.exponentialRampToValueAtTime(fStart * 0.62, now + dur);
    bp1.Q.value = 11.5;

    const bp2 = this.ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.setValueAtTime(fStart * 2.18, now);
    bp2.frequency.exponentialRampToValueAtTime(fStart * 1.45, now + dur);
    bp2.Q.value = 14.0;

    const g1 = this.ctx.createGain();
    const g2 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.11, now);
    g1.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    g2.gain.setValueAtTime(0.042, now);
    g2.gain.exponentialRampToValueAtTime(0.0006, now + dur);

    src.connect(bp1);
    src.connect(bp2);
    bp1.connect(g1);
    bp2.connect(g2);
    g1.connect(sp.input);
    g2.connect(sp.input);
    src.start(now);
  }

  // 거울 응시 / 고침식 시 짧은 속삭임 숨결
  playWhisperBreath() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = 0.65;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.linearRampToValueAtTime(2100, now + dur);
    bp.Q.value = 6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.out);
    src.start(now);
  }

  // 종이 바스락 소리 (수칙서 / 수첩 / 메모 / 차트 — 2단 펼침 + 종이 섬유 마찰)
  playPaper() {
    if (!this.ctx) return;
    [
      { d: 0,    dur: 0.16, freq: 1650, vol: 0.095 },
      { d: 0.09, dur: 0.18, freq: 2950, vol: 0.065 }
    ].forEach((p) => {
      const now = this.ctx.currentTime + p.d;
      const bufferSize = Math.floor(this.ctx.sampleRate * p.dur);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const t = i / bufferSize;
        const crinkle = Math.random() < 0.05 ? 1.7 : 0.8;
        data[i] = (Math.random() * 2 - 1) * Math.sin(t * Math.PI) * crinkle;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(p.freq, now);
      filter.frequency.linearRampToValueAtTime(p.freq * 0.72, now + p.dur);
      filter.Q.value = 1.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(p.vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + p.dur);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      noise.start(now);
    });
  }

  // 구식 병원 인터폰 / 복도 공중전화 기계식 쌍종 벨소리 (19Hz 해머 진동 '따르르르릉—' + 3D 공간 울림)
  playPhoneRing(isCorridorPayphone = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.64;
    const sp = isCorridorPayphone
      ? this.createSpatialTarget(null, -0.58, 0.76)
      : this.createSpatialTarget(1, 0.24, 0.48);

    // 19Hz 기계식 벨 해머 진동 모듈레이터
    const ringBus = this.ctx.createGain();
    ringBus.gain.setValueAtTime(0.001, now);
    ringBus.gain.linearRampToValueAtTime(0.068 * sp.gainScale, now + 0.025);
    ringBus.gain.setValueAtTime(0.068 * sp.gainScale, now + dur - 0.08);
    ringBus.gain.exponentialRampToValueAtTime(0.0005, now + dur + 0.06);

    const trem = this.ctx.createGain();
    trem.gain.value = 0.58;
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = isCorridorPayphone ? 17.5 : 20.5;
    lfoG.gain.value = 0.42;
    lfo.connect(lfoG);
    lfoG.connect(trem.gain);
    lfo.start(now);
    lfo.stop(now + dur + 0.08);

    ringBus.connect(trem);
    trem.connect(sp.input);

    // 금속 쌍종 비조화 배음 (공중전화는 더 묵직하고 낡은 놋쇠 종소리)
    const freqs = isCorridorPayphone ? [640, 995, 1610, 2380] : [790, 1185, 1940, 2860];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      g.gain.value = 1 / (idx * 0.85 + 1);
      osc.connect(g);
      g.connect(ringBus);
      osc.start(now);
      osc.stop(now + dur + 0.08);
    });

    // 벨 시작 순간의 날카로운 금속 해머 첫 타격 클릭
    const cLen = Math.max(28, Math.floor(this.ctx.sampleRate * 0.008));
    const cBuf = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
    const cd = cBuf.getChannelData(0);
    for (let i = 0; i < cLen; i++) cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cLen * 0.25));
    const cSrc = this.ctx.createBufferSource();
    cSrc.buffer = cBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const cG = this.ctx.createGain();
    cG.gain.setValueAtTime(0.065 * sp.gainScale, now);
    cG.gain.exponentialRampToValueAtTime(0.0006, now + 0.01);
    cSrc.connect(hp);
    hp.connect(cG);
    cG.connect(sp.input);
    cSrc.start(now);
  }

  // 철문 노크 (손가락 관절 금속 타격 임펄스 + 속 빈 철문 공명 + 문틀 미세 덜컹 + 3D 복도 잔향)
  playKnock() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(0, 0, 0.62);

    // 1) 손가락 관절이 차가운 철판에 닿는 날카로운 어택 임펄스 (14ms)
    const iDur = 0.015;
    const iLen = Math.max(32, Math.floor(this.ctx.sampleRate * iDur));
    const iBuf = this.ctx.createBuffer(1, iLen, this.ctx.sampleRate);
    const id = iBuf.getChannelData(0);
    for (let i = 0; i < iLen; i++) id[i] = (Math.random() * 2 - 1) * Math.exp(-i / (iLen * 0.22));
    const iSrc = this.ctx.createBufferSource();
    iSrc.buffer = iBuf;
    const iBp = this.ctx.createBiquadFilter();
    iBp.type = 'bandpass';
    iBp.frequency.value = 1420;
    iBp.Q.value = 1.8;
    const iG = this.ctx.createGain();
    iG.gain.setValueAtTime(0.24 * sp.gainScale, now);
    iG.gain.exponentialRampToValueAtTime(0.0008, now + iDur);
    iSrc.connect(iBp);
    iBp.connect(iG);
    iG.connect(sp.input);
    iSrc.start(now);

    // 2) 속 빈 철문 저음 충격
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(144, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.14);
    gain.gain.setValueAtTime(0.27 * sp.gainScale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(sp.input);
    osc.start(now);
    osc.stop(now + 0.2);

    // 3) 철판 공명 + 42ms 뒤 문틀/손잡이 미세 덜컹
    const ring = this.ctx.createOscillator();
    const rGain = this.ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(284, now);
    ring.frequency.exponentialRampToValueAtTime(210, now + 0.16);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    bp.Q.value = 5.8;
    rGain.gain.setValueAtTime(0.098 * sp.gainScale, now);
    rGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    ring.connect(bp);
    bp.connect(rGain);
    rGain.connect(sp.input);
    ring.start(now);
    ring.stop(now + 0.19);

    const rattle = this.ctx.createOscillator();
    const ratG = this.ctx.createGain();
    rattle.type = 'triangle';
    rattle.frequency.setValueAtTime(520, now + 0.042);
    rattle.frequency.exponentialRampToValueAtTime(180, now + 0.082);
    ratG.gain.setValueAtTime(0.036 * sp.gainScale, now + 0.042);
    ratG.gain.exponentialRampToValueAtTime(0.0006, now + 0.088);
    rattle.connect(ratG);
    ratG.connect(sp.input);
    rattle.start(now + 0.042);
    rattle.stop(now + 0.095);
  }

  // 복도 구두 발소리 (가죽 뒷굽 타일 타격 '딱' → 앞창 미세 마찰 → 바닥 공명 + 3D 복도 잔향)
  playFootstep(volume = 0.14, pan = 0) {
    if (!this.ctx || this.muted) return;
    const sp = this.createSpatialTarget(null, pan, 0.76);
    const dest = sp.input;

    const strike = (delay, vol, isHeel) => {
      const now = this.ctx.currentTime + delay;
      // 1) 바닥 저음 울림
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isHeel ? 96 : 74, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.085);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.12);

      // 2) 딱딱한 구두굽이 병원 타일을 치는 12ms 날카로운 클릭 + 미세 스커프
      const dur = isHeel ? 0.014 : 0.042;
      const len = Math.max(28, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * (isHeel ? 0.24 : 0.45)));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isHeel ? 2150 : 760;
      bp.Q.value = isHeel ? 2.4 : 1.6;
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime(vol * (isHeel ? 0.95 : 0.42), now);
      hGain.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      src.connect(bp);
      bp.connect(hGain);
      hGain.connect(dest);
      src.start(now);
    };
    strike(0, volume, true);
    strike(0.115, volume * 0.32, false);
  }

  // 붉은 비상등 점멸 경고 (기존 '뷩' 톱니파 제거 → 서늘한 저역 공명 릴레이 틱 + 원거리 경고 맥박)
  playEmergencyPulse() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(0, 0, 0.65);

    // 1) 천장 비상등 릴레이 점멸 찰칵
    const click = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(1650, now);
    click.frequency.exponentialRampToValueAtTime(380, now + 0.018);
    cGain.gain.setValueAtTime(0.022 * sp.gainScale, now);
    cGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.022);
    click.connect(cGain);
    cGain.connect(sp.input);
    click.start(now);
    click.stop(now + 0.025);

    // 2) 복도 끝에서 울리는 깊고 불길한 공명 진동 (단조로운 '뷩' 없이 묵직한 심장 압박)
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(54, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.36);
    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(0.11 * sp.gainScale, now + 0.045);
    sGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.42);
    sub.connect(sGain);
    sGain.connect(sp.input);
    sub.start(now);
    sub.stop(now + 0.45);
  }

  // 눈 감고 숨 참을 때 귓속에서 묵직하게 울리는 생체 심장 박동 ('두—근' 혈류 저역 포함)
  playHeartbeat() {
    if (!this.ctx || this.muted) return;
    const beat = (delay, fStart, fEnd, vol, dur) => {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, now);
      osc.frequency.exponentialRampToValueAtTime(fEnd, now + dur);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.04);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now);
      osc.stop(now + dur + 0.05);

      // 고막 안에서 울리는 먹먹한 혈류 진동 노이즈 (130Hz 이하)
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 135;
      const nG = this.ctx.createGain();
      nG.gain.setValueAtTime(vol * 0.42, now);
      nG.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      src.connect(lp);
      lp.connect(nG);
      nG.connect(this.out);
      src.start(now);
    };
    beat(0, 68, 28, 0.25, 0.14);
    beat(0.21, 84, 34, 0.16, 0.11);
  }

  // 먼 병동 어딘가에서 아주 어렴풋이 메아리쳐 들리는 희소 여성 비명/울음 환청 (최소 75초 쿨다운)
  playDistantPhantomScream(force = false) {
    if (!this.ctx || this.muted) return;
    const nowMs = Date.now();
    if (!force && nowMs - this.lastDistantScreamAt < 75000) return;
    this.lastDistantScreamAt = nowMs;
    const pan = (Math.random() < 0.5 ? -1 : 1) * (0.68 + Math.random() * 0.24);
    const useScream = Math.random() < 0.48;
    const ok = this.playSample(useScream ? 'scream_female' : 'woman_cry', {
      volume: useScream ? 0.14 : 0.17,
      rate: useScream ? (0.85 + Math.random() * 0.08) : 0.90,
      filter: 'distant_cry',
      reverbSend: 0.96,
      pan
    });
    if (!ok) this.playWhisperBreath();
  }

  // 게임오버 잔향 드론 및 예약 타이머 깔끔하게 정지 (다시 눈을 뜬다 클릭 시 호출)
  stopDeathAmbience() {
    this.deathTimers.forEach((id) => clearTimeout(id));
    this.deathTimers = [];
    if (!this.deathNodes || !this.ctx) {
      this.deathNodes = null;
      return;
    }
    const now = this.ctx.currentTime;
    const { master, stops } = this.deathNodes;
    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.08);
      stops.forEach((node) => {
        try { node.stop(now + 0.35); } catch {}
      });
    } catch {}
    this.deathNodes = null;
  }

  // 싸이코/컨저링 스타일 날카로운 불협화음 현악기 스크리치 (여성 비명 남발 없이 등골 서늘한 호러 스팅)
  playPsychoStrings(intensity = 1.0, dur = 0.72) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.62);
    // 극단적 단2도·증4도 불협화음 클러스터 (Eb6, E6, F6, Bb6)
    const freqs = [1244.5, 1318.5, 1396.9, 1864.7];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const bp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * (1 + (idx % 2 === 0 ? -0.015 : 0.02)), now);
      osc.frequency.linearRampToValueAtTime(f * (idx % 2 === 0 ? 1.04 : 0.96), now + dur);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f * 1.15, now);
      bp.Q.value = 3.4;
      const peak = (0.072 * intensity) / (idx * 0.22 + 1);
      g.gain.setValueAtTime(0.0006, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
      osc.connect(bp);
      bp.connect(g);
      g.connect(sp.input);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    });
  }

  // 비치명 갑툭튀(2번 서랍 · CCTV 4번 · 거울 실패 · 기밀 서류 폭발) 전용 날카로운 점프스퀘어 스팅
  playMicroScareSting(heavy = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.playSample('horror_impact', { volume: heavy ? 0.85 : 0.72, reverbSend: 0.48 });
    if (heavy) this.playSample('horror_hit', { volume: 0.52, reverbSend: 0.36 });
    this.playPsychoStrings(heavy ? 1.05 : 0.82, heavy ? 0.68 : 0.48);

    // 흉부 서브 펀치
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(108, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.32);
    sg.gain.setValueAtTime(heavy ? 0.34 : 0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);
    sub.connect(sg);
    sg.connect(this.out);
    sub.start(now);
    sub.stop(now + 0.38);

    // 귓가 바로 뒤에서 터지는 차가운 숨결 파열
    const dur = 0.28;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, now);
    bp.frequency.exponentialRampToValueAtTime(680, now + dur);
    bp.Q.value = 1.9;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(heavy ? 0.22 : 0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.out);
    src.start(now);
  }

  // 시네마틱 3단계 게임오버 점프스퀘어 사운드 연출 (780ms 격렬한 돌진 → 120ms 블랙아웃 SIGNAL LOST → 영안실 플랫라인)
  playDeathSequence(entityType = 'patrol') {
    if (!this.ctx) return;
    this.stopVoice();
    this.stopDeathAmbience();
    this.setHumLevel(false);
    if (this.muted) return;

    const now = this.ctx.currentTime;
    const isSpectral = entityType === 'wraith' || entityType === 'crowd' || entityType === 'mirror' || entityType === 'corruption';

    // [1단계 · 0ms] 심장을 때리는 초강력 호러 타격 + 서브베이스 충격 + 괴물 저역 파열
    const playedHit = this.playSample('horror_hit', { volume: 0.82, reverbSend: 0.42 });
    this.playSample('horror_impact', { volume: 0.65, reverbSend: 0.38 });
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.62);
    sGain.gain.setValueAtTime(playedHit ? 0.32 : 0.42, now);
    sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
    sub.connect(sGain);
    sGain.connect(this.out);
    sub.start(now);
    sub.stop(now + 0.75);

    // [1단계 · +22ms] 싸이코 불협화음 현악기 스크리치 + 워터폰 금속 긁힘 + 왜곡된 저음 괴성 그로울
    const tScream = setTimeout(() => {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime;
      this.playPsychoStrings(1.18, 0.85);
      this.playBowedMetalScreech(1.15, 1.45);
      this.playSample('horror_sting', { volume: 0.56, duration: 1.4, reverbSend: 0.58 });

      // 왜곡된 저역 비인간적 괴성/숨결 파열
      const gDur = 0.62;
      const gLen = Math.floor(this.ctx.sampleRate * gDur);
      const gBuf = this.ctx.createBuffer(1, gLen, this.ctx.sampleRate);
      const gd = gBuf.getChannelData(0);
      for (let i = 0; i < gLen; i++) {
        const p = i / gLen;
        const rasp = 0.55 + 0.45 * Math.sin((i / this.ctx.sampleRate) * 2 * Math.PI * (isSpectral ? 145 : 88));
        gd[i] = (Math.random() * 2 - 1) * Math.pow(1 - p, 0.55) * rasp;
      }
      const gSrc = this.ctx.createBufferSource();
      gSrc.buffer = gBuf;
      const gBp = this.ctx.createBiquadFilter();
      gBp.type = 'bandpass';
      gBp.frequency.setValueAtTime(isSpectral ? 1350 : 620, t0);
      gBp.frequency.exponentialRampToValueAtTime(isSpectral ? 480 : 210, t0 + gDur);
      gBp.Q.value = 2.4;
      const gGain = this.ctx.createGain();
      gGain.gain.setValueAtTime(0.28, t0);
      gGain.gain.exponentialRampToValueAtTime(0.0008, t0 + gDur);
      gSrc.connect(gBp);
      gBp.connect(gGain);
      gGain.connect(this.out);
      gSrc.start(t0);
    }, 22);
    this.deathTimers.push(tScream);

    // [2단계 · +760ms] 격렬한 돌진 직후 120ms 블랙아웃 SIGNAL LOST 전환 — VHS 단절 파열 + 고주파 충격 이명
    const tCut = setTimeout(() => {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime;

      const dur = 0.24;
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        const env = Math.exp(-i / (d.length * 0.38));
        d[i] = (Math.random() * 2 - 1) * env;
      }
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = buf;
      const nBp = this.ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(1750, t0);
      nBp.frequency.exponentialRampToValueAtTime(520, t0 + dur);
      nBp.Q.value = 1.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.18, t0);
      nGain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      nSrc.connect(nBp);
      nBp.connect(nGain);
      nGain.connect(this.out);
      nSrc.start(t0);

      const ring = this.ctx.createOscillator();
      const rGain = this.ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(3380, t0);
      ring.frequency.exponentialRampToValueAtTime(2980, t0 + 3.2);
      rGain.gain.setValueAtTime(0.0004, t0);
      rGain.gain.linearRampToValueAtTime(0.015, t0 + 0.09);
      rGain.gain.exponentialRampToValueAtTime(0.0002, t0 + 3.3);
      ring.connect(rGain);
      rGain.connect(this.out);
      ring.start(t0);
      ring.stop(t0 + 3.4);
    }, 760);
    this.deathTimers.push(tCut);

    // [3단계 · +900ms] 사망 화면 영안실 저음 드론 + 심전도 플랫라인 여운
    const tDrone = setTimeout(() => {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime;
      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.0004, t0);
      master.gain.linearRampToValueAtTime(1.0, t0 + 1.25);
      master.connect(this.out);

      // 단2도 맥놀이 심연 드론 (46Hz + 49.2Hz)
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 175;
      lp.connect(master);

      const d1 = this.ctx.createOscillator();
      const d2 = this.ctx.createOscillator();
      const dGain = this.ctx.createGain();
      d1.type = 'sawtooth';
      d2.type = 'triangle';
      d1.frequency.value = 46;
      d2.frequency.value = 49.2;
      dGain.gain.value = 0.044;
      d1.connect(dGain);
      d2.connect(dGain);
      dGain.connect(lp);

      // 멀리서 아주 희미하게 들리는 병실 심전도 플랫라인 (880Hz, 느린 숨결 변조)
      const flat = this.ctx.createOscillator();
      const flatGain = this.ctx.createGain();
      const flatLfo = this.ctx.createOscillator();
      const flatLfoG = this.ctx.createGain();
      flat.type = 'sine';
      flat.frequency.value = 880;
      flatGain.gain.value = 0.0048;
      flatLfo.frequency.value = 0.22;
      flatLfoG.gain.value = 0.0026;
      flatLfo.connect(flatLfoG);
      flatLfoG.connect(flatGain.gain);
      flat.connect(flatGain);
      flatGain.connect(master);

      // 차가운 테이프 정적 공기층
      const nLen = this.ctx.sampleRate * 2;
      const nBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
      const nd = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) nd[i] = (Math.random() * 2 - 1) * 0.45;
      const hiss = this.ctx.createBufferSource();
      hiss.buffer = nBuf;
      hiss.loop = true;
      const hBp = this.ctx.createBiquadFilter();
      hBp.type = 'bandpass';
      hBp.frequency.value = 920;
      hBp.Q.value = 1.1;
      const hGain = this.ctx.createGain();
      hGain.gain.value = 0.012;
      hiss.connect(hBp);
      hBp.connect(hGain);
      hGain.connect(master);

      d1.start(t0);
      d2.start(t0);
      flat.start(t0);
      flatLfo.start(t0);
      hiss.start(t0);

      this.deathNodes = { master, stops: [d1, d2, flat, flatLfo, hiss] };
    }, 900);
    this.deathTimers.push(tDrone);
  }

  // 수칙 위반 / 공포 급습 스팅 (기존 단순 '뷩' 완전 교체 → 시네마틱 임팩트 + 금속 긁힘 + 여성 비명)
  playHorrorSting(fatal = false, entityType = 'patrol') {
    if (!this.ctx || this.muted) return;
    if (fatal) {
      this.playDeathSequence(entityType);
      return;
    }
    const now = this.ctx.currentTime;

    // 비치명 침식/이상현상 스팅: 날카로운 호러 임팩트 + 워터폰 금속 불협화음 + 찬 숨결
    this.playSample('horror_impact', { volume: 0.64, reverbSend: 0.46 });
    this.playBowedMetalScreech(0.75, 1.25);

    const dur = 0.24;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.32));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1950, now);
    bp.frequency.exponentialRampToValueAtTime(620, now + dur);
    bp.Q.value = 2.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    const sp = this.createSpatialTarget(null, 0, 0.55);
    src.connect(bp);
    bp.connect(g);
    g.connect(sp.input);
    src.start(now);
  }

  // 단발성 라디오 잡음 (하위 호환)
  playRadioStatic(clarity = 0) {
    this.playRadioSquelch(clarity >= 0.5);
  }

  // 철제 약장이 밀리며 비밀 계단이 열리는 묵직한 콘크리트·철제 레일 마찰 진동 (톱니파 제거)
  playSecretDoorRumble() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const sp = this.createSpatialTarget(null, 0, 0.72);
    this.playKnock();

    // 1) 거친 석재·콘크리트 바닥 끌리는 매끄러운 저역 진동 (씹히는 펄스 변조 제거)
    const dur = 1.75;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let lpState = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.min(1, t * 7) * Math.min(1, (1 - t) * 5);
      lpState = lpState * 0.88 + (Math.random() * 2 - 1) * 0.12;
      d[i] = lpState * env * 2.2;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(195, now + 0.14);
    lp.frequency.linearRampToValueAtTime(125, now + 0.14 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14 + dur);
    src.connect(lp);
    lp.connect(g);
    g.connect(sp.input);
    src.start(now + 0.14);

    // 2) 중역 돌/철판 긁힘 결
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now + 0.16);
    bp.frequency.linearRampToValueAtTime(280, now + 0.16 + dur);
    bp.Q.value = 3.5;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.09, now + 0.16);
    g2.gain.exponentialRampToValueAtTime(0.0008, now + 0.16 + dur);
    src.connect(bp);
    bp.connect(g2);
    g2.connect(sp.input);

    // 3) 바닥 구조물 저음 진동
    const sub = this.ctx.createOscillator();
    const sG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(52, now + 0.14);
    sub.frequency.linearRampToValueAtTime(34, now + 1.8);
    sG.gain.setValueAtTime(0.001, now + 0.14);
    sG.gain.linearRampToValueAtTime(0.18, now + 0.42);
    sG.gain.exponentialRampToValueAtTime(0.0008, now + 1.85);
    sub.connect(sG);
    sG.connect(sp.input);
    sub.start(now + 0.14);
    sub.stop(now + 1.9);
  }

  // 즉각적인 심리 공포 급습음 (2번 서랍 급습 · 거울 기괴 연출 — 근거리 비명 없이 날카로운 임팩트 + 금속 불협화음 + 찬 숨결)
  playUncannyDread(withScream = false) {
    if (!this.ctx || this.muted) return;
    this.playSample('horror_impact', { volume: 0.72, reverbSend: 0.5 });
    if (withScream) this.playDistantPhantomScream(false);
    this.playBowedMetalScreech(0.95, 1.35);
    this.playWhisperBreath();
  }

  // 진엔딩 / 해제용 차분한 기계 릴레이
  playUnlock() {
    this.playSafeUnlock();
  }
}

window.horrorAudio = new HorrorAudio();
