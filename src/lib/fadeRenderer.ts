import { labToLms, lmsToLab, lmsToRgb, rgbToLms, srgb } from "./fade.ts";
import type { FadeAlgorithm } from "./urlState.ts";

export type Source = HTMLImageElement | HTMLVideoElement;

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D first, second;
uniform float progress;
uniform int algorithm;

vec3 decode(vec3 c) {
  return mix(c / ${srgb.slope}, pow((c + ${srgb.offset}) / ${1 + srgb.offset}, vec3(${srgb.gamma})),
             greaterThan(c, vec3(${srgb.encoded})));
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * ${srgb.slope}, ${1 + srgb.offset} * pow(c, vec3(1.0 / ${srgb.gamma})) - ${srgb.offset},
             greaterThan(c, vec3(${srgb.linear})));
}
vec3 lab(vec3 c) {
  return pow(c * mat3(${rgbToLms}), vec3(1.0 / 3.0)) * mat3(${lmsToLab});
}
vec3 rgb(vec3 c) {
  vec3 v = c * mat3(${labToLms});
  return (v * v * v) * mat3(${lmsToRgb});
}
void main() {
  float t = progress;
  if (algorithm == 2) {
    const float width = 0.12;
    t = clamp((progress * (1.0 + width) - uv.x) / width, 0.0, 1.0);
    t = t*t*t * (10.0 + t * (6.0*t - 15.0));
  }
  if (t <= 0.0) { color = texture(first, uv); return; }
  if (t >= 1.0) { color = texture(second, uv); return; }
  vec3 a = decode(texture(first, uv).rgb);
  vec3 b = decode(texture(second, uv).rgb);
  vec3 result = algorithm == 1 ? rgb(mix(lab(a), lab(b), t)) : mix(a, b, t);
  color = vec4(encode(result), 1.0);
}`;

function link(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  function attach(type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

function gpu(gl: WebGL2RenderingContext, sources: Source[]) {
  const program = link(gl);
  if (!program) return null;
  gl.useProgram(program);
  const first = gl.getUniformLocation(program, "first");
  const second = gl.getUniformLocation(program, "second");
  const progress = gl.getUniformLocation(program, "progress");
  const algorithm = gl.getUniformLocation(program, "algorithm");
  const textures = sources.map((source, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth,
      source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight);
    return texture;
  });
  const dirty = sources.map(() => true);
  function upload(i: number) {
    if (!dirty[i]) return;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sources[i]!);
    dirty[i] = false;
  }
  return {
    fallback: false,
    invalidate(i: number) { dirty[i] = true; },
    draw(i: number, t: number, algo: FadeAlgorithm) {
      upload(i);
      if (t > 0) upload(i + 1);
      gl.uniform1i(first, i);
      gl.uniform1i(second, i + 1);
      gl.uniform1f(progress, t);
      gl.uniform1i(algorithm, algo === "oklab" ? 1 : algo === "feathered" ? 2 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      for (const texture of textures) gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

export function createRenderer(canvas: HTMLCanvasElement, sources: Source[]) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
  if (gl) return gpu(gl, sources);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  return {
    fallback: true,
    invalidate() {},
    draw(i: number, t: number, algo: FadeAlgorithm) {
      ctx.drawImage(sources[i]!, 0, 0, width, height);
      ctx.save();
      if (algo === "feathered") {
        ctx.beginPath();
        ctx.rect(0, 0, width * t, height);
        ctx.clip();
      } else ctx.globalAlpha = t;
      ctx.drawImage(sources[i + 1]!, 0, 0, width, height);
      ctx.restore();
    },
    dispose() {},
  };
}
