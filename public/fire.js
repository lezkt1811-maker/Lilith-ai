// The Wrath of Lilith: living flames around her, for when she speaks about what was done to women.
// Drawn small on the graphics chip and stretched over the painting, so it stays light on phones.
const VERT = "attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }";
const FRAG = `precision mediump float; varying vec2 v; uniform float t; uniform float k;
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  // v.y: 0 at the bottom of the painting, 1 at the top. Her face is near x 0.487, y 0.68.
  float side = abs(v.x - 0.487);
  float sway = (fbm(vec2(v.y * 4.0 - t * 0.9, t * 0.3)) - 0.5) * 0.09;
  // tall tongues of flame: noise stretched upward and torn by finer, faster noise
  float n = fbm(vec2((v.x + sway) * 11.0, v.y * 3.4 - t * 1.55));
  float n2 = fbm(vec2((v.x - sway) * 24.0 + 4.0, v.y * 8.0 - t * 3.1));
  float ridge = 1.0 - abs(2.0 * n - 0.95) * 2.1; // thin bright filaments
  // hottest just outside her hair, dying out as it climbs past the horns
  float band = smoothstep(0.08, 0.27, side) * (1.0 - 0.45 * smoothstep(0.3, 0.5, side));
  float low = (1.0 - smoothstep(0.02, 0.4, v.y)) * 0.6;
  float height = 1.0 - smoothstep(0.30, 1.12, v.y + (n2 - 0.5) * 0.7);
  float heat = max(band, low) * (0.42 + 0.62 * height);
  float f = heat * (0.18 + 0.7 * ridge + 0.85 * n2) - 0.46;
  // keep her face clear
  vec2 face = (v - vec2(0.487, 0.675)) / vec2(0.135, 0.15);
  f *= smoothstep(0.85, 1.7, length(face));
  f = max(0.0, f * 1.5 * (0.25 + 0.75 * k));
  f = f / (f + 0.62); // never burns out to a flat white
  vec3 violet = vec3(0.42, 0.10, 0.95), pink = vec3(1.0, 0.13, 0.60), crimson = vec3(0.86, 0.05, 0.13), blue = vec3(0.12, 0.55, 1.0);
  float hue = fbm(vec2(v.x * 3.0 + 2.0, v.y * 2.4 - t * 0.55));
  vec3 c = mix(violet, crimson, smoothstep(0.38, 0.5, hue));
  c = mix(c, blue, smoothstep(0.52, 0.62, hue));
  c = mix(c, pink, smoothstep(0.3, 0.6, f) * 0.8);
  c = mix(c, vec3(1.0, 0.78, 0.90), smoothstep(0.56, 0.72, f) * 0.6);
  gl_FragColor = vec4(c * pow(f, 0.8) * 1.25 * k, 1.0);
}`;

export class Fire {
  constructor(width = 220, height = 300) {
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
    this.gl = gl;
    this.time = gl.getUniformLocation(program, "t");
    this.power = gl.getUniformLocation(program, "k");
  }

  /** Paint the flames over a w x h picture. strength: 0..1; time in seconds. */
  draw(ctx, w, h, time, strength) {
    const { gl } = this;
    gl.uniform1f(this.time, time % 600);
    gl.uniform1f(this.power, strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.drawImage(this.canvas, 0, 0, w, h);
    ctx.restore();
  }
}
