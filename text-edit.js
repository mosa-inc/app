/* 写真・動画の文字入れ（12/25 まなさん）
 * インスタの文字入れと同じ使い心地：タップで文字を打つ・指で動かす・2本の指で大きさと向き・字体・色・背景・そろえ・出方・出る時間。
 * 字体は、日本語はスマホに最初から入っている字体（iPhone はヒラギノ）を使う＝インスタの日本語とほぼ同じ見た目・読みこみなし。
 * 文字を入れると、その写真・動画に合う見せ方（字体・色・背景・大きさ・場所・出方）を自動で選ぶ：
 *   今までのインスタから学んだくせ → 写真の明るさ・色・顔の場所（スマホの中） → AI（顔をぼかした静止画）で仕上げ。
 * できあがりは、写真は JPEG に、動画はコマごとに描いて mp4 に焼きこむ（mb.js＝mediabunny）。どこにも送らない。 */
(function () {
'use strict';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---- 字体（7つ）。css(px) が canvas の font ---- */
const JA = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",sans-serif';
const FONTS = {
  classic: { name: 'ふつう', css: px => `700 ${px}px ${JA}` },
  strong:  { name: '太字', css: px => `900 ${px}px ${JA}` },
  round:   { name: '丸', css: px => `700 ${px}px "Hiragino Maru Gothic ProN","Zen Maru Gothic",${JA}` },
  serif:   { name: '明朝', css: px => `600 ${px}px "Hiragino Mincho ProN","Shippori Mincho","Noto Serif JP","Yu Mincho",serif` },
  hand:    { name: '手書き', css: px => `600 ${px}px "Klee One",${JA}`, web: 'Klee+One:wght@600', fam: 'Klee One' },
  type:    { name: 'タイプ', css: px => `600 ${px}px "Courier New","Osaka-Mono","Noto Sans Mono",${JA}` },
  neon:    { name: 'ネオン', css: px => `700 ${px}px "Hiragino Maru Gothic ProN","Zen Maru Gothic",${JA}`, glow: true },
};
const FONT_IDS = Object.keys(FONTS);
const webP = {};
function fontReady(id, text) {
  const f = FONTS[id]; if (!f || !f.web) return Promise.resolve();
  if (!webP[id]) webP[id] = new Promise(ok => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + f.web + '&display=swap';
    l.onload = () => document.fonts.load(f.css(40), text || 'あAa').then(ok, ok); l.onerror = ok; document.head.appendChild(l);
  });
  return Promise.race([webP[id].then(() => document.fonts.load(f.css(40), text || 'あ')), sleep(2500)]).catch(() => {});
}
const COLORS = ['#FFFFFF', '#111111', '#7C68EE', '#FF8A7A', '#F6B8C8', '#9CC8FF', '#FFE08A', '#8B5E3C', '#CDBBA7', '#3E7C6B'];
const SIZE = { s: .05, m: .075, l: .11 };
const ANIMS = [['none', 'なし'], ['fade', 'ふわっと'], ['pop', 'ぽんっ'], ['type', '1字ずつ'], ['slide', 'すべる']];

/* ---- 色の計算 ---- */
const rgb = h => { const n = parseInt(String(h).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lum = h => { const [r, g, b] = rgb(h); return (r * 299 + g * 587 + b * 114) / 255000; };
const contrast = h => lum(h) > .62 ? '#111111' : '#FFFFFF';
const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };

/* ---- 文字を描く（画面の見た目・写真・動画の書き出しで同じものを使う） ---- */
function layout(ctx, L, W) {
  const px = Math.max(8, L.size * W), maxW = W * .86;
  ctx.font = FONTS[L.font] ? FONTS[L.font].css(px) : FONTS.classic.css(px);
  const lines = [];
  String(L.text || '').split('\n').forEach(par => {
    let cur = '';
    for (const ch of [...par]) {
      if (cur && ctx.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch.trim() ? ch : ''; } else cur += ch;
    }
    lines.push(cur);
  });
  const widths = lines.map(s => ctx.measureText(s).width), lh = px * 1.3;
  return { px, lines, widths, lh, w: Math.max(1, ...widths), h: lines.length * lh };
}
/** 1つの文字を描く。t は動画の時間（写真は null）。描いた枠（中心・幅・高さ・向き）を返す */
function drawLayer(ctx, L, W, H, t, dur) {
  if (!String(L.text || '').trim()) return null;
  let alpha = 1, sc = 1, dy = 0, chars = Infinity;
  if (t != null) {
    const t0 = L.t0 || 0, t1 = L.t1 == null ? dur : L.t1;
    if (t < t0 - 1e-3 || t > t1 + 1e-3) return null;
    const a = clamp((t - t0) / .45, 0, 1), e = 1 - Math.pow(1 - a, 3);
    const outA = t1 >= dur - .05 ? 1 : clamp((t1 - t) / .25, 0, 1);
    if (L.anim === 'fade') alpha = e;
    else if (L.anim === 'pop') { const p = clamp((t - t0) / .35, 0, 1); sc = p < .7 ? .55 + .6 * (p / .7) : 1.15 - .15 * ((p - .7) / .3); alpha = clamp(p * 3, 0, 1); }
    else if (L.anim === 'slide') { dy = (1 - e) * H * .06; alpha = e; }
    else if (L.anim === 'type') { const n = [...L.text].length; chars = Math.floor(clamp((t - t0) / Math.min(1.4, n * .07), 0, 1) * n + .001); }
    alpha *= outA;
  }
  const lo = layout(ctx, L, W), px = lo.px, f = FONTS[L.font] || FONTS.classic;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(L.x * W, L.y * H + dy); ctx.rotate(L.rot || 0); ctx.scale(sc * (L.k || 1), sc * (L.k || 1));
  ctx.textBaseline = 'middle'; ctx.font = f.css(px);
  const pad = px * .32, solid = L.bg === 'solid', soft = L.bg === 'soft';
  const box = solid ? (L.bgColor || L.color) : soft ? (L.bgColor ? rgba(L.bgColor, .62) : 'rgba(0,0,0,.42)') : null;
  const ink = solid ? (L.bgColor ? L.color : contrast(L.bgColor || L.color)) : L.color;
  let left = chars;
  lo.lines.forEach((s, i) => {
    const lw = lo.widths[i], y = -lo.h / 2 + lo.lh * (i + .5);
    const x = L.align === 'left' ? -lo.w / 2 : L.align === 'right' ? lo.w / 2 - lw : -lw / 2;
    const show = left >= [...s].length ? s : [...s].slice(0, Math.max(0, left)).join(''); left -= [...s].length;
    if (box && s) {
      ctx.fillStyle = box; ctx.shadowColor = 'transparent';
      const r = Math.min(px * .28, lo.lh / 2);
      ctx.beginPath(); (ctx.roundRect ? ctx.roundRect(x - pad, y - lo.lh / 2 - (i ? 0 : pad * .25), lw + pad * 2, lo.lh + (i ? 0 : pad * .25) + (i === lo.lines.length - 1 ? pad * .25 : 0), r) : ctx.rect(x - pad, y - lo.lh / 2, lw + pad * 2, lo.lh)); ctx.fill();
    }
    if (!show) return;
    ctx.fillStyle = ink;
    if (f.glow) { ctx.shadowColor = L.color; ctx.shadowBlur = px * .55; ctx.fillText(show, x, y); ctx.shadowBlur = px * .2; ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha = alpha * .85; ctx.fillText(show, x, y); ctx.globalAlpha = alpha; }
    else { ctx.shadowColor = !box && lum(ink) > .6 ? 'rgba(0,0,0,.35)' : 'transparent'; ctx.shadowBlur = px * .14; ctx.shadowOffsetY = px * .03; ctx.fillText(show, x, y); }
  });
  ctx.restore();
  const k = sc * (L.k || 1);
  return { cx: L.x * W, cy: L.y * H + dy, w: (lo.w + pad * 2) * k, h: (lo.h + pad) * k, rot: L.rot || 0 };
}
function drawAll(ctx, layers, W, H, t, dur) { return (layers || []).map(L => drawLayer(ctx, L, W, H, t, dur)); }

/* ---- 書き出し ---- */
async function bakeImage(file, layers) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 2160 / Math.max(bmp.width, bmp.height)), W = Math.round(bmp.width * s), H = Math.round(bmp.height * s);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
  ctx.drawImage(bmp, 0, 0, W, H); bmp.close && bmp.close();
  for (const L of layers) await fontReady(L.font, L.text);
  drawAll(ctx, layers, W, H, null, 0);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92));
  return new File([blob], 'text.jpg', { type: 'image/jpeg' });
}
let mbP = null;
function loadMB() {
  if (window.MB) return Promise.resolve(window.MB);
  if (!mbP) mbP = new Promise((ok, ng) => { const sc = document.createElement('script'); sc.src = 'mb.js?v=1'; sc.onload = () => window.MB ? ok(window.MB) : ng(new Error('mb')); sc.onerror = () => { mbP = null; ng(new Error('mb')); }; document.head.appendChild(sc); });
  return mbP;
}
const videoOK = () => !!(window.VideoEncoder && window.VideoDecoder);
async function bakeVideo(file, layers, onProg) {
  const M = await loadMB();
  const input = new M.Input({ source: new M.BlobSource(file), formats: [M.MP4, M.QTFF] });
  const vt = await input.getPrimaryVideoTrack(); if (!vt) throw new Error('track');
  const dur = await input.computeDuration();
  let W = vt.displayWidth, H = vt.displayHeight; const s = Math.min(1, 1920 / Math.max(W, H)); W = Math.round(W * s / 2) * 2; H = Math.round(H * s / 2) * 2;
  if (!(await M.canEncodeVideo('avc', { width: W, height: H }))) throw new Error('enc');
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
  for (const L of layers) await fontReady(L.font, L.text);
  const target = new M.BufferTarget();
  const out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const vs = new M.CanvasSource(cv, { codec: 'avc', bitrate: W * H > 1.2e6 ? 8e6 : 4e6, keyFrameInterval: 2 });
  out.addVideoTrack(vs, { frameRate: 30 });
  // 元の音はそのまま入れなおす（読めないときは音なし）
  let ab = null;
  try { if (await M.canEncodeAudio('aac')) { const C = window.AudioContext || window.webkitAudioContext; const a = new C(); ab = await a.decodeAudioData(await file.arrayBuffer()); a.close && a.close(); } } catch (e) { ab = null; }
  let as = null; if (ab) { as = new M.AudioBufferSource({ codec: 'aac', bitrate: 128000 }); out.addAudioTrack(as); }
  await out.start();
  if (as) { await as.add(ab); as.close(); }
  const sink = new M.VideoSampleSink(vt);
  let t0 = null;
  for await (const smp of sink.samples()) {
    if (t0 == null) t0 = smp.timestamp;
    const t = smp.timestamp - t0;
    ctx.clearRect(0, 0, W, H); smp.drawWithFit(ctx, { fit: 'fill' });
    drawAll(ctx, layers, W, H, t, dur);
    await vs.add(t, smp.duration || 1 / 30); smp.close();
    if (onProg) onProg(clamp(t / dur, 0, 1));
  }
  vs.close(); await out.finalize();
  return new File([target.buffer], 'text.mp4', { type: 'video/mp4' });
}

/* ---- 顔（ReelEdit の道具を借りる）・ぼかし ---- */
async function faceDet() { try { return window.ReelEdit && window.ReelEdit.loadFace ? await window.ReelEdit.loadFace() : null; } catch (e) { return null; } }
function mosaic(cv, b) {
  const x = Math.max(0, b.originX - b.width * .35), y = Math.max(0, b.originY - b.height * .45);
  const w = Math.min(cv.width - x, b.width * 1.7), h = Math.min(cv.height - y, b.height * 1.75);
  if (w < 2 || h < 2) return;
  const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(w / Math.max(6, w / 6))); t.height = Math.max(1, Math.round(h / Math.max(6, w / 6)));
  t.getContext('2d').drawImage(cv, x, y, w, h, 0, 0, t.width, t.height);
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(t, 0, 0, t.width, t.height, x, y, w, h); c.imageSmoothingEnabled = true;
}
/** 絵（img・video・bitmap）から：顔の場所・顔をぼかした小さい JPEG */
async function lookAt(src, w, h) {
  const big = document.createElement('canvas'), s = 640 / Math.max(w, h);
  big.width = Math.max(1, Math.round(w * s)); big.height = Math.max(1, Math.round(h * s)); big.getContext('2d').drawImage(src, 0, 0, big.width, big.height);
  const det = await faceDet(); let faces = [];
  if (det) { try { faces = (det.detect(big).detections || []).map(d => d.boundingBox).filter(Boolean); } catch (e) { faces = []; } }
  const stats = bandStats(big);
  faces.forEach(b => mosaic(big, b));
  const sm = document.createElement('canvas'), s2 = 384 / Math.max(big.width, big.height);
  sm.width = Math.round(big.width * s2); sm.height = Math.round(big.height * s2); sm.getContext('2d').drawImage(big, 0, 0, sm.width, sm.height);
  return { faces: faces.map(b => ({ y0: b.originY / big.height, y1: (b.originY + b.height) / big.height })), stats, b64: det ? sm.toDataURL('image/jpeg', .72).split(',')[1] : null };
}
/** 上・まん中・下の明るさ・こみぐあい・よく出る色 */
function bandStats(cv) {
  const c = document.createElement('canvas'); c.width = 48; c.height = 64; const x = c.getContext('2d'); x.drawImage(cv, 0, 0, 48, 64);
  const d = x.getImageData(0, 0, 48, 64).data, out = [];
  for (let b = 0; b < 3; b++) {
    let sum = 0, sq = 0, n = 0, rr = 0, gg = 0, bb = 0;
    for (let yy = Math.floor(b * 64 / 3); yy < Math.floor((b + 1) * 64 / 3); yy++) for (let xx = 0; xx < 48; xx++) {
      const i = (yy * 48 + xx) * 4, l = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 255000; sum += l; sq += l * l; n++; rr += d[i]; gg += d[i + 1]; bb += d[i + 2];
    }
    const m = sum / n; out.push({ l: m, busy: Math.sqrt(Math.max(0, sq / n - m * m)), c: '#' + [rr, gg, bb].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('').toUpperCase() });
  }
  return out;
}
/** 写真に合う見せ方（スマホの中ですぐ決める）。学んだくせ（learned）を先に使う */
function suggest(text, look, learned, video) {
  const n = [...String(text || '').replace(/\s/g, '')].length;
  const st = (look && look.stats) || [{ l: .5, busy: .2 }, { l: .5, busy: .2 }, { l: .5, busy: .2 }];
  const faces = (look && look.faces) || [];
  // 動画（リール）は下の2割と上にインスタの名前や文が重なるので、少し内側に
  const bandY = video ? [.2, .5, .72] : [.16, .5, .8], name = ['top', 'middle', 'bottom'];
  const faceIn = b => faces.reduce((a, f) => a + Math.max(0, Math.min(f.y1, (b + 1) / 3) - Math.max(f.y0, b / 3)), 0);
  let pos = learned && learned.pos ? name.indexOf(learned.pos) : -1;
  if (pos < 0 || faceIn(pos) > .05) {   // 顔にかからない・こみいっていないところ
    pos = [2, 0, 1].sort((a, b) => (faceIn(a) * 4 + st[a].busy) - (faceIn(b) * 4 + st[b].busy))[0];
  }
  const band = st[pos];
  let font = learned && learned.font;
  if (!font) font = /上品|大人|艶|ツヤ|髪質|ご褒美|エレガント/.test(text) ? 'serif' : /かわいい|ふんわり|やわらか|ゆる|♡|❤/.test(text) ? 'round' : n <= 8 ? 'strong' : 'classic';
  let size = SIZE[(learned && learned.size) || (n <= 6 ? 'l' : n <= 16 ? 'm' : 's')];
  if (n > 18) size = Math.min(size, .055); else if (n > 10) size = Math.min(size, .075);
  let bg = (learned && learned.bg) || (band.busy > .2 ? 'soft' : 'none');
  let color = learned && learned.color, bgColor = (learned && learned.bgColor) || '';
  if (!color) color = band.l > .72 && bg === 'none' ? '#111111' : '#FFFFFF';
  if (bg === 'none' && Math.abs(lum(color) - band.l) < .3) bg = 'soft';   // 背景と同じくらいの明るさなら、半透明の帯で読みやすく
  return { font, size, bg, bgColor, color, align: (learned && learned.align) || 'center', x: .5, y: bandY[pos],
    anim: (learned && learned.anim) || 'fade' };
}

/* ---- 今までのインスタから学ぶ（顔をぼかした静止画だけを送る） ---- */
async function learn({ list, get, send, onMsg }) {
  const L = await list(); const items = (L && L.items) || [];
  if (!items.length) return null;
  const out = [];
  const b64Blob = (b64, type) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };
  let done = 0;
  const one = async it => {
    try {
      const r = await get(it.id); if (!r || !r.ok) throw new Error('get');
      if (!r.video) {
        const bmp = await createImageBitmap(b64Blob(r.b64, 'image/jpeg'));
        const lk = await lookAt(bmp, bmp.width, bmp.height); if (lk.b64) out.push({ kind: 'image', frames: [lk.b64] });
      } else {
        const url = URL.createObjectURL(b64Blob(r.b64, 'video/mp4'));
        const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
        await Promise.race([new Promise((ok, ng) => { v.onloadeddata = ok; v.onerror = ng; }), sleep(5000).then(() => { throw new Error('slow'); })]);
        const frames = [], times = [];
        for (const t of [.2, .7, 1.2, 2, 3]) {
          if (isFinite(v.duration) && t > v.duration - .05) break;
          await new Promise(ok => { const f = () => { v.removeEventListener('seeked', f); ok(); }; v.addEventListener('seeked', f); v.currentTime = t; setTimeout(ok, 1500); });
          const lk = await lookAt(v, v.videoWidth, v.videoHeight); if (lk.b64) { frames.push(lk.b64); times.push(t); }
        }
        URL.revokeObjectURL(url);
        if (frames.length >= 2) out.push({ kind: 'video', frames, times });
      }
    } catch (e) { /* その投稿はとばす */ }
    done++; if (onMsg) onMsg(`今までのインスタを見ています（${done}/${items.length}）`);
  };
  // 3件ずつ同時に読む（1件4秒ほどかかるので）
  const q = items.slice(); await Promise.all([0, 1, 2].map(async () => { while (q.length) await one(q.shift()); }));
  if (!out.length) return null;
  const r = await send(out);
  return r && r.ok ? r.textStyle : null;
}

/* ---- 画面 ---- */
const ICON = {
  aa: '<svg viewBox="0 0 24 24"><text x="12" y="17" text-anchor="middle" font-size="14" font-weight="800" fill="currentColor" font-family="Hiragino Sans,sans-serif">Aa</text></svg>',
  color: '<svg viewBox="0 0 24 24"><defs><linearGradient id="cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF8A7A"/><stop offset=".5" stop-color="#B9A6FF"/><stop offset="1" stop-color="#8FD3FF"/></linearGradient></defs><circle cx="12" cy="12" r="8" fill="url(#cg)" stroke="#fff" stroke-width="2"/></svg>',
  bg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="4.5" width="17" height="15" rx="4"/><path d="M8.5 16l3.5-8 3.5 8M9.8 13h4.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg>',
  center: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></svg>',
  move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h9M10 7l5 5-5 5"/><path d="M18 6v12" opacity=".6"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5h6v2M6.5 7l1 12h9l1-12"/></svg>',
  drop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5l5 5-2 2-5-5zM13.5 8.5l-8 8V19h2.5l8-8"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5.5" width="4" height="13" rx="1.2"/><rect x="13.5" y="5.5" width="4" height="13" rx="1.2"/></svg>',
};
const CSS = `
:host{all:initial}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
.wrap{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:rgba(22,18,34,.94);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
  font-family:"Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif;color:#fff;opacity:0;transition:opacity .28s ease;touch-action:none}
.wrap.on{opacity:1}
.top{display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top)) 12px 8px}
.pill{flex:none;white-space:nowrap;height:40px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer}
.pill.ok{background:linear-gradient(135deg,#9B8CFF,#7C68EE);border-color:rgba(255,255,255,.6);box-shadow:0 8px 18px -8px rgba(124,104,238,.9)}
.tools{flex:1;display:flex;justify-content:center;gap:6px;min-width:0}
.ib{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(255,255,255,.32);background:rgba(255,255,255,.14);color:#fff;cursor:pointer;padding:0}
.ib svg{width:24px;height:24px}
.ib[aria-pressed="true"]{background:#fff;color:#2A2340}
.ib:disabled{opacity:.35}
.stage{flex:1;position:relative;display:grid;place-items:center;min-height:0;padding:4px 12px}
.frame{position:relative;border-radius:18px;overflow:hidden;box-shadow:0 20px 50px -20px rgba(0,0,0,.8)}
.frame img,.frame video{display:block;width:100%;height:100%;object-fit:fill}
.frame canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
.edit{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(10,8,18,.55);z-index:3}
.edit.on{display:flex}
.edit textarea{width:86%;min-height:60px;max-height:60%;border:0;outline:0;resize:none;background:transparent;text-align:center;font-size:30px;line-height:1.3;color:#fff;caret-color:#B9A6FF;padding:8px;
  text-shadow:0 2px 6px rgba(0,0,0,.35)}
.edit textarea::placeholder{color:rgba(255,255,255,.55)}
.rows{padding:6px 0 calc(10px + env(safe-area-inset-bottom));display:grid;gap:8px}
.row{display:flex;gap:8px;overflow-x:auto;padding:2px 12px;scrollbar-width:none}
.row::-webkit-scrollbar{display:none}
.row[hidden]{display:none}
.fch{flex:0 0 auto;min-width:64px;height:58px;border-radius:16px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;cursor:pointer;display:grid;place-items:center;padding:4px 10px}
.fch b{font-size:20px;line-height:1}.fch small{font-size:10px;opacity:.85;font-family:"Zen Maru Gothic",sans-serif;font-weight:700}
.fch[aria-pressed="true"]{background:#fff;color:#2A2340}
.dot{flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(255,255,255,.85);cursor:pointer;padding:0}
.dot[aria-pressed="true"]{outline:3px solid #B9A6FF;outline-offset:2px}
.dot.drop{display:grid;place-items:center;background:rgba(255,255,255,.14);color:#fff}.dot.drop svg{width:18px;height:18px}
.ach{flex:0 0 auto;height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.ach[aria-pressed="true"]{background:#fff;color:#2A2340}
.tl{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center;padding:0 12px}
.tl[hidden]{display:none}
.tl .ib{width:38px;height:38px}
.bar{position:relative;height:38px}
.bar .rail{position:absolute;left:0;right:0;top:16px;height:6px;border-radius:3px;background:rgba(255,255,255,.2)}
.bar .sel{position:absolute;top:13px;height:12px;border-radius:6px;background:linear-gradient(90deg,#FF8A7A,#B9A6FF,#8FD3FF)}
.bar .ph{position:absolute;top:6px;width:2px;height:26px;background:#fff;border-radius:1px;pointer-events:none}
.bar input{position:absolute;inset:0;width:100%;margin:0;-webkit-appearance:none;appearance:none;background:none;pointer-events:none}
.bar input::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;width:22px;height:30px;border-radius:9px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.4);cursor:pointer}
.bar input::-moz-range-thumb{pointer-events:auto;width:22px;height:30px;border-radius:9px;background:#fff;border:0}
.tlab{grid-column:2;font-size:12px;opacity:.8;margin-top:-6px}
.foot{display:flex;gap:10px;justify-content:center;padding:0 12px}
.add{height:46px;padding:0 22px;border-radius:999px;border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.16);color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer}
.msg{margin:0;text-align:center;font-size:12px;line-height:1.5;color:rgba(255,255,255,.82);min-height:18px;padding:0 16px}
.busy{position:absolute;inset:0;z-index:5;display:none;place-items:center;background:rgba(10,8,18,.6);font-size:15px;font-weight:700}
.busy.on{display:grid}
.busy i{display:block;width:200px;height:6px;border-radius:3px;background:rgba(255,255,255,.2);margin-top:12px;overflow:hidden}
.busy i b{display:block;height:100%;width:0;background:linear-gradient(90deg,#FF8A7A,#B9A6FF,#8FD3FF);transition:width .2s}
@media (prefers-reduced-motion:reduce){.wrap{transition:none}}
`;

function open(o) {
  return new Promise(resolve => {
    const media = o.media, video = media.kind === 'video';
    const host = document.createElement('div'); document.body.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style>
<div class="wrap" role="dialog" aria-label="文字を入れる">
  <div class="top">
    <button class="pill" id="x" type="button">やめる</button>
    <div class="tools">
      <button class="ib" id="tFont" type="button" aria-label="字体">${ICON.aa}</button>
      <button class="ib" id="tColor" type="button" aria-label="色">${ICON.color}</button>
      <button class="ib" id="tBg" type="button" aria-label="文字の帯">${ICON.bg}</button>
      <button class="ib" id="tAlign" type="button" aria-label="そろえ">${ICON.center}</button>
      ${video ? `<button class="ib" id="tAnim" type="button" aria-label="出方">${ICON.move}</button>` : ''}
    </div>
    <button class="pill ok" id="ok" type="button">完了</button>
  </div>
  <div class="stage" id="stage">
    <div class="frame" id="frame">
      ${video ? `<video id="mv" playsinline muted loop autoplay></video>` : `<img id="mv" alt="">`}
      <canvas id="cv" aria-label="文字（指で動かせます）"></canvas>
    </div>
    <div class="edit" id="edit"><textarea id="ta" rows="2" placeholder="文字を入れる" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="done"></textarea></div>
    <div class="busy" id="busy"><div><span id="busyT">文字を入れています…</span><i><b id="busyB"></b></i></div></div>
  </div>
  <div class="rows">
    <p class="msg" id="msg"></p>
    <div class="row" id="fonts" role="group" aria-label="字体"></div>
    <div class="row" id="colors" role="group" aria-label="色" hidden></div>
    <div class="row" id="anims" role="group" aria-label="出方" hidden></div>
    <div class="tl" id="tl" hidden>
      <button class="ib" id="play" type="button" aria-label="再生">${ICON.pause}</button>
      <div class="bar"><div class="rail"></div><div class="sel" id="sel"></div><div class="ph" id="ph"></div>
        <input id="r0" type="range" min="0" max="100" step="1" value="0" aria-label="出はじめ"><input id="r1" type="range" min="0" max="100" step="1" value="100" aria-label="消える"></div>
      <div class="tlab" id="tlab"></div>
    </div>
    <div class="foot"><button class="add" id="add" type="button">＋ 文字</button><button class="ib" id="del" type="button" aria-label="この文字を消す" hidden>${ICON.trash}</button></div>
  </div>
</div>`;
    const $ = id => root.getElementById(id);
    const wrap = root.querySelector('.wrap'), cv = $('cv'), ctx = cv.getContext('2d'), mv = $('mv'), frame = $('frame'), ta = $('ta');
    const layers = (o.layers || []).map(L => ({ ...L }));
    let sel = layers.length ? layers.length - 1 : -1, editing = null, closed = false, learned = o.learned || null, look = null, dur = media.dur || 0;
    let row = 'fonts', dropping = false;
    const url = media.url || URL.createObjectURL(media.file);
    mv.src = url;

    // 枠の大きさ（写真・動画の縦横をそのまま）
    function fit() {
      const st = $('stage').getBoundingClientRect(), mw = media.w || 1080, mh = media.h || 1920;
      const s = Math.min((st.width - 24) / mw, (st.height - 8) / mh);
      frame.style.width = Math.round(mw * s) + 'px'; frame.style.height = Math.round(mh * s) + 'px';
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(mw * s * dpr); cv.height = Math.round(mh * s * dpr);
      paint();
    }
    const curT = () => video ? (mv.currentTime || 0) : null;
    let boxes = [];
    function paint() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      boxes = layers.map((L, i) => i === editing ? null : drawLayer(ctx, L, cv.width, cv.height, video && i !== sel ? curT() : (video ? clamp(curT(), L.t0 || 0, L.t1 == null ? dur : L.t1) : null), dur));
      // 選んでいる文字に点線の枠
      const b = boxes[sel];
      if (b && editing == null) {
        ctx.save(); ctx.translate(b.cx, b.cy); ctx.rotate(b.rot); ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.85)';
        ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
      }
    }
    let rafId = 0; const loop = () => { if (closed) return; if (video) { paint(); paintTl(); } rafId = requestAnimationFrame(loop); };

    // 下の段
    const cur = () => layers[editing != null ? editing : sel];
    function paintRows() {
      const L = cur();
      $('fonts').innerHTML = FONT_IDS.map(id => `<button class="fch" type="button" data-font="${id}" aria-pressed="${!!L && L.font === id}" style="font:${FONTS[id].css(20).replace(/\d+px/, '20px')}${FONTS[id].glow ? ';text-shadow:0 0 8px #B9A6FF' : ''}"><b>Aa</b><small>${FONTS[id].name}</small></button>`).join('');
      $('colors').innerHTML = `<button class="dot drop" type="button" data-drop="1" aria-pressed="${dropping}" aria-label="写真から色をとる">${ICON.drop}</button>` + COLORS.map(c => `<button class="dot" type="button" data-color="${c}" aria-pressed="${!!L && L.color === c}" style="background:${c}" aria-label="${c}"></button>`).join('');
      if (video) $('anims').innerHTML = ANIMS.map(([id, nm]) => `<button class="ach" type="button" data-anim="${id}" aria-pressed="${!!L && L.anim === id}">${nm}</button>`).join('');
      $('fonts').hidden = row !== 'fonts'; $('colors').hidden = row !== 'colors'; if (video) $('anims').hidden = row !== 'anims';
      $('tFont').setAttribute('aria-pressed', row === 'fonts'); $('tColor').setAttribute('aria-pressed', row === 'colors'); if (video) $('tAnim').setAttribute('aria-pressed', row === 'anims');
      $('tBg').setAttribute('aria-pressed', !!L && L.bg !== 'none');
      $('tAlign').innerHTML = ICON[(L && L.align) || 'center'];
      ['tFont', 'tColor', 'tBg', 'tAlign', 'tAnim'].forEach(id => { const b = $(id); if (b) b.disabled = !L; });
      $('del').hidden = !L || editing != null; $('tl').hidden = !video || !L || editing != null;
      if (editing != null && L) {   // 打っているあいだも、選んだ字体と色で見せる
        ta.style.font = FONTS[L.font].css(30).replace(/\d+px/, '30px'); ta.style.color = L.bg === 'solid' ? contrast(L.bgColor || L.color) : L.color;
        ta.style.textAlign = L.align; ta.style.background = L.bg === 'solid' ? (L.bgColor || L.color) : L.bg === 'soft' ? 'rgba(0,0,0,.42)' : 'transparent'; ta.style.borderRadius = '12px';
        ta.style.textShadow = FONTS[L.font].glow ? `0 0 14px ${L.color}` : '';
      }
      paintTl();
      requestAnimationFrame(fit);   // 下の段の高さが変わったら、写真の大きさを合わせなおす
    }
    function paintTl() {
      const L = layers[sel]; if (!video || !L || !dur) return;
      const a = (L.t0 || 0) / dur * 100, b = (L.t1 == null ? dur : L.t1) / dur * 100;
      $('sel').style.left = a + '%'; $('sel').style.width = Math.max(0, b - a) + '%';
      $('ph').style.left = clamp((mv.currentTime || 0) / dur * 100, 0, 100) + '%';
      if (document.activeElement !== $('r0')) $('r0').value = a; if (document.activeElement !== $('r1')) $('r1').value = b;
      $('tlab').textContent = `${(L.t0 || 0).toFixed(1)}秒 〜 ${(L.t1 == null ? dur : L.t1).toFixed(1)}秒 に出す`;
    }
    const msg = t => { $('msg').textContent = t || ''; };

    // 打つ
    function startEdit(i) {
      if (i == null) {   // 新しい文字：おすすめの見せ方から
        const s0 = suggest('', look, learned, video);
        layers.push({ text: '', ...s0, k: 1, rot: 0, t0: 0, t1: dur || null, auto: true });
        i = layers.length - 1;
      }
      editing = i; sel = i; ta.value = layers[i].text; $('edit').classList.add('on'); row = 'fonts'; paintRows(); paint();
      setTimeout(() => { ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {} }, 60);
    }
    function endEdit() {
      if (editing == null) return;
      const i = editing, L = layers[i], text = ta.value.replace(/\s+$/, '');
      editing = null; $('edit').classList.remove('on'); ta.blur();
      if (!text.trim()) { layers.splice(i, 1); sel = layers.length - 1; paintRows(); paint(); return; }
      const first = !L.text; L.text = text;
      if (L.auto) {   // 文字に合わせて、見せ方を決めなおす（位置は動かしていなければ）
        const s = suggest(text, look, learned, video); Object.assign(L, { font: s.font, size: s.size, bg: s.bg, bgColor: s.bgColor, color: s.color, align: s.align, anim: s.anim });
        if (first) { L.x = s.x; L.y = s.y; }
        aiLook(L);
      }
      fontReady(L.font, text).then(paint);
      paintRows(); paint();
    }
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 400) + 'px'; });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); endEdit(); } });
    $('edit').addEventListener('pointerdown', e => { if (e.target === $('edit')) { e.preventDefault(); endEdit(); } });

    // AI で仕上げ（顔をぼかした静止画＋文字）。そのあいだに手で変えたら使わない
    async function aiLook(L) {
      if (!o.look || !look || !look.b64) return;
      const want = L.text; msg('AI が写真に合わせています…');
      const r = await o.look({ frames: [look.b64], text: want, learned, video }).catch(() => null);
      if (closed || !layers.includes(L)) return;
      if (!r || !r.ok) { msg(learned ? '今までのインスタの文字に合わせました' : '写真に合わせました'); return; }
      if (!L.auto || L.text !== want) return;
      if (r.font) L.font = r.font; if (r.color) L.color = r.color; if (r.bg) L.bg = r.bg; L.bgColor = r.bgColor || (r.bg === 'solid' ? '' : L.bgColor);
      if (r.align) L.align = r.align; if (video && r.anim) L.anim = r.anim;
      if (r.size) { const n = [...want].length; L.size = Math.min(SIZE[r.size], n > 18 ? .055 : n > 10 ? .075 : 1); }
      if (r.pos && !L.moved) L.y = (video ? { top: .2, middle: .5, bottom: .72 } : { top: .16, middle: .5, bottom: .8 })[r.pos];
      await fontReady(L.font, L.text); paintRows(); paint();
      msg((r.why ? 'AI ' + r.why : '写真に合わせました') + (learned ? '（今までのインスタの見せ方も入れています）' : ''));
    }

    // 指で動かす・2本の指で大きさと向き
    const pts = new Map(); let drag = null;
    const toCv = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
    const hit = p => { for (let i = boxes.length - 1; i >= 0; i--) { const b = boxes[i]; if (!b) continue;
      const dx = p.x - b.cx, dy = p.y - b.cy, c = Math.cos(-b.rot), s = Math.sin(-b.rot), lx = dx * c - dy * s, ly = dx * s + dy * c;
      if (Math.abs(lx) <= b.w / 2 + 14 && Math.abs(ly) <= b.h / 2 + 14) return i; } return -1; };
    cv.addEventListener('pointerdown', e => {
      e.preventDefault(); cv.setPointerCapture(e.pointerId); const p = toCv(e); pts.set(e.pointerId, p);
      if (dropping) {   // 写真から色をとる
        const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d');
        try { x.drawImage(mv, 0, 0, c.width, c.height); const d = x.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data;
          const L = cur(); if (L) { L.color = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(); L.auto = false; } } catch (err) {}
        dropping = false; paintRows(); paint(); return;
      }
      if (pts.size === 1) {
        const i = hit(p);
        drag = { i, p0: p, moved: false, wasSel: i === sel };
        if (i >= 0) { sel = i; const L = layers[i]; drag.x0 = L.x; drag.y0 = L.y; paintRows(); paint(); }
      } else if (pts.size === 2 && sel >= 0) {
        const [a, b] = [...pts.values()], L = layers[sel];
        drag = { pinch: true, d0: Math.hypot(b.x - a.x, b.y - a.y), a0: Math.atan2(b.y - a.y, b.x - a.x), k0: L.k || 1, r0: L.rot || 0, i: sel, moved: true };
      }
    });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !drag) return; const p = toCv(e); pts.set(e.pointerId, p);
      if (drag.pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()], L = layers[drag.i]; if (!L) return;
        L.k = clamp(drag.k0 * Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, drag.d0), .3, 5);
        let r = drag.r0 + Math.atan2(b.y - a.y, b.x - a.x) - drag.a0; if (Math.abs(r) < .06) r = 0; L.rot = r; paint(); return;
      }
      if (drag.i < 0) return;
      const L = layers[drag.i];
      if (Math.hypot(p.x - drag.p0.x, p.y - drag.p0.y) > 6) drag.moved = true;
      if (!drag.moved) return;
      L.x = clamp(drag.x0 + (p.x - drag.p0.x) / cv.width, .03, .97); L.y = clamp(drag.y0 + (p.y - drag.p0.y) / cv.height, .03, .97);
      if (Math.abs(L.x - .5) < .015) L.x = .5;   // まん中にすいつく
      L.moved = true; paint();
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId);
      if (pts.size) return;
      const d = drag; drag = null; if (!d) return;
      if (d.pinch || d.moved) return;
      if (d.i >= 0 && d.wasSel) startEdit(d.i);           // 選んでいる文字をもう一度タップ＝打ちなおす
      else if (d.i < 0) { if (sel >= 0) { sel = -1; paintRows(); paint(); } else startEdit(null); }   // 何もないところ：選ぶのをやめる／新しい文字
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

    // 道具
    root.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t) return;
      const L = cur();
      if (t.dataset.font && L) { L.font = t.dataset.font; L.auto = false; fontReady(L.font, L.text).then(() => { paintRows(); paint(); }); paintRows(); paint(); return; }
      if (t.dataset.color && L) { L.color = t.dataset.color; if (L.bg === 'solid') L.bgColor = ''; L.auto = false; paintRows(); paint(); return; }
      if (t.dataset.drop) { dropping = !dropping; if (dropping && editing != null) endEdit(); msg(dropping ? '写真の上をタップすると、その色になります' : ''); paintRows(); return; }
      if (t.dataset.anim && L) { L.anim = t.dataset.anim; L.auto = false; mv.currentTime = L.t0 || 0; mv.play && mv.play(); paintRows(); return; }
      switch (t.id) {
        case 'tFont': row = 'fonts'; paintRows(); break;
        case 'tColor': row = 'colors'; paintRows(); break;
        case 'tAnim': row = 'anims'; paintRows(); break;
        case 'tBg': if (L) { L.bg = { none: 'solid', solid: 'soft', soft: 'none' }[L.bg] || 'solid'; L.auto = false; paintRows(); paint(); } break;
        case 'tAlign': if (L) { L.align = { center: 'left', left: 'right', right: 'center' }[L.align] || 'center'; L.auto = false; paintRows(); paint(); } break;
        case 'add': if (editing != null) endEdit(); startEdit(null); break;
        case 'del': if (sel >= 0) { layers.splice(sel, 1); sel = -1; paintRows(); paint(); } break;
        case 'play': if (mv.paused) { mv.play(); t.innerHTML = ICON.pause; } else { mv.pause(); t.innerHTML = ICON.play; } break;
        case 'x': finish(null); break;
        case 'ok': if (editing != null) endEdit(); done(); break;
      }
    });
    if (video) {
      const set = (which) => { const L = layers[sel]; if (!L) return;
        let a = +$('r0').value / 100 * dur, b = +$('r1').value / 100 * dur;
        if (b - a < .3) { if (which === 0) a = Math.max(0, b - .3); else b = Math.min(dur, a + .3); }
        L.t0 = Math.round(a * 10) / 10; L.t1 = Math.round(b * 10) / 10; mv.currentTime = which === 0 ? L.t0 : Math.max(L.t0, L.t1 - .6); paintTl(); };
      $('r0').addEventListener('input', () => set(0)); $('r1').addEventListener('input', () => set(1));
      mv.addEventListener('loadedmetadata', () => { if (!dur) dur = mv.duration; media.w = media.w || mv.videoWidth; media.h = media.h || mv.videoHeight; layers.forEach(L => { if (L.t1 == null) L.t1 = dur; }); fit(); });
    }

    async function done() {
      if (!layers.some(L => L.text.trim())) return finish({ layers: [], file: null });
      const keep = layers.filter(L => L.text.trim()).map(L => { const c = { ...L }; delete c.auto; delete c.moved; return c; });
      $('busy').classList.add('on'); $('busyT').textContent = '文字を入れています…';
      try {
        const file = video ? await bakeVideo(media.file, keep, p => { $('busyB').style.width = Math.round(p * 100) + '%'; }) : await bakeImage(media.file, keep);
        finish({ layers: keep, file });
      } catch (e) {
        $('busy').classList.remove('on'); msg('このスマホでは文字を入れられませんでした。もう一度ためすか、写真を入れなおしてください');
      }
    }
    function finish(r) {
      if (closed) return; closed = true; cancelAnimationFrame(rafId);
      wrap.classList.remove('on'); setTimeout(() => { host.remove(); if (!media.url) URL.revokeObjectURL(url); }, 300);
      removeEventListener('resize', fit); resolve(r);
    }
    addEventListener('resize', fit);

    // 写真・動画を見る（明るさ・色・顔の場所）→ 新しい文字ならすぐ打てるように
    const ready = video ? new Promise(ok => { mv.addEventListener('loadeddata', ok, { once: true }); setTimeout(ok, 4000); }) : new Promise(ok => { if (mv.complete && mv.naturalWidth) ok(); else { mv.onload = ok; mv.onerror = ok; } });
    ready.then(async () => {
      if (!media.w) { media.w = video ? mv.videoWidth : mv.naturalWidth; media.h = video ? mv.videoHeight : mv.naturalHeight; }
      fit();
      try { look = await lookAt(mv, media.w, media.h); } catch (e) { look = null; }
    });
    requestAnimationFrame(() => { wrap.classList.add('on'); fit(); paintRows(); loop(); if (!layers.length) startEdit(null); });
    // 学んだくせ：まだなら、うしろで学ぶ（終わったら次の文字から使う）
    if (o.learnP) {
      msg(learned ? '今までのインスタの文字の見せ方を使います' : '今までのインスタの文字の見せ方を学んでいます…');
      o.learnP.then(ts => { if (closed) return; if (ts) { learned = ts; msg('今までのインスタの文字の見せ方を学びました（' + (FONTS[ts.font] ? FONTS[ts.font].name : '') + '・' + ({ top: '上', middle: 'まん中', bottom: '下' }[ts.pos] || '') + '）'); } else if (!learned) msg(''); },
        () => { if (!closed && !learned) msg(''); });
      if (o.onLearnMsg) o.onLearnMsg(t => { if (!closed && !learned) msg(t); });
    } else if (learned) msg('今までのインスタの文字の見せ方を使います');
  });
}

window.TextEdit = { open, draw: drawAll, bakeImage, bakeVideo, videoOK, learn, suggest, FONTS };
})();
