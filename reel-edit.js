/* リールの動画を何本か入れて、スマホの中で1本に編集する（12/24 まなさん）
 * 見本（見本/動画の自動編集.html）と同じ動き。動画はどこにも送らず、このスマホの中だけで作る。
 * ReelEdit.open({ files, shop }) → できた動画 { file, url, w, h, dur } か null（やめた・作れない）
 * このファイルは scratchpad/vdemo/gen_reel.py で見本から作る。 */
window.ReelEdit = (() => {
const CSS = ":host{all:initial}\n\n:host{color-scheme:light;--ink:#1F1C26;--sub:#8C8189;--purple:#7C68EE;--pill:#F4EDEF;--edge:rgba(255,255,255,.85)}\n*{box-sizing:border-box;min-width:0;margin:0;padding:0}\n[hidden]{display:none!important}\n  background:\n.card{position:relative;border-radius:30px;padding:16px;background:linear-gradient(160deg,rgba(255,255,255,.78),rgba(255,255,255,.5));\n  border:1px solid var(--edge);box-shadow:0 18px 40px -18px rgba(90,70,120,.35),inset 0 1px 0 #fff;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}\n.top{display:flex;align-items:center;gap:10px;margin-bottom:12px}\n.ic{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;color:#fff;flex:none;\n  background:radial-gradient(circle at 30% 107%,#fdf497 0%,#fdf497 5%,#fd5949 45%,#d6249f 60%,#285AEB 90%)}\n.ic svg{width:18px;height:18px}\n.seg{flex:1;display:flex;gap:4px;padding:4px;border-radius:999px;background:rgba(214,196,196,.32)}\n.seg button{flex:1;border:0;background:transparent;font:700 13px/1 inherit;letter-spacing:.08em;color:#8C8189;padding:9px 0;border-radius:999px;cursor:pointer}\n.seg button[aria-pressed=true]{background:#fff;color:var(--ink);box-shadow:0 4px 10px -4px rgba(90,70,120,.3)}\n.frame{position:relative;width:100%;aspect-ratio:9/16;border-radius:22px;overflow:hidden;background:#2A2230}\n.frame canvas,.frame video{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}\n.frame video{background:#000}\n.ring{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}\n.ring rect{fill:none;stroke:url(#rb);stroke-width:5;stroke-linecap:round;transition:opacity .6s}\n.fw{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}\n.idle{position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:rgba(255,255,255,.85);font-weight:700;letter-spacing:.06em;\n  background:linear-gradient(160deg,#E9DEF0,#D9D2EE 50%,#CFE6EE);color:#8C7FA6}\n.idle span{font-size:42px;line-height:1;font-weight:500;color:#fff;text-shadow:0 4px 18px rgba(124,104,238,.35)}\n.steps{display:flex;flex-wrap:wrap;gap:6px;margin:12px 2px 2px;list-style:none}\n.steps li{font-size:13px;font-weight:700;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.6);color:#B5AEB8;border:1px solid rgba(255,255,255,.9);transition:all .5s}\n.steps li.on{color:#fff;background:linear-gradient(135deg,#B6AAFF,#9184F8 55%,#88AEF6);border-color:transparent;box-shadow:0 6px 14px -6px rgba(124,104,238,.6)}\n.steps li.now{color:var(--purple);background:#fff;animation:pulse 1.4s ease-in-out infinite}\n@keyframes pulse{50%{box-shadow:0 0 0 5px rgba(124,104,238,.15)}}\n.btns{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px}\n.btn{display:grid;place-items:center;min-height:50px;border-radius:999px;border:0;font:700 15px/1.2 inherit;letter-spacing:.06em;cursor:pointer;text-align:center;padding:0 10px}\n.btn.p{color:#fff;background:linear-gradient(135deg,#9C8BFF,#7C68EE);box-shadow:0 10px 22px -10px rgba(124,104,238,.8)}\n.btn.s{color:var(--purple);background:#fff;border:1px solid rgba(124,104,238,.25)}\n.btn:disabled{opacity:.45;cursor:default}\n.btn:focus-visible{outline:3px solid rgba(124,104,238,.45);outline-offset:2px}\n.note{margin:14px 6px 0;font-size:13px;color:var(--sub);line-height:1.7}\n.msg{min-height:1.6em;margin:10px 4px 0;font-size:14px;font-weight:700;color:var(--purple);text-align:center}\n@media (prefers-reduced-motion:reduce){.steps li.now{animation:none}}\n\n\n.track{position:relative;display:flex;gap:7px;height:52px;margin:12px 2px 0;transition:gap .6s}\n.track:empty{display:none}\n.clip{display:flex;flex:var(--d) 1 0;border-radius:11px;overflow:hidden;background:rgba(255,255,255,.5);transition:flex-grow .7s ease,border-radius .6s,opacity .5s,transform .5s;\n  box-shadow:0 6px 14px -8px rgba(90,70,120,.5);opacity:0;transform:translateY(10px)}\n.clip.in{opacity:1;transform:none}\n.part{position:relative;flex:var(--d) 1 0;min-width:0;overflow:hidden;transition:flex-grow .7s ease,opacity .5s,filter .4s}\n.part canvas{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}\n.part.cut{filter:grayscale(1) brightness(1.15);opacity:.45}\n.part.gone{flex-grow:0;opacity:0}\n.clip.now{box-shadow:0 0 0 2px #fff,0 0 0 4px rgba(124,104,238,.55)}\n.track.joined{gap:0}\n.track.joined .clip{border-radius:0}\n.track.joined .clip:first-child{border-radius:11px 0 0 11px}\n.track.joined .clip:last-child{border-radius:0 11px 11px 0}\n.track.joined .clip + .clip{border-left:2px solid rgba(255,255,255,.9)}\n.sci{position:absolute;top:-14px;width:30px;height:80px;margin-left:-15px;pointer-events:none;opacity:0;transition:left .45s ease,opacity .3s}\n.sci.on{opacity:1}\n.sci i{position:absolute;left:14px;top:14px;bottom:0;width:2px;background:#fff;box-shadow:0 0 8px rgba(124,104,238,.9)}\n.sci svg{position:absolute;left:3px;top:0;width:24px;height:24px;color:var(--purple);transform-origin:50% 60%}\n.sci.snip svg{animation:snip .35s ease}\n@keyframes snip{40%{transform:scale(1.25) rotate(-12deg)}}\n.head{position:absolute;top:-5px;bottom:-5px;width:3px;margin-left:-1.5px;border-radius:2px;background:#fff;box-shadow:0 0 0 1px rgba(124,104,238,.5),0 0 10px rgba(124,104,238,.8);opacity:0;transition:opacity .4s}\n.head.on{opacity:1}\n.swarm{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5}\n.lanes{position:relative;height:0;margin:0 2px;transition:height .5s,margin .5s;overflow:hidden}\n.lanes.on{height:30px;margin:6px 2px 0}\n.lane{position:absolute;left:0;right:0;height:7px;border-radius:4px;background:rgba(124,104,238,.08)}\n.blk{position:absolute;height:7px;border-radius:3px;background:var(--c);box-shadow:0 0 6px var(--c)}\n@media (prefers-reduced-motion:reduce){.clip,.part,.sci,.track{transition:none}.sci.snip svg{animation:none}}\n\n.bg{position:fixed;inset:0;z-index:9000;background:rgba(240,234,244,.55);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);overflow:auto;\n  font:16px/1.6 \"Zen Maru Gothic\",system-ui,sans-serif;color:var(--ink);opacity:0;transition:opacity .35s}\n.bg.in{opacity:1}\n.wrap{max-width:400px;margin:0 auto;padding:max(14px,env(safe-area-inset-top)) 14px 40px}\n.card{transform:translateY(16px);transition:transform .45s cubic-bezier(.2,.8,.2,1)}\n.bg.in .card{transform:none}\n.tl{display:grid;grid-template-columns:1fr auto;gap:8px;margin-top:12px}\n.tl input{width:100%;font:500 16px/1.4 inherit;padding:11px 15px;border-radius:16px;border:1px solid rgba(255,255,255,.95);background:rgba(255,255,255,.75);color:var(--ink);outline:none}\n.tl input:focus-visible{box-shadow:0 0 0 3px rgba(124,104,238,.35)}\n.tl .btn{min-height:46px;padding:0 16px}\n.frame{max-height:62vh;aspect-ratio:9/16;width:auto;margin:0 auto}\n";
const MARK = "<div class=\"wrap\"><article class=\"card\">\n    <div class=\"frame\" id=\"frame\">\n      <div class=\"idle\" id=\"idle\"><div><span>＋</span></div></div>\n      <canvas id=\"view\" hidden></canvas>\n      <video id=\"out\" playsinline controls loop hidden></video>\n      <svg class=\"ring\" id=\"ring\" aria-hidden=\"true\">\n        <defs><linearGradient id=\"rb\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\">\n          <stop offset=\"0\" stop-color=\"#FCA9A0\"/><stop offset=\".35\" stop-color=\"#C79BF0\"/><stop offset=\".7\" stop-color=\"#9AB8FF\"/><stop offset=\"1\" stop-color=\"#8FE3E6\"/></linearGradient></defs>\n        <rect id=\"rr\" x=\"2.5\" y=\"2.5\" rx=\"20\" style=\"opacity:0\"/>\n      </svg>\n      <canvas class=\"fw\" id=\"fw\"></canvas>\n    </div>\n    <div class=\"track\" id=\"track\"></div>\n    <div class=\"lanes\" id=\"lanes\"><div class=\"lane\" style=\"top:0\"></div><div class=\"lane\" style=\"top:11px\"></div><div class=\"lane\" style=\"top:22px\"></div></div>\n    <ul class=\"steps\" id=\"steps\"><li>いいところを切る</li><li>つなぐ</li><li>縦に切りぬく</li><li>明るさと色</li><li>見出しと店名</li></ul>\n    <p class=\"msg\" id=\"msg\" role=\"status\"></p>\n    <div class=\"tl\"><input type=\"text\" id=\"ttl\" maxlength=\"16\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"見出し（なくてもよい）\"><button type=\"button\" class=\"btn s\" id=\"again\">作りなおす</button></div>\n    <div class=\"btns\"><button type=\"button\" class=\"btn s\" id=\"cancel\">やめる</button><button type=\"button\" class=\"btn p\" id=\"use\">この動画を使う</button></div>\n    <canvas class=\"swarm\" id=\"swarm\" aria-hidden=\"true\"></canvas>\n  </article></div>";
const supported = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream &&
  ['video/mp4;codecs=avc1', 'video/mp4'].some(m => MediaRecorder.isTypeSupported(m)));
function open({ files, shop }) {
  return new Promise(done => {
    const host = document.createElement('div'); document.body.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="bg" id="bg">${MARK}</div>`;
    const bg = root.getElementById('bg'); requestAnimationFrame(() => bg.classList.add('in'));
    const lockScroll = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
    let result = null, closed = false, cur = null;
    const close = val => { if (closed) return; closed = true; try { ringObs.disconnect(); } catch (e) {} bg.classList.remove('in'); document.documentElement.style.overflow = lockScroll;
      if (val !== result && result) URL.revokeObjectURL(result.url);
      setTimeout(() => host.remove(), 380); done(val); };
const K = 1.25, ctx2 = (c, o) => { const x = c.getContext('2d', o); x.setTransform(K, 0, 0, K, 0, 0); return x; };

const W = 432, H = 768;
const $ = id => root.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const view = $('view'); view.width = W * K; view.height = H * K; const vctx = ctx2(view, { willReadFrequently: true });
const mk = () => { const c = document.createElement('canvas'); c.width = W * K; c.height = H * K; return c; };
const out = mk(), octx = ctx2(out, { willReadFrequently: true });
const raw = mk(), rctx = ctx2(raw);          // 補正の前（くらべる用）
const prev = mk(), pctx = ctx2(prev);        // 前の動画の最後のコマ（つなぎ目をふわっと）
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let SHOP = '', CTA = 'ご予約はプロフィールのリンクから';
const SCI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.2 15.8 19 3M15.8 15.8 5 3"/></svg>';
let busy = false;
const fontsReady = Promise.all([document.fonts.load('900 40px "Zen Maru Gothic"', '冬のツヤカラー'), document.fonts.load('500 30px "Cormorant Garamond"')]).catch(() => {});
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3);

/* ---- 見本の動画（3本）：横長・少し暗く黄色っぽい。後ろ姿／近づく／毛先のアップ ---- */
function sampleClip(kind) {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d');
  const strands = Array.from({ length: 170 }, (_, i) => ({ u: i / 169, ph: Math.random() * 6.28, w: 1.6 + Math.random() * 2.4, l: Math.random() }));
  const bokeh = Array.from({ length: 14 }, () => ({ x: Math.random() * 1280, y: Math.random() * 720, r: 40 + Math.random() * 90, s: .2 + Math.random() * .5, a: .08 + Math.random() * .14 }));
  const warm = ['#9A6A46', '#B07A4E', '#A87455'][kind];
  function draw(t) {
    const g = x.createLinearGradient(0, 0, 1280, 720);
    g.addColorStop(0, '#5E4E3C'); g.addColorStop(.5, kind === 1 ? '#857258' : '#7A6A52'); g.addColorStop(1, '#4E4032');
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
    bokeh.forEach(b => { const bx = (b.x + t * 30 * b.s) % 1400 - 60; const rg = x.createRadialGradient(bx, b.y, 0, bx, b.y, b.r);
      rg.addColorStop(0, `rgba(255,236,200,${b.a})`); rg.addColorStop(1, 'rgba(255,236,200,0)'); x.fillStyle = rg; x.beginPath(); x.arc(bx, b.y, b.r, 0, 7); x.fill(); });
    // 2本目はゆっくり近づく・3本目は毛先のアップ
    const z = kind === 1 ? 1 + t * .05 : kind === 2 ? 2.1 : 1, oy = kind === 2 ? -330 : kind === 1 ? -t * 18 : 0;
    x.setTransform(z, 0, 0, z, 640 - 640 * z, 360 - 360 * z + oy);
    const cx = 640 + Math.sin(t * .5) * 10;
    x.fillStyle = '#A9A39A'; x.beginPath(); x.ellipse(cx, 760, 330, 170, 0, 0, 7); x.fill();
    const sheen = 300 + Math.sin(t * .8 + kind) * 60;
    const hg = x.createLinearGradient(0, 80, 0, 720);
    hg.addColorStop(0, '#2A1B12'); hg.addColorStop(Math.max(.05, (sheen - 110) / 640), '#3A2618');
    hg.addColorStop(sheen / 640, warm); hg.addColorStop(Math.min(.95, (sheen + 90) / 640), '#47301F'); hg.addColorStop(1, '#2A1B12');
    x.fillStyle = hg; x.beginPath(); x.ellipse(cx, 190, 100, 118, 0, 0, 7); x.fill();
    x.strokeStyle = hg; x.lineCap = 'round';
    strands.forEach(s => {
      const x3 = cx + (s.u - .5) * 330, sw = Math.sin(t * 1.3 + s.ph) * 6 + Math.sin(t * .7 + s.u * 5) * 10;
      x.globalAlpha = .55 + s.l * .4; x.lineWidth = s.w;
      x.beginPath(); x.moveTo(cx + (s.u - .5) * 120, 80 + Math.abs(s.u - .5) * 60);
      x.bezierCurveTo(cx + (s.u - .5) * 270, 300, x3 + sw * .5, 480, x3 + sw, 720); x.stroke();
    });
    x.globalAlpha = 1; x.setTransform(1, 0, 0, 1, 0, 0);
  }
  let from = 0, t0 = 0, cur = 0;
  return { el: c, w: 1280, h: 720, dur: 6, s: [1.1, .7, 1.6][kind], e: [4.1, 3.5, 4.4][kind],
    seek: async t => { cur = t; draw(t); }, play: async () => { from = cur; t0 = performance.now(); },
    now: () => (cur = from + (performance.now() - t0) / 1000), tick: t => draw(t), stop() {},
    shot: async t => { draw(t); return c; }, fast: true };
}

/* ---- 自分の動画 ---- */
async function videoClip(f) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(f);
  await new Promise((ok, ng) => { v.onloadeddata = ok; v.onerror = ng; });
  const d = v.duration || 4, s = d > 2 ? Math.min(.5, d * .1) : 0, e = Math.min(d, s + 4);
  return { el: v, w: v.videoWidth, h: v.videoHeight, dur: d, s, e,
    seek: t => new Promise(r => { if (Math.abs(v.currentTime - t) < .01) return r(); v.onseeked = () => r(); v.currentTime = t; }),
    play: async () => { try { await v.play(); } catch (err) {} }, now: () => v.currentTime, tick() {}, stop() { v.pause(); },
    shot: (() => { let v2 = null, ready = null;   // コマの絵は別の動画で、うしろで作る（再生のじゃまをしない）
      return async t => { if (!v2) { v2 = document.createElement('video'); v2.muted = true; v2.preload = 'auto'; v2.src = v.src;
          ready = new Promise(r => { v2.onloadeddata = r; v2.onerror = r; }); }
        await ready; await new Promise(r => { if (Math.abs(v2.currentTime - t) < .01) return r(); v2.onseeked = () => r(); v2.currentTime = t; }); return v2; }; })() };
}

/* ---- 縦に切りぬいて描く（s＝0 で横長のまま全部、1 で縦いっぱい） ---- */
function place(ctx, c, s) {
  const contain = Math.min(W / c.w, H / c.h), cover = Math.max(W / c.w, H / c.h);
  const k = contain + (cover - contain) * s, dw = c.w * k, dh = c.h * k;
  ctx.fillStyle = '#2A2230'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(c.el, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

/* ---- 自動補正（アプリの写真と同じ考え：色かぶり±6%・暗いときだけ明るく・少し鮮やか） ---- */
function makeFix(ctx) {
  const d = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data; let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 7) { const l = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; if (l < 18) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  if (!n) return null;
  r /= n; g /= n; b /= n; const L = (r + g + b) / 3, cl = x => Math.min(1.06, Math.max(.94, x));
  const luma = r * .299 + g * .587 + b * .114, gamma = luma < 125 ? Math.max(.72, 1 - (125 - luma) / 125 * .55) : 1;
  return [cl(L / r), cl(L / g), cl(L / b)].map(k => { const a = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) a[v] = 255 * Math.pow(Math.min(1, v * k / 255), gamma); return a; });
}
function applyFix(ctx, lut) {
  if (!lut) return;
  const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height), d = img.data, [R, G, B] = lut, S = 1.14;
  for (let i = 0; i < d.length; i += 4) {
    const r = R[d[i]], g = G[d[i + 1]], b = B[d[i + 2]], l = r * .299 + g * .587 + b * .114;
    d[i] = l + (r - l) * S; d[i + 1] = l + (g - l) * S; d[i + 2] = l + (b - l) * S;
  }
  ctx.putImageData(img, 0, 0);
}

/* ---- 文字（見出し・最後に店名とリンク） ---- */
function texts(ctx, t, dur, title) {
  const a1 = ease((t - .3) / .6) * (1 - ease((t - (dur - 2.6)) / .5));
  if (a1 > 0 && title) {
    ctx.save(); ctx.globalAlpha = a1; ctx.textAlign = 'center';
    const y = 150 - (1 - a1) * 14;
    ctx.font = '900 40px "Zen Maru Gothic", sans-serif';
    ctx.shadowColor = 'rgba(40,20,60,.45)'; ctx.shadowBlur = 18; ctx.fillStyle = '#fff'; ctx.fillText(title, W / 2, y);
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(W / 2 - 28, y + 20, 56, 3);
    ctx.restore();
  }
  const a2 = ease((t - (dur - 2.2)) / .6);
  if (a2 > 0) {
    ctx.save(); ctx.globalAlpha = a2;
    const g = ctx.createLinearGradient(0, H - 260, 0, H); g.addColorStop(0, 'rgba(30,20,40,0)'); g.addColorStop(1, 'rgba(30,20,40,.72)');
    ctx.fillStyle = g; ctx.fillRect(0, H - 260, W, 260);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.font = '500 30px "Cormorant Garamond", serif'; ctx.fillText(SHOP, W / 2, H - 110 + (1 - a2) * 10);
    ctx.font = '700 17px "Zen Maru Gothic", sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.fillText(CTA, W / 2, H - 72 + (1 - a2) * 10);
    ctx.restore();
  }
}

/* ---- 演出の道具 ---- */
const rr = $('rr'), steps = [...$('steps').children], track = $('track');
let per = 1, prog = 0;
function sizeRing() {
  if (!host.isConnected) return;
  const r = $('frame').getBoundingClientRect();
  $('ring').setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
  rr.setAttribute('width', r.width - 5); rr.setAttribute('height', r.height - 5);
  per = rr.getTotalLength(); rr.style.strokeDasharray = per; setProg(prog);
}
function setProg(p) { prog = p; rr.style.strokeDashoffset = per * (1 - p); }
const ringObs = new ResizeObserver(sizeRing); ringObs.observe($('frame'));
function chip(i, st) { steps[i].className = st; }
function setStep(i) { steps.forEach((li, k) => { li.className = k < i ? 'on' : k === i ? 'now' : ''; }); }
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
  // ヘッドライトのマーク（丸い側が上・平らな側が下）
  ctx.shadowColor = '#FFF3C4'; ctx.shadowBlur = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#FFE38A'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-9, -1); ctx.bezierCurveTo(-9, -13, 9, -13, 9, -1); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 6; ctx.strokeStyle = '#FFF0B8'; ctx.lineWidth = 2;   // 光の線（下へ4本）
  [[-7.5, -.35], [-2.5, -.12], [2.5, .12], [7.5, .35]].forEach(([bx, k]) => { ctx.beginPath(); ctx.moveTo(bx, 3); ctx.lineTo(bx + k * 8, 10); ctx.stroke(); });
  ctx.restore();
}
function flash(ctx, a) { if (a <= 0) return; ctx.fillStyle = `rgba(255,255,255,${a * .35})`; ctx.fillRect(0, 0, W, H); }

// 下のならび（クリップごとに「前・使うところ・うしろ」の3つ。小さなコマの絵を並べる）
async function buildTrack(clips) {
  track.className = 'track'; track.innerHTML = '';
  for (const c of clips) {
    const el = document.createElement('div'); el.className = 'clip'; el.style.setProperty('--d', c.dur);
    const parts = [[0, c.s], [c.s, c.e], [c.e, c.dur]].map(([a, b], i) => {
      const p = document.createElement('div'); p.className = 'part'; p.style.setProperty('--d', Math.max(0, b - a));
      if (b - a <= .05) p.classList.add('gone');
      const cv = document.createElement('canvas'); cv.width = 240; cv.height = 96; p.appendChild(cv); el.appendChild(p);
      return { p, cv, a, b };
    });
    track.appendChild(el); c.ui = { el, parts };
  }
  // コマの絵（1本に5コマまで）。自分の動画はうしろで描く（待たない）
  const job = (async () => { for (const c of clips) {
    for (const { cv, a, b } of c.ui.parts) {
      if (b - a <= .05) continue;
      const n = Math.max(1, Math.min(3, Math.round((b - a) / 1.2))), x = cv.getContext('2d');
      for (let k = 0; k < n; k++) {
        const src = await c.shot(a + (b - a) * (k + .5) / n);
        const w = 240 / n, kk = Math.max(w / c.w, 96 / c.h), dw = c.w * kk, dh = c.h * kk;
        x.save(); x.beginPath(); x.rect(k * w, 0, w, 96); x.clip(); x.drawImage(src, k * w + (w - dw) / 2, (96 - dh) / 2, dw, dh); x.restore();
        x.fillStyle = 'rgba(255,255,255,.7)'; if (k) x.fillRect(k * w, 0, 1, 96);
      }
    }
  } })();
  if (clips.every(c => c.fast)) await job;
}
function sciAt(sci, clip, i) {   // はさみを、そのクリップの切るところへ
  const tr = track.getBoundingClientRect(), r = clip.ui.parts[i].p.getBoundingClientRect();
  sci.style.left = (r.right - tr.left) + 'px';
}

/* ---- 作業する小さい札（4つ。それぞれ、いまの作業の場所にだけ行く） ---- */
const NEON = ['#B6FF3B', '#FF4FD8', '#4FC3FF', '#FFD43B', '#7CFFB2', '#A98BFF'];
const SHAPE = {   // 24×24 の小さな形（作業に合わせて）
  cut: { s: 'M8.2 15.8 19 3M15.8 15.8 5 3', c: [[6, 18, 3], [18, 18, 3]] },                         // はさみ
  join: { s: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1' },  // つなぐ輪
  c0: { s: 'M4 14V4h10' }, c1: { s: 'M20 14V4H10' }, c2: { s: 'M4 10v10h10' }, c3: { s: 'M20 10v10H10' },  // 切りぬきの角
  shine: { f: 'M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z' },                           // キラッ（明るさと色）
  text: { t: 'Aa' },
  pen: { f: 'M2 22l1.2-4.6L15.8 4.8a2.4 2.4 0 0 1 3.4 3.4L6.6 20.8z', s: 'M14 6.6l3.4 3.4', tip: [2, 22], grad: true },   // ペン（先が描くところ）
  light: { light: true }                                                                                                  // ライト                                                                                     // 文字
};
const SHAPE_P = {}; for (const [k, v] of Object.entries(SHAPE)) SHAPE_P[k] = { s: v.s && new Path2D(v.s), f: v.f && new Path2D(v.f), c: v.c, t: v.t, tip: v.tip, grad: v.grad, light: v.light };
const hands = (() => {
  const cv = $('swarm'), card = cv.parentElement, x = cv.getContext('2d');
  const ags = NEON.map((c, i) => ({ c, w: 20 + i * 5, x: 0, y: 0, tx: 0, ty: 0, vis: 0, on: false, kind: 'shine' }));
  let raf = 0, cw = 0, ch = 0;
  const rel = el => { const c = card.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height }; };
  const inFrame = (fx, fy) => { const r = rel($('frame')); return [r.x + fx / W * r.w, r.y + fy / H * r.h]; };   // 動画の中の位置 → 画面の位置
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
      const t = performance.now() / 1000, sc = .95 + Math.sin(t * 7 + a.w) * .06, sh = SHAPE_P[a.kind];   // 作業中は少しだけ脈打つ
      x.globalAlpha = a.vis;
      if (sh.light) {   // ライト：上から下へ光をあてる。動きに合わせて少しゆれる
        const sw = Math.sin(t * 3) * .08, len = 150;
        x.save(); x.translate(a.x, a.y); x.rotate(sw); x.scale(1.5, 1.5);
        const cg = x.createLinearGradient(0, 0, 0, len); cg.addColorStop(0, 'rgba(255,248,225,.7)'); cg.addColorStop(1, 'rgba(255,248,225,0)');
        x.fillStyle = cg; x.beginPath(); x.moveTo(-6, 6); x.lineTo(6, 6); x.lineTo(34, len); x.lineTo(-34, len); x.closePath(); x.fill();
        x.shadowColor = '#FFF3C4'; x.shadowBlur = 18;
        const hg = x.createLinearGradient(-9, -10, 9, 6); hg.addColorStop(0, '#FFFFFF'); hg.addColorStop(1, '#E8E2F4');
        x.fillStyle = hg; x.beginPath(); x.roundRect(-8, -12, 16, 16, [3, 3, 7, 7]); x.fill();
        x.fillStyle = '#FFF6D6'; x.beginPath(); x.ellipse(0, 5, 7, 2.6, 0, 0, 7); x.fill();
        x.restore(); continue;
      }
      if (a.kind === 'join') {   // つなぐ：白い丸の中にくさり。つなぎ目のまん中に
        x.save(); x.translate(a.x, a.y); x.scale(.92 + a.vis * .08, .92 + a.vis * .08);
        x.shadowColor = 'rgba(124,104,238,.55)'; x.shadowBlur = 10; x.fillStyle = 'rgba(255,255,255,.96)';
        x.beginPath(); x.arc(0, 0, 15, 0, 7); x.fill();
        x.shadowBlur = 0; x.strokeStyle = '#9184F8'; x.lineWidth = 2; x.stroke();
        x.translate(-10.8, -10.8); x.scale(.9, .9);
        const lg = x.createLinearGradient(0, 24, 24, 0); lg.addColorStop(0, '#FCA9A0'); lg.addColorStop(.5, '#9184F8'); lg.addColorStop(1, '#6FB7F0');
        x.strokeStyle = lg; x.lineWidth = 3.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.stroke(sh.s);
        x.restore(); continue;
      }
      if (sh.tip) {   // ペン：先を作業の場所に合わせる。色はまわりの線と同じグラデーション
        x.save(); x.translate(a.x, a.y); x.scale(1.6, 1.6); x.translate(-sh.tip[0], -sh.tip[1]);
        const g = x.createLinearGradient(2, 22, 20, 3); g.addColorStop(0, '#FCA9A0'); g.addColorStop(.4, '#C79BF0'); g.addColorStop(.75, '#9AB8FF'); g.addColorStop(1, '#8FE3E6');
        x.shadowColor = 'rgba(199,155,240,.9)'; x.shadowBlur = 10; x.fillStyle = g; x.fill(sh.f);
        x.shadowBlur = 0; x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 1.4; x.lineCap = 'round'; x.stroke(sh.s);
        x.fillStyle = '#fff'; x.beginPath(); x.arc(2.6, 21.4, 1.3, 0, 7); x.fill();
        x.restore(); continue;
      }
      x.save(); x.translate(a.x + 8, a.y + 6); x.scale(sc, sc);
      x.shadowColor = a.c; x.shadowBlur = 12; x.strokeStyle = a.c; x.fillStyle = a.c; x.lineWidth = 2.6; x.lineCap = 'round'; x.lineJoin = 'round';
      if (sh.s) x.stroke(sh.s);
      if (sh.c) sh.c.forEach(([cx, cy, r]) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); });
      if (sh.f) x.fill(sh.f);
      if (sh.t) { x.font = '900 17px "Zen Maru Gothic", sans-serif'; x.textBaseline = 'middle'; x.fillText(sh.t, 0, 13); }
      x.restore();
      x.shadowBlur = 0; x.fillStyle = '#fff'; x.strokeStyle = a.c; x.lineWidth = 1.3;   // 小さい矢印（先が作業の場所）
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(a.x, a.y + 12); x.lineTo(a.x + 3.2, a.y + 8.8); x.lineTo(a.x + 8, a.y + 10.4); x.closePath(); x.fill(); x.stroke();
    }
    x.globalAlpha = 1;
    raf = any || ags.some(a => a.on) ? requestAnimationFrame(frame) : 0;
  }
  return {
    rel, inFrame,
    to(i, px, py, kind) {   // 札 i を、その場所へ（kind＝形）
      if (still) return; const a = ags[i];
      if ((kind === 'pen' || kind === 'light' || kind === 'join') && a.kind === kind && a.vis > .05) { a.x = px; a.y = py; }   // ペンとライトは線にぴったり
      if (kind) a.kind = kind;
      if (a.vis < .05) { a.x = px + 18; a.y = py + 22; }
      a.tx = px; a.ty = py; a.on = true; size(); if (!raf) raf = requestAnimationFrame(frame);
    },
    off(i) { ags[i].on = false; },
    allOff() { ags.forEach(a => a.on = false); }
  };
})();
// 下の細い帯（上から：縦に切りぬく／明るさと色／文字）。いまやっている作業の帯が、再生の線まで伸びる
const lanes = $('lanes'); let blk = [null, null, null];
function laneReset() { lanes.querySelectorAll('.blk').forEach(e => e.remove()); lanes.classList.remove('on'); blk = [null, null, null]; }
function laneGrow(L, pct) {   // 帯 L を pct（%）まで。止めたら null で次は新しい四角
  if (!blk[L]) { const el = document.createElement('i'); el.className = 'blk'; el.style.cssText = `top:${L * 11}px;left:${pct}%;width:0;--c:${NEON[L]}`; lanes.appendChild(el); blk[L] = { el, a: pct }; }
  blk[L].el.style.width = Math.max(.8, pct - blk[L].a) + '%';
  const r = hands.rel(lanes); return [r.x + r.w * pct / 100, r.y + L * 11];
}
const laneEnd = L => { blk[L] = null; };

/* ---- 花火（ひかえめに1つ） ---- */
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

/* ---- 編集する ---- */
function lock(on) { busy = on; $('use').disabled = on; $('again').disabled = on; }
async function run(clips) {
  const title = $('ttl').value.trim();
  await Promise.race([fontsReady, sleep(300)]);   // 字はうしろで届けば、そのまま切りかわる
  $('idle').hidden = true; $('out').hidden = true; $('out').pause(); view.hidden = false;
  rr.style.opacity = 0; setProg(0); steps.forEach(li => li.className = '');
  $('msg').textContent = '編集しています…';
  vctx.fillStyle = '#2A2230'; vctx.fillRect(0, 0, W, H);
  await buildTrack(clips); laneReset(); hands.allOff();

  for (const c of clips) { await sleep(still ? 0 : 50); c.ui.el.classList.add('in'); }
  await sleep(still ? 0 : 80);

  // 作る準備（できあがりの動画を録りながら、見る画面には演出を重ねる）
  const segs = []; let acc = 0;
  clips.forEach(c => { segs.push({ c, s: c.s, e: c.e, at: acc }); acc += c.e - c.s; });
  const total = acc;
  await clips[0].seek(clips[0].s); clips[0].tick(clips[0].s);
  place(octx, clips[0], 1); const lut = makeFix(octx);
  let rec = null, chunks = [];
  const mime = ['video/mp4;codecs=avc1', 'video/mp4'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (mime && out.captureStream) {
    try { rec = new MediaRecorder(out.captureStream(30), { mimeType: mime, videoBitsPerSecond: 3e6 }); rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start(250); } catch (e) { rec = null; }
  }

  // 下のならび：はさみ（1つ）で切って、つなぐ。仕上げと同時に進める
  const trackWork = (async () => {
    chip(0, 'now');
    const sci = document.createElement('div'); sci.className = 'sci'; sci.innerHTML = SCI + '<i></i>'; track.appendChild(sci);
    for (const c of clips) for (const i of [0, 1]) {
      const part = c.ui.parts[i === 0 ? 0 : 2];
      if (part.p.classList.contains('gone')) continue;
      sciAt(sci, c, i); sci.classList.add('on');
      await sleep(still ? 0 : 280);
      sci.classList.remove('snip'); void sci.offsetWidth; sci.classList.add('snip');
      part.p.classList.add('cut'); await sleep(still ? 0 : 160);
      part.p.classList.add('gone'); c.ui.el.style.setProperty('--d', c.e - c.s);
      await sleep(still ? 0 : 180);
    }
    sci.classList.remove('on'); chip(0, 'on'); chip(1, 'now');
    track.classList.add('joined');
    const j0 = performance.now();   // つなぎ目に、つなぐアイコン（すき間がなくなるのに合わせて動く）
    while (!still && performance.now() - j0 < 1500) {
      clips.slice(1).forEach((c, k) => { if (k > 3) return; const r = hands.rel(c.ui.el); hands.to(k, r.x, r.y + r.h / 2, 'join'); });
      await new Promise(r => requestAnimationFrame(r));
    }
    for (let k = 0; k < 4; k++) hands.off(k);
    sci.remove(); chip(1, 'on');
  })();

  // 外まわりをペンで描く（少しゆれる手がきの線・虹色）
  const PM = 7, PER = 2 * (W + H - 4 * PM), r1 = Math.random() * 6, r2 = Math.random() * 6;
  function penAt(dist) {   // 外まわりの dist の位置（少しだけ内・外にゆれる）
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
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.2; ctx.stroke();   // インクのつや
    ctx.restore(); return pt;
  }

  const head = document.createElement('div'); head.className = 'head on'; track.appendChild(head);
  rr.style.opacity = 1; lanes.classList.add('on');
  const CROP = still ? 0 : 1.6, PEN = still ? 0 : 2.6, L0 = still ? 0 : .4, SWEEP = still ? 0 : 2.2;   // 全部いっしょに：切りぬき・ペン・ライト
  const fixL = mk(), fctx = ctx2(fixL, { willReadFrequently: true });
  const w0 = performance.now();
  for (const [k, sg] of segs.entries()) {
    const c = sg.c;
    if (k) { await c.seek(sg.s); }
    await c.play();
    const seg0 = performance.now();
    while (true) {
      await new Promise(r => requestAnimationFrame(r));
      const lt = Math.min(c.now(), sg.e), T = sg.at + (lt - sg.s), wall = (performance.now() - w0) / 1000;
      c.tick(lt);
      place(octx, c, 1);
      applyFix(octx, lut);
      if (k) { const a = 1 - ease((performance.now() - seg0) / 450); if (a > 0) { octx.globalAlpha = a; octx.drawImage(prev, 0, 0, W, H); octx.globalAlpha = 1; } }   // つなぎ目はふわっと
      texts(octx, T, total, title);
      const pct = T / total * 100;
      if (wall < Math.max(PEN, L0 + SWEEP)) {
        const s = ease(wall / CROP), sx = wall < L0 ? 0 : ease((wall - L0) / SWEEP) * W;
        place(vctx, c, s);                                             // 縦に切りぬく
        if (sx > 0) {                                                  // ライトが通ったところは明るく
          let fl = out; if (s < 1) { place(fctx, c, s); applyFix(fctx, lut); texts(fctx, T, total, title); fl = fixL; }
          vctx.save(); vctx.beginPath(); vctx.rect(0, 0, sx, H); vctx.clip(); vctx.drawImage(fl, 0, 0, W, H); vctx.restore();
          if (sx < W) { sweepLine(vctx, sx); if (!still) lamp(vctx, sx, 40); }
        }
        const pp = penLine(vctx, ease(Math.min(1, wall / PEN)));      // ペン
        if (pp && wall < PEN) { const [px, py] = hands.inFrame(pp[0], pp[1]); hands.to(5, px, py, 'pen'); } else hands.off(5);
        chip(2, wall < PEN ? 'now' : 'on'); chip(3, sx <= 0 ? '' : sx < W ? 'now' : 'on');
        if (wall < PEN) laneGrow(0, pct); else laneEnd(0);
        if (sx > 0 && sx < W) laneGrow(1, pct); else laneEnd(1);
      } else { vctx.drawImage(out, 0, 0, W, H); chip(2, 'on'); chip(3, 'on'); hands.off(5); laneEnd(0); laneEnd(1); penLine(vctx, 1); }
      // 文字：見出しと店名を置く
      const tIn = T > .3 && T < 1.6, sIn = T > total - 2.2 && T < total - 1;
      if (tIn) { const [px, py] = hands.inFrame(W / 2 + 92, 128); hands.to(4, px, py, 'text'); }
      else if (sIn) { const [px, py] = hands.inFrame(W / 2 + 112, H - 140); hands.to(4, px, py, 'text'); }
      else hands.off(4);
      if (tIn || sIn) laneGrow(2, pct); else laneEnd(2);
      chip(4, T > .3 ? (T > total - 1 ? 'on' : 'now') : '');
      setProg(Math.min(1, T / total));
      // 下のならびの再生の線
      const tr = track.getBoundingClientRect(), cr = c.ui.parts[1].p.getBoundingClientRect();
      head.style.left = (cr.left - tr.left + cr.width * Math.min(1, (lt - sg.s) / (sg.e - sg.s))) + 'px';
      if (lt >= sg.e) break;
    }
    c.stop();
    pctx.drawImage(out, 0, 0, W, H);
  }
  await trackWork;
  head.remove(); hands.allOff();
  steps.forEach(li => li.className = 'on');
  let url = null;
  if (rec) { await new Promise(r => { rec.onstop = r; rec.stop(); }); url = URL.createObjectURL(new Blob(chunks, { type: mime.split(';')[0] })); }
  rr.style.opacity = 0;
  if (url) { const v = $('out'); v.src = url; v.hidden = false; view.hidden = true; v.muted = true; try { await v.play(); } catch (e) {} }
  $('msg').textContent = url ? `できました（${clips.length}本から ${total.toFixed(1)}秒）` : 'このブラウザでは動画を作れません';
  firework();
  return url ? { blob: new Blob(chunks, { type: 'video/mp4' }), url, dur: total } : null;
}


    SHOP = shop || '';
    const go = async () => {
      lock(true);
      try {
        const clips = []; let sum = 0;
        const all = await Promise.all([...files].slice(0, 5).map(videoClip));
        for (const c of all) { if (sum + (c.e - c.s) > 20) c.e = c.s + Math.max(.5, 20 - sum); sum += c.e - c.s; clips.push(c); if (sum >= 20) break; }
        const r = await run(clips);
        if (closed) return;
        if (r) { if (result) URL.revokeObjectURL(result.url); result = { file: new File([r.blob], 'reel.mp4', { type: 'video/mp4' }), url: r.url, w: W * K, h: H * K, dur: r.dur }; }
      } catch (err) { $('msg').textContent = '読みこめない動画がありました'; }
      finally { lock(false); $('use').disabled = !result; }
    };
    $('use').onclick = () => close(result);
    $('cancel').onclick = () => close(null);
    $('again').onclick = () => { if (!busy) go(); };
    go();
  });
}
return { open, supported };
})();
