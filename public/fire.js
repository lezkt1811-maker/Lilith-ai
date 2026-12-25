// The fire behind Lilith, and the Wrath of Lilith: living flames that take her too when she's lit.
// Drawn small on the graphics chip and stretched over the painting, so it stays light on phones.
const VERT = "attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }";
const FRAG = `precision mediump float; varying vec2 v; uniform float t; uniform float k; uniform sampler2D sky;
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  // v.y: 0 at the bottom of the painting, 1 at the top. Her face is near x 0.485, y 0.67.
  float side = abs(v.x - 0.485);
  float sway = (fbm(vec2(v.y * 4.0 - t * 0.9, t * 0.3)) - 0.5) * 0.09;
  // tall tongues of flame: noise stretched upward and torn by finer, faster noise
  float n = fbm(vec2((v.x + sway) * 17.0, v.y * 5.0 - t * 1.9));
  float n2 = fbm(vec2((v.x - sway) * 38.0 + 4.0, v.y * 12.0 - t * 3.8));
  float ridge = 1.0 - abs(2.0 * n - 0.95) * 2.1; // thin bright filaments
  float body = 0.18 + 0.7 * ridge + 0.85 * n2;
  // always: only in the open sky behind her
  float behind = texture2D(sky, vec2(v.x, 1.0 - v.y)).r * max(0.0, body - 0.28) * (1.0 + 0.4 * k);
  // and a low burn at the edges of the picture
  behind += smoothstep(0.24, 0.46, side) * max(0.0, body - 0.62) * 0.55 * (1.0 - k);
  // lit: hottest just outside her hair, dying out as it climbs past the horns
  float band = smoothstep(0.15, 0.33, side) * (1.0 - 0.35 * smoothstep(0.34, 0.5, side));
  float low = (1.0 - smoothstep(0.02, 0.4, v.y)) * 0.6;
  float height = 1.0 - smoothstep(0.30, 1.12, v.y + (n2 - 0.5) * 0.7);
  float f = max(band, low) * (0.46 + 0.62 * height) * body - 0.52;
  vec2 face = (v - vec2(0.485, 0.67)) / vec2(0.14, 0.125); // keep her face clear
  f *= smoothstep(0.85, 1.6, length(face));
  f = max(0.0, f * 1.6 * (0.25 + 0.75 * k)) * k + behind;
  f = f / (f + 0.62); // never burns out to a flat white
  vec3 c = mix(vec3(0.62, 0.02, 0.01), vec3(1.0, 0.16, 0.02), smoothstep(0.08, 0.4, f));
  c = mix(c, vec3(1.0, 0.46, 0.06), smoothstep(0.36, 0.64, f) * (1.0 - 0.3 * k));
  c = mix(c, vec3(1.0, 0.85, 0.45), smoothstep(0.56, 0.74, f) * 0.7);
  gl_FragColor = vec4(c * pow(f, 0.8) * 1.3, 1.0);
}`;

export class Fire {
  /** sky: a picture that is white where the open sky behind her is */
  constructor(sky, width = 280, height = 420) {
    this.canvas = Object.assign(document.createElement("canvas"), { width, height });
    const gl = this.canvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("no WebGL");
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, sky);
    for (const [name, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, v);
    this.gl = gl;
    this.time = gl.getUniformLocation(program, "t");
    this.power = gl.getUniformLocation(program, "k");
  }

  /** Paint the flames over a w x h picture. strength: 0 (only behind her) .. 1 (the Wrath); time in seconds. */
  draw(ctx, w, h, time, strength) {
    const { gl } = this;
    // when it only burns behind her, every other frame is enough, which leaves more power for her voice
    if (strength > 0 || (this.turn = !this.turn)) {
      gl.uniform1f(this.time, time % 600);
      gl.uniform1f(this.power, strength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.drawImage(this.canvas, 0, 0, w, h);
    ctx.restore();
  }
}
