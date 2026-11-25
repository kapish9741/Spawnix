"use client";

import React, { useEffect, useRef } from "react";

interface DitherProps {
  waveSpeed?: number;
  waveFrequency?: number;
  waveAmplitude?: number;
  waveColor?: [number, number, number];
  backgroundColor?: [number, number, number];
  colorNum?: number;
  pixelSize?: number;
  enableMouseInteraction?: boolean;
  mouseRadius?: number;
  className?: string;
  opacity?: number;
}

export function Dither({
  waveSpeed = 0.03,
  waveFrequency = 2.4,
  waveAmplitude = 0.22,
  waveColor = [0.42, 0.15, 0.72], // Rich electric purple
  backgroundColor = [0.03, 0.02, 0.05], // Pitch dark purple #07050B
  colorNum = 4,
  pixelSize = 3,
  enableMouseInteraction = false,
  mouseRadius = 0.6,
  className = "",
  opacity = 0.42,
}: DitherProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      antialias: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });

    if (!gl) return;

    let animationFrameId: number;
    let startTime = performance.now();
    let mouseX = 0;
    let mouseY = 0;

    const vsSource = `
      attribute vec2 position;
      varying vec2 vUv;
      void main() {
        vUv = (position + 1.0) * 0.5;
        gl_Position = vec4(position, 0.0, 1.0);
      }
    `;

    const fsSource = `
      precision highp float;
      varying vec2 vUv;
      uniform vec2 u_resolution;
      uniform float u_time;
      uniform float u_waveSpeed;
      uniform float u_waveFreq;
      uniform float u_waveAmp;
      uniform vec3 u_waveColor;
      uniform vec3 u_bgColor;
      uniform vec2 u_mouse;
      uniform float u_mouseRadius;
      uniform float u_pixelSize;
      uniform float u_colorNum;

      // Bayer 8x8 matrix lookup
      float bayer8(vec2 p) {
        int x = int(mod(p.x, 8.0));
        int y = int(mod(p.y, 8.0));
        int idx = y * 8 + x;
        if (idx == 0) return 0.0/64.0;
        if (idx == 1) return 48.0/64.0;
        if (idx == 2) return 12.0/64.0;
        if (idx == 3) return 60.0/64.0;
        if (idx == 4) return 3.0/64.0;
        if (idx == 5) return 51.0/64.0;
        if (idx == 6) return 15.0/64.0;
        if (idx == 7) return 63.0/64.0;
        if (idx == 8) return 32.0/64.0;
        if (idx == 9) return 16.0/64.0;
        if (idx == 10) return 44.0/64.0;
        if (idx == 11) return 28.0/64.0;
        if (idx == 12) return 35.0/64.0;
        if (idx == 13) return 19.0/64.0;
        if (idx == 14) return 47.0/64.0;
        if (idx == 15) return 31.0/64.0;
        if (idx == 16) return 8.0/64.0;
        if (idx == 17) return 56.0/64.0;
        if (idx == 18) return 4.0/64.0;
        if (idx == 19) return 52.0/64.0;
        if (idx == 20) return 11.0/64.0;
        if (idx == 21) return 59.0/64.0;
        if (idx == 22) return 7.0/64.0;
        if (idx == 23) return 55.0/64.0;
        if (idx == 24) return 40.0/64.0;
        if (idx == 25) return 24.0/64.0;
        if (idx == 26) return 36.0/64.0;
        if (idx == 27) return 20.0/64.0;
        if (idx == 28) return 43.0/64.0;
        if (idx == 29) return 27.0/64.0;
        if (idx == 30) return 39.0/64.0;
        if (idx == 31) return 23.0/64.0;
        if (idx == 32) return 2.0/64.0;
        if (idx == 33) return 50.0/64.0;
        if (idx == 34) return 14.0/64.0;
        if (idx == 35) return 62.0/64.0;
        if (idx == 36) return 1.0/64.0;
        if (idx == 37) return 49.0/64.0;
        if (idx == 38) return 13.0/64.0;
        if (idx == 39) return 61.0/64.0;
        if (idx == 40) return 34.0/64.0;
        if (idx == 41) return 18.0/64.0;
        if (idx == 42) return 46.0/64.0;
        if (idx == 43) return 30.0/64.0;
        if (idx == 44) return 33.0/64.0;
        if (idx == 45) return 17.0/64.0;
        if (idx == 46) return 45.0/64.0;
        if (idx == 47) return 29.0/64.0;
        if (idx == 48) return 10.0/64.0;
        if (idx == 49) return 58.0/64.0;
        if (idx == 50) return 6.0/64.0;
        if (idx == 51) return 54.0/64.0;
        if (idx == 52) return 9.0/64.0;
        if (idx == 53) return 57.0/64.0;
        if (idx == 54) return 5.0/64.0;
        if (idx == 55) return 53.0/64.0;
        if (idx == 56) return 42.0/64.0;
        if (idx == 57) return 26.0/64.0;
        if (idx == 58) return 38.0/64.0;
        if (idx == 59) return 22.0/64.0;
        if (idx == 60) return 41.0/64.0;
        if (idx == 61) return 25.0/64.0;
        if (idx == 62) return 37.0/64.0;
        return 21.0/64.0;
      }

      vec4 mod289(vec4 x) { return x - floor(x * (1.0/289.0)) * 289.0; }
      vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
      vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
      vec2 fade(vec2 t) { return t*t*t*(t*(t*6.0-15.0)+10.0); }

      float cnoise(vec2 P) {
        vec4 Pi = floor(P.xyxy) + vec4(0.0,0.0,1.0,1.0);
        vec4 Pf = fract(P.xyxy) - vec4(0.0,0.0,1.0,1.0);
        Pi = mod289(Pi);
        vec4 ix = Pi.xzxz;
        vec4 iy = Pi.yyww;
        vec4 fx = Pf.xzxz;
        vec4 fy = Pf.yyww;
        vec4 i = permute(permute(ix) + iy);
        vec4 gx = fract(i * (1.0/41.0)) * 2.0 - 1.0;
        vec4 gy = abs(gx) - 0.5;
        vec4 tx = floor(gx + 0.5);
        gx = gx - tx;
        vec2 g00 = vec2(gx.x, gy.x);
        vec2 g10 = vec2(gx.y, gy.y);
        vec2 g01 = vec2(gx.z, gy.z);
        vec2 g11 = vec2(gx.w, gy.w);
        vec4 norm = taylorInvSqrt(vec4(dot(g00,g00), dot(g01,g01), dot(g10,g10), dot(g11,g11)));
        g00 *= norm.x; g01 *= norm.y; g10 *= norm.z; g11 *= norm.w;
        float n00 = dot(g00, vec2(fx.x, fy.x));
        float n10 = dot(g10, vec2(fx.y, fy.y));
        float n01 = dot(g01, vec2(fx.z, fy.z));
        float n11 = dot(g11, vec2(fx.w, fy.w));
        vec2 fade_xy = fade(Pf.xy);
        vec2 n_x = mix(vec2(n00, n01), vec2(n10, n11), fade_xy.x);
        return 2.3 * mix(n_x.x, n_x.y, fade_xy.y);
      }

      float fbm(vec2 p) {
        float value = 0.0;
        float amp = 1.0;
        float freq = u_waveFreq;
        for (int i = 0; i < 4; i++) {
          value += amp * abs(cnoise(p));
          p *= freq;
          amp *= u_waveAmp;
        }
        return value;
      }

      float pattern(vec2 p) {
        vec2 p2 = p - u_time * u_waveSpeed;
        return fbm(p + fbm(p2));
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        vec2 p = uv - 0.5;
        p.x *= u_resolution.x / u_resolution.y;

        float f = pattern(p);

        vec3 color = mix(u_bgColor, u_waveColor, clamp(f, 0.0, 1.0));

        // Authentic ReactBits Bayer Dither algorithm with luminance bias
        vec2 scaledCoord = floor(gl_FragCoord.xy / u_pixelSize);
        float threshold = bayer8(scaledCoord) - 0.25;
        float stepVal = 1.0 / (u_colorNum - 1.0);
        color += threshold * stepVal;
        float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
        float bias = mix(0.2, 0.0, smoothstep(0.45, 0.8, luminance));
        color = clamp(color - bias, 0.0, 1.0);
        color = floor(color * (u_colorNum - 1.0) + 0.5) / (u_colorNum - 1.0);

        gl_FragColor = vec4(color, 1.0);
      }
    `;

    function createShader(glCtx: WebGLRenderingContext, type: number, source: string) {
      const shader = glCtx.createShader(type);
      if (!shader) return null;
      glCtx.shaderSource(shader, source);
      glCtx.compileShader(shader);
      if (!glCtx.getShaderParameter(shader, glCtx.COMPILE_STATUS)) {
        glCtx.deleteShader(shader);
        return null;
      }
      return shader;
    }

    const vs = createShader(gl, gl.VERTEX_SHADER, vsSource);
    const fs = createShader(gl, gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      return;
    }

    gl.useProgram(program);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posAttr = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(posAttr);
    gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_resolution");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uWaveSpeed = gl.getUniformLocation(program, "u_waveSpeed");
    const uWaveFreq = gl.getUniformLocation(program, "u_waveFreq");
    const uWaveAmp = gl.getUniformLocation(program, "u_waveAmp");
    const uWaveColor = gl.getUniformLocation(program, "u_waveColor");
    const uBgColor = gl.getUniformLocation(program, "u_bgColor");
    const uMouse = gl.getUniformLocation(program, "u_mouse");
    const uMouseRadius = gl.getUniformLocation(program, "u_mouseRadius");
    const uPixelSize = gl.getUniformLocation(program, "u_pixelSize");
    const uColorNum = gl.getUniformLocation(program, "u_colorNum");

    const resize = () => {
      if (!canvas) return;
      // Low resolution buffer for retro dithering aesthetic and ultra-fast performance
      const scale = 0.5;
      const width = Math.max(320, Math.floor(window.innerWidth * scale));
      const height = Math.max(240, Math.floor(window.innerHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };

    resize();
    window.addEventListener("resize", resize);

    const handleMouseMove = (e: MouseEvent) => {
      if (!enableMouseInteraction || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scale = canvas.width / rect.width;
      mouseX = (e.clientX - rect.left) * scale;
      mouseY = (rect.height - (e.clientY - rect.top)) * scale;
    };

    if (enableMouseInteraction) {
      window.addEventListener("mousemove", handleMouseMove, { passive: true });
    }

    const render = () => {
      const now = performance.now();
      const elapsed = (now - startTime) / 1000.0;

      gl.useProgram(program);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uWaveSpeed, waveSpeed);
      gl.uniform1f(uWaveFreq, waveFrequency);
      gl.uniform1f(uWaveAmp, waveAmplitude);
      gl.uniform3f(uWaveColor, waveColor[0], waveColor[1], waveColor[2]);
      gl.uniform3f(uBgColor, backgroundColor[0], backgroundColor[1], backgroundColor[2]);
      gl.uniform2f(uMouse, mouseX, mouseY);
      gl.uniform1f(uMouseRadius, mouseRadius);
      gl.uniform1f(uPixelSize, pixelSize);
      gl.uniform1f(uColorNum, colorNum);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", resize);
      if (enableMouseInteraction) {
        window.removeEventListener("mousemove", handleMouseMove);
      }
      if (positionBuffer) gl.deleteBuffer(positionBuffer);
      if (program) gl.deleteProgram(program);
    };
  }, [
    waveSpeed,
    waveFrequency,
    waveAmplitude,
    waveColor,
    backgroundColor,
    colorNum,
    pixelSize,
    enableMouseInteraction,
    mouseRadius,
  ]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        overflow: "hidden",
        opacity,
      }}
      className={className}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          objectFit: "cover",
        }}
      />
      {/* Dark purple atmosphere veil */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 30%, rgba(9, 7, 16, 0.45) 0%, rgba(7, 5, 11, 0.85) 75%, #07050b 100%)",
        }}
      />
    </div>
  );
}
