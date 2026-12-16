/*
 * Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
 * This file is part of LampBook, proprietary software.
 * Copying, modification or distribution without written permission is prohibited.
 * See the LICENSE file in the repository root. Contact: omegasong9@gmail.com
 */

/* LampBook 2.9 — «وضع السطح»: التكبير من المدار لحد المليمتر.
   السطح بيتحسب في شيدر على الـGPU: تدرّج كبير بـfBm، حصى بـWorley (cellular)،
   وفوهات بتوزيع شبه-Poisson — مفيش شبكة تكرار. التفاصيل مولّدة ومكتوب على الشاشة. */
(function () {
  var ARD = '٠١٢٣٤٥٦٧٨٩';
  function ar(s) { return String(s).replace(/[0-9]/g, function (d) { return ARD[+d]; }); }

  var PAL = {
    rock:  [[0.50, 0.495, 0.475], [0.20, 0.196, 0.188], [0.80, 0.79, 0.76]],
    sand:  [[0.68, 0.48, 0.33], [0.34, 0.22, 0.14], [0.88, 0.70, 0.50]],
    water: [[0.10, 0.29, 0.42], [0.03, 0.13, 0.22], [0.42, 0.66, 0.76]],
    ice:   [[0.79, 0.83, 0.86], [0.55, 0.64, 0.70], [0.96, 0.98, 1.0]]
  };
  var KIND = {
    moon: 'rock', mercury: 'rock', ceres: 'rock', callisto: 'rock',
    venus: 'sand', mars: 'sand', io: 'sand', titan: 'sand',
    earth: 'water', europa: 'ice', ganymede: 'ice', triton: 'ice', pluto: 'ice'
  };
  var WMIN = 0.0055, WMAX = 60000, ENTER_M = 200000, EXIT_W = 150000;

  var ov, cv, gl, prog, U = {}, elName, elScale, btnBack;
  var mark = [0, 0, 0];
  var perf = false, lastMs = 0;
  var on = false, blending = false, blendT0 = 0, W = 20000, Wt = 20000, jumping = false, lastT = 0;
  var kind = 'rock', bodyName = '', dirty = true, lastDraw = 0, frames = 0, CW = 1, CH = 1;

  var VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;uniform float uW;uniform float uMpp;uniform vec2 uCam;uniform float uT;uniform int uKind;',
    'uniform vec3 uBase;uniform vec3 uDark;uniform vec3 uLight;uniform vec2 uMark;uniform float uMarkR;',
    'float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'vec2 h22(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}',
    'float h31(vec3 p){p=fract(p*0.3183099+vec3(0.11,0.23,0.37));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}',
    'float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);',
    ' float a=h31(i),b=h31(i+vec3(1,0,0)),c=h31(i+vec3(0,1,0)),d=h31(i+vec3(1,1,0));',
    ' float e=h31(i+vec3(0,0,1)),g=h31(i+vec3(1,0,1)),k=h31(i+vec3(0,1,1)),l=h31(i+vec3(1,1,1));',
    ' return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),mix(mix(e,g,f.x),mix(k,l,f.x),f.y),f.z);}',
    'float fbm(vec3 p){float v=0.0,a=0.55;for(int i=0;i<3;i++){v+=a*vn(p);p*=2.13;a*=0.5;}return v;}',
    // حصاة: خلية واحدة مركزها عشوائي، بشكل وحجم مختلفين — ارتفاع بيتخلط بنعومة، مفيش خطوط حواف
    'float grain(vec2 p){vec2 n=floor(p),f=fract(p);float acc=0.0,ws=0.0;',
    ' for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){',
    '  vec2 g=vec2(float(i),float(j));vec2 c0=n+g;vec2 o=h22(c0);vec2 r=g+o-f;',
    '  float a=h21(c0+17.1)*6.2831;',
    '  float ca=cos(a),sa=sin(a);',
    '  vec2 rr=vec2(r.x*ca-r.y*sa,r.x*sa+r.y*ca);',
    '  rr.x*=0.62+0.85*h21(c0+41.1);',
    '  float sc=0.50+1.00*h21(c0+29.3);',
    '  float d=length(rr)/sc;',
    '  float w=exp(-12.0*d*d);',
    '  acc+=w*(1.0-d*0.85)*(0.30+h21(c0+5.0));',
    '  ws+=w;}',
    ' return acc/max(ws,1e-4);}',
    // فوهة: قاع مقعّر وحافة مرتفعة، مركزها جوّا الخلية
    'float crat(vec2 p){vec2 n=floor(p),f=fract(p);float h=0.0;',
    ' for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){',
    '  vec2 g=vec2(float(i),float(j));vec2 c0=n+g;',
    '  if(h21(c0+19.7)>0.60) continue;',
    '  vec2 o=h22(c0+7.3);',
    '  float rad=0.16+pow(h21(c0+3.1),2.0)*0.34;',
    '  float ero=h21(c0+41.3);',
    '  vec2 c=g+vec2(0.15)+o*0.70;',
    '  float d=length(f-c)/rad;',
    '  float bowl=(d<1.0)?((d*d-1.0)*(0.85-0.42*ero)):0.0;',
    '  float rw=0.055+0.17*ero;',
    '  float rim=exp(-pow((d-0.98)/rw,2.0))*(0.22-0.13*ero);',
    '  h+=bowl+rim;}',
    ' return h;}',
    /* ===== حصى Voronoi جيبي، بمشتقة مغلقة =====
       كل خلية نقطة عشوائية جوّاها؛ الحبيبة وشها مستوي بميل عشوائي وارتفاع عشوائي،
       والحافة بتطلع من F2-F1 فبتكون غير منتظمة ومتلامسة ومحشورة (مفيش قبعات ولا خرز).
       الميل تحليلي: داخل الخلية h = A*(t·(p-site) + off) فـ ∇h = A*t بالظبط —
       مفيش eps ومفيش dFdx (السياق WebGL1 ومش بيدعم GL_OES_standard_derivatives).
       الأحجام مثبتة على الأرض: ١٠ طبقات من ٢ مم لحد ~٧٠ م، وبنسبة ٣.٢× بين الطبقات. */
    'float gEdge=1.0;float gE=1.0;',
    'vec4 cellH(vec2 p){',
    ' vec2 n=floor(p),f=fract(p);',
    ' float F1=9.0,F2=9.0;vec2 bd=vec2(0.0),bid=vec2(0.0);',
    ' for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){',
    '  vec2 g=vec2(float(i),float(j));',
    '  vec2 o=h22(n+g);',
    '  vec2 r=g+o-f;',
    '  float d=dot(r,r);',
    '  if(d<F1){F2=F1;F1=d;bd=r;bid=n+g;}else if(d<F2){F2=d;}',
    ' }',
    ' gE=sqrt(F2)-sqrt(F1);',
    ' vec2 t=(h22(bid+3.3)-0.5)*2.0;',
    ' float off=(h21(bid+9.1)-0.5)*0.9;',
    ' float u=dot(t,bd)+off;',
    ' return vec4(u,t.x,t.y,h21(bid+7.7));',
    '}',
    'float Hfbm(vec2 w){',
    ' float h=fbm(vec3(w/1400.0,1.7))*1400.0*0.018;',
    ' h+=fbm(vec3(w/90.0,4.3))*90.0*0.030;',
    ' return h;}',
    'vec4 H(vec2 w,float W){',
    ' vec4 acc=vec4(0.0);',
    ' float s=0.0003;float bestD=1e9;',
    ' for(int k=0;k<11;k++){',
    '  float v=smoothstep(W/60.0,W/16.0,s)*(1.0-smoothstep(W*0.45,W*1.3,s));',
    '  if(v>0.02){',
    '   vec4 c=cellH(w/s+vec2(float(k)*11.3,float(k)*5.7));',
    '   float amp=s*0.11*v;',
    '   float dd=abs(s-uW/14.0);',
    '   if(dd<bestD){bestD=dd;gEdge=gE;}',
    '   acc.x+=c.x*amp;',
    '   acc.y+=c.y*(amp/s);',
    '   acc.z+=c.z*(amp/s);',
    '   acc.w=max(acc.w,c.w*v);',
    '  }',
    '  s*=3.2;}',
    ' return acc;}',
    'void main(){',
    ' vec2 w=(gl_FragCoord.xy-0.5*uRes)*uMpp+uCam;',
    ' float eps=2.0*uMpp;',
    ' vec4 Ag=H(w,uW);',
    ' float hf=Hfbm(w),hfx=Hfbm(w+vec2(eps,0.0)),hfy=Hfbm(w+vec2(0.0,eps));',
    ' float h0=Ag.x+hf;',
    ' float dhdx=Ag.y+(hf-hfx)/eps;',
    ' float dhdy=Ag.z+(hf-hfy)/eps;',
    ' float slope=2.2;',
    ' vec3 nrm=normalize(vec3(-slope*dhdx,-slope*dhdy,1.0));',
    ' vec3 L=normalize(vec3(-0.88,0.20,0.40));',
    ' float lit=clamp(dot(nrm,L),0.0,1.0);',
    ' float rough=mix(fbm(vec3(w/45.0,5.3)),Ag.w,0.45);',                     // بقع تراب/صخر، مثبتة على الأرض
    ' float reg=fbm(vec3(w/620.0,9.1));',
    ' float ao=clamp(0.80+(reg-0.5)*0.34+h0*0.05,0.0,1.0);',
    ' float v=clamp(lit*0.72*ao+0.20,0.0,1.0);',
    ' vec3 col=mix(uDark,uBase,smoothstep(0.02,0.62,v));',
    ' col=mix(col,uLight,smoothstep(0.66,1.02,v));',
    ' col*=mix(0.86,1.10,smoothstep(0.34,0.72,rough));',
    ' col*=mix(0.78,1.16,Ag.w);',
    ' col*=mix(0.62,1.0,smoothstep(0.0,0.13,gEdge));',
    ' if(uKind==2){',
    '  float rip=sin((w.x*1.7+w.y*0.9)+fbm(vec3(w/26.0,uT*0.25))*5.0+uT*0.8);',
    '  col+=0.05*rip*vec3(0.65,0.85,1.0);',
    ' }',
    ' if(uMarkR>0.0){',                     // علامة اختبار: دايرة بإحداثي أرضي ثابت
    '  float dm=length(w-uMark);',
    '  if(dm<uMarkR) col=mix(col,vec3(0.98,0.80,0.18),0.42);',
    '  else if(dm<uMarkR*1.18) col=vec3(0.03,0.03,0.03);',
    ' }',
    ' vec2 uv=(gl_FragCoord.xy-0.5*uRes)/uRes.y;',
    ' float vig=smoothstep(1.18,0.28,length(uv*vec2(0.62,1.0)));',
    ' col*=mix(0.62,1.0,vig);',
    ' gl_FragColor=vec4(col,1.0);',
    '}'
  ].join('\n');

  function initGL() {
    var opts = { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true };
    gl = cv.getContext('webgl2', opts) || cv.getContext('webgl', opts);
    if (!gl) return false;
    function sh(t, src) {
      var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error('shader: ' + gl.getShaderInfoLog(s)); return null; }
      return s;
    }
    var vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error('link: ' + gl.getProgramInfoLog(prog)); return false; }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uW', 'uMpp', 'uCam', 'uT', 'uKind', 'uBase', 'uDark', 'uLight', 'uMark', 'uMarkR'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    return true;
  }

  var CSS = [
    '#surf{position:fixed;inset:0;z-index:46;opacity:0;pointer-events:none;background:#070605}',
    '#surf.on{pointer-events:auto}',
    '#surf canvas{position:absolute;inset:0;width:100%;height:100%;display:block}',
    '#surf .sf-top{position:absolute;top:0;left:0;right:0;padding:10px 14px 26px;background:linear-gradient(180deg,rgba(7,6,5,.86),rgba(7,6,5,0));display:flex;align-items:flex-start;gap:8px}',
    '#surf .sf-nm{font-size:12.5px;color:#EFE3C6;font-weight:700;line-height:1.5}',
    '#surf .sf-nm i{display:block;font-style:normal;font-size:10px;color:#A99772;font-weight:400;margin-top:2px}',
    '#surf .sf-x{margin-inline-start:auto;flex:0 0 auto;width:32px;height:32px;border-radius:10px;border:1px solid #3a3021;background:rgba(12,10,7,.8);color:#D9C79E;font-size:14px;font-family:inherit}',
    '#surf .sf-bot{position:absolute;bottom:0;left:0;right:0;padding:26px 14px calc(14px + env(safe-area-inset-bottom,0px));background:linear-gradient(0deg,rgba(7,6,5,.9),rgba(7,6,5,0));display:flex;flex-direction:column;gap:9px}',
    '#surf .sf-row{display:flex;align-items:center;gap:8px}',
    '#surf .sf-scale{display:flex;align-items:center;gap:7px;color:#E4D7B8;font-size:11px;background:rgba(10,8,5,.6);border:1px solid #2c2417;border-radius:8px;padding:4px 9px}',
    '#surf .sf-scale i{display:block;height:2px;width:64px;background:#D9B44A;border-radius:1px}',
    '#surf .sf-note{font-size:9.5px;color:#8C8069;line-height:1.6;background:rgba(10,8,5,.6);border:1px solid #241d13;border-radius:8px;padding:4px 8px}',
    '#surf .sf-jump{border:1px solid #4a3d26;background:linear-gradient(180deg,#1b1509,#100c07);color:#E8C766;font-family:inherit;font-size:11px;border-radius:9px;padding:7px 11px;white-space:nowrap}',
    '#surf .sf-hint{font-size:9.5px;color:#6E6455;text-align:center}'
  ].join('\n');

  function build() {
    if (ov) return;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    ov = document.createElement('div');
    ov.id = 'surf';
    ov.innerHTML =
      '<canvas id="surfcv"></canvas>' +
      '<div class="sf-top"><div class="sf-nm" id="sf-nm">سطح</div>' +
      '<button class="sf-x" id="sf-x" type="button" aria-label="رجوع للفضاء">↩</button></div>' +
      '<div class="sf-bot">' +
      '<div class="sf-row"><div class="sf-scale"><i></i><span id="sf-len">—</span></div>' +
      '<button class="sf-jump" id="sf-jump" type="button">⤓ لـ المليمتر</button></div>' +
      '<div class="sf-note">التفاصيل اللي تحت الكيلومتر <b>مولّدة</b> على الجهاز — مفيش صور حقيقية بالمقياس ده. الأرقام في المقياس حقيقية.</div>' +
      '<div class="sf-hint">اسحب بإصبعين للتكبير والتصغير · ↩ ترجع للفضاء</div>' +
      '</div>';
    document.body.appendChild(ov);
    cv = ov.querySelector('#surfcv');
    elName = ov.querySelector('#sf-nm'); elScale = ov.querySelector('#sf-len');
    btnBack = ov.querySelector('#sf-x');
    if (!initGL()) console.error('lbSurface: no WebGL');

    btnBack.addEventListener('click', function (e) { e.stopPropagation(); close(); });
    ov.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== ov) {
        if (t.id === 'sf-jump') { e.stopPropagation(); jumping = true; Wt = WMIN; return; }
        if (t.id === 'sf-x') { e.stopPropagation(); close(); return; }
        t = t.parentNode;
      }
    }, false);
    function stop(e) { e.stopPropagation(); }
    ['pointerdown', 'pointerup', 'pointermove', 'click'].forEach(function (n) {
      ov.addEventListener(n, stop, { passive: true });
    });
    ov.addEventListener('wheel', function (e) {
      e.preventDefault(); e.stopPropagation();
      jumping = false;
      zoom(Math.pow(0.72, e.deltaY > 0 ? -1 : 1));
    }, { passive: false });
    var pd = 0;
    ov.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2) {
        e.preventDefault(); e.stopPropagation();
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        // بصّبعين: كل ما تفتحهم أكتر تقرّب — zoom بيضرب العرض في f، فالمطلوب pd/d مش d/pd
        if (pd) { jumping = false; zoom(pd / d); }
        pd = d;
      }
    }, { passive: false });
    ov.addEventListener('touchend', function () { pd = 0; }, { passive: true });
    resize();
  }

  function resize() {
    if (!cv) return;
    CW = cv.clientWidth || 1; CH = cv.clientHeight || 1;
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);   // الشيدر لكل بكسل: منخفّضش الجودة على حساب السرعة
    cv.width = Math.round(CW * dpr); cv.height = Math.round(CH * dpr);
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
    dirty = true;
  }

  function zoom(f) {
    Wt = Math.max(WMIN, Math.min(WMAX, Wt * f));
    if (Wt > EXIT_W) close();
  }

  function clampW(m) { return Math.max(WMIN, Math.min(60000, m)); }

  function open(o) {
    build();
    if (!ov) return;
    bodyName = o.name || '';
    kind = KIND[o.id] || 'rock';
    on = true; blending = true; jumping = false; blendT0 = performance.now();
    W = Wt = clampW(Math.max(1, o.altM) * 0.9);
    ov.style.opacity = '0';
    ov.classList.remove('on');
    dirty = true;
    elName.innerHTML = 'سطح ' + bodyName + '<i>وضع السطح — لحد المليمتر</i>';
  }

  function close() {
    if (!on) return;
    on = false; blending = false; jumping = false;
    ov.classList.remove('on');
    ov.style.opacity = '0';
    if (window.lbSurfExit) { try { window.lbSurfExit(); } catch (e) {} }
  }

  function fmt(m) {
    if (m >= 1000) return ar((m / 1000).toFixed(m >= 10000 ? 0 : 1)) + ' كم';
    if (m >= 1) return ar(m.toFixed(m >= 10 ? 0 : 1)) + ' م';
    if (m >= 0.01) return ar((m * 100).toFixed(m >= 0.1 ? 0 : 1)) + ' سم';
    return ar((m * 1000).toFixed(1)) + ' مم';
  }

  function draw(now) {
    if (!gl || !prog) return;
    var pal = PAL[kind] || PAL.rock;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.useProgram(prog);
    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform1f(U.uW, W);
    gl.uniform1f(U.uMpp, W / Math.max(1, CW));
    gl.uniform2f(U.uCam, 0, 0);
    gl.uniform2f(U.uMark, mark[0], mark[1]);
    gl.uniform1f(U.uMarkR, mark[2]);
    gl.uniform1f(U.uT, now / 1000);
    gl.uniform1i(U.uKind, kind === 'water' ? 2 : 0);
    gl.uniform3fv(U.uBase, pal[0]);
    gl.uniform3fv(U.uDark, pal[1]);
    gl.uniform3fv(U.uLight, pal[2]);
    var t0 = perf ? performance.now() : 0;
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perf) { gl.finish(); lastMs = performance.now() - t0; }
    elScale.textContent = fmt(W * (64 / CW));
  }

  function loop(now) {
    frames++;
    var dt = lastT ? Math.min(200, now - lastT) : 16; lastT = now;
    requestAnimationFrame(loop);                     // الحلقة مستمرة دايماً، مهما حصل في الرسم
    if (!on) return;
    if (blending) {
      var a = Math.min(1, (now - blendT0) / 900);
      ov.style.opacity = String(a);
      if (a >= 1) { blending = false; ov.style.opacity = '1'; ov.classList.add('on'); }
    } else {
      if (jumping) {
        Wt = WMIN + (Wt - WMIN) * Math.exp(-dt / 240);
        if (Wt - WMIN < WMIN * 0.05) { Wt = WMIN; jumping = false; }
      }
      var before = W;
      W += (Wt - W) * (1 - Math.exp(-dt / 80));
      if (Math.abs(W - before) > W * 1e-5) dirty = true;
    }
    if (dirty || (kind === 'water' && now - lastDraw > 120)) {
      dirty = false; lastDraw = now;
      try { draw(now); } catch (err) { console.error('lbSurface draw: ' + err.message); }
    }
  }
  requestAnimationFrame(loop);

  window.addEventListener('resize', resize);

  window.lbSurface = {
    tick: function (o) {
      if (!o) { if (on) close(); return; }
      if (!on) { if (o.altM <= ENTER_M && o.altM >= 0) open(o); return; }
      bodyName = o.name || bodyName;
      if (o.altM > ENTER_M * 1.15) close();
    },
    isOn: function () { return on; },
    jump: function () { jumping = true; Wt = WMIN; },
    perf: function (v) { perf = !!v; },
    lastMs: function () { return lastMs; },
    mark: function (x, y, r) { mark = [x, y, r]; dirty = true; },
    setW: function (m) { W = Wt = Math.max(WMIN, Math.min(WMAX, m)); jumping = false; dirty = true; },
    state: function () { return { on: on, blending: blending, W: W, opacity: ov ? ov.style.opacity : null, kind: kind, gl: !!gl, frames: frames }; },
    close: close
  };
})();
