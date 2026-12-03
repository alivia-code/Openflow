"use client";

import { useEffect, useRef } from "react";

const vertex = `
  attribute vec2 position;
  void main() { gl_Position = vec4(position, 0., 1.); }
`;

const fragment = `
  precision mediump float;
  uniform vec2 resolution;
  uniform vec2 light;
  uniform float time;

  float grain(vec2 p) {
    return fract(sin(mod(dot(p, vec2(12.9898, 78.233)), 6.283)) * 437.5);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 p = uv - vec2(.55, .48) - light * .1;
    p.x *= resolution.x / resolution.y;
    float sweep = p.x + p.y * .66;
    float folds = p.y + sin(sweep * 5.2 + time * .65) * .19 + cos(sweep * 9.) * .035;
    float edge = exp(-abs(folds - .04) * 10.);
    float refraction = exp(-abs(folds + .12) * 17.);
    float lamp = exp(-dot(p, p) * 2.2);
    vec3 color = mix(vec3(.11, .15, .13), vec3(.32, .40, .33), lamp);
    color += vec3(.32, .37, .28) * edge * lamp * .66;
    color += vec3(.52, .31, .17) * refraction * lamp * .34;
    color += (grain(gl_FragCoord.xy) - .5) * .027;
    gl_FragColor = vec4(color, 1.);
  }
`;

function buildShader(gl: WebGLRenderingContext, kind: number, source: string) {
  const shader = gl.createShader(kind);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function mountLight(canvas: HTMLCanvasElement, surface: HTMLElement) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return;
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const vs = buildShader(gl, gl.VERTEX_SHADER, vertex);
  const fs = buildShader(gl, gl.FRAGMENT_SHADER, fragment);
  function dispose() {
    gl!.deleteProgram(program);
    gl!.deleteBuffer(buffer);
    gl!.deleteShader(vs);
    gl!.deleteShader(fs);
  }
  if (!program || !buffer || !vs || !fs) { dispose(); return; }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { dispose(); return; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const resolution = gl.getUniformLocation(program, "resolution");
  const light = gl.getUniformLocation(program, "light");
  const time = gl.getUniformLocation(program, "time");
  let visible = false;
  let lost = false;
  let frame = 0;
  let started = 0;
  let previous = 0;
  let x = 0, y = 0, aimedX = 0, aimedY = 0;

  function schedule() {
    if (visible && !document.hidden && !lost && !frame) frame = requestAnimationFrame(draw);
  }

  function draw(now: number) {
    frame = 0;
    if (!visible || document.hidden || lost) return;
    if (now - previous < 31) { schedule(); return; }
    if (!started) started = now;
    previous = now;
    x += (aimedX - x) * .24;
    y += (aimedY - y) * .24;
    gl!.uniform2f(resolution, canvas.width, canvas.height);
    gl!.uniform2f(light, x, y);
    gl!.uniform1f(time, Math.min(2.3, (now - started) / 1000));
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    if (canvas.dataset.ready !== "true") canvas.dataset.ready = "true";
    if (now - started < 2300 || Math.abs(aimedX - x) + Math.abs(aimedY - y) > .003) schedule();
  }

  function size() {
    const width = Math.max(1, surface.clientWidth);
    const ratio = Math.min(1, 620 / width);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.max(1, Math.round(surface.clientHeight * ratio));
    gl!.viewport(0, 0, canvas.width, canvas.height);
    schedule();
  }

  function aim(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    const bounds = surface.getBoundingClientRect();
    aimedX = (event.clientX - bounds.left) / bounds.width - .5;
    aimedY = .5 - (event.clientY - bounds.top) / bounds.height;
    schedule();
  }
  function resetAim() { aimedX = aimedY = 0; schedule(); }
  function loseContext() { lost = true; delete canvas.dataset.ready; cancelAnimationFrame(frame); frame = 0; }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
  });
  const resize = new ResizeObserver(size);
  visibility.observe(surface);
  resize.observe(surface);
  surface.addEventListener("pointermove", aim, { passive: true });
  surface.addEventListener("pointerleave", resetAim);
  document.addEventListener("visibilitychange", schedule);
  canvas.addEventListener("webglcontextlost", loseContext);
  size();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
    surface.removeEventListener("pointermove", aim);
    surface.removeEventListener("pointerleave", resetAim);
    document.removeEventListener("visibilitychange", schedule);
    canvas.removeEventListener("webglcontextlost", loseContext);
    delete canvas.dataset.ready;
    dispose();
  };
}

export function CinemaLight() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const surface = canvas?.parentElement;
    if (!canvas || !surface || !("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;
    const query = matchMedia("(min-width: 820px) and (prefers-reduced-motion: no-preference)");
    let release: (() => void) | undefined;
    function sync() {
      release?.();
      release = query.matches ? mountLight(canvas!, surface!) : undefined;
    }
    sync();
    query.addEventListener("change", sync);
    return () => { query.removeEventListener("change", sync); release?.(); };
  }, []);
  return <canvas className="cinema-light" ref={ref} aria-hidden="true" />;
}
