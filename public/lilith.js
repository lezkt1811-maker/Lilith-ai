// Live portrait: brings the painted Lilith to life on a <canvas>.
// Her lips follow the sounds she makes, she blinks and nods, her green cat eyes blaze red when she is angry, fangs and a snake tongue show as she talks, her long hair
// drifts, candles flicker in her chamber, fire rages behind her when she is lit, and her crescent crown lights up while she thinks.
//   new Lilith(container) · setState("idle"|"listening"|"thinking"|"speaking") · setLevel(level, shape)

import { FaceMesh } from "./mesh.js";
import { Fire } from "./fire.js";

const CHAMBER_URL = "chamber.jpg?v=aa5cb68e"; // the room behind her

// Everything specific to the portrait lives here. To use another picture, replace lilith.webp
// and update these positions (in the image's own pixels). LOOKS, below, holds what differs for each of her two faces.
const F = {
  w: 1104,
  h: 1500,
  focus: { x: 534, y: 480 }, // kept in the middle of the screen, left to right
  face: { top: 0, bottom: 648 }, // horn tips to just under the chin, jaw open: always in view
  view: { top: 125, bottom: 1100 }, // from just above her crescent crown to under her bust
  horns: 700, // never closer than this much of its width, so all four horns fit
  chamber: { x: 298, candles: [[34, 610], [86, 555], [140, 525], [192, 570]], moon: [918, 428] }, // x: how much further left the room starts
  pivotY: 1200, // her head sways around this point (the chest)
  crown: { x: 531, y: 215, r: 62 }, // the crescent moon
  // its outline, tip to tip: the outer edge from left to right, then the inner edge back
  moon: {
    box: { x: 436, y: 102, w: 200, h: 190 },
    outer: [[479.5, 113], [465, 125.5], [455, 142.5], [450.25, 165], [451, 180], [452, 195], [451, 210], [454, 230], [465, 250], [482.5, 266.25], [505, 277], [530, 282], [555, 280.75], [580, 272.5], [600, 257.5], [615, 235], [622, 210], [623.75, 185], [621.25, 162.5], [611.25, 143.75], [597.5, 127.5], [577.5, 113]],
    inner: [[592.5, 130], [603.75, 147.5], [610, 167.5], [609.5, 187.5], [602.5, 207.5], [590, 223.75], [572.5, 237.5], [555, 245], [532.5, 247.5], [512.5, 243.75], [492.5, 233.75], [476.25, 220], [463.75, 202.5], [457, 182.5], [455, 165], [457.5, 145], [466.25, 128.75]],
    glints: [[455.5, 158], [614, 160], [598, 128], [540, 270], [488, 252], [596, 226], [470, 122]], // where the metal catches the light
  },
  fire: { x: 108, y: 780, r: 150 },
  // Where her hair drifts: below the horns, around (never over) her face, neck and chest.
  hairWave: { from: 440, full: 540, fade: 1050, to: 1400, face: { x: 538, y: 470, rx: 128, ry: 170 }, body: { x: 538, half: 118, from: 520, to: 610 } },

  // Everything about her eyes and mouth below is measured on a face 1/0.77 the size of the painted one,
  // around this point; see faceScale(). (To use another painting, change `by` and measure again.)
  zoom: { x: 537, y: 559, by: 0.77 },
  // each eye: its two corners, and how high/low the middle of the upper and lower lid pulls
  eyes: [
    { a: [422.7, 401.9], b: [500.6, 409.6], up: 366.8, down: 422.6 },
    { a: [569.5, 409.6], b: [644.8, 400.6], up: 364.2, down: 421.3 },
  ],
  brow: { x: 548.7, y: 305.8, w: 132.5, h: 77.9 }, // the eyebrow she raises
  irises: [
    { x: 458.4, y: 399.9 },
    { x: 614.3, y: 398.6 },
  ],
  iris: { w: 45, h: 29 },
  lid: ["#1c0a05", "#3b190c", "#5e2d17"], // her closed eyelids, from the lashes' root to the edge
  // lip: the line between her lips; chin: her jawline; top/bottom: the area that moves;
  // reach: how far to each side; halfW: half the width of her lips; open: how far they part;
  // lean: for a tilted head, how far the jaw drops to the left for every pixel down
  mouth: { x: 537, lip: 559, top: 517.4, chin: 636.9, bottom: 742.1, halfW: 57, reach: 114.3, open: 54, lean: 0 },
  // The line between her lips isn't straight: [x, y] along it.
  lipLine: [[411, 555.1], [478.6, 555.1], [495.4, 559], [514.9, 560.3], [538.3, 560.3], [561.7, 560.3], [579.9, 558.4], [595.4, 555.8], [663, 555.8]],
};
// Her two faces. Both paintings are the same size with everything in nearly the same place; `at` is what isn't.
const LOOKS = {
  classic: { img: "lilith.webp", fire: "fire-mask.jpg", says: "a woman with long dark hair", at: {} },
  noir: {
    img: "lilith-noir.webp",
    fire: "fire-mask-noir.jpg",
    says: "a Black woman with long dark curls and amethyst moon earrings",
    at: {
      lid: ["#070304", "#120808", "#26110c"],
      crown: { x: 531, y: 222, r: 62 },
      moon: {
        box: { x: 431, y: 104, w: 200, h: 190 },
        outer: [[466.6, 134.5], [453.8, 143.9], [442.6, 161.0], [435.8, 184.2], [435.8, 209.9], [441.8, 231.3], [457.2, 252.7], [478.6, 270.7], [504.3, 281.0], [532.6, 284.4], [560.0, 280.1], [585.8, 267.3], [602.9, 250.2], [614.0, 227.0], [618.3, 201.3], [614.0, 175.6], [602.9, 155.9], [589.2, 143.9], [576.3, 134.5]],
        inner: [[578.0, 138.7], [590.9, 152.5], [601.2, 167.0], [605.5, 188.4], [602.9, 209.9], [592.6, 231.3], [572.9, 246.7], [551.5, 253.6], [527.5, 256.2], [504.3, 251.9], [478.6, 241.6], [457.2, 224.4], [445.2, 205.6], [440.9, 184.2], [444.4, 164.5], [453.8, 150.7], [465.8, 138.7]],
        glints: [[437, 196], [617, 194], [606, 158], [532, 272], [474, 256], [596, 248], [448, 162]],
      },
      eyes: [
        { a: [420, 403.5], b: [502.3, 411.7], up: 366.5, down: 421 },
        { a: [570.2, 410.6], b: [655, 401.4], up: 364, down: 418.5 },
      ],
      irises: [{ x: 458.9, y: 401.2 }, { x: 614.8, y: 399 }],
      mouth: { x: 539, lip: 562.5, top: 517.4, chin: 645, bottom: 742.1, halfW: 59, reach: 114.3, open: 54, lean: 0 },
      lipLine: [[409, 559.7], [480.1, 559.7], [494.9, 562.5], [509.6, 563.5], [524.4, 563.5], [539.1, 563.3], [553.9, 563.5], [568.6, 563.5], [583.4, 562.5], [598.1, 559.7], [667, 559.7]],
    },
  },
};
const PLAIN = Object.fromEntries(Object.keys(LOOKS.noir.at).map((k) => [k, F[k]]));
const URLS = { "lilith.webp": "lilith.webp?v=87976754", "lilith-noir.webp": "lilith-noir.webp?v=889f9631", "fire-mask.jpg": "fire-mask.jpg?v=2b10fe8a", "fire-mask-noir.jpg": "fire-mask-noir.jpg?v=fd563216" }; // stamp.py adds each one's version
const MOON = 1.5; // the crescent is prepared a little larger than it's painted, so it stays crisp
const makeBeam = (l, w, h) => (l.moonBeam ||= makeCanvas(w, h));
/** Where a point measured on the small face is in the painting. */
const inPainting = ([x, y]) => [F.zoom.x + (x - F.zoom.x) * F.zoom.by, F.zoom.y + (y - F.zoom.y) * F.zoom.by];
/** Lets a drawing made for the small face land on the enlarged one. */
function faceScale(ctx, draw) {
  const { x, y, by } = F.zoom;
  ctx.save();
  ctx.translate(x - x * by, y - y * by);
  ctx.scale(by, by);
  draw();
  ctx.restore();
}
/** How far her real lip line is above or below the level one, at x. */
const lipBend = (x) => {
  const p = F.lipLine;
  let i = 1;
  while (i < p.length - 1 && x > p[i][0]) i++;
  const [x0, y0] = p[i - 1];
  const [x1, y1] = p[i];
  const k = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
  return y0 + (y1 - y0) * k - F.mouth.lip;
};
/** The level mouth, bent to fit her lips. Fades out toward the nose and the neck. */
const bend = ([x, y]) => {
  const v = y - F.mouth.lip;
  return [x, y + lipBend(x) * (v < 0 ? smooth(F.mouth.top - F.mouth.lip, -16, v) : 1 - smooth(50, F.mouth.bottom - F.mouth.lip, v))];
};

const MOTION = {
  idle: { wave: 2.4, speed: 0.9, glow: 0.62, crown: 0.16 },
  listening: { wave: 1.8, speed: 0.8, glow: 0.72, crown: 0.2 },
  thinking: { wave: 4.6, speed: 1.7, glow: 1, crown: 0.75 },
  speaking: { wave: 3, speed: 1.2, glow: 0.8, crown: 0.34 },
};

const LOOK = 6; // how far her eyes slide in a side-eye
const FLICK_MS = 950; // how long her snake tongue stays out
const HAIR = 2 / 3;
// Frames a second. Phones refresh up to 120 times a second, and drawing that often takes power away
// from making her voice. While she thinks, her voice is being made: draw least.
const FPS = { idle: 30, listening: 30, thinking: 20, speaking: 40 };
const REST = { jaw: 0, wide: 0, round: 0, press: 0, bite: 0, teeth: 0, tongueUp: 0, nod: 0, pause: 0 };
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

export class Lilith {
  constructor(container, look = "classic") {
    this.container = container;
    this.state = "idle";
    this.m = { ...MOTION.idle };
    this.mad = 0; // 0 calm (green eyes) .. 1 angry (red eyes)
    this.fire = 0; // 0 none .. 1 the Wrath of Lilith, all around her
    this.fireOn = false;
    this.calm = false; // calm effects: a still glow instead of moving flames
    this.sparks = [];
    this.madFor = 0; // seconds of anger left once she stops talking
    this.mouth = 0;
    // the shape of her mouth right now (see lips.js for what each one means)
    this.wide = this.round = this.press = this.bite = this.teeth = this.tongueUp = 0;
    this.nodNow = 0;
    this.shape = REST;
    this.energy = 0;
    this.level = 0;
    this.levelAt = -Infinity; // no live audio yet
    this.t = 0;
    this.last = performance.now();
    this.nextBlink = this.last + 1800;
    this.blinkStart = 0;
    this.flickAt = 0; // when her snake tongue last came out
    this.untilFlick = 3; // seconds of talking until the next time
    this.busy = false; // her voice is being made right now
    this.smug = false; // she's saying something nobody asked for
    this.gaze = this.brow = this.smirk = 0; // side-eye (-1..1), a raised eyebrow, half a smile
    this.pose = { gaze: 0, brow: 0, smirk: 0 };
    this.poseEnds = 0;
    this.nextPose = this.last + 5000;
    this.gentle = false; // someone is hurting: the tongue stays in

    this.canvas = document.createElement("canvas");
    this.canvas.className = "lilith-canvas";
    this.canvas.setAttribute("role", "img");
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.embers = Array.from({ length: 26 }, () => this.newEmber(true));

    this.kept = {}; // each face, once it has been prepared
    this.chamber = new Image();
    const room = new Promise((done) => (this.chamber.onload = this.chamber.onerror = done));
    this.chamber.src = CHAMBER_URL;
    Promise.all([this.setLook(LOOKS[look] ? look : "classic").then((ok) => ok || this.setLook("classic")), room]).then(() => {
      this.resize();
      requestAnimationFrame((ts) => this.frame(ts));
    });

    new ResizeObserver(() => this.resize()).observe(container);
  }

  // ---------- public API ----------
  /** Shows her other face: "classic" or "noir". Resolves once it's on screen; false if the picture couldn't load. */
  async setLook(name) {
    this.wanted = name;
    const kept = (this.kept[name] ||= { img: new Image() });
    if (!kept.img.src) kept.img.src = URLS[LOOKS[name].img];
    try {
      await kept.img.decode();
    } catch {
      if (!kept.img.naturalWidth) {
        delete this.kept[name];
        return false;
      }
    }
    if (this.wanted !== name) return false; // tapped again meanwhile
    if (this.look) Object.assign(this.kept[this.look], this.parts());
    Object.assign(F, PLAIN, LOOKS[name].at);
    this.look = name;
    this.canvas.setAttribute("aria-label", `Lilith: ${LOOKS[name].says}, four great curved horns, a crescent moon crown, glowing green cat eyes, fangs, gold and ruby jewelry, tattoos and a crimson robe, in a candlelit stone chamber with a moonlit window`);
    this.mesh = this.browMesh = this.flames = undefined;
    Object.assign(this, kept);
    if (!kept.small) this.prepare();
    return true;
  }
  /** Everything made from the painting she's showing now. */
  parts() {
    const { img, mesh, browMesh, small, hairMask, waveLayer, moonGold, moonLight, flames } = this;
    return { img, mesh, browMesh, small, hairMask, waveLayer, moonGold, moonLight, flames };
  }
  /** The Wrath of Lilith: flames rise while she speaks of what was done to women, and fade after. */
  setFire(on) {
    this.fireOn = on || this.ignited;
  }
  /** Someone pressed the fire button: flames and red eyes until they press it again. */
  ignite(on) {
    this.ignited = on;
    if (on) this.fire = Math.max(this.fire, 0.45); // catches at once
    this.fireOn = on;
    this.madFor = on ? 6 : 0;
  }
  setCalm(on) {
    this.calm = on;
  }

  /** Angry or not: her eyes go from green to burning red, and cool off a few seconds after she stops talking. */
  setMad(on) {
    this.madFor = on || this.ignited ? 6 : 0;
  }

  setState(state) {
    if (MOTION[state]) this.state = state;
  }
  /** How open her mouth should be right now (0..1) and its shape, from the sound of her voice. */
  setLevel(level, shape = REST) {
    this.shape = shape;
    this.level = Number.isFinite(level) ? level : 0;
    this.levelAt = performance.now();
  }
  pulseMouth(strength = 1) {
    this.energy = Math.min(1.2, this.energy + 0.7 * strength);
  }

  // ---------- one-time preparation ----------
  prepare() {
    const { w, h } = F;
    try {
      const m = F.mouth;
      this.mesh = new FaceMesh(this.img, { x: m.x - m.reach, y: m.top, w: m.reach * 2, h: m.bottom - m.top }, m.lip, (p) => inPainting(bend(p)));
      this.browMesh = new FaceMesh(this.img, F.brow, F.brow.y + F.brow.h - 41, inPainting);
    } catch (err) {
      console.info("Mouth drawn without WebGL:", err.message);
    }

    // The drifting hair is drawn at two thirds size: it looks the same and is much lighter on phones.
    const hw = Math.round(w * HAIR);
    const hh = Math.round(h * HAIR);
    this.small = makeCanvas(hw, hh);
    this.small.getContext("2d").drawImage(this.img, 0, 0, hw, hh);
    // Mask of where her hair is: everything except the horns, face, neck and chest.
    this.hairMask = makeCanvas(hw, hh);
    const hm = this.hairMask.getContext("2d");
    const data = hm.createImageData(hw, hh);
    const { face } = F.hairWave;
    for (let row = 0; row < hh; row++) {
      const y = row / HAIR;
      const below = smooth(F.hairWave.from, F.hairWave.full, y) * (1 - smooth(F.hairWave.fade, F.hairWave.to, y));
      for (let col = 0; col < hw; col++) {
        const x = col / HAIR;
        const dx = (x - face.x) / face.rx;
        const dy = (y - face.y) / face.ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        let a = smooth(1.0, 1.28, d); // 0 inside the face, 1 well outside it
        const { body } = F.hairWave; // her neck, arm and dress keep still
        a *= Math.max(1 - smooth(body.from, body.to, y), smooth(body.half, body.half + 60, Math.abs(x - body.x)));
        const i = (row * hw + col) * 4;
        data.data[i] = data.data[i + 1] = data.data[i + 2] = 255;
        data.data[i + 3] = Math.round(255 * a * below);
      }
    }
    hm.putImageData(data, 0, 0);
    this.waveLayer = makeCanvas(hw, hh);
    this.castMoon();
  }

  /** Her crescent crown again, in bright gold: the painted metal with all its engraving, only its colour is new. */
  castMoon() {
    const { box, outer, inner } = F.moon;
    const w = box.w * MOON;
    const h = box.h * MOON;
    this.moonGold = makeCanvas(w, h);
    this.moonLight = makeCanvas(w, h);
    const g = this.moonGold.getContext("2d");
    g.drawImage(this.img, box.x, box.y, box.w, box.h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h);
    for (let i = 0; i < d.data.length; i += 4) {
      const light = Math.min(1, (d.data[i] * 0.5 + d.data[i + 1] * 0.4 + d.data[i + 2] * 0.1) / 150);
      const k = light ** 0.8;
      d.data[i] = 70 + 185 * Math.min(1, k * 1.15);
      d.data[i + 1] = 28 + 190 * k;
      d.data[i + 2] = 4 + 105 * k * k * k;
    }
    g.putImageData(d, 0, 0);
    // cut out the crescent, with a slightly soft edge
    const cut = makeCanvas(w, h);
    const c = cut.getContext("2d");
    c.scale(MOON, MOON);
    c.translate(-box.x, -box.y);
    c.filter = "blur(0.8px)";
    c.beginPath();
    const all = [...outer, ...inner];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    c.moveTo(...mid(all.at(-1), all[0]));
    all.forEach((p, i) => c.quadraticCurveTo(...p, ...mid(p, all[(i + 1) % all.length])));
    c.fill();
    g.globalCompositeOperation = "destination-in";
    g.drawImage(cut, 0, 0);
  }

  /** The gold crescent glimmers: a warm glow, a gleam that travels around it, and small glints. */
  drawMoon(ctx, t) {
    if (!this.moonGold) return;
    const { box, glints } = F.moon;
    const { x, y } = F.crown;
    const still = this.calm;
    const breath = still ? 0.6 : 0.6 + 0.25 * Math.sin(t * 1.7) + 0.15 * Math.sin(t * 2.9 + 1);
    ctx.save();
    // the glow around it
    ctx.globalCompositeOperation = "screen";
    const halo = ctx.createRadialGradient(x, y - 16, 48, x, y - 16, 165);
    halo.addColorStop(0, `rgba(255,190,70,${(0.1 + 0.08 * breath).toFixed(3)})`);
    halo.addColorStop(0.3, `rgba(255,170,50,${(0.16 + 0.14 * breath).toFixed(3)})`);
    halo.addColorStop(1, "rgba(255,150,30,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(x - 170, y - 186, 340, 340);
    // the metal
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.72 + 0.2 * breath;
    ctx.drawImage(this.moonGold, box.x, box.y, box.w, box.h);
    ctx.globalAlpha = 1;
    if (!still) {
      // two gleams slide around the crescent, one chasing the other
      const g = this.moonLight.getContext("2d");
      const [w, h] = [this.moonLight.width, this.moonLight.height];
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, w, h);
      g.drawImage(this.moonGold, 0, 0);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = "#fff3c4";
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "destination-in";
      const at = (a, R) => [(x - box.x + Math.cos(a) * R) * MOON, (y - 20 - box.y + Math.sin(a) * R) * MOON];
      const beam = makeBeam(this, w, h);
      const b = beam.getContext("2d");
      b.clearRect(0, 0, w, h);
      for (const [speed, start, size, power] of [[0.9, 0, 46, 1], [-0.55, 2, 34, 0.75]]) {
        const [bx, by] = at(t * speed + start, 78);
        const spot = b.createRadialGradient(bx, by, 0, bx, by, size * MOON);
        spot.addColorStop(0, `rgba(255,255,255,${power})`);
        spot.addColorStop(0.35, `rgba(255,255,255,${power * 0.55})`);
        spot.addColorStop(1, "rgba(255,255,255,0)");
        b.fillStyle = spot;
        b.fillRect(0, 0, w, h);
      }
      g.drawImage(beam, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(this.moonLight, box.x, box.y, box.w, box.h);
      // glints: each one flashes in its own time
      glints.forEach(([gx, gy], i) => {
        const beat = Math.sin(t * (0.9 + (i % 3) * 0.23) + i * 2.1);
        const a = Math.max(0, (beat - 0.72) / 0.28) ** 1.5;
        if (a < 0.02) return;
        const R = 7 + 13 * a;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(t * 0.25 + i);
        const shine = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
        shine.addColorStop(0, `rgba(255,250,225,${(0.95 * a).toFixed(3)})`);
        shine.addColorStop(0.25, `rgba(255,215,110,${(0.5 * a).toFixed(3)})`);
        shine.addColorStop(1, "rgba(255,190,60,0)");
        ctx.fillStyle = shine;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const len = k % 2 ? R * 0.16 : R;
          ctx.lineTo(Math.cos((k * Math.PI) / 4) * len, Math.sin((k * Math.PI) / 4) * len);
        }
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.3, 0, 7);
        ctx.fill();
        ctx.restore();
      });
    }
    ctx.restore();
  }

  /** A cat's iris with a slit pupil, painted large and drawn small so it stays crisp. */
  catIris(inner, mid, rim) {
    const k = 5;
    const [w, h] = [34, 22];
    const c = makeCanvas(w * k, h * k);
    const g = c.getContext("2d");
    g.scale(k, k);
    g.translate(w / 2, h / 2);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 15);
    r.addColorStop(0, inner);
    r.addColorStop(0.45, mid);
    r.addColorStop(0.85, rim);
    r.addColorStop(1, "#050604");
    g.fillStyle = r;
    g.fillRect(-w / 2, -h / 2, w, h);
    for (let i = 0; i < 46; i++) { // fine fibres
      const a = (i / 46) * Math.PI * 2 + Math.sin(i * 7) * 0.05;
      g.strokeStyle = i % 2 ? "rgba(255,255,190,0.16)" : "rgba(0,10,0,0.2)";
      g.lineWidth = 0.45;
      g.beginPath();
      g.moveTo(Math.cos(a) * 3.4, Math.sin(a) * 3.4);
      g.lineTo(Math.cos(a) * (10 + (i % 5)), Math.sin(a) * (10 + (i % 5)));
      g.stroke();
    }
    const lid = g.createLinearGradient(0, -9, 0, 1); // shade under the upper lid
    lid.addColorStop(0, "rgba(8,2,4,0.85)");
    lid.addColorStop(1, "rgba(8,2,4,0)");
    g.fillStyle = lid;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = "#040203"; // the slit
    g.beginPath();
    g.moveTo(0, -9);
    g.quadraticCurveTo(4.6, 0, 0, 8.6);
    g.quadraticCurveTo(-4.6, 0, 0, -9);
    g.fill();
    g.fillStyle = "rgba(255,250,235,0.85)";
    g.beginPath();
    g.arc(3.6, -3.4, 1.1, 0, Math.PI * 2);
    g.fill();
    // soft almond edge, so it sits inside the painted eye
    g.globalCompositeOperation = "destination-in";
    g.scale(1, 0.58);
    const m = g.createRadialGradient(0, 0, 0, 0, 0, 15.5);
    m.addColorStop(0.8, "#000");
    m.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = m;
    g.fillRect(-w, -h, w * 2, h * 2);
    return c;
  }

  drawIrises(ctx) {
    this.calmEye ||= this.catIris("#e6ff7a", "#63d13c", "#0d4a18");
    this.redEye ||= this.catIris("#ffd9a0", "#ff1c10", "#8a0204");
    for (const e of F.irises) {
      ctx.drawImage(this.calmEye, e.x - F.iris.w / 2 + this.gaze * LOOK, e.y - F.iris.h / 2, F.iris.w, F.iris.h);
      if (this.mad < 0.01) continue;
      ctx.globalAlpha = Math.min(1, this.mad);
      ctx.drawImage(this.redEye, e.x - F.iris.w / 2 + this.gaze * LOOK, e.y - F.iris.h / 2, F.iris.w, F.iris.h);
      ctx.globalAlpha = 1;
    }
  }

  resize() {
    const r = this.container.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cw = Math.max(1, r.width);
    this.ch = Math.max(1, r.height);
    this.canvas.width = Math.round(this.cw * dpr);
    this.canvas.height = Math.round(this.ch * dpr);
    this.dpr = dpr;

    // Show her from her crown to just under her bust. In a short frame (typing, with the keyboard up)
    // keep her face a good size and let the bottom go; in a tall one, show more of her horns.
    const { view, face } = F;
    const fits = this.ch / (face.bottom - view.top);
    this.s = Math.min(Math.max(this.ch / (view.bottom - view.top), (this.cw * 0.8) / F.w), this.cw / F.horns, fits);
    const s = this.s;
    const iw = F.w * s;
    const ox = this.cw / 2 - F.focus.x * s;
    this.ox = iw >= this.cw ? Math.min(0, Math.max(this.cw - iw, ox)) : (this.cw - iw) / 2;
    const spare = Math.max(0, this.ch / s - (view.bottom - view.top));
    this.oy = -Math.max(7, view.top - spare) * s; // the top edge stays out of sight as she sways

    // Where the painting is narrower than the frame, its burning edges carry on to the sides (see mirrorSides).
    this.gap = iw < this.cw - 1 ? this.ox + 7 : 0;
  }

  /** Continues the finished picture past its left and right edges, like a folded mirror. */
  mirrorSides(ctx, strength) {
    const { gap, cw, ch, dpr } = this;
    const w = Math.min(gap, cw / 2 - gap);
    if (gap <= 0 || w <= 0) return;
    for (const [from, to] of [[gap, gap], [cw - gap - w, cw - gap]]) {
      ctx.save();
      ctx.globalAlpha = strength;
      ctx.translate(to, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(this.canvas, from * dpr, 0, w * dpr, ch * dpr, from === gap ? 0 : -w, 0, w, ch);
      ctx.restore();
    }
  }

  newEmber(anywhere = false) {
    return {
      x: Math.random(),
      y: anywhere ? Math.random() : 1.05,
      r: 0.6 + Math.random() * 1.8,
      v: 0.015 + Math.random() * 0.04,
      drift: Math.random() * 6.28,
      hue: Math.random() < 0.5 ? "255,150,40" : Math.random() < 0.5 ? "255,205,110" : "255,70,40",
    };
  }

  // ---------- animation ----------
  frame(ts) {
    // while her voice is being made, the phone's power goes to that
    if (ts - this.last < 1000 / Math.min(FPS[this.state], this.busy ? (this.state === "thinking" ? 10 : 24) : 60) - 3) return void requestAnimationFrame((n) => this.frame(n));
    const passed = Math.min(1, (ts - this.last) / 1000); // real time, even when a slow phone skips frames
    const dt = Math.min(0.05, passed);
    this.last = ts;
    this.t += dt;
    if (this.state === "listening" || this.state === "idle") this.madFor = Math.max(0, this.madFor - dt);
    this.fire = Math.max(0, Math.min(1, this.fire + (this.fireOn ? passed * 0.8 : -passed * 0.3)));
    this.mad = lerp(this.mad, this.madFor > 0 || this.fireOn ? 1 : 0, dt * 3.2);
    const t = this.t;
    const target = MOTION[this.state];
    for (const k of Object.keys(this.m)) this.m[k] = lerp(this.m[k], target[k], dt * 2.5);

    const ctx = this.ctx;
    const { dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.cw, this.ch);

    const blaze = this.fire * this.fire * (3 - 2 * this.fire);
    this.drawChamber(ctx, t, blaze);

    // gentle breathing and head movement (more while she talks)
    const talking = this.state === "speaking";
    this.talk = lerp(this.talk || 0, talking ? 1 : 0, dt * 3);
    const beat = this.nodNow; // rises on each stressed syllable
    const sway = Math.sin(t * 0.5) * 0.35 + this.talk * (Math.sin(t * 1.3) * 0.4 + Math.sin(t * 2.1 + 1) * 0.22 + beat * 0.25 * Math.sin(t * 0.9));
    const nod = Math.sin(t * 1.3) * 0.8 + this.talk * Math.sin(t * 1.9) * 0.9 + beat * 3.2;
    const drift = this.talk * Math.sin(t * 0.8 + 2) * 1.6;
    const breathe = 1 + Math.sin(t * 1.25) * 0.004 + (this.state === "listening" ? 0.01 : 0);

    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.s, this.s);
    const px = F.focus.x;
    const py = F.pivotY; // pivot around the chest
    ctx.translate(px + drift, py + nod);
    ctx.rotate((sway * Math.PI) / 180);
    ctx.scale(breathe, breathe);
    ctx.translate(-px, -py);

    // 1. the painting
    ctx.drawImage(this.img, 0, 0);

    // 2. her hair drifts: wavy copy of the hair, masked away from her face
    this.drawWaves(ctx, t);

    // 3. a glance, an eyebrow, and lips that part when she speaks
    this.idlePose(ts, dt);
    faceScale(ctx, () => {
      this.drawLook(ctx);
      this.drawMouth(ctx, t, dt);
    });

    // 4. blinking
    this.drawFire(ctx, t);
    faceScale(ctx, () => {
      this.drawIrises(ctx);
      this.drawBlink(ctx, ts);
    });

    // 5. glowing eyes, crown and fire
    this.drawGlow(ctx, t);
    this.drawMoon(ctx, t);

    ctx.restore();

    if (blaze > 0) this.mirrorSides(ctx, blaze); // the flames carry on to the sides

    // 6. embers, only while there's fire
    if (blaze > 0) {
      ctx.globalAlpha = blaze;
      this.drawEmbers(ctx, dt);
      ctx.globalAlpha = 1;
    }
    if (this.fire > 0.05 && !this.calm) this.drawSparks(ctx, dt);

    requestAnimationFrame((n) => this.frame(n));
  }

  /** Her room: stone, velvet, a moonlit window and candles that flicker. It dims when the fire takes over. */
  drawChamber(ctx, t, blaze) {
    const { s, cw, ch } = this;
    const room = this.chamber;
    ctx.fillStyle = "#140a08";
    ctx.fillRect(0, 0, cw, ch);
    if (!room.naturalWidth) return;
    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(s, s);
    // fill the frame even when it is wider than the room
    const wide = Math.max(1, cw / s / room.naturalWidth, (ch - this.oy) / s / room.naturalHeight);
    ctx.drawImage(room, F.focus.x - (F.focus.x + F.chamber.x) * wide, 0, room.naturalWidth * wide, room.naturalHeight * wide);
    ctx.globalCompositeOperation = "screen";
    F.chamber.candles.forEach(([x, y], i) => {
      const cx = F.focus.x + (x - F.focus.x) * wide;
      const a = (this.calm ? 0.2 : 0.2 + 0.05 * Math.sin(t * (5.3 + i) + i * 2) + 0.05 * Math.sin(t * (9.1 - i) + i)) * (1 - blaze);
      if (a <= 0) return;
      const r = ctx.createRadialGradient(cx, y * wide, 0, cx, y * wide, 95 * wide);
      r.addColorStop(0, `rgba(255,170,80,${a.toFixed(3)})`);
      r.addColorStop(0.3, `rgba(255,120,40,${(a * 0.45).toFixed(3)})`);
      r.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = r;
      ctx.fillRect(cx - 95 * wide, (y - 95) * wide, 190 * wide, 190 * wide);
    });
    ctx.restore();
    if (blaze > 0) {
      ctx.fillStyle = `rgba(16,2,0,${(0.55 * blaze).toFixed(3)})`;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  drawWaves(ctx, t) {
    const g = this.waveLayer.getContext("2d");
    const { w, h } = F;
    const A = this.m.wave;
    const sp = this.m.speed;
    g.globalCompositeOperation = "copy";
    const strip = 9;
    for (let y = F.hairWave.from - 8; y < F.hairWave.to; y += strip) {
      const dx =
        A * Math.sin(y * 0.024 + t * sp) +
        A * 0.6 * Math.sin(y * 0.057 - t * sp * 1.4 + 1.3);
      g.drawImage(this.small, 0, y * HAIR, w * HAIR, strip * HAIR, dx * HAIR, (y + Math.sin(t * sp * 0.8 + y * 0.01) * A * 0.4) * HAIR, w * HAIR, strip * HAIR + 0.5);
      g.globalCompositeOperation = "source-over";
    }
    g.globalCompositeOperation = "destination-in";
    g.drawImage(this.hairMask, 0, 0);
    g.globalCompositeOperation = "source-over";
    ctx.drawImage(this.waveLayer, 0, 0, w, h);
  }

  /** How far her snake tongue is out (0..1). It flicks as she talks, best of all in the breath between phrases. */
  snakeTongue(dt) {
    const now = performance.now();
    if (this.state === "speaking" && !this.gentle) {
      this.untilFlick -= dt;
      const breath = this.shape.pause > 0.5 || this.mouth < 0.06 || now - this.levelAt > 120;
      if (this.untilFlick < (breath ? 0 : -2.5)) {
        this.flickAt = now;
        this.untilFlick = 5 + Math.random() * 6;
      }
    }
    const p = this.flickAt ? (now - this.flickAt) / FLICK_MS : 1;
    return p >= 1 ? 0 : smooth(0, 0.16, p) * (1 - smooth(0.78, 1, p));
  }

  /** A thin forked tongue, slipping out over her lower lip and quivering. */
  drawSnakeTongue(ctx, out, open) {
    const mo = F.mouth;
    const p = (performance.now() - this.flickAt) / 1000;
    const quiver = Math.sin(p * 34);
    const L = out * (92 + 15 * quiver);
    const top = mo.lip + 3 + open * 0.35;
    const bend = 5 * Math.sin(p * 13) * out;
    const FORK = 0.56;
    const at = (u, side) => {
      const f = Math.max(0, (u - FORK) / (1 - FORK));
      const spread = side * (13 + 3 * quiver) * f ** 1.35 * out;
      return [mo.x + bend * u * u + spread - L * u * mo.lean * 0.6, top + L * u - 5 * f * f * out, u < FORK ? 6.4 - 3 * (u / FORK) : 2.9 * (1 - f) + 0.3];
    };
    const shape = new Path2D();
    for (const side of [-1, 1]) {
      const left = [];
      const right = [];
      for (let i = 0; i <= 22; i++) {
        const [x, y, w] = at(i / 22, side);
        left.push([x - w, y]);
        right.unshift([x + w, y]);
      }
      const half = new Path2D();
      for (const [x, y] of [...left, ...right]) half.lineTo(x, y);
      half.closePath();
      shape.addPath(half);
    }
    ctx.save();
    ctx.shadowColor = "rgba(20,0,4,0.75)"; // its shadow on her chin
    ctx.shadowBlur = 5 * this.s * this.dpr;
    ctx.shadowOffsetY = 3 * this.s * this.dpr;
    const g = ctx.createLinearGradient(0, top, 0, top + Math.max(1, L));
    g.addColorStop(0, "#1c0106");
    g.addColorStop(0.24, "#98122a");
    g.addColorStop(0.6, "#cf2743");
    g.addColorStop(1, "#5c0818");
    ctx.fillStyle = g;
    ctx.fill(shape);
    ctx.shadowColor = "transparent";
    ctx.lineCap = "round"; // wet shine down one side
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255,170,130,0.38)";
    ctx.beginPath();
    for (let u = 0.28; u <= 0.8; u += 0.06) {
      const [x, y, w] = at(u, -1);
      ctx.lineTo(x - w * 0.3, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Little signs that she has opinions: while it's quiet she glances aside, lifts a brow, or smirks. */
  idlePose(ts, dt) {
    const quiet = this.state === "idle" || this.state === "listening";
    if (this.gentle || this.calm) {
      this.pose = { gaze: 0, brow: 0, smirk: 0 };
    } else if (this.smug && this.state === "speaking") {
      this.pose = { gaze: 0, brow: 0.9, smirk: 0.55 };
      this.poseEnds = ts + 1400; // holds the look for a moment after the joke
    } else if (ts > this.poseEnds) {
      this.pose = { gaze: 0, brow: 0, smirk: 0 };
      if (quiet && ts > this.nextPose) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.pose = [
          { gaze: side, brow: 0, smirk: 0 },
          { gaze: 0, brow: 1, smirk: 0 },
          { gaze: 0, brow: 0.3, smirk: 1 },
          { gaze: side, brow: 0.8, smirk: 0.7 },
        ][Math.floor(Math.random() * 4)];
        this.poseEnds = ts + 1100 + Math.random() * 1300;
        this.nextPose = this.poseEnds + 5000 + Math.random() * 7000;
      }
    }
    this.gaze = lerp(this.gaze, this.pose.gaze, Math.min(1, dt * 14));
    this.brow = lerp(this.brow, this.pose.brow, Math.min(1, dt * 8));
    this.smirk = lerp(this.smirk, this.pose.smirk, Math.min(1, dt * 6));
  }

  /** Slides her eyes sideways and lifts one eyebrow. */
  drawLook(ctx) {
    const dx = this.gaze * LOOK;
    if (Math.abs(dx) > 0.3) {
      for (const { a, b, up, down } of F.eyes) {
        const mid = (a[0] + b[0]) / 2;
        ctx.save();
        ctx.beginPath(); // only inside the eye
        ctx.moveTo(a[0] + 8, a[1]);
        ctx.quadraticCurveTo(mid, up + 9, b[0] - 8, b[1]);
        ctx.quadraticCurveTo(mid, down - 3, a[0] + 8, a[1]);
        ctx.clip();
        const x = a[0] - 10;
        const w = b[0] - a[0] + 20;
        const y = up - 5;
        const h = down - up + 10;
        ctx.drawImage(this.img, ...inPainting([x, y]), w * F.zoom.by, h * F.zoom.by, x + dx, y, w, h);
        ctx.restore();
      }
    }
    if (this.brow > 0.02 && this.browMesh && !this.browMesh.lost) {
      const { box } = this.browMesh;
      const hump = (v, size) => Math.sin(Math.PI * Math.min(1, Math.max(0, v / size)));
      this.browMesh.draw(ctx, (x, y) => [x, y - 13 * this.brow * hump(x - box.x, box.w) * hump(y - box.y, box.h) ** 1.3], this.s * this.dpr * F.zoom.by);
    }
  }

  drawMouth(ctx, t, dt) {
    const out = this.snakeTongue(dt);
    this.energy = Math.max(0, this.energy - dt * 3.2);
    // Where the mouth should be right now. No sound, no movement.
    const live = performance.now() - this.levelAt < 200;
    const want = live ? { ...REST, ...this.shape, jaw: this.level } : { ...REST };
    if (out > 0) { // lips part to let the tongue through
      want.jaw = Math.max(want.jaw, 0.26 * out);
      want.press *= 1 - out;
      want.bite *= 1 - out;
    }
    const { jaw } = want;
    // Lip-synced shapes arrive already smooth; everything else is eased.
    const ease = Math.min(1, dt * (live && want.synced ? 60 : 24));
    this.mouth = lerp(this.mouth, jaw, ease);
    for (const k of ["wide", "round", "press", "bite", "teeth", "tongueUp"]) this[k] = lerp(this[k], want[k], ease);
    this.nodNow = lerp(this.nodNow, want.nod, Math.min(1, dt * 14));
    const { mouth, wide, round, press, bite, teeth, tongueUp } = this;
    if (mouth < 0.012 && wide < 0.02 && round < 0.02 && press < 0.02 && bite < 0.02 && this.smirk < 0.02) return this.drawFangs(ctx, null, 0);

    const mo = F.mouth;
    const { lip } = mo;
    const open = Math.max(0, mouth * mo.open * (1 - wide * 0.2) * (1 - press));
    const drop = open * 0.55; // the chin comes down with the jaw
    const up = 0.22; // share of the opening taken by the upper lip
    const R = 60; // sideways movement stops well inside her jawline
    const side = round * 0.36 - wide * 0.16;
    const arch = (d, half, p) => (Math.abs(d) >= half ? 0 : Math.cos(((d / half) * Math.PI) / 2) ** p);
    // Where each point of the painting goes. d and v: distance from the middle of the lip line.
    const move = (x, y, upper) => {
      const d = x - mo.x;
      const v = y - lip;
      const near = v < 0 ? smooth(mo.top - lip, -10, v) : 1 - smooth(24, mo.chin - lip, v);
      const nx = Math.abs(d) < R ? d * (1 - side * near * (1 - (d / R) ** 2)) : d;
      const gap = open * arch(d, mo.halfW, 0.9);
      const lips = arch(d, mo.halfW * 1.15, 0.7);
      let ny = y;
      if (upper) {
        const k = smooth(mo.top - lip, 0, v);
        ny -= gap * up * k;
        ny -= bite * 2.6 * lips * k; // "f": the upper lip lifts off the teeth
        ny += press * 5 * lips * Math.max(0, 1 - Math.abs(v + 9) / 10); // "m": lips roll in
        ny -= round * 2.6 * lips * smooth(-22, -8, v) * (1 - smooth(-8, 0, v)); // fuller in "oo"
      } else {
        const chin = drop * arch(d, mo.reach, 1.6);
        const c = mo.chin - lip;
        ny += v < c ? lerp(gap, chin, v / c) : chin * (1 - (v - c) / (mo.bottom - mo.chin));
        ny -= bite * 4.2 * lips * (1 - smooth(6, 34, v)); // the lower lip tucks under the teeth
        ny -= press * 5.4 * lips * Math.max(0, 1 - Math.abs(v - 11) / 12);
        ny += round * 3.2 * lips * smooth(4, 14, v) * (1 - smooth(16, 34, v));
      }
      const grin = this.smirk * near * Math.exp(-(((d - 50) / 24) ** 2)); // one corner of her mouth
      return [mo.x + nx - (ny - y) * mo.lean + grin * 5, ny - grin * 9];
    };
    const moved = (x, y, upper) => bend(move(x, y, upper));

    // the opening between the lips, exactly where the two sheets part
    const upperEdge = [];
    const lowerEdge = [];
    for (let d = -mo.halfW; d <= mo.halfW; d += 2) {
      upperEdge.push(moved(mo.x + d, lip, true));
      lowerEdge.push(moved(mo.x + d, lip, false));
    }
    if (open > 0.6 || bite > 0.05) this.drawInside(ctx, upperEdge, lowerEdge, { open, teeth, bite, tongueUp, round });

    if (this.mesh && !this.mesh.lost) this.mesh.draw(ctx, moved, this.s * this.dpr * F.zoom.by);
    else this.drawColumns(ctx, moved);

    if (bite > 0.15) this.drawTeeth(ctx, upperEdge, Math.min(0.8, bite * 0.85), 2.4 + 2.6 * bite, true);
    if (out > 0.02) this.drawSnakeTongue(ctx, out, open);
    this.drawFangs(ctx, upperEdge, open);
  }

  /** Inside of her mouth: darkness, tongue, teeth. */
  drawInside(ctx, upperEdge, lowerEdge, { open, teeth, bite, tongueUp, round }) {
    const mo = F.mouth;
    const inside = new Path2D();
    for (const [x, y] of upperEdge) inside.lineTo(x, y - 1.2);
    for (const [x, y] of [...lowerEdge].reverse()) inside.lineTo(x, y + 1.2);
    inside.closePath();
    ctx.save();
    const top = mo.lip - open * 0.25;
    const grad = ctx.createLinearGradient(0, top, 0, mo.lip + open);
    grad.addColorStop(0, "#0e0106");
    grad.addColorStop(1, "#470d0c");
    ctx.fillStyle = grad;
    ctx.fill(inside);
    ctx.clip(inside);

    const half = (upperEdge.at(-1)[0] - upperEdge[0][0]) / 2;
    // tongue: resting low, or its tip lifted behind the teeth for "l", "t", "n", "th"
    const lift = tongueUp * open * 0.75;
    const tip = mo.lip + open * 1.12 - lift;
    const show = Math.min(0.85, Math.max((open - 8) / 13, tongueUp * Math.min(1, open / 5)));
    if (show > 0.02) {
      const g = ctx.createLinearGradient(0, tip - open * 0.45, 0, tip + open * 0.4);
      g.addColorStop(0, `rgba(196,74,98,${show.toFixed(2)})`);
      g.addColorStop(1, `rgba(110,24,46,${show.toFixed(2)})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(mo.x, tip + lift * 0.4, half * (0.56 - tongueUp * 0.12), open * 0.45 + lift * 0.4 + 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // upper teeth show whenever the lips part; lower teeth meet them in "s", "sh", "ee"
    // (hidden behind the pushed-out lips in "oo" and "w")
    const a = Math.min(0.85, Math.max((open - 2) / 7, teeth * Math.min(1, open / 1.5))) * (1 - 0.85 * round * (1 - teeth));
    if (a > 0.03 && bite < 0.5) this.drawTeeth(ctx, upperEdge, a, Math.min(11, open * (0.42 + teeth * 0.22) + 0.8), false);
    if (teeth > 0.2) {
      const la = Math.min(0.6, teeth * 0.7);
      ctx.beginPath();
      lowerEdge.forEach(([x, y]) => ctx.lineTo(x, y + 1));
      [...lowerEdge].reverse().forEach(([x, y]) => ctx.lineTo(x, y - Math.min(5, open * 0.45) * (1 - ((x - mo.x) / half) ** 4)));
      ctx.closePath();
      ctx.fillStyle = this.teethColor(ctx, half * 0.72, la);
      ctx.fill();
    }
    ctx.restore();
  }

  teethColor(ctx, span, a) {
    const g = ctx.createLinearGradient(F.mouth.x - span, 0, F.mouth.x + span, 0);
    g.addColorStop(0, "rgba(214,180,140,0)");
    g.addColorStop(0.3, `rgba(226,204,172,${a.toFixed(2)})`);
    g.addColorStop(0.7, `rgba(226,204,172,${a.toFixed(2)})`);
    g.addColorStop(1, "rgba(214,180,140,0)");
    return g;
  }

  /** Two sharp fangs. Their tips show over her lower lip even when her mouth is closed. */
  drawFangs(ctx, edge, open) {
    const mo = F.mouth;
    const L = (10 + Math.min(13, open * 0.5)) * (1 - 0.85 * this.press) * (1 - 0.5 * this.round);
    if (L < 2) return;
    ctx.save();
    for (const side of [-1, 1]) {
      let at = bend([mo.x + side * mo.halfW * 0.47, mo.lip]);
      if (edge) at = edge[Math.round(((1 + side * 0.47) / 2) * (edge.length - 1))];
      const [x, y0] = at;
      const y = y0 - 1.5;
      const w = 4.1;
      const tip = [x - side * 1.6 - L * mo.lean, y + L];
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.quadraticCurveTo(x - w * 0.75, y + L * 0.55, tip[0], tip[1]);
      ctx.quadraticCurveTo(x + w * 0.8, y + L * 0.5, x + w, y);
      ctx.closePath();
      ctx.shadowColor = "rgba(20,0,0,0.7)";
      ctx.shadowBlur = 2.5 * this.s * this.dpr;
      ctx.shadowOffsetY = 1.2 * this.s * this.dpr;
      const g = ctx.createLinearGradient(0, y, 0, y + L);
      g.addColorStop(0, "#6b3a26");
      g.addColorStop(0.3, "#d8bb93");
      g.addColorStop(1, "#fff4dd");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x - 1.4, y + L * 0.3);
      ctx.lineTo(tip[0] - 0.2, y + L * 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Upper teeth, hanging from the edge of the upper lip. */
  drawTeeth(ctx, edge, a, h, short) {
    const mo = F.mouth;
    const half = (edge.at(-1)[0] - edge[0][0]) / 2;
    const span = half * (short ? 0.55 : 0.7);
    const row = edge.filter(([x]) => Math.abs(x - mo.x) <= span);
    if (row.length < 3) return;
    ctx.beginPath();
    for (const [x, y] of row) ctx.lineTo(x, y - 1);
    // each tooth has its own rounded edge
    for (const [x, y] of [...row].reverse()) ctx.lineTo(x, y + h * (1 - ((x - mo.x) / span) ** 4) * (0.86 + 0.14 * Math.abs(Math.sin(((x - mo.x) / 11.5) * Math.PI))));
    ctx.closePath();
    ctx.fillStyle = this.teethColor(ctx, span, a);
    ctx.fill();
    if (h < 4) return;
    ctx.strokeStyle = `rgba(70,28,14,${(a * 0.45).toFixed(2)})`;
    ctx.lineWidth = 0.8;
    for (const [x, y] of row) {
      if (Math.abs(((x - mo.x) / 11.5) % 1) > 0.09) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + h * 0.82);
      ctx.stroke();
    }
  }

  /** Simpler version for the rare phone without WebGL: the same movement in upright slices. */
  drawColumns(ctx, move) {
    const mo = F.mouth;
    const cuts = [[mo.top, mo.lip - 16, true], [mo.lip - 16, mo.lip, true], [mo.lip, mo.lip + 32, false], [mo.lip + 32, mo.lip + 50, false], [mo.lip + 50, mo.chin, false], [mo.chin, mo.chin + 30, false], [mo.chin + 30, mo.chin + 60, false], [mo.chin + 60, mo.bottom, false]];
    for (let d = -mo.reach; d < mo.reach; d += 2) {
      const x = mo.x + d;
      for (const [y0, y1, upper] of cuts) {
        const [ax, ay] = move(x, y0 === mo.top ? y0 : y0, upper);
        const [bx] = move(x + 2, y0, upper);
        const [, by] = move(x, y1, upper);
        const from = bend([x, y0])[1]; // the same slice in the painting, where her lips curve
        ctx.drawImage(this.img, ...inPainting([x, from]), 2 * F.zoom.by, Math.max(1, bend([x, y1])[1] - from) * F.zoom.by, ax, ay, bx - ax + 0.6, by - ay + 0.4);
      }
    }
  }

  drawBlink(ctx, ts) {
    // people tend to blink when a phrase ends
    const paused = this.state === "speaking" && this.shape.pause > 0.5;
    if (paused && !this.wasPaused && this.nextBlink - ts < 3400) this.nextBlink = ts;
    this.wasPaused = paused;
    if (ts > this.nextBlink) {
      this.blinkStart = ts;
      this.nextBlink = ts + 2600 + Math.random() * 4200;
      if (Math.random() < 0.15) this.nextBlink = ts + 260; // occasional double blink
    }
    const p = (ts - this.blinkStart) / 190;
    const k = p > 0 && p < 1 ? Math.sin(p * Math.PI) : 0;
    this.blinkK = k;
    if (k < 0.03) return;
    for (const { a, b, up, down } of F.eyes) {
      const mid = (a[0] + b[0]) / 2;
      const edge = lerp(up, down, k); // the lid slides from the upper curve to the lower one
      ctx.save();
      const g = ctx.createLinearGradient(0, up + 12, 0, Math.max(up + 13, (edge + Math.max(a[1], b[1])) / 2));
      F.lid.forEach((colour, i) => g.addColorStop([0, 0.45, 1][i], colour));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.quadraticCurveTo(mid, up, ...b);
      ctx.quadraticCurveTo(mid, edge, ...a);
      ctx.fill();
      ctx.strokeStyle = `rgba(12,4,3,${Math.min(1, k * 1.6).toFixed(2)})`; // lashes
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.quadraticCurveTo(mid, edge, ...b);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawGlow(ctx, t) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    // light from her eyes: soft green usually, blazing red when she's angry
    const pulse = 0.88 + 0.12 * Math.sin(t * (2.2 + this.mad * 3)) + this.mouth * 0.22;
    const g = this.m.glow * pulse * (1 + this.fire * 0.4) * (1 - (this.blinkK || 0) * 0.95);
    faceScale(ctx, () => {
      for (const e of F.irises) {
        for (const [radius, tall, rgb, a, mode] of [
          [24, 0.6, "120,255,90", 0.4 * (1 - this.mad), "color-dodge"],
          [70, 0.8, "70,230,70", 0.16 * (1 - this.mad), "screen"],
          [30, 0.65, "255,70,40", this.mad, "color-dodge"],
          [62, 0.8, "255,30,14", 0.75 * this.mad, "screen"],
          [150, 1, "255,16,4", 0.2 * this.mad, "screen"],
        ]) {
          if (a < 0.01) continue;
          ctx.save();
          ctx.globalCompositeOperation = mode;
          ctx.translate(e.x, e.y);
          ctx.scale(1, tall);
          const r = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
          r.addColorStop(0, `rgba(${rgb},${Math.min(1, g * a).toFixed(3)})`);
          r.addColorStop(0.45, `rgba(${rgb},${Math.min(1, g * a * 0.6).toFixed(3)})`);
          r.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = r;
          ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
          ctx.restore();
        }
      }
    });
    ctx.globalCompositeOperation = "screen";
    const flicker = 0.5 + 0.2 * Math.sin(t * 7.3) + 0.16 * Math.sin(t * 12.1 + 1) + 0.12 * Math.sin(t * 3.1);
    for (const [spot, rgb, a] of [
      [F.crown, this.fire > 0.3 ? "255,60,16" : "255,196,90", (this.m.crown + this.fire * 0.3) * (0.8 + 0.2 * Math.sin(t * 2.6))],
      [F.fire, "255,120,30", 0.77 * this.fire * flicker],
    ]) {
      const R = spot.r * 1.6;
      const r = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, R);
      r.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`);
      r.addColorStop(0.45, `rgba(${rgb},${(a * 0.4).toFixed(3)})`);
      r.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = r;
      ctx.fillRect(spot.x - R, spot.y - R, R * 2, R * 2);
    }
    ctx.restore();
  }

  /** The fire behind her always burns. When she's lit (this.fire), it takes her too: she darkens to glowing red. */
  drawFire(ctx, t) {
    const k = this.fire * this.fire * (3 - 2 * this.fire);
    if (this.flames === undefined) {
      this.flames = null;
      const { look } = this;
      const mask = new Image(); // where the open sky behind her is
      mask.onload = () => {
        try {
          const flames = new Fire(mask);
          if (this.look === look) this.flames = flames;
          else this.kept[look].flames = flames;
        } catch (err) {
          console.info("Flames drawn without WebGL:", err.message);
          this.plain = true;
        }
      };
      mask.src = URLS[LOOKS[look].fire];
    }
    if (k > 0) {
      // she goes dark, glowing red, brightest at the edges where the fire is
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      const mix = (a, b) => Math.round(a + (b - a) * k);
      ctx.fillStyle = `rgb(${mix(255, 176)},${mix(255, 34)},${mix(255, 26)})`;
      ctx.fillRect(-900, -60, F.w + 1800, F.h + 120);
      ctx.restore();
    }
    if (this.flames && !this.calm && k > 0) this.flames.draw(ctx, F.w, F.h, t, k);
    if (this.plain && !this.calm && k > 0) this.drawPlainFlames(ctx, t, k);
    if (!k) return;
    // light thrown on her from both sides (and all there is when effects are calm)
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const flick = this.calm ? 0.9 : 0.75 + 0.15 * Math.sin(t * 9) + 0.1 * Math.sin(t * 14.3 + 2);
    for (const [x, y, R, rgb, a] of [
      [120, 900, 400, "200,14,2", 0.3],
      [940, 900, 400, "200,14,2", 0.3],
      [130, 360, 280, "210,20,4", 0.26],
      [950, 360, 280, "210,20,4", 0.26],
    ]) {
      const r = ctx.createRadialGradient(x, y, 0, x, y, R);
      r.addColorStop(0, `rgba(${rgb},${(a * k * flick).toFixed(3)})`);
      r.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = r;
      ctx.fillRect(x - R, y - R, R * 2, R * 2);
    }
    ctx.restore();
  }

  /** Flames for phones without WebGL: soft tongues that sway, rise and fade. */
  drawPlainFlames(ctx, t, k) {
    const hues = ["255,70,10", "225,20,8", "255,120,20", "200,10,10"];
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 28; i++) {
      const life = (t * (0.32 + (i % 5) * 0.05) + i * 0.37) % 1;
      const side = i % 2 ? 1 : -1;
      const x = 538 + side * (215 + ((i * 47) % 130)) + Math.sin(t * 3 + i * 1.7) * 16;
      const y = 1250 - life * 950;
      const h = 210 * (1 - life * 0.45);
      const a = Math.sin(Math.PI * life) * 0.5 * k;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 2.3 + i) * 0.12);
      ctx.scale(0.24, 1);
      const g = ctx.createRadialGradient(0, h * 0.35, 0, 0, 0, h);
      g.addColorStop(0, `rgba(255,215,140,${a.toFixed(3)})`);
      g.addColorStop(0.3, `rgba(${hues[i % 4]},${(a * 0.85).toFixed(3)})`);
      g.addColorStop(1, `rgba(${hues[i % 4]},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(-h, -h, h * 2, h * 2);
      ctx.restore();
    }
    ctx.restore();
  }

  drawSparks(ctx, dt) {
    const hues = ["255,90,20", "255,40,12", "255,160,50", "230,20,10", "255,215,130"];
    while (this.sparks.length < 34) this.sparks.push({ life: Math.random() * -2 });
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const s of this.sparks) {
      s.life -= dt;
      if (s.life <= 0) {
        if (!this.fireOn) continue;
        const left = Math.random() < 0.5;
        Object.assign(s, { life: 1.4 + Math.random() * 1.6, x: left ? Math.random() * 0.3 : 1 - Math.random() * 0.3, y: 0.35 + Math.random() * 0.5, v: 0.12 + Math.random() * 0.2, w: Math.random() * 6, r: 0.7 + Math.random() * 1.6, hue: hues[Math.floor(Math.random() * hues.length)] });
      }
      s.y -= s.v * dt;
      s.w += dt * 4;
      ctx.fillStyle = `rgba(${s.hue},${Math.min(1, s.life * 1.2).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc((s.x + Math.sin(s.w) * 0.012) * this.cw, s.y * this.ch, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawEmbers(ctx, dt) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const speedUp = this.state === "thinking" ? 2.2 : 1;
    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i];
      e.y -= e.v * dt * speedUp;
      e.drift += dt;
      if (e.y < -0.05) this.embers[i] = this.newEmber();
      const x = (e.x + Math.sin(e.drift) * 0.01) * this.cw;
      const y = e.y * this.ch;
      const a = 0.35 + 0.35 * Math.sin(e.drift * 3);
      ctx.fillStyle = `rgba(${e.hue},${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
