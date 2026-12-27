/* リールの動画を、スマホの中で1本に編集する（12/24 まなさん）
 * ・編集：おまかせ（いいところを切る・縦・明るさと色）／そのまま（もう編集してある動画。切らずにつなぐだけ）
 * ・文字：見出し・最後に店名
 * ・音楽：なし／元の音／スマホの中で作る曲（3つ・だれの権利もない）／自分の曲。音楽の拍に合わせて切りかえられる
 * 動画も曲もどこにも送らない。できた1本だけを、いつもどおり受付係へ。
 * ReelEdit.open({ files, shop, mode, opts, start }) →（start：開いたらすぐ作りはじめる） { file, url, w, h, dur, sound, same, opts } か null（やめた）
 * ReelEdit.warm()：音を出せるようにする（タップの中で呼ぶ。iPhone の決まり）
 * 12/24 までは見本から gen_reel.py で作っていた。いまはこのファイルを直接直す。 */
window.ReelEdit = (() => {
const W = 432, H = 768, K = 1.25;   // 描く座標は 432×768、画面は 1.25 倍（540×960）
const KO = 2.5;                      // 速い書き出し（WebCodecs）のときは 2.5 倍＝1080×1920（12/25 まなさん：画質と速さ）
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const raf = () => new Promise(r => requestAnimationFrame(r));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3);
const CTA = 'ご予約はプロフィールのリンクから';
const MIME_V = ['video/mp4;codecs=avc1', 'video/mp4'];
const MIME_A = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs="avc1.42E01E,mp4a.40.2"', 'video/mp4'];
const okMime = l => window.MediaRecorder && l.find(m => MediaRecorder.isTypeSupported(m));
const supported = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && okMime(MIME_V));

/* ---- 速い書き出し（12/25 まなさん：作る時間を短く）
 * 再生しながら録るのではなく、動画をコマごとに読み（WebCodecs）、描いて、そのまま mp4 に書く。20秒の動画が数秒でできる。
 * 使えないブラウザでは、今までどおり再生しながら録る。 */
let mbP = null;
/* 書き出しは、スマホの中の動画用の回路（ハードウェア）を先に使う（12/27 まなさん：待ち時間を短く）。使えなければ今までどおり */
let encP = null;
function encHint() {
  if (window.__encHint) return Promise.resolve(window.__encHint);   // 測るとき用
  if (!encP) encP = (async () => {
    try { const r = await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: W * KO, height: H * KO, bitrate: 8e6, framerate: 30, hardwareAcceleration: 'prefer-hardware' }); if (r && r.supported) return { hardwareAcceleration: 'prefer-hardware' }; } catch (e) {}
    return {};
  })();
  return encP;
}
function loadMB() {
  if (window.MB) return Promise.resolve(window.MB);
  if (!mbP) mbP = new Promise((ok, ng) => { const sc = document.createElement('script'); sc.src = 'mb.js?v=1'; sc.onload = () => window.MB ? ok(window.MB) : ng(new Error('mb')); sc.onerror = () => { mbP = null; ng(new Error('mb')); }; document.head.appendChild(sc); });
  return mbP;
}
async function fastOK(withAudio) {
  if (!window.VideoEncoder || !window.VideoDecoder) return false;
  try {
    const M = await loadMB();
    if (!(await M.canEncodeVideo('avc', { width: W * KO, height: H * KO }))) return false;
    if (withAudio && !(await M.canEncodeAudio('aac'))) return false;
    return true;
  } catch (e) { return false; }
}
/** 1本の動画から、時間を指定してコマを取り出す（前から順に読むので速い） */
async function feeder(M, c) {
  if (!c.mbSink) {
    c.mbIn = new M.Input({ source: new M.BlobSource(c.f), formats: [M.MP4, M.QTFF] });
    const tr = await c.mbIn.getPrimaryVideoTrack(); if (!tr) throw new Error('track');
    c.mbSink = new M.VideoSampleSink(tr);
    const sc = Math.min(1, 2400 / Math.max(c.w, c.h));
    c.fc = document.createElement('canvas'); c.fc.width = Math.round(c.w * sc); c.fc.height = Math.round(c.h * sc); c.fctx = c.fc.getContext('2d');
  }
  let it = null, cur = null, nxt = null, drawn = null;
  const pull = async () => { const r = await it.next(); return r.done ? null : r.value; };
  return {
    async start(s0, e0) { it = c.mbSink.samples(Math.max(0, s0 - .05), e0 + .25); cur = null; drawn = null; nxt = await pull(); },
    async at(lt) {
      while (nxt && nxt.timestamp <= lt + 1e-4) { if (cur) cur.close(); cur = nxt; nxt = await pull(); }
      if (!cur && nxt) { cur = nxt; nxt = await pull(); }
      if (cur && cur !== drawn) {
        drawn = cur;
        const g = c.fix ? glFrame(cur, c.fix, c.fc.width, c.fc.height) : null;
        if (g) { c.cur = g; c.fixed = true; return; }
        cur.drawWithFit(c.fctx, { fit: 'fill' }); c.fixed = false;
      }
      if (!c.fixed) c.cur = c.fc;
    },
    async end() { try { if (cur) cur.close(); if (nxt) nxt.close(); await it.return(); } catch (e) {} c.cur = null; c.fixed = false; }
  };
}
/* 色の補正を GPU で（1080×1920 でも1コマ数ミリ秒）。使えないときは今までの計算 */
let GLF = null;
function glFix(src, fx) {
  if (GLF === false || !fx.k) return null;
  try {
    if (!GLF) {
      const c = document.createElement('canvas'), gl = c.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
      if (!gl) { GLF = false; return null; }
      const sh = (t, src2) => { const o = gl.createShader(t); gl.shaderSource(o, src2); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('sh'); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;uniform float r;varying vec2 u;void main(){vec2 d=vec2((p.x+1.)*.5,(1.-p.y)*.5);u=r<.5?d:r<1.5?vec2(d.y,1.-d.x):r<2.5?vec2(1.-d.x,1.-d.y):vec2(1.-d.y,d.x);gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 u;uniform sampler2D t;uniform vec3 k;uniform float g;void main(){vec3 c=texture2D(t,u).rgb;c=pow(min(c*k,vec3(1.)),vec3(g));float l=dot(c,vec3(.299,.587,.114));gl_FragColor=vec4(clamp(vec3(l)+(c-vec3(l))*1.14,0.,1.),1.);}'));
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link'); gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(q => gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE));
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(q => gl.texParameteri(gl.TEXTURE_2D, q, gl.LINEAR));
      GLF = { c, gl, uk: gl.getUniformLocation(pr, 'k'), ug: gl.getUniformLocation(pr, 'g'), ur: gl.getUniformLocation(pr, 'r') };
    }
    const { c, gl } = GLF;
    if (c.width !== src.width || c.height !== src.height) { c.width = src.width; c.height = src.height; gl.viewport(0, 0, c.width, c.height); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.uniform3f(GLF.uk, fx.k[0], fx.k[1], fx.k[2]); gl.uniform1f(GLF.ug, fx.gamma); gl.uniform1f(GLF.ur, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return c;
  } catch (e) { GLF = false; return null; }
}

/** 読んだコマに、回転と色の補正を GPU でまとめてかける（できなければ null） */
function glFrame(sample, fx, dw, dh) {
  if (GLF === false) return null;
  if (!GLF) { const t = document.createElement('canvas'); t.width = t.height = 2; glFix(t, { k: [1, 1, 1], gamma: 1 }); if (!GLF) return null; }
  let vf = null;
  try {
    const { c, gl } = GLF, rot = ((sample.rotation || 0) % 360 + 360) % 360 / 90;
    if (c.width !== dw || c.height !== dh) { c.width = dw; c.height = dh; gl.viewport(0, 0, dw, dh); }
    vf = sample.toVideoFrame();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vf);
    const k = fx ? fx.k : [1, 1, 1];
    gl.uniform3f(GLF.uk, k[0], k[1], k[2]); gl.uniform1f(GLF.ug, fx ? fx.gamma : 1); gl.uniform1f(GLF.ur, rot);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return c;
  } catch (e) { return null; } finally { if (vf) vf.close(); }
}

/* ---- AI に動画を見てもらう（12/25 まなさん：毎回動画を見て、トレンドと合わせて編集を決める）
 * 送るのは、動画から切り出した小さい静止画（数枚）だけ。顔はスマホの中で見つけて、モザイクにしてから送る。
 * 顔を見つける道具（face.js・mp/＝Google の MediaPipe・Apache-2.0）が読めないときは、送らない（AI なしで今までどおり作る）。 */
let faceP = null;
function loadFace() {
  if (!faceP) faceP = (async () => {
    if (!window.FV) await new Promise((ok, ng) => { const sc = document.createElement('script'); sc.src = 'face.js?v=1'; sc.onload = ok; sc.onerror = () => ng(new Error('face')); document.head.appendChild(sc); });
    const base = new URL('mp', location.href).href;
    const files = await window.FV.FilesetResolver.forVisionTasks(base);
    return window.FV.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: base + '/face.tflite' }, runningMode: 'IMAGE', minDetectionConfidence: .3 });
  })().catch(e => { faceP = null; throw e; });
  return faceP;
}
/** 顔のところをモザイクに（おでこ・あごまで少し広めに） */
function mosaic(cv, b) {
  const x = Math.max(0, b.originX - b.width * .35), y = Math.max(0, b.originY - b.height * .45);
  const w = Math.min(cv.width - x, b.width * 1.7), h = Math.min(cv.height - y, b.height * 1.75);
  if (w < 2 || h < 2) return;
  const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(w / Math.max(6, w / 6))); t.height = Math.max(1, Math.round(h / Math.max(6, w / 6)));
  t.getContext('2d').drawImage(cv, x, y, w, h, 0, 0, t.width, t.height);
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(t, 0, 0, t.width, t.height, x, y, w, h); c.imageSmoothingEnabled = true;
}
/** 動画から静止画を数枚（1本につき1〜3枚・合わせて8枚まで）。顔をぼかした JPEG（base64） */
async function stills(clips) {
  const det = await loadFace();
  const per = clips.length <= 2 ? 3 : clips.length <= 4 ? 2 : 1, out = [];
  for (const [ci, c] of clips.entries()) for (let k = 0; k < per && out.length < 8; k++) {
    const t = Math.max(.3, Math.min(c.dur - .2, c.dur * (per === 1 ? .5 : .15 + .7 * k / (per - 1))));
    const v = await c.shot(t);
    const big = document.createElement('canvas'), sc = 640 / Math.max(c.w, c.h);
    big.width = Math.round(c.w * sc); big.height = Math.round(c.h * sc); big.getContext('2d').drawImage(v, 0, 0, big.width, big.height);
    const r = det.detect(big); (r.detections || []).forEach(d => d.boundingBox && mosaic(big, d.boundingBox));
    const sm = document.createElement('canvas'), s2 = 384 / Math.max(big.width, big.height);
    sm.width = Math.round(big.width * s2); sm.height = Math.round(big.height * s2); sm.getContext('2d').drawImage(big, 0, 0, sm.width, sm.height);
    out.push({ clip: ci, t: Math.round(t * 10) / 10, faces: (r.detections || []).length, b64: sm.toDataURL('image/jpeg', .72).split(',')[1] });
  }
  return out;
}

/* ---- 音（ひとつの AudioContext を使いまわす） ---- */
let AC = null;
function ac() { if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (C) try { AC = new C(); } catch (e) {} } return AC; }
function warm() {
  const a = ac(); if (!a) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  try { const s = a.createBufferSource(); s.buffer = a.createBuffer(1, 1, 22050); s.connect(a.destination); s.start(0); } catch (e) {}
}
async function running() {
  const a = ac(); if (!a) return null;
  if (a.state !== 'running') { try { await Promise.race([a.resume(), sleep(500)]); } catch (e) {} }
  return a.state === 'running' ? a : null;
}

/* ---- スマホの中で作る曲（Web Audio で1音ずつ作る。だれの権利もない） ---- */
const SONGS = [
  { id: 'light', name: 'かろやか', bpm: 112 },
  { id: 'calm', name: 'しっとり', bpm: 82 },
  { id: 'bounce', name: 'はずむ', bpm: 124 },
];
const songCache = new Map();
function makeSong(id, sec) {
  sec = Math.max(4, Math.ceil(sec) + 1);
  const k = id + ':' + sec; if (!songCache.has(k)) songCache.set(k, synth(id, sec).then(buf => ({ buf, bpm: SONGS.find(s => s.id === id).bpm, off: 0 })));
  return songCache.get(k);
}
async function synth(id, sec) {
  const S = SONGS.find(s => s.id === id), sr = 44100, O = new OfflineAudioContext(2, sr * sec, sr), bt = 60 / S.bpm;
  const comp = O.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(O.destination);
  const master = O.createGain(); master.gain.value = .75; master.connect(comp);
  const padBus = O.createGain(); padBus.gain.value = 1; padBus.connect(master);
  const dl = O.createDelay(1); dl.delayTime.value = bt * .75; const fb = O.createGain(); fb.gain.value = .28; const wet = O.createGain(); wet.gain.value = .35;
  padBus.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(master);
  const noise = O.createBuffer(1, sr, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const kick = (t, v = 1) => { const o = O.createOscillator(), g = O.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .12);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + .38); o.connect(g); g.connect(master); o.start(t); o.stop(t + .4); };
  const nz = (t, dur, v, type, f, q = 1) => { const s = O.createBufferSource(); s.buffer = noise; const fl = O.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = O.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random() * .5); s.stop(t + dur + .02); };
  const clap = (t, v = .5) => [0, .011, .023].forEach((d, i) => nz(t + d, i === 2 ? .16 : .04, v, 'bandpass', 1400, 1.1));
  const rim = (t, v = .25) => { nz(t, .05, v, 'bandpass', 2600, 2); };
  const hat = (t, v = .1, open = false) => nz(t, open ? .2 : .045, v, 'highpass', 8500, .7);
  function tone(t, m, dur, v, { type = 'triangle', cut = 4000, a = .005, pad = false, bus = master, det = 0 } = {}) {
    const o = O.createOscillator(); o.type = type; o.frequency.value = hz(m); o.detune.value = det;
    const fl = O.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; const g = O.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
    if (pad) { g.gain.setValueAtTime(v, t + Math.max(a, dur - .25)); g.gain.linearRampToValueAtTime(0, t + dur); }
    else g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + .05);
  }
  const P = {
    light: { ch: [[60, 64, 67], [59, 62, 67], [57, 60, 64], [57, 60, 65]], ba: [36, 43, 45, 41] },
    calm: { ch: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]], ba: [41, 40, 38, 36] },
    bounce: { ch: [[57, 60, 64], [57, 60, 65], [55, 60, 64], [55, 59, 62]], ba: [45, 41, 48, 43] },
  }[id];
  const bars = Math.ceil(sec / (bt * 4));
  for (let b = 0; b < bars; b++) {
    const t0 = b * 4 * bt, ch = P.ch[b % 4], root = P.ba[b % 4];
    if (id === 'light') {
      ch.forEach(m => { tone(t0, m, bt * 4, .035, { type: 'sawtooth', cut: 1100, a: .25, pad: true, bus: padBus, det: -6 }); tone(t0, m, bt * 4, .035, { type: 'sawtooth', cut: 1100, a: .25, pad: true, bus: padBus, det: 6 }); });
      const arp = [ch[0], ch[1], ch[2], ch[0] + 12, ch[2], ch[1], ch[0] + 12, ch[2] + 12];
      arp.forEach((m, i) => tone(t0 + i * bt / 2, m + 12, bt * .9, .07, { type: 'triangle', cut: 5000 }));
      [0, 1.5, 2, 3].forEach(x => tone(t0 + x * bt, root, bt * .45, .22, { type: 'triangle', cut: 900 }));
      [0, 2, 2.5].forEach(x => kick(t0 + x * bt, .9)); [1, 3].forEach(x => clap(t0 + x * bt, .42));
      for (let i = 0; i < 8; i++) hat(t0 + i * bt / 2, i % 2 ? .07 : .045);
    } else if (id === 'calm') {
      ch.forEach(m => tone(t0, m, bt * 4, .028, { type: 'sine', cut: 2000, a: .5, pad: true, bus: padBus }));
      [0, 2.5].forEach(x => ch.forEach(m => { tone(t0 + x * bt, m + 12, bt * 1.6, .045, { type: 'sine', cut: 3000, a: .01 }); tone(t0 + x * bt, m + 24, bt * .8, .012, { type: 'sine', a: .005 }); }));
      tone(t0, root, bt * 1.8, .22, { type: 'sine', cut: 600 }); tone(t0 + 2.5 * bt, root, bt * 1.2, .16, { type: 'sine', cut: 600 });
      [0, 2.5].forEach(x => kick(t0 + x * bt, .55)); [1, 3].forEach(x => rim(t0 + x * bt, .22));
      for (let i = 0; i < 8; i++) hat(t0 + (i + (i % 2 ? .16 : 0)) * bt / 2, i % 2 ? .035 : .05);
    } else {
      [.5, 1.5, 2.5, 3.5].forEach(x => ch.forEach(m => tone(t0 + x * bt, m + 12, bt * .3, .045, { type: 'square', cut: 2600, bus: padBus })));
      for (let i = 0; i < 4; i++) { tone(t0 + (i + .5) * bt, root, bt * .4, .2, { type: 'sawtooth', cut: 520 }); tone(t0 + (i + .75) * bt, root + 12, bt * .2, .08, { type: 'sawtooth', cut: 700 }); }
      for (let i = 0; i < 4; i++) { kick(t0 + i * bt, 1); hat(t0 + (i + .5) * bt, .09, true); hat(t0 + (i + .25) * bt, .035); hat(t0 + (i + .75) * bt, .035); }
      [1, 3].forEach(x => clap(t0 + x * bt, .45));
    }
  }
  return O.startRendering();
}

/* ---- 自分の曲：拍の速さと、拍の位置を見つける ---- */
async function loadSong(file) {
  const a = ac(); if (!a) throw new Error('no audio');
  const buf = await a.decodeAudioData(await file.arrayBuffer());
  return Object.assign({ buf, own: true, name: file.name.replace(/\.[^.]+$/, '') }, beatsOf(buf));
}
function beatsOf(buf) {
  const sr = buf.sampleRate, d0 = buf.getChannelData(0), d1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : d0;
  const FPS = 100, hop = Math.round(sr / FPS), n = Math.min(Math.floor(d0.length / hop), FPS * 45);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * hop, z = (i + 1) * hop; j < z; j += 2) { const v = (d0[j] + d1[j]) * .5; s += v * v; } e[i] = Math.log(1e-7 + s); }
  const on = new Float32Array(n); for (let i = 1; i < n; i++) on[i] = Math.max(0, e[i] - e[i - 1]);
  const val = x => { const i = Math.round(x); return i < n ? Math.max(on[i], i > 0 ? on[i - 1] * .6 : 0, i + 1 < n ? on[i + 1] * .6 : 0) : 0; };
  // だいたいの速さ（70〜180）。120 あたりを少しだけ選びやすく
  let best = -1, lag = 50;
  for (let L = Math.round(FPS * 60 / 180); L <= Math.round(FPS * 60 / 70); L++) {
    let s = 0; for (let i = L; i < n; i++) s += on[i] * on[i - L]; s /= (n - L);
    s *= Math.exp(-Math.pow(Math.log2(FPS * 60 / L / 120), 2) / .5); if (s > best) { best = s; lag = L; }
  }
  // 細かく合わせる（速さ・拍の位置）
  let bp = lag, bo = 0, bs = -1;
  for (let p = lag - 1.5; p <= lag + 1.5; p += .05) for (let o = 0; o < p; o += 1) {
    let s = 0; for (let x = o; x < n; x += p) s += val(x); if (s > bs) { bs = s; bp = p; bo = o; }
  }
  let mx = -1e9; for (let i = 0; i < n; i++) mx = Math.max(mx, e[i]);
  let st = 0; while (st < n && e[st] < mx - 4.5) st++;   // 静かな出だしはとばす
  let off = bo; while (off < st) off += bp;
  return { bpm: Math.round(FPS * 60 / bp * 10) / 10, off: off / FPS };
}

/* ---- 音をまとめる（元の音・曲を、できあがりの長さに並べる） ---- */
async function mixAudio(segs, total, music, song) {
  if (music === 'none') return null;
  const sr = 44100, O = new OfflineAudioContext(2, Math.max(1, Math.ceil(sr * total)), sr);
  if (music === 'orig') {
    let any = false;
    for (const sg of segs) {
      const b = sg.c.audio; if (!b || sg.s >= b.duration) continue;
      const s = O.createBufferSource(), g = O.createGain(), len = sg.e - sg.s, f = Math.min(.04, len / 4);
      s.buffer = b; g.gain.setValueAtTime(0, sg.at); g.gain.linearRampToValueAtTime(1, sg.at + f);
      g.gain.setValueAtTime(1, sg.at + len - f); g.gain.linearRampToValueAtTime(0, sg.at + len);
      s.connect(g); g.connect(O.destination); s.start(sg.at, sg.s, len); any = true;
    }
    if (!any) return null;
  } else {
    if (!song) return null;
    const s = O.createBufferSource(), g = O.createGain(), fo = Math.min(1.2, total / 4);
    s.buffer = song.buf; g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(.9, .04);
    g.gain.setValueAtTime(.9, total - fo); g.gain.linearRampToValueAtTime(0, total);
    s.connect(g); g.connect(O.destination); s.start(0, song.off || 0);
  }
  return O.startRendering();
}

/* ---- 見た目 ---- */
const CSS = `
.aiwhy{margin:0 0 10px;padding:9px 12px;border-radius:14px;background:rgba(124,104,238,.09);color:#5b48d6;font-size:12.5px;line-height:1.55}
.aiwhy b{display:inline-block;margin-right:6px;padding:1px 7px;border-radius:999px;background:linear-gradient(135deg,#9C8BFF,#7C68EE);color:#fff;font-size:11px}
.aiwhy.wait{color:#8C8189;background:rgba(255,255,255,.5)}

:host{all:initial}
:host{color-scheme:light;--ink:#1F1C26;--sub:#8C8189;--purple:#7C68EE;--edge:rgba(255,255,255,.85);--ff:"Zen Maru Gothic",system-ui,sans-serif}
*{box-sizing:border-box;min-width:0;margin:0;padding:0}
[hidden]{display:none!important}
.bg{position:fixed;inset:0;z-index:9000;background:rgba(240,234,244,.55);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);overflow:auto;
  font:16px/1.6 var(--ff);color:var(--ink);opacity:0;transition:opacity .35s}
.bg.in{opacity:1}
.wrap{max-width:400px;margin:0 auto;padding:max(14px,env(safe-area-inset-top)) 14px 40px}
.card{position:relative;border-radius:30px;padding:16px;background:linear-gradient(160deg,rgba(255,255,255,.78),rgba(255,255,255,.5));
  border:1px solid var(--edge);box-shadow:0 18px 40px -18px rgba(90,70,120,.35),inset 0 1px 0 #fff;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
  transform:translateY(16px);transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.bg.in .card{transform:none}
.frame{position:relative;max-height:54vh;aspect-ratio:9/16;width:auto;margin:0 auto;border-radius:22px;overflow:hidden;background:#2A2230}
.frame canvas,.frame video{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}
.frame video{background:#000}
.ring{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.ring rect{fill:none;stroke:url(#rb);stroke-width:5;stroke-linecap:round;transition:opacity .6s}
.fw{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.idle{position:absolute;inset:0;display:grid;place-items:center;background:linear-gradient(160deg,#E9DEF0,#D9D2EE 50%,#CFE6EE)}
.idle span{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.6);border-top-color:#fff;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.steps{display:flex;flex-wrap:wrap;gap:6px;margin:12px 2px 2px;list-style:none}
.steps:empty{display:none}
.steps li{font-size:13px;font-weight:700;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.6);color:#B5AEB8;border:1px solid rgba(255,255,255,.9);transition:all .5s}
.steps li.on{color:#fff;background:linear-gradient(135deg,#B6AAFF,#9184F8 55%,#88AEF6);border-color:transparent;box-shadow:0 6px 14px -6px rgba(124,104,238,.6)}
.steps li.now{color:var(--purple);background:#fff;animation:pulse 1.4s ease-in-out infinite}
@keyframes pulse{50%{box-shadow:0 0 0 5px rgba(124,104,238,.15)}}
.btns{display:grid;grid-template-columns:1fr 1.6fr;gap:10px;margin-top:14px}
.btn{display:grid;place-items:center;min-height:50px;border-radius:999px;border:0;font:700 15px/1.2 var(--ff);letter-spacing:.06em;cursor:pointer;text-align:center;padding:0 10px}
.btn.p{color:#fff;background:linear-gradient(135deg,#9C8BFF,#7C68EE);box-shadow:0 10px 22px -10px rgba(124,104,238,.8)}
.btn.s{color:var(--purple);background:#fff;border:1px solid rgba(124,104,238,.25)}
.btn:disabled{opacity:.45;cursor:default}
.btn:focus-visible,.opts button:focus-visible{outline:3px solid rgba(124,104,238,.45);outline-offset:2px}
.msg{min-height:1.6em;margin:10px 4px 0;font-size:14px;font-weight:700;color:var(--purple);text-align:center}
.opts{display:grid;gap:9px;margin-top:12px;transition:opacity .3s}
.opts.off{opacity:.45;pointer-events:none}
.row{display:grid;grid-template-columns:38px 1fr;align-items:center;gap:8px}
.lb{font-size:13px;font-weight:700;color:var(--sub)}
.seg{display:flex;gap:4px;padding:4px;border-radius:999px;background:rgba(214,196,196,.32)}
.seg button{flex:1;border:0;background:transparent;font:700 14px/1 var(--ff);color:#8C8189;padding:10px 0;border-radius:999px;cursor:pointer}
.seg button[aria-pressed=true]{background:#fff;color:var(--ink);box-shadow:0 4px 10px -4px rgba(90,70,120,.3)}
.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:3px 2px;margin:-3px -2px}
.chips::-webkit-scrollbar{display:none}
.chips button,.tg{flex:none;border:1px solid rgba(124,104,238,.22);background:rgba(255,255,255,.72);color:var(--ink);font:700 13px/1 var(--ff);padding:10px 13px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:background .25s,color .25s}
.chips button[aria-pressed=true],.tg[aria-pressed=true]{color:#fff;background:linear-gradient(135deg,#9C8BFF,#7C68EE);border-color:transparent;box-shadow:0 6px 14px -8px rgba(124,104,238,.8)}
.chips button.play{animation:pulse 1s ease-in-out infinite}
.tx{display:grid;grid-template-columns:1fr auto;gap:6px}
.tin{width:100%;font:500 16px/1.4 var(--ff);padding:9px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.95);background:rgba(255,255,255,.75);color:var(--ink);outline:none}
.tin:focus-visible{box-shadow:0 0 0 3px rgba(124,104,238,.35)}
.note{font-size:12px;color:var(--sub);line-height:1.6;margin:0 2px}
.track{position:relative;display:flex;gap:7px;height:52px;margin:12px 2px 0;transition:gap .6s}
.track:empty{display:none}
.clip{display:flex;flex:var(--d) 1 0;border-radius:11px;overflow:hidden;background:rgba(255,255,255,.5);transition:flex-grow .7s ease,border-radius .6s,opacity .5s,transform .5s;
  box-shadow:0 6px 14px -8px rgba(90,70,120,.5);opacity:0;transform:translateY(10px)}
.clip.in{opacity:1;transform:none}
.part{position:relative;flex:var(--d) 1 0;min-width:0;overflow:hidden;transition:flex-grow .7s ease,opacity .5s,filter .4s}
.part canvas{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}
.part.cut{filter:grayscale(1) brightness(1.15);opacity:.45}
.part.gone{flex-grow:0;opacity:0}
.track.joined{gap:0}
.track.joined .clip{border-radius:0}
.track.joined .clip:first-child{border-radius:11px 0 0 11px}
.track.joined .clip:last-child{border-radius:0 11px 11px 0}
.track.joined .clip + .clip{border-left:2px solid rgba(255,255,255,.9)}
.sci{position:absolute;top:-14px;width:30px;height:80px;margin-left:-15px;pointer-events:none;opacity:0;transition:left .45s ease,opacity .3s}
.sci.on{opacity:1}
.sci i{position:absolute;left:14px;top:14px;bottom:0;width:2px;background:#fff;box-shadow:0 0 8px rgba(124,104,238,.9)}
.sci svg{position:absolute;left:3px;top:0;width:24px;height:24px;color:var(--purple);transform-origin:50% 60%}
.sci.snip svg{animation:snip .35s ease}
@keyframes snip{40%{transform:scale(1.25) rotate(-12deg)}}
.head{position:absolute;top:-5px;bottom:-5px;width:3px;margin-left:-1.5px;border-radius:2px;background:#fff;box-shadow:0 0 0 1px rgba(124,104,238,.5),0 0 10px rgba(124,104,238,.8);opacity:0;transition:opacity .4s}
.head.on{opacity:1}
.beat{position:absolute;inset:0;pointer-events:none}
.beat i{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:rgba(255,255,255,.7);border-radius:1px}
.beat i.bar{background:#fff;box-shadow:0 0 4px rgba(124,104,238,.7)}
.swarm{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5}
.lanes{position:relative;height:0;margin:0 2px;transition:height .5s,margin .5s;overflow:hidden}
.lanes.on{height:30px;margin:6px 2px 0}
.lane{position:absolute;left:0;right:0;height:7px;border-radius:4px;background:rgba(124,104,238,.08)}
.blk{position:absolute;height:7px;border-radius:3px;background:var(--c);box-shadow:0 0 6px var(--c)}
@media (prefers-reduced-motion:reduce){.clip,.part,.sci,.track{transition:none}.sci.snip svg,.steps li.now,.chips button.play{animation:none}}
`;
const MARK = `<div class="wrap"><article class="card">
    <div class="frame" id="frame">
      <div class="idle" id="idle"><span></span></div>
      <canvas id="view"></canvas>
      <video id="out" playsinline controls loop hidden></video>
      <svg class="ring" id="ring" aria-hidden="true">
        <defs><linearGradient id="rb" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FCA9A0"/><stop offset=".35" stop-color="#C79BF0"/><stop offset=".7" stop-color="#9AB8FF"/><stop offset="1" stop-color="#8FE3E6"/></linearGradient></defs>
        <rect id="rr" x="2.5" y="2.5" rx="20" style="opacity:0"/>
      </svg>
      <canvas class="fw" id="fw"></canvas>
    </div>
    <div class="track" id="track"></div>
    <div class="lanes" id="lanes"><div class="lane" style="top:0"></div><div class="lane" style="top:11px"></div><div class="lane" style="top:22px"></div></div>
    <ul class="steps" id="steps"></ul>
    <p class="msg" id="msg" role="status">動画を読みこんでいます…</p>
    <div class="opts" id="opts">
      <p class="aiwhy" id="aiwhy" hidden></p>
      <div class="row"><span class="lb">編集</span><div class="seg" id="mode"><button type="button" data-v="auto">おまかせ</button><button type="button" data-v="keep">そのまま</button></div></div>
      <div class="row"><span class="lb">文字</span><div class="tx"><input class="tin" type="text" id="ttl" maxlength="20" autocomplete="off" spellcheck="false" placeholder="見出し（なくてもよい）"><button type="button" class="tg" id="shopEnd">最後に店名</button></div></div>
      <div class="row"><span class="lb">音楽</span><div class="chips" id="mus"></div></div>
      <div class="row" id="syncRow"><span class="lb"></span><div><button type="button" class="tg" id="sync">音楽に合わせて切りかえる</button></div></div>
      <p class="note" id="mnote" hidden>市販の曲は、インスタで音が消されることがあります。使ってよい曲を選んでください。</p>
      <input type="file" id="af" accept="audio/*" hidden>
    </div>
    <div class="btns"><button type="button" class="btn s" id="cancel">やめる</button><button type="button" class="btn p" id="use" disabled>作る</button></div>
    <canvas class="swarm" id="swarm" aria-hidden="true"></canvas>
  </article></div>`;
const SCI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.2 15.8 19 3M15.8 15.8 5 3"/></svg>';
const NEON = ['#B6FF3B', '#FF4FD8', '#4FC3FF', '#FFD43B', '#7CFFB2', '#A98BFF', '#FF8FB1'];
const SHAPE = {
  cut: { s: 'M8.2 15.8 19 3M15.8 15.8 5 3', c: [[6, 18, 3], [18, 18, 3]] },
  join: { s: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1' },
  text: { t: 'Aa' }, note: { t: '♪' },
  pen: { f: 'M2 22l1.2-4.6L15.8 4.8a2.4 2.4 0 0 1 3.4 3.4L6.6 20.8z', s: 'M14 6.6l3.4 3.4', tip: [2, 22] },
  light: { light: true }
};
const SHAPE_P = {}; for (const [k, v] of Object.entries(SHAPE)) SHAPE_P[k] = { s: v.s && new Path2D(v.s), f: v.f && new Path2D(v.f), c: v.c, t: v.t, tip: v.tip, light: v.light };

/* ---- 動画を読む ---- */
async function videoClip(f) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(f);
  await new Promise((ok, ng) => { v.onloadeddata = ok; v.onerror = ng; });
  const d = v.duration && isFinite(v.duration) ? v.duration : 4;
  return { f, el: v, w: v.videoWidth, h: v.videoHeight, dur: d, s: 0, e: d, audio: undefined,
    seek: t => new Promise(r => { if (Math.abs(v.currentTime - t) < .01) return r(); const to = setTimeout(r, 1500); v.onseeked = () => { clearTimeout(to); r(); }; v.currentTime = t; }),
    play: async () => { try { await v.play(); } catch (err) {} }, stop() { v.pause(); },
    shot: (() => { let v2 = null, ready = null;   // コマの絵は別の動画で、うしろで作る（再生のじゃまをしない）
      return async t => { if (!v2) { v2 = document.createElement('video'); v2.muted = true; v2.preload = 'auto'; v2.src = v.src;
          ready = new Promise(r => { v2.onloadeddata = r; v2.onerror = r; }); }
        await ready; await new Promise(r => { if (Math.abs(v2.currentTime - t) < .01) return r(); const to = setTimeout(r, 1500); v2.onseeked = () => { clearTimeout(to); r(); }; v2.currentTime = t; }); return v2; }; })() };
}
async function audioOf(c) {   // 元の音（なければ null）
  if (c.audio !== undefined) return c.audio;
  const a = ac(); if (!a) return (c.audio = null);
  try { c.audio = await a.decodeAudioData(await c.f.arrayBuffer()); } catch (e) { c.audio = null; }
  return c.audio;
}

/* ---- 縦に切りぬいて描く（s＝0 で横長のまま全部、1 で縦いっぱい。z＝拍で少し寄る） ---- */
function place(ctx, c, s, z = 1) {
  const contain = Math.min(W / c.w, H / c.h), cover = Math.max(W / c.w, H / c.h);
  const k = (contain + (cover - contain) * s) * z, dw = c.w * k, dh = c.h * k;
  ctx.fillStyle = '#2A2230'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(c.cur || c.el, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

/* ---- 自動補正（アプリの写真と同じ考え：色かぶり±6%・暗いときだけ明るく・少し鮮やか） ---- */
function makeFix(ctx) {
  const d = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data; let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 7) { const l = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; if (l < 18) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  if (!n) return null;
  r /= n; g /= n; b /= n; const L = (r + g + b) / 3, cl = x => Math.min(1.06, Math.max(.94, x));
  const luma = r * .299 + g * .587 + b * .114, gamma = luma < 125 ? Math.max(.72, 1 - (125 - luma) / 125 * .55) : 1;
  const ks = [cl(L / r), cl(L / g), cl(L / b)];
  const lut = ks.map(k => { const a = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) a[v] = 255 * Math.pow(Math.min(1, v * k / 255), gamma); return a; });
  lut.k = ks; lut.gamma = gamma; return lut;
}
function applyFix(ctx, lut) {
  if (!lut) return;
  const gpu = glFix(ctx.canvas, lut);
  if (gpu) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(gpu, 0, 0); ctx.restore(); return; }
  const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height), d = img.data, [R, G, B] = lut, S = 1.14;
  for (let i = 0; i < d.length; i += 4) {
    const r = R[d[i]], g = G[d[i + 1]], b = B[d[i + 2]], l = r * .299 + g * .587 + b * .114;
    d[i] = l + (r - l) * S; d[i + 1] = l + (g - l) * S; d[i + 2] = l + (b - l) * S;
  }
  ctx.putImageData(img, 0, 0);
}

/* ---- 文字（見出し・最後に店名とリンク）。長い見出しは小さく、それでも長ければ2行 ---- */
function fitTitle(ctx, title) {
  for (let fs = 40; fs >= 26; fs -= 2) { ctx.font = `900 ${fs}px "Zen Maru Gothic", sans-serif`; if (ctx.measureText(title).width <= W - 48) return { fs, lines: [title] }; }
  const h = Math.ceil(title.length / 2), lines = [title.slice(0, h), title.slice(h)];
  for (let fs = 36; fs >= 20; fs -= 2) { ctx.font = `900 ${fs}px "Zen Maru Gothic", sans-serif`; if (Math.max(...lines.map(l => ctx.measureText(l).width)) <= W - 48) return { fs, lines }; }
  return { fs: 20, lines };
}
const SPR = new Map();
function sprite(key, w, h, sc, draw) {
  const k = key + '|' + sc; let c = SPR.get(k);
  if (!c) { c = document.createElement('canvas'); c.width = Math.ceil(w * sc); c.height = Math.ceil(h * sc); const x = c.getContext('2d'); x.scale(sc, sc); draw(x); if (SPR.size > 24) SPR.clear(); SPR.set(k, c); }
  return c;
}
function texts(ctx, t, tm, title, shop) {
  const dpr = Math.round((ctx.getTransform().d || K) * 100) / 100;   // 文字の絵の細かさ（拍で寄る・ぽんと出る前の値）
  const a1 = title ? ease((t - tm.tIn) / (tm.pop ? .2 : .6)) * (1 - ease((t - tm.tOut) / .5)) : 0;
  if (a1 > 0) {
    ctx.save(); ctx.globalAlpha = a1; ctx.textAlign = 'center';
    const { fs, lines } = fitTitle(ctx, title), y0 = 150 - (1 - a1) * 14 - (lines.length - 1) * fs * .6;
    if (tm.pop) { const sc = 1 + (1 - a1) * .25; ctx.translate(W / 2, y0); ctx.scale(sc, sc); ctx.translate(-W / 2, -y0); }
    // 文字とかげは1回だけ描いて使いまわす（毎コマ描くと重い・12/25）
    const pad = fs + 30, hh = pad + (lines.length - 1) * fs * 1.2 + 50;
    const sp = sprite('t|' + title + '|' + fs, W, hh, dpr, x => {
      x.textAlign = 'center'; x.font = `900 ${fs}px "Zen Maru Gothic", sans-serif`; x.shadowColor = 'rgba(40,20,60,.45)'; x.shadowBlur = 18; x.fillStyle = '#fff';
      lines.forEach((l, i) => x.fillText(l, W / 2, pad + i * fs * 1.2));
      x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(W / 2 - 28, pad + (lines.length - 1) * fs * 1.2 + 20, 56, 3);
    });
    ctx.drawImage(sp, 0, y0 - pad, W, hh);
    ctx.restore();
  }
  if (tm.endAt == null || !shop) return;
  const a2 = ease((t - tm.endAt) / .6);
  if (a2 > 0) {
    ctx.save(); ctx.globalAlpha = a2;
    const g = ctx.createLinearGradient(0, H - 260, 0, H); g.addColorStop(0, 'rgba(30,20,40,0)'); g.addColorStop(1, 'rgba(30,20,40,.72)');
    ctx.fillStyle = g; ctx.fillRect(0, H - 260, W, 260);
    const sp = sprite('s|' + shop, W, 110, dpr, x => {
      x.textAlign = 'center'; x.fillStyle = '#fff';
      let fs = 30; x.font = `500 ${fs}px "Cormorant Garamond", "Zen Maru Gothic", serif`;
      while (fs > 18 && x.measureText(shop).width > W - 40) { fs -= 2; x.font = `500 ${fs}px "Cormorant Garamond", "Zen Maru Gothic", serif`; }
      x.fillText(shop, W / 2, 50);
      x.font = '700 17px "Zen Maru Gothic", sans-serif'; x.fillStyle = 'rgba(255,255,255,.88)'; x.fillText(CTA, W / 2, 88);
    });
    ctx.drawImage(sp, 0, H - 160 + (1 - a2) * 10, W, 110);
    ctx.restore();
  }
}

/* ---- 編集のしかた（どこを何秒使うか。音楽に合わせるときは、拍のところで切りかえる） ---- */
function makePlan(clips0, o, song, ai) {
  const auto = o.mode === 'auto', max = auto ? 20 : 60;
  const beat = o.sync && song && (o.music !== 'none' && o.music !== 'orig') ? 60 / song.bpm : 0;
  const segs = []; let acc = 0;
  // AI の答え（おまかせのとき）：見せる順・いちばん見せたい場面・テンポ・最初の1秒（12/25）
  const A = auto && ai && ai.frames ? ai : null;
  const clips = A ? A.order.filter(i => clips0[i]).map(i => clips0[i]).concat(clips0.filter((_, i) => !A.order.includes(i))) : clips0;
  const base = A ? ({ 'ゆっくり': 4.5, 'ふつう': 3.5, 'はやい': 2.5 })[A.pace] || 3.5 : 4;
  const bestT = c => { if (!A) return null; const ci = clips0.indexOf(c); let b = null; A.frames.forEach((f, i) => { if (f.clip === ci && (b == null || A.scores[i] > A.scores[b])) b = i; }); return b == null ? null : A.frames[b].t; };
  if (A && A.hook >= 0 && A.frames[A.hook]) {
    const f = A.frames[A.hook], c = clips0[f.clip], hl = Math.min(beat ? beat * 2 : 1, c.dur);
    const s0 = Math.max(0, Math.min(c.dur - hl, f.t - hl * .3));
    if (hl >= .5) { segs.push({ c, s: s0, e: s0 + hl, at: 0, hook: true }); acc = hl; }
  }
  for (const c of clips) {
    let s = auto ? (c.dur > 2 ? Math.min(.5, c.dur * .1) : 0) : 0, room = Math.min(c.dur - s, max - acc);
    let len = auto ? Math.min(base, room) : room;
    const bt = bestT(c); if (bt != null) { s = Math.max(c.dur > 2 ? .3 : 0, Math.min(c.dur - len, bt - len * .4)); room = Math.min(c.dur - s, max - acc); len = Math.min(len, room); }
    if (beat) {
      let n = auto ? Math.max(2, Math.round(len / beat / 2) * 2) : Math.floor(len / beat + 1e-6);
      while (n > 1 && n * beat > room + 1e-6) n--;
      if (n >= 1 && n * beat <= room + 1e-6) len = n * beat;
    }
    if (len < .3) break;
    segs.push({ c, s, e: s + len, at: acc, dup: segs.some(x => x.c === c) }); acc += len;
    if (acc >= max - .3) break;
  }
  const total = acc, shop = o.shopEnd;
  let endAt = null; if (shop) endAt = beat ? Math.max(0, total - Math.ceil(2.2 / beat) * beat) : Math.max(0, total - 2.2);
  const tIn = beat ? beat : .3;
  const tOut = auto ? (endAt != null ? endAt - .4 : total + 1) : Math.min(total + 1, tIn + 3);
  return { segs, total, beat, tm: { tIn, tOut, endAt, pop: !!beat } };
}

/* 先に見ておく（12/27 まなさん：「編集」を押してから待たない）。カードに動画を入れた時点で、静止画づくり→AI をうしろで。
 * 開いたときに同じ動画なら、その答えをそのまま使う。読んだ動画は静止画を作ったら手放す */
const pre = new Map();
const preKey = files => [...files].slice(0, 5).map(f => f.name + ':' + f.size + ':' + f.lastModified).join('|');
function prep(files, analyze) {
  const k = preKey(files); if (!analyze || pre.has(k)) return;
  if (pre.size > 3) pre.delete(pre.keys().next().value);
  const p = (async () => {
    await loadFace();
    const cs = await Promise.all([...files].slice(0, 5).map(videoClip));
    let fr; try { fr = await stills(cs); } finally { cs.forEach(c => { try { c.stop && c.stop(); URL.revokeObjectURL(c.el.src); } catch (e) {} }); }
    const r = await analyze({ frames: fr.map(f => ({ clip: f.clip, t: f.t, b64: f.b64 })), clips: cs.length });
    if (!r || !r.order) return null;
    r.frames = fr.map(f => ({ clip: f.clip, t: f.t })); return r;
  })().catch(() => null);
  pre.set(k, p);
}
function open({ files, shop, mode, opts, analyze, start }) {
  return new Promise(done => {
    const host = document.createElement('div'); document.body.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="bg" id="bg">${MARK}</div>`;
    const $ = id => root.getElementById(id);
    const bg = $('bg'); requestAnimationFrame(() => bg.classList.add('in'));
    const lockScroll = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
    const SHOP = shop || '';
    let result = null, closed = false, busy = false, clips = [], made = '', song = null, own = null, preview = null, noFast = false;
    if (window.VideoEncoder) loadMB().catch(() => {});   // 選んでいるあいだに読んでおく
    if (analyze) loadFace().catch(() => {});
    let ai = null, aiP = null, titleTouched = false;
    const aiMsg = (h, wait) => { const el = $('aiwhy'); el.hidden = !h; el.innerHTML = h || ''; el.classList.toggle('wait', !!wait); };
    function startAI() {
      if (!analyze || !clips.length) return;
      aiMsg('<b>AI</b>動画を見ています…', true);
      const early = pre.get(preKey(files));
      aiP = (async () => {
        let r = early ? await early : null;
        if (!r) {
          const fr = await stills(clips); if (closed) return null;
          r = await analyze({ frames: fr.map(f => ({ clip: f.clip, t: f.t, b64: f.b64 })), clips: clips.length });
          if (r && r.order) r.frames = fr.map(f => ({ clip: f.clip, t: f.t }));
        }
        if (closed || !r || !r.order) return null;
        ai = r;
        aiMsg(`<b>AI</b>${esc(r.kind ? r.kind + 'の動画。' : '')}${esc(r.reason || '')}`);
        if (r.title && !titleTouched && !o.title) { o.title = r.title; $('ttl').value = r.title; drawOpts(); if (!busy) drawPreview(); }
        return r;
      })().catch(() => { aiMsg(''); return null; });
    }
    const files5 = [...files].slice(0, 5);
    const m0 = mode || (files5.length > 1 ? 'auto' : 'keep');
    const o = Object.assign({ mode: m0, title: '', shopEnd: m0 === 'auto' && !!SHOP, music: 'none', sync: true }, opts || {});   // 店名は、おまかせのときだけはじめから入れる
    if (!SHOP) o.shopEnd = false;
    if (o.music === 'own') o.music = 'none';   // 自分の曲は、開きなおしたら選びなおす

    const view = $('view'); view.width = W * K; view.height = H * K;
    const ctx2 = (c, op) => { const x = c.getContext('2d', op); x.setTransform(K, 0, 0, K, 0, 0); return x; };
    const vctx = ctx2(view);
    const mk = () => { const c = document.createElement('canvas'); c.width = W * K; c.height = H * K; return c; };
    const out = mk(), octx = ctx2(out);
    const prev = mk(), pctx = ctx2(prev);
    const fixL = mk(), fctx = ctx2(fixL);

    const stopPreview = () => { if (preview) { try { preview.stop(); } catch (e) {} preview = null; } root.querySelectorAll('#mus .play').forEach(b => b.classList.remove('play')); };
    const close = val => { if (closed) return; closed = true; stopPreview(); try { ringObs.disconnect(); } catch (e) {} bg.classList.remove('in'); document.documentElement.style.overflow = lockScroll;
      if (val !== result && result && !result.same) URL.revokeObjectURL(result.url);
      clips.forEach(c => { try { c.stop(); URL.revokeObjectURL(c.el.src); } catch (e) {} });
      setTimeout(() => host.remove(), 380); done(val ? Object.assign(val, { opts: { mode: o.mode, title: o.title, shopEnd: o.shopEnd, music: o.music, sync: o.sync } }) : null); };

    /* ---- 選ぶところ ---- */
    const sig = () => JSON.stringify([o.mode, o.title, o.shopEnd, o.music, o.sync, o.music === 'own' && own ? own.name : '']);
    const hasAudio = () => clips.some(c => c.audio);
    const pass = () => clips.length === 1 && o.mode === 'keep' && !o.title && !o.shopEnd && (o.music === 'orig' || o.music === 'none' && !hasAudio());
    function musList() {
      const l = [['none', 'なし']];
      if (clips.some(c => c.audio !== null)) l.push(['orig', '元の音']);
      if (ac()) { SONGS.forEach(s => l.push([s.id, '♪ ' + s.name])); l.push(['own', own ? '♪ ' + (own.name.length > 8 ? own.name.slice(0, 8) + '…' : own.name) : '＋ 自分の曲']); }
      return l;
    }
    function drawOpts() {
      root.querySelectorAll('#mode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === o.mode));
      $('shopEnd').hidden = !SHOP; $('shopEnd').setAttribute('aria-pressed', o.shopEnd);
      if ($('ttl').value !== o.title) $('ttl').value = o.title;
      const mus = $('mus'), l = musList();
      if (!l.some(([v]) => v === o.music)) o.music = 'none';
      const html = l.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === o.music}">${t.replace(/</g, '&lt;')}</button>`).join('');
      if (mus.dataset.h !== html) { mus.innerHTML = html; mus.dataset.h = html; }
      const songOn = o.music !== 'none' && o.music !== 'orig';
      $('syncRow').hidden = !songOn; $('sync').setAttribute('aria-pressed', o.sync);
      $('mnote').hidden = o.music !== 'own';
      const u = $('use');
      if (busy) { u.textContent = '作っています…'; u.disabled = true; }
      else if (!clips.length) { u.textContent = '作る'; u.disabled = true; }
      else if (pass()) { u.textContent = 'このまま使う'; u.disabled = false; }
      else if (result && made === sig()) { u.textContent = 'この動画を使う'; u.disabled = false; }
      else { u.textContent = result ? 'この設定で作りなおす' : '作る'; u.disabled = false; }
      $('opts').classList.toggle('off', busy);
    }
    function drawPreview() {   // 作る前：はじめのコマに、見出しをのせて見せる
      if (busy || !clips.length || !$('out').hidden) return;
      const c = clips[0]; place(vctx, c, 1);
      const p = makePlan(clips, o, song);
      texts(vctx, p.tm.tIn + 1, Object.assign({}, p.tm, { tOut: 1e9, pop: false }), o.title, '');
    }
    const changed = () => {   // 選びなおしたら、できた動画ではなく、はじめのコマの見本にもどす
      if (result && made !== sig() && !$('out').hidden) { $('out').pause(); $('out').hidden = true; view.hidden = false; }
      drawOpts(); drawPreview();
    };
    $('mode').onclick = e => { const b = e.target.closest('button'); if (!b || busy) return; o.mode = b.dataset.v; changed(); };
    $('ttl').oninput = () => { titleTouched = true; o.title = $('ttl').value.trim(); changed(); };
    $('shopEnd').onclick = () => { if (busy) return; o.shopEnd = !o.shopEnd; changed(); };
    $('sync').onclick = () => { if (busy) return; o.sync = !o.sync; changed(); };
    $('mus').onclick = async e => {
      const b = e.target.closest('button'); if (!b || busy) return;
      const v = b.dataset.v; warm(); stopPreview();
      if (v === 'own') { if (!own || o.music === 'own') { $('af').click(); return; } }
      o.music = v; song = null; changed();
      if (v === 'none' || v === 'orig') return;
      try {   // 選んだ曲を少しだけ聞かせる
        const s = v === 'own' ? own : await makeSong(v, 8); const a = await running();
        if (!a || o.music !== v || busy) return;
        const src = a.createBufferSource(), g = a.createGain(); src.buffer = s.buf; src.connect(g); g.connect(a.destination);
        const t = a.currentTime; g.gain.setValueAtTime(.8, t); g.gain.setValueAtTime(.8, t + 5.4); g.gain.linearRampToValueAtTime(0, t + 6);
        src.start(t, s.off || 0, 6); preview = src; src.onended = () => { if (preview === src) stopPreview(); };
        const nb = root.querySelector(`#mus [data-v="${v}"]`); if (nb) nb.classList.add('play');
      } catch (err) {}
    };
    $('af').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      $('msg').textContent = '曲を読みこんでいます…';
      try { own = await loadSong(f); o.music = 'own'; $('msg').textContent = `曲の速さ：1分に${Math.round(own.bpm)}拍`; }
      catch (err) { $('msg').textContent = 'この曲は読みこめませんでした'; }
      drawOpts(); drawPreview();
      if (own && o.music === 'own') { const a = await running(); if (a) { const src = a.createBufferSource(); src.buffer = own.buf; src.connect(a.destination); src.start(a.currentTime, own.off, 6); preview = src; } }
    };

    /* ---- 演出の道具 ---- */
    const rr = $('rr'), stepsEl = $('steps'), track = $('track'), lanes = $('lanes');
    let per = 1, prog = 0, chipIx = {};
    function sizeRing() {
      if (!host.isConnected) return;
      const r = $('frame').getBoundingClientRect();
      $('ring').setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
      rr.setAttribute('width', Math.max(1, r.width - 5)); rr.setAttribute('height', Math.max(1, r.height - 5));
      per = rr.getTotalLength(); rr.style.strokeDasharray = per; setProg(prog);
    }
    function setProg(p) { prog = p; rr.style.strokeDashoffset = per * (1 - p); }
    const ringObs = new ResizeObserver(sizeRing); ringObs.observe($('frame'));
    function setSteps(names) { chipIx = {}; stepsEl.innerHTML = names.map(([k, t], i) => { chipIx[k] = i; return `<li>${t}</li>`; }).join(''); }
    function chip(k, st) { const i = chipIx[k]; if (i != null && stepsEl.children[i]) stepsEl.children[i].className = st; }
    function sweepLine(ctx, x) {
      const g = ctx.createLinearGradient(x - 40, 0, x + 40, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 40, 0, 80, H); ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, 0, 2, H);
    }
    function lamp(ctx, x, y) {   // ヘッドライト：光の線の上で、下へ光をあてる
      const t = performance.now() / 1000, sw = Math.sin(t * 3) * .05, len = 260;
      ctx.save(); ctx.translate(x, y); ctx.rotate(sw); ctx.scale(2, 2);
      const cg = ctx.createLinearGradient(0, 4, 0, len / 2); cg.addColorStop(0, 'rgba(255,248,225,.6)'); cg.addColorStop(1, 'rgba(255,248,225,0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(-10, 6); ctx.lineTo(10, 6); ctx.lineTo(34, len / 2); ctx.lineTo(-34, len / 2); ctx.closePath(); ctx.fill();
      ctx.shadowColor = '#FFF3C4'; ctx.shadowBlur = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#FFE38A'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(-9, -1); ctx.bezierCurveTo(-9, -13, 9, -13, 9, -1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 6; ctx.strokeStyle = '#FFF0B8'; ctx.lineWidth = 2;
      [[-7.5, -.35], [-2.5, -.12], [2.5, .12], [7.5, .35]].forEach(([bx, k]) => { ctx.beginPath(); ctx.moveTo(bx, 3); ctx.lineTo(bx + k * 8, 10); ctx.stroke(); });
      ctx.restore();
    }
    // 下のならび（クリップごとに「前・使うところ・うしろ」の3つ。小さなコマの絵を並べる）
    async function buildTrack(segs) {
      track.className = 'track'; track.innerHTML = '';
      for (const sg of segs) {
        const c = sg.c, el = document.createElement('div'); el.className = 'clip'; el.style.setProperty('--d', c.dur);
        const parts = [[0, sg.s], [sg.s, sg.e], [sg.e, c.dur]].map(([a, b]) => {
          const p = document.createElement('div'); p.className = 'part'; p.style.setProperty('--d', Math.max(0, b - a));
          if (b - a <= .05) p.classList.add('gone');
          const cv = document.createElement('canvas'); cv.width = 240; cv.height = 96; p.appendChild(cv); el.appendChild(p);
          return { p, cv, a, b };
        });
        track.appendChild(el); sg.ui = { el, parts };
      }
      (async () => { for (const sg of segs) {   // コマの絵はうしろで描く（待たない）
        const c = sg.c;
        for (const { cv, a, b } of sg.ui.parts) {
          if (b - a <= .05) continue;
          const n = Math.max(1, Math.min(3, Math.round((b - a) / 1.2))), x = cv.getContext('2d');
          for (let k = 0; k < n; k++) {
            if (closed) return;
            const src = await c.shot(a + (b - a) * (k + .5) / n);
            const w = 240 / n, kk = Math.max(w / c.w, 96 / c.h), dw = c.w * kk, dh = c.h * kk;
            x.save(); x.beginPath(); x.rect(k * w, 0, w, 96); x.clip(); x.drawImage(src, k * w + (w - dw) / 2, (96 - dh) / 2, dw, dh); x.restore();
            x.fillStyle = 'rgba(255,255,255,.7)'; if (k) x.fillRect(k * w, 0, 1, 96);
          }
        }
      } })();
    }
    const sciAt = (sci, sg, i) => { const tr = track.getBoundingClientRect(), r = sg.ui.parts[i].p.getBoundingClientRect(); sci.style.left = (r.right - tr.left) + 'px'; };

    /* ---- 作業する小さい札 ---- */
    const hands = (() => {
      const cv = $('swarm'), card = cv.parentElement, x = cv.getContext('2d');
      const ags = NEON.map((c, i) => ({ c, w: 20 + i * 5, x: 0, y: 0, tx: 0, ty: 0, vis: 0, on: false, kind: 'text', bob: 0 }));
      let rf = 0, cw = 0, ch = 0;
      const rel = el => { const c = card.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; };
      const inFrame = (fx, fy) => { const r = rel($('frame')); return [r.x + fx / W * r.w, r.y + fy / H * r.h]; };
      function size() {
        const r = card.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        if (r.width !== cw || r.height !== ch) { cw = r.width; ch = r.height; cv.width = cw * dpr; cv.height = ch * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0); }
      }
      function frame() {
        size(); x.clearRect(0, 0, cw, ch); let any = false;
        for (const a of ags) {
          a.vis += ((a.on ? 1 : 0) - a.vis) * .12;
          a.x += (a.tx - a.x) * .2; a.y += (a.ty - a.y) * .2;
          if (a.vis < .02) continue; any = true;
          const t = performance.now() / 1000, sc = .95 + Math.sin(t * 7 + a.w) * .06, sh = SHAPE_P[a.kind];
          x.globalAlpha = a.vis;
          if (sh.light) continue;
          if (a.kind === 'join') {
            x.save(); x.translate(a.x, a.y); x.scale(.92 + a.vis * .08, .92 + a.vis * .08);
            x.shadowColor = 'rgba(124,104,238,.55)'; x.shadowBlur = 10; x.fillStyle = 'rgba(255,255,255,.96)';
            x.beginPath(); x.arc(0, 0, 15, 0, 7); x.fill();
            x.shadowBlur = 0; x.strokeStyle = '#9184F8'; x.lineWidth = 2; x.stroke();
            x.translate(-10.8, -10.8); x.scale(.9, .9);
            const lg = x.createLinearGradient(0, 24, 24, 0); lg.addColorStop(0, '#FCA9A0'); lg.addColorStop(.5, '#9184F8'); lg.addColorStop(1, '#6FB7F0');
            x.strokeStyle = lg; x.lineWidth = 3.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.stroke(sh.s);
            x.restore(); continue;
          }
          if (sh.tip) {
            x.save(); x.translate(a.x, a.y); x.scale(1.6, 1.6); x.translate(-sh.tip[0], -sh.tip[1]);
            const g = x.createLinearGradient(2, 22, 20, 3); g.addColorStop(0, '#FCA9A0'); g.addColorStop(.4, '#C79BF0'); g.addColorStop(.75, '#9AB8FF'); g.addColorStop(1, '#8FE3E6');
            x.shadowColor = 'rgba(199,155,240,.9)'; x.shadowBlur = 10; x.fillStyle = g; x.fill(sh.f);
            x.shadowBlur = 0; x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 1.4; x.lineCap = 'round'; x.stroke(sh.s);
            x.fillStyle = '#fff'; x.beginPath(); x.arc(2.6, 21.4, 1.3, 0, 7); x.fill();
            x.restore(); continue;
          }
          const by = a.kind === 'note' ? -a.bob * 7 : 0; a.bob *= .86;
          x.save(); x.translate(a.x + 8, a.y + 6 + by); x.scale(sc + (a.kind === 'note' ? a.bob * .25 : 0), sc + (a.kind === 'note' ? a.bob * .25 : 0));
          x.shadowColor = a.c; x.shadowBlur = 12; x.strokeStyle = a.c; x.fillStyle = a.c; x.lineWidth = 2.6; x.lineCap = 'round'; x.lineJoin = 'round';
          if (sh.s) x.stroke(sh.s);
          if (sh.c) sh.c.forEach(([cx, cy, r]) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); });
          if (sh.f) x.fill(sh.f);
          if (sh.t) { x.font = `900 ${a.kind === 'note' ? 20 : 17}px "Zen Maru Gothic", sans-serif`; x.textBaseline = 'middle'; x.fillText(sh.t, 0, 13); }
          x.restore();
          x.shadowBlur = 0; x.fillStyle = '#fff'; x.strokeStyle = a.c; x.lineWidth = 1.3;
          x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(a.x, a.y + 12); x.lineTo(a.x + 3.2, a.y + 8.8); x.lineTo(a.x + 8, a.y + 10.4); x.closePath(); x.fill(); x.stroke();
        }
        x.globalAlpha = 1;
        rf = !closed && (any || ags.some(a => a.on)) ? requestAnimationFrame(frame) : 0;
      }
      return {
        rel, inFrame,
        to(i, px, py, kind) {
          if (still) return; const a = ags[i];
          if ((kind === 'pen' || kind === 'join' || kind === 'note') && a.kind === kind && a.vis > .05) { a.x = px; a.y = py; }
          if (kind) a.kind = kind;
          if (a.vis < .05) { a.x = px + 18; a.y = py + 22; }
          a.tx = px; a.ty = py; a.on = true; size(); if (!rf) rf = requestAnimationFrame(frame);
        },
        bob(i) { ags[i].bob = 1; },
        off(i) { ags[i].on = false; },
        allOff() { ags.forEach(a => a.on = false); }
      };
    })();
    let blk = [null, null, null];
    function laneReset() { lanes.querySelectorAll('.blk').forEach(e => e.remove()); lanes.classList.remove('on'); blk = [null, null, null]; }
    function laneGrow(L, pct) {
      if (!blk[L]) { const el = document.createElement('i'); el.className = 'blk'; el.style.cssText = `top:${L * 11}px;left:${pct}%;width:0;--c:${NEON[L]}`; lanes.appendChild(el); blk[L] = { el, a: pct }; }
      blk[L].el.style.width = Math.max(.8, pct - blk[L].a) + '%';
    }
    const laneEnd = L => { blk[L] = null; };
    function firework() {
      if (still) return;
      const c = $('fw'), r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      c.width = r.width * dpr; c.height = r.height * dpr; const x = c.getContext('2d'); x.scale(dpr, dpr);
      const cx = r.width / 2, cy = r.height * .38, cols = ['#FCA9A0', '#C79BF0', '#9AB8FF', '#8FE3E6', '#FFE3A3'];
      const ps = Array.from({ length: 46 }, (_, i) => { const a = i / 46 * 6.283, v = 1.6 + Math.random() * 1.8; return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: cols[i % 5] }; });
      let f = 0;
      (function step() {
        x.clearRect(0, 0, r.width, r.height); f++;
        ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .03; p.vx *= .985; p.vy *= .985;
          x.globalAlpha = Math.max(0, 1 - f / 70); x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 2.4, 0, 7); x.fill(); });
        if (f < 72) requestAnimationFrame(step); else x.clearRect(0, 0, r.width, r.height);
      })();
    }

    /* ---- 作る ---- */
    async function make() {
      busy = true; stopPreview(); drawOpts();
      const auto = o.mode === 'auto', title = o.title, songOn = o.music !== 'none' && o.music !== 'orig';
      try {
        if (songOn) { $('msg').textContent = '音楽を用意しています…'; song = o.music === 'own' ? own : await makeSong(o.music, auto ? 21 : 61); }
        else song = null;
        if (o.music === 'orig') { $('msg').textContent = '元の音を読みこんでいます…'; await Promise.all(clips.map(audioOf)); }
        if (aiP && !ai && o.mode === 'auto') await Promise.race([aiP, sleep(30)]);   // 先に見てもらっていれば、すぐ答えがある
        if (aiP && !ai && o.mode === 'auto') { $('msg').textContent = 'AI が動画を見ています…'; await Promise.race([aiP, sleep(4000)]); }   // 待つのは4秒まで
        const P = makePlan(clips, o, song, ai), segs = P.segs, total = P.total, beat = P.beat;
        if (!segs.length) throw new Error('short');
        const needCrop = segs.some(sg => Math.abs(sg.c.w / sg.c.h - 9 / 16) > .02);
        const trimmed = segs.some(sg => sg.s > .05 || sg.e < sg.c.dur - .05);
        const tx = title && o.shopEnd ? '見出しと店名' : title ? '見出し' : o.shopEnd ? '店名' : '';
        setSteps([auto || trimmed ? ['cut', 'いいところを切る'] : null, segs.length > 1 ? ['join', 'つなぐ'] : null, auto || needCrop ? ['crop', '縦に切りぬく'] : null,
          auto ? ['color', '明るさと色'] : null, tx ? ['text', tx] : null,
          o.music === 'orig' ? ['music', '元の音'] : songOn ? ['music', beat ? '音楽に合わせる' : '音楽を入れる'] : null].filter(Boolean).map(x => x[0] === 'cut' && !auto ? ['cut', beat ? '拍のところで切る' : '長さをそろえる'] : x));
        const mixed = await mixAudio(segs, total, o.music, song);
        const a = mixed ? await running() : null;
        await Promise.race([document.fonts.load('900 40px "Zen Maru Gothic"', title || 'あ'), sleep(300)]).catch(() => {});
        $('out').hidden = true; $('out').pause(); view.hidden = false;
        rr.style.opacity = 0; setProg(0);
        $('msg').textContent = '作っています…';
        await buildTrack(segs); laneReset(); hands.allOff();
        for (const sg of segs) { await sleep(still ? 0 : 50); sg.ui.el.classList.add('in'); }
        // 拍の印（下のならびに、拍のところの細い線）
        if (beat) { const bm = document.createElement('div'); bm.className = 'beat'; track.appendChild(bm); bm.dataset.n = Math.floor(total / beat + 1e-6); }
        await Promise.all(segs.map(sg => sg.c.seek(sg.s)));   // 先に全部の動画を、使うところの頭まで送っておく
        const FAST = !noFast && await fastOK(!!mixed), OK = FAST ? KO : K, M = FAST ? window.MB : null;
        for (const [cv, cx] of [[out, octx], [prev, pctx]]) { cv.width = W * OK; cv.height = H * OK; cx.setTransform(OK, 0, 0, OK, 0, 0); }
        const c0 = segs[0].c; place(octx, c0, 1); const lut = auto ? makeFix(octx) : null;
        // 速い書き出し：コマを読んで描いて、そのまま mp4 に
        let fOut = null, fTarget = null, fV = null, fA = null, fT = 0;
        if (FAST) {
          fTarget = new M.BufferTarget();
          fOut = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: fTarget });
          fV = new M.CanvasSource(out, Object.assign({ codec: 'avc', bitrate: 8e6, keyFrameInterval: 2 }, await encHint())); fOut.addVideoTrack(fV, { frameRate: 30 });
          if (mixed) { fA = new M.AudioBufferSource({ codec: 'aac', bitrate: 128000 }); fOut.addAudioTrack(fA); }
          await fOut.start();
          if (fA) { await fA.add(mixed); fA.close(); }
          for (const sg of segs) { sg.c.fix = lut; sg.c.fixed = false; if (!sg.fd) sg.fd = await feeder(M, sg.c); }
        }
        // 録る（速い書き出しが使えないとき）
        const vs = FAST ? null : out.captureStream(30); let stream = vs, mime = okMime(MIME_V), src = null, gSpk = null;
        if (!FAST && a && mixed && okMime(MIME_A)) {
          const dest = a.createMediaStreamDestination(); src = a.createBufferSource(); src.buffer = mixed; src.connect(dest);
          gSpk = a.createGain(); gSpk.gain.value = .8; src.connect(gSpk); gSpk.connect(a.destination);   // 作っているあいだも聞こえる
          stream = new MediaStream([...vs.getVideoTracks(), ...dest.stream.getAudioTracks()]); mime = okMime(MIME_A);
        }
        let rec = null; const chunks = [];
        if (!FAST) try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3.5e6, audioBitsPerSecond: 128000 }); rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start(250); } catch (e) { rec = null; }
        // 時計：音があるときは音の時計に合わせる（音と動画がずれない）
        let clock;
        if (FAST) clock = () => fT;
        else if (src) { const t0 = a.currentTime + .05; src.start(t0); clock = () => Math.max(0, a.currentTime - t0); }
        else { const t0 = performance.now(); clock = () => (performance.now() - t0) / 1000; }

        // 下のならび：はさみで切って、つなぐ（仕上げと同時に進める）
        const trackWork = (async () => {
          chip('cut', 'now');
          const sci = document.createElement('div'); sci.className = 'sci'; sci.innerHTML = SCI + '<i></i>'; track.appendChild(sci);
          for (const sg of segs) for (const i of [0, 1]) {
            const part = sg.ui.parts[i === 0 ? 0 : 2];
            if (part.p.classList.contains('gone')) continue;
            sciAt(sci, sg, i); sci.classList.add('on');
            await sleep(still ? 0 : 280);
            sci.classList.remove('snip'); void sci.offsetWidth; sci.classList.add('snip');
            part.p.classList.add('cut'); await sleep(still ? 0 : 160);
            part.p.classList.add('gone'); sg.ui.el.style.setProperty('--d', sg.e - sg.s);
            await sleep(still ? 0 : 180);
          }
          sci.classList.remove('on'); chip('cut', 'on'); chip('join', 'now');
          track.classList.add('joined');
          const j0 = performance.now();
          while (!still && !closed && segs.length > 1 && performance.now() - j0 < 1500) {
            segs.slice(1).forEach((sg, k) => { if (k > 3) return; const r = hands.rel(sg.ui.el); hands.to(k, r.x, r.y + r.h / 2, 'join'); });
            await raf();
          }
          for (let k = 0; k < 4; k++) hands.off(k);
          sci.remove(); chip('join', 'on');
          const bm = track.querySelector('.beat');   // つながったら、拍の印を出す
          if (bm) { const n = +bm.dataset.n; let h = ''; for (let i = 1; i < n; i++) h += `<i${i % 4 ? '' : ' class="bar"'} style="left:${i * beat / total * 100}%"></i>`; bm.innerHTML = h; }
        })();

        // 外まわりをペンで描く（縦に切りぬくときだけ）
        const PM = 7, PER = 2 * (W + H - 4 * PM), r1 = Math.random() * 6, r2 = Math.random() * 6;
        function penAt(dist) {
          const sides = [[PM, PM, 1, 0, W - 2 * PM], [W - PM, PM, 0, 1, H - 2 * PM], [W - PM, H - PM, -1, 0, W - 2 * PM], [PM, H - PM, 0, -1, H - 2 * PM]];
          let q = dist;
          for (const [x0, y0, dx, dy, len] of sides) {
            if (q <= len) { const wob = 1.4 * Math.sin(dist * .045 + r1) + .7 * Math.sin(dist * .13 + r2); return [x0 + dx * q - dy * wob, y0 + dy * q + dx * wob]; }
            q -= len;
          }
          return [PM, PM];
        }
        function penLine(ctx, p) {
          const L = p * PER; if (L <= 0) return null;
          const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#FCA9A0'); g.addColorStop(.35, '#C79BF0'); g.addColorStop(.7, '#9AB8FF'); g.addColorStop(1, '#8FE3E6');
          ctx.save(); ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = 'rgba(199,155,240,.7)'; ctx.shadowBlur = 5;
          ctx.beginPath(); let pt = penAt(0); ctx.moveTo(...pt);
          for (let s = 6; s < L; s += 6) { pt = penAt(s); ctx.lineTo(...pt); }
          pt = penAt(L); ctx.lineTo(...pt); ctx.stroke();
          ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.2; ctx.stroke();
          ctx.restore(); return pt;
        }

        const head = document.createElement('div'); head.className = 'head on'; track.appendChild(head);
        rr.style.opacity = 1; lanes.classList.add('on');
        const crop = auto || needCrop;
        const CROP = still || !crop ? 0 : 1.6, PEN = still || !crop ? 0 : 2.6, L0 = still || !auto ? 0 : .4, SWEEP = still || !auto ? 0 : 2.2;
        const w0 = performance.now(); let lastBeat = -1, lastSec = -1;
        for (const [k, sg] of segs.entries()) {
          const c = sg.c, len = sg.e - sg.s;
          if (FAST) await sg.fd.start(sg.s, sg.e); else { if (sg.dup || sg.hook) await c.seek(sg.s); c.play(); }
          let lastYield = performance.now(), lastUi = 0;
          while (!closed) {
            if (FAST) {
              if (fT >= sg.at + len - 1e-6) break;
              const now = performance.now(); if (now - lastYield > 40) { await raf(); lastYield = performance.now(); }   // 画面の動きも止めない
              await sg.fd.at(sg.s + (fT - sg.at));
            } else await raf();
            const T = Math.min(clock(), sg.at + len), lt = sg.s + (T - sg.at), wall = (performance.now() - w0) / 1000, inSeg = T - sg.at;
            // 拍：音楽に合わせるときは、拍のところで少し寄る（4拍目ごとに強め）
            let z = 1;
            if (beat) {
              const bi = Math.floor(T / beat + 1e-6), tb = T - bi * beat;
              if (auto) z = 1 + (bi % 4 ? .016 : .032) * Math.exp(-tb * 9);
              if (bi !== lastBeat) { lastBeat = bi; hands.bob(6); }
            }
            place(octx, c, 1, z);
            const fl0 = c.fixed ? null : lut;
            applyFix(octx, fl0);
            const ui = !FAST || performance.now() - lastUi > 50; if (ui) lastUi = performance.now();
            if (k && auto && !beat) { const fa = 1 - ease(inSeg / .45); if (fa > 0) { octx.globalAlpha = fa; octx.drawImage(prev, 0, 0, W, H); octx.globalAlpha = 1; } }   // つなぎ目はふわっと
            if (k && beat && auto && inSeg < .12) { octx.fillStyle = `rgba(255,255,255,${.22 * (1 - inSeg / .12)})`; octx.fillRect(0, 0, W, H); }   // 拍で切りかわるときに、ぱっと光る
            texts(octx, T, P.tm, title, o.shopEnd ? SHOP : '');
            if (ui) {
            const pct = T / total * 100;
            if (wall < Math.max(PEN, L0 + SWEEP)) {
              const s = CROP ? ease(wall / CROP) : 1, sx = !SWEEP || wall < L0 ? 0 : ease((wall - L0) / SWEEP) * W;
              place(vctx, c, s, z);
              if (!SWEEP) { if (s >= 1) vctx.drawImage(out, 0, 0, W, H); else { texts(vctx, T, P.tm, title, o.shopEnd ? SHOP : ''); } }
              if (sx > 0) {
                let fl = out; if (s < 1) { place(fctx, c, s, z); applyFix(fctx, fl0); texts(fctx, T, P.tm, title, o.shopEnd ? SHOP : ''); fl = fixL; }
                vctx.save(); vctx.beginPath(); vctx.rect(0, 0, sx, H); vctx.clip(); vctx.drawImage(fl, 0, 0, W, H); vctx.restore();
                if (sx < W) { sweepLine(vctx, sx); if (!still) lamp(vctx, sx, 40); }
              }
              const pp = PEN ? penLine(vctx, ease(Math.min(1, wall / PEN))) : null;
              if (pp && wall < PEN) { const [px, py] = hands.inFrame(pp[0], pp[1]); hands.to(5, px, py, 'pen'); } else hands.off(5);
              chip('crop', wall < PEN ? 'now' : 'on'); chip('color', sx <= 0 ? '' : sx < W ? 'now' : 'on');
              if (PEN && wall < PEN) laneGrow(0, pct); else laneEnd(0);
              if (sx > 0 && sx < W) laneGrow(1, pct); else laneEnd(1);
            } else { vctx.drawImage(out, 0, 0, W, H); chip('crop', 'on'); chip('color', 'on'); hands.off(5); laneEnd(0); laneEnd(1); if (PEN) penLine(vctx, 1); }
            const tIn = title && T > P.tm.tIn && T < P.tm.tIn + 1.3, sIn = o.shopEnd && P.tm.endAt != null && T > P.tm.endAt && T < P.tm.endAt + 1.2;
            if (tIn) { const [px, py] = hands.inFrame(W / 2 + 92, 128); hands.to(4, px, py, 'text'); }
            else if (sIn) { const [px, py] = hands.inFrame(W / 2 + 112, H - 140); hands.to(4, px, py, 'text'); }
            else hands.off(4);
            if (tIn || sIn) laneGrow(2, pct); else laneEnd(2);
            chip('text', T > P.tm.tIn ? (T > total - 1 ? 'on' : 'now') : '');
            chip('music', T > total - .3 ? 'on' : 'now');
            setProg(Math.min(1, T / total));
            const tr = track.getBoundingClientRect(), cr = sg.ui.parts[1].p.getBoundingClientRect();
            const hx = cr.left - tr.left + cr.width * Math.min(1, inSeg / len);
            head.style.left = hx + 'px';
            if (beat) { const r = hands.rel(track); hands.to(6, r.x + hx - 4, r.y - 26, 'note'); }
            const left = Math.ceil(total - T); if (!FAST && left !== lastSec) { lastSec = left; $('msg').textContent = left > 0 ? `作っています…（あと${left}秒）` : '仕上げています…'; }
            if (FAST) $('msg').textContent = `作っています…（${Math.min(99, Math.round(T / total * 100))}%）`;
            }
            if (FAST) { await fV.add(fT, 1 / 30); fT = Math.round((fT + 1 / 30) * 30) / 30; continue; }
            if (T >= sg.at + len - 1e-3) break;
          }
          if (FAST) await sg.fd.end(); else c.stop();
          pctx.drawImage(out, 0, 0, W, H);
          if (closed) break;
        }
        await trackWork;
        head.remove(); hands.allOff();
        [...stepsEl.children].forEach(li => li.className = 'on');
        let url = null, blob = null;
        if (FAST) { if (!closed) { fV.close(); await fOut.finalize(); blob = new Blob([fTarget.buffer], { type: 'video/mp4' }); url = URL.createObjectURL(blob); } else { try { await fOut.cancel(); } catch (e) {} } }
        else if (rec) { await new Promise(r => { rec.onstop = r; rec.stop(); }); blob = new Blob(chunks, { type: 'video/mp4' }); url = URL.createObjectURL(blob); }
        if (src) { try { src.stop(); } catch (e) {} }
        if (closed) { if (url) URL.revokeObjectURL(url); return; }
        rr.style.opacity = 0;
        if (url) {
          if (result && !result.same) URL.revokeObjectURL(result.url);
          result = { file: new File([blob], 'reel.mp4', { type: 'video/mp4' }), url, w: W * OK, h: H * OK, dur: total, sound: !!(src || fA), fast: FAST, ms: Math.round(performance.now() - w0) };
          made = sig();
          const v = $('out'); v.src = url; v.hidden = false; view.hidden = true; v.muted = !src;
          try { await v.play(); } catch (e) { v.muted = true; try { await v.play(); } catch (e2) {} }
        }
        $('msg').textContent = url ? `できました（${segs.length}本から ${total.toFixed(1)}秒${src || fA ? '・音あり' : mixed ? '・音は入れられませんでした' : ''}）` : 'このブラウザでは動画を作れません';
        firework();
      } catch (err) {
        if (window.__reelErr !== undefined) window.__reelErr = String(err && err.stack || err);
        // 速い書き出しでつまずいたら、今までの作り方でもう一度
        if (!noFast && err && err.message !== 'short' && !closed && window.VideoEncoder) { noFast = true; busy = false; await make(); return; }
        $('msg').textContent = err && err.message === 'short' ? '動画が短すぎます' : '作れませんでした。もう一度ためしてください';
      } finally { busy = false; drawOpts(); }
    }

    $('use').onclick = () => {
      if (busy || !clips.length) return;
      if (pass()) { const c = clips[0]; close({ file: c.f, url: URL.createObjectURL(c.f), w: c.w, h: c.h, dur: c.dur, sound: !!c.audio, same: true }); return; }
      if (result && made === sig()) { close(result); return; }
      warm(); make();
    };
    $('cancel').onclick = () => close(null);

    // はじめ：動画を読む（同時に）→ はじめのコマを見せる。元の音があるかは、うしろで調べる
    drawOpts();
    (async () => {
      try {
        const all = await Promise.all(files5.map(videoClip));
        if (closed) { all.forEach(c => URL.revokeObjectURL(c.el.src)); return; }
        clips = all;
        $('msg').textContent = files.length > 5 ? '動画は5本までつなげます' : '';
        if (opts == null && o.mode === 'keep') o.music = 'orig';   // そのまま使うときは、はじめは元の音
        await Promise.all(clips.map(c => c.seek(o.mode === 'auto' && c.dur > 2 ? Math.min(.5, c.dur * .1) : 0)));
        $('idle').hidden = true; drawOpts(); drawPreview(); startAI();
        if (start && !pass()) make();   // 「編集」ボタンから開いたときは、すぐ編集の演出を始める（12/27 まなさん）
        Promise.all(clips.map(audioOf)).then(() => { if (!closed) { drawOpts(); } });
      } catch (err) { $('msg').textContent = '読みこめない動画がありました'; $('idle').hidden = true; }
    })();
  });
}
return { open, prep, supported, warm, stills, loadFace };   // stills・loadFace はテスト用にも出す
})();
