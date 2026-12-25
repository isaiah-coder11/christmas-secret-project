/* Festive WebGL snow layer. Falls back to nothing when WebGL is not available. */
(function () {
  "use strict";

  var VS = [
    "attribute vec2 aPos;",
    "attribute vec4 aInfo;", // size, alpha, tint, phase
    "uniform vec2 uRes;",
    "uniform float uDpr;",
    "varying float vAlpha;",
    "varying float vTint;",
    "varying float vPhase;",
    "void main() {",
    "  vec2 clip = (aPos / uRes) * 2.0 - 1.0;",
    "  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);",
    "  gl_PointSize = aInfo.x * uDpr;",
    "  vAlpha = aInfo.y;",
    "  vTint = aInfo.z;",
    "  vPhase = aInfo.w;",
    "}"
  ].join("\n");

  var FS = [
    "precision mediump float;",
    "uniform float uTime;",
    "varying float vAlpha;",
    "varying float vTint;",
    "varying float vPhase;",
    "void main() {",
    "  vec2 p = gl_PointCoord - vec2(0.5);",
    "  float d = length(p);",
    "  float core = smoothstep(0.5, 0.06, d);",
    "  vec3 cool = vec3(1.0, 0.98, 0.94);",
    "  vec3 gold = vec3(1.0, 0.83, 0.42);",
    "  vec3 col = mix(cool, gold, vTint);",
    "  float twinkle = 0.68 + 0.32 * sin(uTime * 1.8 + vPhase * 6.2831);",
    "  float a = core * core * vAlpha * mix(1.0, twinkle, vTint);",
    "  gl_FragColor = vec4(col * a, a);",
    "}"
  ].join("\n");

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  window.initSnowGL = function (canvas) {
    if (!canvas) return false;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

    var gl = null;
    try {
      gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true }) ||
           canvas.getContext("experimental-webgl", { alpha: true, antialias: false });
    } catch (e) { gl = null; }
    if (!gl) return false;

    var vs = compile(gl, gl.VERTEX_SHADER, VS);
    var fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return false;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);

    var locPos = gl.getAttribLocation(prog, "aPos");
    var locInfo = gl.getAttribLocation(prog, "aInfo");
    var locRes = gl.getUniformLocation(prog, "uRes");
    var locDpr = gl.getUniformLocation(prog, "uDpr");
    var locTime = gl.getUniformLocation(prog, "uTime");

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    var STRIDE = 6; // x, y, size, alpha, tint, phase
    var flakes = [];
    var data = new Float32Array(0);
    var W = 0, H = 0, DPR = 1;
    var raf = null;
    var last = 0, time = 0;
    var scrollY = window.scrollY || 0, lastScrollY = scrollY;
    var pointerX = 0.5;

    function resize() {
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, window.innerWidth);
      H = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(W * DPR);
      canvas.height = Math.floor(H * DPR);
      gl.viewport(0, 0, canvas.width, canvas.height);

      var count = Math.round(Math.min(620, Math.max(130, W / 2.4)));
      flakes = [];
      for (var i = 0; i < count; i++) {
        var z = 0.3 + Math.random() * 0.7; // depth: 0.3 far .. 1 near
        var gold = Math.random() < 0.14;
        flakes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          z: z,
          r: (1.1 + z * 4.2) * (gold ? 0.8 : 1),
          vy: 14 + z * 52,
          sway: 8 + z * 26,
          phase: Math.random() * Math.PI * 2,
          speed: 0.35 + Math.random() * 0.55,
          alpha: (0.32 + z * 0.5) * (gold ? 0.95 : 0.85),
          tint: gold ? 1 : 0
        });
      }
      data = new Float32Array(flakes.length * STRIDE);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    }

    function frame(now) {
      raf = null;
      if (!last) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      // scrolling "walks through" the snow: near flakes sweep past faster
      scrollY = window.scrollY || 0;
      var dy = Math.max(-260, Math.min(260, scrollY - lastScrollY));
      lastScrollY = scrollY;
      var wind = (pointerX - 0.5) * 26;

      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.phase += dt * f.speed;
        f.y += (f.vy + dy * (0.15 + f.z * 0.75)) * dt;
        f.x += (Math.sin(f.phase) * f.sway + wind * (0.3 + f.z)) * dt;
        if (f.y > H + 12) { f.y = -12; f.x = Math.random() * W; }
        else if (f.y < -16) { f.y = H + 12; f.x = Math.random() * W; }
        if (f.x < -12) f.x = W + 12;
        else if (f.x > W + 12) f.x = -12;

        var o = i * STRIDE;
        data[o] = f.x;
        data[o + 1] = f.y;
        data[o + 2] = f.r;
        data[o + 3] = f.alpha;
        data[o + 4] = f.tint;
        data[o + 5] = f.phase;
      }

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniform2f(locRes, W, H);
      gl.uniform1f(locDpr, DPR);
      gl.uniform1f(locTime, time);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, STRIDE * 4, 0);
      gl.enableVertexAttribArray(locInfo);
      gl.vertexAttribPointer(locInfo, 4, gl.FLOAT, false, STRIDE * 4, 8);
      gl.drawArrays(gl.POINTS, 0, flakes.length);

      raf = requestAnimationFrame(frame);
    }

    function start() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = null; } }

    resize();
    start();
    canvas.dataset.snow = "webgl";

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", function (e) { pointerX = e.clientX / Math.max(1, W); }, { passive: true });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop(); else start();
    });
    return true;
  };
})();
