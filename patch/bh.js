/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

/* ===== 2.9 — موديل 3D: الثقب الأسود (الكنز bh-lens) =====
   مسار الضوء بيتحسب مرة واحدة في LUT، وبعد كده كل فريم تلوين رخيص.
   من غير ملف موديل ولا تكستشر — كله شيدر، فالحجم كيلوبايتات. */
(function () {
  'use strict';
  if (window.__bhLoaded) return;
  window.__bhLoaded = true;

  var VERT = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  // ---- مرة واحدة: مسار الضوء حوالين الثقب (Schwarzschild، Rs = 1) ----
  var MARCH = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform vec3 uCam, uR, uU, uF;',
    'uniform float uTan, uAsp, uIn, uOut, uDith;',
    'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'void main(){',
    '  vec2 uv = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;',
    '  vec3 dir = normalize(uF + uR * (uv.x * uTan * uAsp) + uU * (uv.y * uTan));',
    '  vec3 pos = uCam, vel = dir;',
    '  float b = length(cross(uCam, dir));',
    '  float hit = 0.0, rad = 0.0, az = 0.0, cov = 0.0;',
    '  if (b < uOut + 1.5 && dot(pos, vel) < 0.0) {',
    '    vec3 hh = cross(pos, vel); float h2 = dot(hh, hh);',
    '    for (int i = 0; i < 190; i++) {',
    '      float r = length(pos);',
    '      if (r < 1.0) break;',
    '      float dt = clamp(0.035 * r, 0.008, 1.0);',
    '      vec3 acc = -1.5 * h2 * pos / (r * r * r * r * r);',
    '      vec3 nv = vel + acc * dt;',
    '      vec3 np = pos + nv * dt;',
    '      if (pos.y * np.y < 0.0) {',
    '        float s = pos.y / (pos.y - np.y);',
    '        vec3 pp = mix(pos, np, s);',
    '        float rr = length(vec2(pp.x, pp.z));',
    '        if (rr > uIn - 0.45) {',
    '          hit = 1.0; rad = rr; az = atan(pp.z, pp.x);',
    '          cov = smoothstep(uIn - 0.7, uIn + 0.6, rr) * (1.0 - smoothstep(uOut - 2.4, uOut + 0.2, rr));',
    '          break;',
    '        }',
    '      }',
    '      pos = np; vel = nv;',
    '      if (r > 80.0) break;',
    '    }',
    '  }',
    '  float rn = clamp((rad - uIn) / (uOut - uIn), 0.0, 1.0);',
    '  float an = az / 6.2831853 + 0.5;',
    '  gl_FragColor = vec4(rn + uDith * (hash21(gl_FragCoord.xy) - 0.5),',
    '                      an + uDith * (hash21(gl_FragCoord.xy + 37.0) - 0.5), cov, hit);',
    '}'
  ].join('\n');

  // ---- كل فريم: تلوين القرص + عدسة النجوم + حلقة الفوتونات ----
  var SHADE = [
    'precision highp float;',
    'uniform sampler2D uLut;',
    'uniform vec2 uRes;',
    'uniform vec3 uCam, uR, uU, uF;',
    'uniform float uTan, uAsp, uIn, uOut, uT, uZoom, uRoll;',
    'uniform vec2 uLutTexel;',
    'const float BC = 2.5980762;',
    'float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float vn(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = h21(i), b = h21(i + vec2(1.0, 0.0)), c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'vec3 discCol(float rn, float rad, float az, vec3 p){',
    '  float spin = 5.2 / pow(rad, 1.5);',
    '  float a = az - uT * spin;',
    '  float lr = log(rad);',
    '  float w = 1.6 * sin(a * 1.3 + 0.7) + 0.9 * sin(a * 3.1 - 1.9);',
    '  float n = 0.50 * vn(vec2(a * 4.2 + lr * 1.6, lr * 9.0 + w))',
    '          + 0.32 * vn(vec2(a * 12.0 - lr * 3.0, lr * 23.0 + 7.0 + w * 1.7))',
    '          + 0.18 * vn(vec2(a * 29.0 + lr * 5.0, lr * 52.0 + 2.0 - w));',
    '  n = pow(clamp(0.18 + 1.35 * n, 0.0, 1.8), 2.0);',
    '  float bright = pow(uIn / rad, 1.45);',
    '  float edge = smoothstep(0.0, 0.06, rn) * (1.0 - smoothstep(0.55, 1.0, rn));',
    '  vec3 hot = vec3(0.95, 0.98, 1.0);',
    '  vec3 mid = vec3(0.72, 0.84, 0.98);',
    '  vec3 cool = vec3(0.10, 0.13, 0.22);',
    '  vec3 c = mix(hot, mid, smoothstep(0.0, 0.40, rn));',
    '  c = mix(c, cool, smoothstep(0.40, 1.0, rn));',
    '  vec3 vdir = normalize(cross(vec3(0.0, 1.0, 0.0), p));',
    '  float ct = dot(vdir, normalize(uCam - p));',
    '  float beta = 0.44;',
    '  float dop = pow(1.0 / max(0.35, 1.0 - beta * ct), 2.4) * (1.0 + 0.55 * ct);',
    '  vec3 tint = mix(vec3(0.66, 0.76, 0.92), vec3(0.96, 0.99, 1.0), clamp(ct * 1.2, 0.0, 1.0));',
    '  return c * tint * bright * n * edge * dop * 2.0;',
    '}',
    'vec3 bend(vec3 d, float b){',
    '  float a = 2.0 / max(b, BC);',
    '  a = min(a * (1.0 + 0.42 * max(0.0, 4.2 - b)), 2.4);',
    '  vec3 toBH = normalize(-uCam);',
    '  vec3 n = cross(d, toBH);',
    '  float nl = length(n);',
    '  if (nl < 1e-4) return d;',
    '  n /= nl;',
    '  float ca = cos(a), sa = sin(a);',
    '  return normalize(d * ca + cross(n, d) * sa);',
    '}',
    'vec3 sky(vec3 d){',
    '  float th = atan(d.z, d.x), ph = asin(clamp(d.y, -1.0, 1.0));',
    '  vec2 g = vec2(th, ph) * 150.0;',
    '  vec2 id = floor(g), f = fract(g) - 0.5;',
    '  float h = h21(id);',
    '  float st = 0.0;',
    '  if (h > 0.966) {',
    '    vec2 off = (vec2(h21(id + 3.1), h21(id + 8.7)) - 0.5) * 0.62;',
    '    float dd = length(f - off);',
    '    st = exp(-dd * dd * 620.0) * (0.18 + 0.82 * h21(id + 5.5));',
    '  }',
    '  float band = vn(vec2(th * 1.6, ph * 5.0)) * vn(vec2(th * 3.1, ph * 2.0));',
    '  vec3 col = vec3(st) * vec3(0.93, 0.96, 1.0);',
    '  col += vec3(0.05, 0.055, 0.085) * band * 0.55;',
    '  col += vec3(0.012, 0.014, 0.022);',
    '  return col;',
    '}',
    'void main(){',
    '  vec2 uv = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;',
    '  float c = cos(uRoll), s = sin(uRoll);',
    '  vec2 q = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y) / uZoom;',
    '  vec3 dir = normalize(uF + uR * (q.x * uTan * uAsp) + uU * (q.y * uTan));',
    '  float b = length(cross(uCam, dir));',
    '  vec2 luv = q * 0.5 + 0.5;',
    '  vec4 L = texture2D(uLut, luv);',
    '  vec2 tx = uLutTexel;',
    '  float ca = L.b;',
    '  float cb = texture2D(uLut, luv + vec2(tx.x * 1.6, 0.0)).b;',
    '  float cc = texture2D(uLut, luv + vec2(0.0, tx.y * 1.6)).b;',
    '  float cd = texture2D(uLut, luv + tx * 0.8).b;',
    '  float cov = (ca * 2.0 + cb + cc + cd) * 0.2;',
    '  float pw = 0.0065;',
    '  float sh = 1.0 - smoothstep(BC * (1.0 - pw), BC * (1.0 + pw), b);',
    '  float lit = 1.0 - sh;',
    '  cov = smoothstep(0.06, 0.55, cov) * step(0.02, L.a);',
    '  float rn = clamp(L.r, 0.0, 1.0), rad = mix(uIn, uOut, rn), az = (L.g - 0.5) * 6.2831853;',
    '  vec3 p = vec3(rad * cos(az), 0.0, rad * sin(az));',
    '  vec3 skyc = sky(bend(dir, b)) * lit;',
    '  vec3 col = mix(skyc, discCol(rn, rad, az, p), cov);',
    '  float ring = exp(-pow((b - BC) / 0.042, 2.0));',
    '  col += vec3(0.94, 0.97, 1.0) * ring * 1.05 * (1.0 - cov);',
    '  col += vec3(0.60, 0.74, 0.95) * exp(-pow((b - BC) / 0.75, 2.0)) * 0.13 * lit;',
    '  col = vec3(1.0) - exp(-col * 1.55);',
    '  col = pow(col, vec3(0.86));',
    '  float vig = smoothstep(1.55, 0.35, length(uv * vec2(0.92, 1.0)));',
    '  col *= mix(0.72, 1.0, vig);',
    '  col += (h21(gl_FragCoord.xy + fract(uT) * 91.7) - 0.5) * 0.014;',
    '  col += (h21(gl_FragCoord.yx * 1.7 + 13.0) - 0.5) * 0.006;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var st = { gl: null, ok: false, open: false, lut: null, fbo: null, progM: null, progS: null,
             quad: null, W: 0, H: 0, LW: 0, LH: 0, raf: 0, t0: 0, fixedTime: null, el: null };

  // هندسة المشهد: كاميرا ثابتة، القرص من ٣ لـ ١٣ نصف قطر شفارتزشيلد
  var CAM = (function () {
    var D = 20.0, el = 5.0 * Math.PI / 180;
    var pos = [0, Math.sin(el) * D, Math.cos(el) * D];
    var L = Math.hypot(pos[1], pos[2]);
    var f = [-pos[0] / L, -pos[1] / L, -pos[2] / L];
    var r = [-f[2], 0, f[0]]; var rl = Math.hypot(r[0], r[2]); r = [r[0] / rl, 0, r[2] / rl];
    var u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    var pit = -1.0 * Math.PI / 180, cp = Math.cos(pit), sp = Math.sin(pit);
    var f2 = [f[0] * cp + u[0] * sp, f[1] * cp + u[1] * sp, f[2] * cp + u[2] * sp];
    var u2 = [u[0] * cp - f[0] * sp, u[1] * cp - f[1] * sp, u[2] * cp - f[2] * sp];
    return { pos: pos, r: r, u: u2, f: f2, tan: Math.tan(19 * Math.PI / 180), din: 3.0, dout: 12.0 };
  })();

  function glInit(cv) {
    var gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false,
      stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
      || cv.getContext('experimental-webgl');
    if (!gl) return null;
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('bh shader', gl.getShaderInfoLog(s)); return null;
      }
      return s;
    }
    function prog(vs, fs) {
      var p = gl.createProgram();
      var a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
      if (!a || !b) return null;
      gl.attachShader(p, a); gl.attachShader(p, b);
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('bh link', gl.getProgramInfoLog(p)); return null;
      }
      return p;
    }
    st.progM = prog(VERT, MARCH);
    st.progS = prog(VERT, SHADE);
    if (!st.progM || !st.progS) return null;
    var q = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, q);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    st.quad = q;
    st.gl = gl;
    return gl;
  }

  function uni(gl, p, n) { return gl.getUniformLocation(p, n); }

  function setCam(gl, p) {
    gl.uniform3fv(uni(gl, p, 'uCam'), CAM.pos);
    gl.uniform3fv(uni(gl, p, 'uR'), CAM.r);
    gl.uniform3fv(uni(gl, p, 'uU'), CAM.u);
    gl.uniform3fv(uni(gl, p, 'uF'), CAM.f);
    gl.uniform1f(uni(gl, p, 'uTan'), CAM.tan);
    gl.uniform1f(uni(gl, p, 'uAsp'), st.W / st.H);
    gl.uniform1f(uni(gl, p, 'uIn'), CAM.din);
    gl.uniform1f(uni(gl, p, 'uOut'), CAM.dout);
    gl.uniform2f(uni(gl, p, 'uRes'), st.W, st.H);
  }

  function buildLut() {
    var gl = st.gl;
    st.LW = st.W;
    st.LH = st.H;
    if (st.lut) gl.deleteTexture(st.lut);
    if (st.fbo) gl.deleteFramebuffer(st.fbo);
    var hf = null;
    if (!st.hfChecked) {
      st.hfChecked = true;
      if (window.__bhNoHalf) { st.hfType = 0; return buildLut(); }
      var e1 = gl.getExtension('OES_texture_half_float');
      var e2 = gl.getExtension('OES_texture_half_float_linear');
      var e3 = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('WEBGL_color_buffer_float');
      st.hfType = (e1 && e2 && e3) ? e1.HALF_FLOAT_OES : 0;
    }
    if (st.hfType) hf = st.hfType;
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hf) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, st.LW, st.LH, 0, gl.RGBA, hf, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, st.LW, st.LH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    var fbs = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (fbs !== gl.FRAMEBUFFER_COMPLETE && hf) {
      st.hfType = 0;
      gl.deleteTexture(tex); gl.deleteFramebuffer(fb);
      return buildLut();
    }
    gl.viewport(0, 0, st.LW, st.LH);
    gl.useProgram(st.progM);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    setCam(gl, st.progM);
    gl.uniform2f(uni(gl, st.progM, 'uRes'), st.LW, st.LH);
    gl.uniform1f(uni(gl, st.progM, 'uDith'), hf ? 0.0 : (1.0 / 255.0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    st.lut = tex; st.fbo = fb;
  }

  function drawShade(t) {
    var gl = st.gl; if (!gl) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, st.W, st.H);
    gl.useProgram(st.progS);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    setCam(gl, st.progS);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, st.lut);
    gl.uniform1i(uni(gl, st.progS, 'uLut'), 0);
    gl.uniform1f(uni(gl, st.progS, 'uT'), t);
    gl.uniform1f(uni(gl, st.progS, 'uZoom'), 1.0 + 0.035 * Math.sin(t * 0.21));
    gl.uniform1f(uni(gl, st.progS, 'uRoll'), 0.022 * Math.sin(t * 0.13));
    gl.uniform2f(uni(gl, st.progS, 'uLutTexel'), 1 / st.LW, 1 / st.LH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now) {
    if (!st.open) return;
    var t = st.fixedTime != null ? st.fixedTime : (now - st.t0) / 1000;
    drawShade(t);
    st.raf = requestAnimationFrame(loop);
  }

  function css() {
    if (document.getElementById('bh-css')) return;
    var s = document.createElement('style'); s.id = 'bh-css';
    s.textContent = [
      '#bhview{position:fixed;top:0;right:0;bottom:0;left:0;z-index:88;display:none;background:#000;overflow:hidden}',
      'body.bhopen #bhview{display:block}',
      '#bhcv{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%;display:block}',
      '.bh-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:linear-gradient(180deg,rgba(0,0,0,.85),rgba(0,0,0,0));pointer-events:none}',
      '.bh-ttl{flex:1 1 auto;color:#F2E4C0;font-size:13px;line-height:1.35;text-shadow:0 2px 10px #000}',
      '.bh-ttl b{display:block;font-size:16px;color:#FFD9A0}',
      '.bh-x{pointer-events:auto;width:34px;height:34px;border-radius:50%;border:1px solid #4a3d26;background:rgba(18,13,7,.85);color:#E8D9AE;font-size:15px;font-family:inherit}',
      '.bh-bot{position:absolute;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:11px 12px;border:1px solid #4a3d26;border-radius:16px;background:linear-gradient(180deg,rgba(26,19,11,.90),rgba(8,6,3,.94));backdrop-filter:blur(6px)}',
      '.bh-cap{color:#D9C8A2;font-size:12px;line-height:1.55;margin-bottom:9px}',
      '.bh-acts{display:flex;gap:7px}',
      '.bh-acts .vc-b{flex:1 1 auto;padding:10px 4px;border-radius:11px;border:1px solid #3b3122;background:#171208;color:#E8D9AE;font-family:inherit;font-size:11px;text-align:center;text-decoration:none;display:block;line-height:1.3}',
      '.bh-acts .vc-b.main{background:linear-gradient(180deg,#E8C766,#C9A438);color:#1a1408;font-weight:700;border-color:#E8C766}',
      '.bh-acts .vc-b.done{background:#1d2a1a;border-color:#3d5a35;color:#B9E3A4;font-weight:700}',
      '.bh-load{position:absolute;top:0;right:0;bottom:0;left:0;display:flex;align-items:center;justify-content:center;color:#C9B489;font-size:13px;letter-spacing:.3px}',
      '.bh-tag{position:absolute;top:calc(52px + env(safe-area-inset-top,0px));right:12px;font-size:10.5px;color:#8E7C57;border:1px solid #3b3122;border-radius:9px;padding:3px 7px;background:rgba(10,8,4,.7)}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'[+d]; });
  }

  function buildDom() {
    if (st.el) return st.el;
    css();
    var d = document.createElement('section');
    d.id = 'bhview';
    d.setAttribute('aria-label', 'موديل الثقب الأسود');
    d.innerHTML = '<canvas id="bhcv"></canvas>'
      + '<div class="bh-load" id="bh-load">بجهّز الموديل…</div>'
      + '<div class="bh-top"><div class="bh-ttl"><b>أفق الحدث</b>الثقب الأسود يلوي ضوء ما خلفه</div>'
      + '<button class="bh-x" id="bh-x" type="button" aria-label="إغلاق">\u2715</button></div>'
      + '<div class="bh-tag">موديل ثلاثي الأبعاد \u00b7 شيدر</div>'
      + '<div class="bh-bot"><div class="bh-cap" id="bh-cap"></div>'
      + '<div class="bh-acts"><button class="vc-b main" id="bh-claim" type="button">خد الإنجاز</button>'
      + '<button class="vc-b" id="bh-play" type="button">الفيديو</button>'
      + '<a class="vc-b" id="bh-src" href="#" target="_blank" rel="noopener" style="display:none">المصدر العلمي</a></div></div>';
    document.body.appendChild(d);
    st.el = d;
    d.querySelector('#bh-x').onclick = function () { close(); };
    d.querySelector('#bh-play').onclick = function () {
      var t = st.tre;
      close();
      if (t && window.LBTR && window.LBTR.play) window.LBTR.play(t.videoId);
    };
    d.querySelector('#bh-claim').onclick = function () {
      var t = st.tre;
      if (!t || !window.LBTR) return;
      window.LBTR.setCur(t);
      window.LBTR.claim();
      paintClaim();
    };
    return d;
  }

  function paintClaim() {
    var b = document.getElementById('bh-claim');
    if (!b) return;
    var t = st.tre;
    var done = !!(t && window.LBTR && window.LBTR.ach() && window.LBTR.ach()[t.achievement.id]);
    b.textContent = done ? 'الإنجاز معاك \u2713' : 'خد الإنجاز';
    b.className = 'vc-b' + (done ? ' done' : ' main');
  }

  function sizeUp(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(240, Math.round(cv.clientWidth * dpr));
    var h = Math.max(240, Math.round(cv.clientHeight * dpr));
    if (w > 1000) { h = Math.round(h * 1000 / w); w = 1000; }
    cv.width = w; cv.height = h;
    st.W = w; st.H = h;
  }

  function flush() {
    var gl = st.gl;
    if (!gl) return;
    var px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  function open(tre) {
    st.tre = tre;
    buildDom();
    document.body.classList.add('bhopen');
    st.open = true;
    try { console.log('[bh] open id=' + (tre && tre.id)); } catch (e) {}
    var cv = document.getElementById('bhcv');
    var load = document.getElementById('bh-load');
    var cap = document.getElementById('bh-cap');
    var src = document.getElementById('bh-src');
    if (src) {
      var su = tre && tre.place_source && /^https:\/\//.test(tre.place_source.url) ? tre.place_source.url : '';
      if (su) { src.href = su; src.style.display = ''; } else { src.style.display = 'none'; }
    }
    if (cap) cap.textContent = (tre && tre.quote) ? ('\u00ab' + tre.quote + '\u00bb') : '';
    paintClaim();
    if (load) { load.textContent = 'بجهّز الموديل\u2026'; load.style.display = 'flex'; }
    if (!st.gl) {
      sizeUp(cv);
      if (!glInit(cv)) {
        if (load) load.textContent = 'جهازك مش بيدعم WebGL \u2014 الموديل مش هيشتغل هنا.';
        return;
      }
      st.ok = true;
    } else {
      sizeUp(cv);
    }
    st.fixedTime = null;
    st.t0 = performance.now();
    var go = function () {
      var t0 = performance.now();
      try { buildLut(); flush(); } catch (e) { console.error(e); }
      st.buildMs = Math.round(performance.now() - t0);
      if (load) load.style.display = 'none';
      drawShade(0);
      st.t0 = performance.now();
      cancelAnimationFrame(st.raf);
      st.raf = requestAnimationFrame(loop);
    };
    // حارس: لو البانل اتفتح بلا حجم (WebView قديم / CSS مش مدعوم) نبان على الشاشة بدل صفحة ساكنة
    setTimeout(function () {
      var d = st.el;
      if (!d) return;
      var h = d.offsetHeight, w = d.offsetWidth;
      try { console.log('[bh] size ' + w + 'x' + h + ' gl=' + !!st.gl + ' ok=' + !!st.ok); } catch (e) {}
      if (!w || !h) {
        d.style.top = '0'; d.style.left = '0'; d.style.right = '0'; d.style.bottom = '0';
        d.style.width = '100%'; d.style.height = '100%';
        if (load) { load.style.display = 'flex'; load.textContent = 'الموديل مش قادر يفتح على الجهاز ده (البانل بلا حجم).'; }
        var fix = document.getElementById('bh-fix');
        if (!fix) {
          fix = document.createElement('div');
          fix.id = 'bh-fix';
          fix.setAttribute('style', 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:9999;background:#0b0b0d;color:#E8D9AE;font-family:inherit;font-size:14px;line-height:1.8;padding:24px;display:flex;align-items:center;justify-content:center;text-align:center');
          fix.textContent = 'موديل أفق الحدث مش قادر يفتح على الجهاز ده. جرّب تحديث تطبيق WebView من المتجر.';
          document.body.appendChild(fix);
        }
      }
    }, 260);
    setTimeout(go, 60);
  }

  function close() {
    st.open = false;
    cancelAnimationFrame(st.raf);
    document.body.classList.remove('bhopen');
    if (window.LBTR && window.LBTR.renderCab) window.LBTR.renderCab();
  }

  window.openBH = open;
  window.open_bh = open;
  window.closeBH = close;
  window.__bhSetTime = function (t) { st.fixedTime = t; drawShade(t); };
  window.__bhInfo = function () { return { w: st.W, h: st.H, lw: st.LW, lh: st.LH, ok: !!st.ok, ms: st.buildMs || 0, halfFloat: !!st.hfType }; };
  window.__bhBench = function (n) {
    var t0 = performance.now();
    for (var i = 0; i < n; i++) drawShade(1.0 + i * 0.05);
    flush();
    return Math.round((performance.now() - t0) / n * 10) / 10;
  };

  window.addEventListener('resize', function () {
    if (!st.open || !st.gl) return;
    var cv = document.getElementById('bhcv');
    sizeUp(cv); buildLut(); drawShade(st.fixedTime != null ? st.fixedTime : 0);
  });
})();
