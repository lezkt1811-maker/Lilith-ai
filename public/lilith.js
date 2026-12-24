// Live portrait: brings the painted Lilith to life on a <canvas>.
// Her lips part as she speaks, she blinks, her hair drifts as if in a night wind, and the moon
// behind her and the crescent in her hair glow while she thinks. Same API as Medusa's portrait:
//   new Lilith(container) · setState("idle"|"listening"|"thinking"|"speaking") · setLevel(0..1) · pulseMouth(strength)

const IMAGE_URL = "lilith.jpg";
const HAIR_MASK_URL = "hair-mask.png"; // white where her hair is: only that part ripples
const BACKDROP_URL = "backdrop.jpg"; // blurred copy that fills the sides of wide screens

// Everything specific to the portrait lives here, in the image's own pixels.
// Her head is tilted, so the eyes and mouth are measured after turning the picture upright
// (`tilt` degrees around `pivot`).
const F = {
  w: 590,
  h: 1120,
  focus: { x: 370, y: 425 }, // keep this point near the middle of the frame
  minView: 560, // never crop tighter than this many image pixels of height
  pivotY: 900, // she sways around this point
  tilt: { deg: 18.5, x: 376, y: 470 },
  // (upright) skinTop..skinTop+band: the upper lid, stretched down by `drop` to close the eye
  eyes: [
    { x: 343, y: 428, w: 62, skinTop: 402, band: 16, drop: 19 },
    { x: 450, y: 430, w: 52, skinTop: 404, band: 16, drop: 17 },
  ],
  // (upright) lip: the line between her lips; top/bottom: area the jaw movement stretches
  mouth: { x: 407, lip: 553, top: 522, bottom: 624, halfW: 40, open: 13 },
  moons: [
    { x: 185, y: 175, r: 150, k: 0.55 }, // the great moon behind her
    { x: 300, y: 265, r: 62, k: 1 }, // the crescent in her hair
  ],
};

const MOTION = {
  idle: { wave: 1.6, speed: 0.9, glow: 0.06, moon: 0.16 },
  listening: { wave: 1.2, speed: 0.8, glow: 0.1, moon: 0.2 },
  thinking: { wave: 3.4, speed: 1.7, glow: 0.24, moon: 0.75 },
  speaking: { wave: 2.1, speed: 1.2, glow: 0.12, moon: 0.34 },
};

const TILT = (F.tilt.deg * Math.PI) / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${url}`));
    img.src = url;
  });
}

export class Lilith {
  constructor(container) {
    this.container = container;
    this.state = "idle";
    this.m = { ...MOTION.idle };
    this.mouth = 0;
    this.energy = 0;
    this.level = 0;
    this.levelAt = -Infinity; // no live audio yet
    this.t = 0;
    this.last = performance.now();
    this.nextBlink = this.last + 1800;
    this.blinkStart = -Infinity;
    this.blinkK = 0;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "lilith-canvas";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Lilith: a woman with long black hair scattered with gold stars, crescent moon jewellery and a golden moon behind her");
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.embers = Array.from({ length: 26 }, () => this.newEmber(true));

    Promise.all([loadImage(IMAGE_URL), loadImage(HAIR_MASK_URL), loadImage(BACKDROP_URL)])
      .then(([img, mask, backdrop]) => {
        this.img = img;
        this.hairMask = mask;
        this.backdrop = backdrop;
        this.prepare();
        this.resize();
        new ResizeObserver(() => this.resize()).observe(container);
        requestAnimationFrame((ts) => this.frame(ts));
      })
      .catch((err) => console.error(err));
  }

  // ---------- public API ----------
  setState(state) {
    if (MOTION[state]) this.state = state;
  }
  /** Loudness of her voice right now (0..1), when real audio is playing. */
  setLevel(level) {
    this.level = Number.isFinite(level) ? level : 0;
    this.levelAt = performance.now();
  }
  pulseMouth(strength = 1) {
    this.energy = Math.min(1.2, this.energy + 0.7 * strength);
  }

  // ---------- one-time preparation ----------
  prepare() {
    // A copy of the painting turned so her face is upright: lips and eyelids are cut from it.
    this.upright = makeCanvas(F.w, F.h);
    const u = this.upright.getContext("2d");
    u.translate(F.tilt.x, F.tilt.y);
    u.rotate(-TILT);
    u.translate(-F.tilt.x, -F.tilt.y);
    u.drawImage(this.img, 0, 0);

    this.waveLayer = makeCanvas(F.w, F.h);

    // One softly-edged eyelid per eye.
    this.lids = F.eyes.map((e) => {
      const k = 4; // drawn at 4x for smooth edges
      const c = makeCanvas(e.w * k, e.band * k);
      const g = c.getContext("2d");
      g.drawImage(this.upright, e.x - e.w / 2, e.skinTop, e.w, e.band, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      for (let y = 0; y < c.height; y++) {
        const ay = smooth(0, 4 * k, y) * smooth(c.height, c.height - 2 * k, y);
        for (let x = 0; x < c.width; x++) {
          const ax = smooth(0, 11 * k, x) * smooth(c.width, c.width - 11 * k, x);
          d.data[(y * c.width + x) * 4 + 3] = Math.round(255 * ax * ay);
        }
      }
      g.putImageData(d, 0, 0);
      return c;
    });
  }

  resize() {
    const r = this.container.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cw = Math.max(1, r.width);
    this.ch = Math.max(1, r.height);
    this.canvas.width = Math.round(this.cw * dpr);
    this.canvas.height = Math.round(this.ch * dpr);
    this.dpr = dpr;

    // Fill the frame like a video call, but keep her whole face in view.
    const cover = Math.max(this.cw / F.w, this.ch / F.h);
    const contain = Math.min(this.cw / F.w, this.ch / F.h);
    this.s = Math.max(contain, Math.min(cover, this.ch / F.minView));
    const iw = F.w * this.s;
    const ih = F.h * this.s;
    let ox = this.cw / 2 - F.focus.x * this.s;
    let oy = this.ch * 0.46 - F.focus.y * this.s;
    ox = iw >= this.cw ? Math.min(0, Math.max(this.cw - iw, ox)) : (this.cw - iw) / 2;
    oy = ih >= this.ch ? Math.min(0, Math.max(this.ch - ih, oy)) : Math.min(0, oy);
    this.ox = ox;
    this.oy = oy;

    // On wide screens, melt the sides of the painting into the backdrop.
    this.sides = null;
    if (iw < this.cw - 1) {
      const c = (this.sides = makeCanvas(Math.round(this.cw), Math.round(this.ch)));
      const g = c.getContext("2d");
      const fade = Math.min(110, iw * 0.18);
      const grad = g.createLinearGradient(0, 0, this.cw, 0);
      const at = (x) => Math.min(1, Math.max(0, x / this.cw));
      grad.addColorStop(0, "#000");
      grad.addColorStop(at(ox + 6), "#000");
      grad.addColorStop(at(ox + fade), "transparent");
      grad.addColorStop(at(ox + iw - fade), "transparent");
      grad.addColorStop(at(ox + iw - 6), "#000");
      grad.addColorStop(1, "#000");
      g.fillStyle = grad;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = "source-in";
      g.drawImage(this.backdrop, 0, 0, c.width, c.height);
    }
  }

  newEmber(anywhere = false) {
    return {
      x: Math.random(),
      y: anywhere ? Math.random() : 1.05,
      r: 0.6 + Math.random() * 1.8,
      v: 0.012 + Math.random() * 0.032,
      drift: Math.random() * 6.28,
      hue: Math.random() < 0.5 ? "255,205,110" : Math.random() < 0.5 ? "190,120,255" : "255,120,200",
    };
  }

  // ---------- animation ----------
  frame(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    this.t += dt;
    const t = this.t;
    const target = MOTION[this.state];
    for (const k of Object.keys(this.m)) this.m[k] = lerp(this.m[k], target[k], dt * 2.5);

    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(this.backdrop, 0, 0, this.cw, this.ch);

    // gentle breathing and head movement (more while she talks)
    const talking = this.state === "speaking";
    const sway = Math.sin(t * 0.5) * 0.35 + (talking ? Math.sin(t * 1.8) * 0.3 : 0);
    const nod = Math.sin(t * 1.2) * 0.8 + (talking ? Math.sin(t * 2.9) * 1.0 : 0);
    const breathe = 1.012 + Math.sin(t * 1.15) * 0.004 + (this.state === "listening" ? 0.01 : 0);

    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.s, this.s);
    ctx.translate(F.focus.x, F.pivotY + nod);
    ctx.rotate((sway * Math.PI) / 180);
    ctx.scale(breathe, breathe);
    ctx.translate(-F.focus.x, -F.pivotY);

    ctx.drawImage(this.img, 0, 0);
    this.drawHair(ctx, t);

    // lips and eyelids, in the tilted space of her face
    ctx.save();
    ctx.translate(F.tilt.x, F.tilt.y);
    ctx.rotate(TILT);
    ctx.translate(-F.tilt.x, -F.tilt.y);
    this.drawMouth(ctx, t, dt);
    this.drawBlink(ctx, ts);
    this.drawEyeGlow(ctx, t);
    ctx.restore();

    this.drawMoons(ctx, t);
    ctx.restore();

    if (this.sides) ctx.drawImage(this.sides, 0, 0, this.cw, this.ch);
    this.drawEmbers(ctx, dt);

    requestAnimationFrame((n) => this.frame(n));
  }

  drawHair(ctx, t) {
    const g = this.waveLayer.getContext("2d");
    const A = this.m.wave;
    const sp = this.m.speed;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, F.w, F.h);
    const strip = 6;
    for (let y = 140; y < 930; y += strip) {
      const dx = A * Math.sin(y * 0.02 + t * sp) + A * 0.6 * Math.sin(y * 0.047 - t * sp * 1.4 + 1.3);
      g.drawImage(this.img, 0, y, F.w, strip, dx, y + Math.sin(t * sp * 0.8 + y * 0.01) * A * 0.4, F.w, strip + 0.6);
    }
    g.globalCompositeOperation = "destination-in";
    g.drawImage(this.hairMask, 0, 0);
    ctx.drawImage(this.waveLayer, 0, 0);
  }

  drawMouth(ctx, t, dt) {
    this.energy = Math.max(0, this.energy - dt * 3.2);
    let target = 0;
    let rate = 16;
    if (performance.now() - this.levelAt < 200) {
      target = Math.min(1, this.level * 1.15); // follow the loudness of her actual voice
      rate = 24;
    } else if (this.state === "speaking") {
      const wobble = 0.3 + 0.35 * Math.abs(Math.sin(t * 12.5)) * Math.abs(Math.sin(t * 4.3 + 1));
      target = Math.min(1, wobble * 0.75 + this.energy * 0.55);
    }
    this.mouth = lerp(this.mouth, target, Math.min(1, dt * rate));
    if (this.mouth < 0.02) return;

    const mo = F.mouth;
    const open = this.mouth * mo.open;
    const x0 = mo.x - mo.halfW;
    const x1 = mo.x + mo.halfW;
    const offAt = (x) => {
      const a = Math.abs((x - mo.x) / mo.halfW);
      return a >= 1 ? 0 : open * Math.pow(Math.cos((a * Math.PI) / 2), 1.4);
    };

    // dark inside of the mouth: a lens shape that tapers to the corners
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) ctx.lineTo(x, mo.lip - offAt(x) * 0.3 - 0.5);
    for (let x = x1; x >= x0; x--) ctx.lineTo(x, mo.lip + offAt(x) + 0.5);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, mo.lip - open * 0.3, 0, mo.lip + open);
    grad.addColorStop(0, "#160304");
    grad.addColorStop(1, "#4a0f12");
    ctx.fillStyle = grad;
    ctx.fill();

    // a soft row of upper teeth once the mouth is open enough
    if (open > 3) {
      const span = mo.halfW * 0.5;
      const tx = mo.x + 4; // under the teeth already painted between her lips
      ctx.beginPath();
      for (let x = tx - span; x <= tx + span; x++) ctx.lineTo(x, mo.lip - offAt(x) * 0.3 - 0.5);
      for (let x = tx + span; x >= tx - span; x--) ctx.lineTo(x, mo.lip + offAt(x) * 0.04);
      ctx.closePath();
      const a = Math.min(0.5, (open - 3) / 9).toFixed(2);
      const tg = ctx.createLinearGradient(tx - span, 0, tx + span, 0);
      tg.addColorStop(0, "rgba(226,196,172,0)");
      tg.addColorStop(0.25, `rgba(232,206,184,${a})`);
      tg.addColorStop(0.75, `rgba(232,206,184,${a})`);
      tg.addColorStop(1, "rgba(226,196,172,0)");
      ctx.fillStyle = tg;
      ctx.fill();
    }

    // warp the lips column by column: the lower lip and chin stretch down, the upper lip
    // lifts slightly; the chin's bottom edge and the corners stay put
    const jawH = mo.bottom - mo.lip;
    const upperH = mo.lip - mo.top;
    for (let x = x0; x < x1; x++) {
      const off = offAt(x + 0.5);
      if (off < 0.05) continue;
      ctx.drawImage(this.upright, x, mo.lip, 1, jawH, x, mo.lip + off, 1.4, jawH - off);
      ctx.drawImage(this.upright, x, mo.top, 1, upperH, x, mo.top, 1.4, upperH - off * 0.3);
    }
  }

  drawBlink(ctx, ts) {
    if (ts > this.nextBlink) {
      this.blinkStart = ts;
      this.nextBlink = ts + 3000 + Math.random() * 4600; // slow, unhurried blinks
      if (Math.random() < 0.1) this.nextBlink = ts + 320;
    }
    const p = (ts - this.blinkStart) / 210;
    const k = p > 0 && p < 1 ? Math.sin(p * Math.PI) : 0;
    this.blinkK = k;
    if (k < 0.03) return;
    F.eyes.forEach((e, i) => {
      ctx.drawImage(this.lids[i], e.x - e.w / 2, e.skinTop, e.w, e.band + e.drop * k);
      if (k > 0.35) {
        // upper lashes along the closing lid
        const y = e.skinTop + e.band + e.drop * k - 5;
        const hw = e.w * 0.36;
        ctx.strokeStyle = `rgba(22,8,6,${Math.min(0.85, (k - 0.35) * 1.6).toFixed(2)})`;
        ctx.lineCap = "round";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(e.x - hw, y - 5);
        ctx.quadraticCurveTo(e.x, y + 4, e.x + hw, y - 3);
        ctx.stroke();
      }
    });
  }

  drawEyeGlow(ctx, t) {
    const g = this.m.glow * (0.85 + 0.15 * Math.sin(t * 2.2)) * (1 - this.blinkK * 0.95);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const e of F.eyes) {
      const R = 30;
      const r = ctx.createRadialGradient(e.x, e.y, 1, e.x, e.y, R);
      r.addColorStop(0, `rgba(205,140,255,${g.toFixed(3)})`);
      r.addColorStop(0.5, `rgba(150,70,255,${(g * 0.4).toFixed(3)})`);
      r.addColorStop(1, "rgba(150,70,255,0)");
      ctx.fillStyle = r;
      ctx.fillRect(e.x - R, e.y - R, R * 2, R * 2);
    }
    ctx.restore();
  }

  drawMoons(ctx, t) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    F.moons.forEach((m, i) => {
      const a = this.m.moon * m.k * (0.8 + 0.2 * Math.sin(t * 2.4 + i));
      const r = ctx.createRadialGradient(m.x, m.y, 2, m.x, m.y, m.r);
      r.addColorStop(0, `rgba(255,214,120,${a.toFixed(3)})`);
      r.addColorStop(0.45, `rgba(255,160,60,${(a * 0.4).toFixed(3)})`);
      r.addColorStop(1, "rgba(255,160,60,0)");
      ctx.fillStyle = r;
      ctx.fillRect(m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
    });
    ctx.restore();
  }

  drawEmbers(ctx, dt) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const speedUp = this.state === "thinking" ? 2.2 : 1;
    this.embers.forEach((e, i) => {
      e.y -= e.v * dt * speedUp;
      e.drift += dt;
      if (e.y < -0.05) this.embers[i] = this.newEmber();
      const x = (e.x + Math.sin(e.drift) * 0.01) * this.cw;
      ctx.fillStyle = `rgba(${e.hue},${(0.35 + 0.35 * Math.sin(e.drift * 3)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, e.y * this.ch, e.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}
