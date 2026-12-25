// Moves the lower half of her painted face as one soft, stretchy sheet, drawn by the phone's
// graphics chip. Two sheets meet at the line between her lips, so the mouth can open cleanly.
const VERT = `attribute vec2 to; attribute vec2 uv; varying vec2 v;
void main(){ v = uv; gl_Position = vec4(to.x * 2.0 - 1.0, 1.0 - to.y * 2.0, 0.0, 1.0); }`;
const FRAG = `precision mediump float; varying vec2 v; uniform sampler2D img;
void main(){ gl_FragColor = vec4(texture2D(img, v).rgb, 1.0); }`;
const COLS = 48;

export class FaceMesh {
  /** source: the painting · box: { x, y, w, h } the part that moves · lip: y of the lip line
   *  bend: fits the level sheet to a lip line that curves */
  constructor(source, box, lip, bend = ([x, y]) => [x, y]) {
    this.box = box;
    this.canvas = document.createElement("canvas");
    const gl = (this.gl = this.canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true }));
    if (!gl) throw new Error("no WebGL");
    this.canvas.addEventListener("webglcontextlost", () => (this.lost = true));

    const prog = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("shader failed");
    gl.useProgram(prog);

    // rows of the sheet: close together around the lips, wider apart elsewhere
    const row = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    const sheets = [row(box.y, lip, 14), [...row(lip, lip + 40, 14), ...row(lip + 40, box.y + box.h, 18).slice(1)]];
    this.points = []; // [x, y, isUpper] in painting pixels
    const index = [];
    sheets.forEach((rows, k) => {
      const first = this.points.length;
      for (const y of rows) for (let c = 0; c <= COLS; c++) this.points.push([box.x + (box.w * c) / COLS, y, k === 0]);
      for (let r = 0; r < rows.length - 1; r++) {
        for (let c = 0; c < COLS; c++) {
          const a = first + r * (COLS + 1) + c;
          index.push(a, a + 1, a + COLS + 1, a + 1, a + COLS + 2, a + COLS + 1);
        }
      }
    });
    this.count = index.length;
    this.to = new Float32Array(this.points.length * 2);
    const uv = new Float32Array(this.points.flatMap((p) => bend(p)).map((n, i) => n / (i % 2 ? source.height : source.width)));

    const attr = (name, data, usage) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      const at = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      return buf;
    };
    attr("uv", uv, gl.STATIC_DRAW);
    this.toBuf = attr("to", this.to, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.clearColor(0, 0, 0, 0);
  }

  /** move(x, y, isUpper) -> [x, y]; pixels: screen pixels per painting pixel */
  draw(ctx, move, pixels) {
    const { gl, box } = this;
    const w = Math.round(box.w * Math.min(3, pixels));
    const h = Math.round(box.h * Math.min(3, pixels));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      const [x, y] = move(p[0], p[1], p[2]);
      this.to[i * 2] = (x - box.x) / box.w;
      this.to[i * 2 + 1] = (y - box.y) / box.h;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.toBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.to);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    ctx.drawImage(this.canvas, box.x, box.y, box.w, box.h);
  }
}
