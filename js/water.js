/* water.js — brings the Figma photography to life with WebGL.
   Top image (moonlit island at the waterline): refraction + caustic light below the surface,
   a shimmering surface line, twinkling stars, cursor ripples.
   Bottom image (coral reef): caustic light dancing over the reef, gentle current sway.
   Positions follow the #bgTop / #bgBottom elements, so layout stays CSS-driven.
   API: window.Water = { init(canvas), burst(x, y) }  (x, y in client px) */
(function () {
  "use strict";
  const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FS = `
precision highp float;
uniform sampler2D uTop, uBot;
uniform vec2 uRes;            // canvas px
uniform vec4 uTopRect, uBotRect; // x, y(top), w, h in canvas px (y down)
uniform float uTime, uDpr;
uniform vec2 uPtr;            // px, y down
uniform vec3 uRip[6];         // x, y (px, y down), age
uniform float uWater;         // waterline as fraction of top image height

float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+1.),u.x),u.y);}
float caust(vec2 uv,float t){
  vec2 p=mod(uv*6.2832,6.2832)-250.;vec2 i=p;float c=1.;const float k=.005;
  for(int n=0;n<4;n++){float tt=t*(1.-(3.5/float(n+1)));
    i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
    c+=1./length(vec2(p.x/(sin(i.x+tt)/k),p.y/(cos(i.y+tt)/k)));}
  c/=4.;c=1.17-pow(c,1.4);return pow(abs(c),8.);
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); // y down
  vec3 col=vec3(.004);
  float t=uTime;

  // ripples (shared)
  vec2 rOff=vec2(0.);float rGlow=0.;
  for(int i=0;i<6;i++){vec3 r=uRip[i];if(r.z<0.||r.z>3.)continue;
    vec2 d=px-r.xy;float L=length(d);float R=r.z*420.*uDpr;float w=60.*uDpr;
    float ring=exp(-pow((L-R)/w,2.))*(1.-r.z/3.);
    rOff+=normalize(d+1e-3)*ring*10.*uDpr*sin((L-R)*.08/uDpr);rGlow+=ring;}
  vec2 pd=px-uPtr;float pl=length(pd)/uDpr;
  float pr=sin(pl*.09-t*4.)*exp(-pl*.012);
  rOff+=normalize(pd+1e-3)*pr*2.2*uDpr;

  // ---------- top image ----------
  vec2 tuv=(px-uTopRect.xy)/uTopRect.zw;
  if(tuv.x>=0.&&tuv.x<=1.&&tuv.y>=0.&&tuv.y<=1.){
    float wl=uWater+.012*sin(tuv.x*7.+t*.8)+.006*sin(tuv.x*19.-t*1.3); // animated surface
    float under=smoothstep(wl-.004,wl+.02,tuv.y);
    vec2 uv=tuv;
    // refraction below the surface, calmer far below
    float depthF=under*(1.-smoothstep(wl+.12,wl+.45,tuv.y)*.6);
    vec2 q=uv*vec2(5.,9.);
    uv.x+=depthF*(.0035*sin(q.y*3.1+t*1.3+n2(q+t*.3)*4.)+.002*sin(q.y*7.+t*2.1));
    uv.y+=depthF*.0022*sin(q.x*4.+t*1.1);
    // gentle swell of the surface band itself
    float band=exp(-pow((tuv.y-wl)/.025,2.));
    uv.y+=band*.006*sin(tuv.x*11.+t*1.6);
    uv+=rOff/uTopRect.zw*(.4+under);
    col=texture2D(uTop,clamp(uv,0.,1.)).rgb;
    // stars twinkle (sky only)
    float sky=1.-smoothstep(.2,.42,tuv.y);
    float lum=dot(col,vec3(.3,.59,.11));
    float tw=.6+.8*n2(tuv*vec2(900.,1300.)+t*1.7);
    col+=col*sky*smoothstep(.16,.4,lum)*(tw-1.)*1.6;
    // caustic light under water (blue), strongest just below the surface
    float cz=under*exp(-max(tuv.y-wl,0.)*7.);
    float c=caust(vec2(tuv.x*2.2,tuv.y*3.)+vec2(0.,t*.02),t*.35);
    col+=vec3(.15,.4,1.)*c*cz*.55;
    // god-ray shafts from the surface glow
    float ang=(tuv.x+(tuv.y-wl)*.35)*4.5+sin(t*.2)*.6;
    float rays=smoothstep(.45,1.,n2(vec2(ang,t*.12)))*under*smoothstep(wl,wl+.04,tuv.y)*exp(-max(tuv.y-wl,0.)*4.);
    col+=vec3(.05,.25,1.)*rays*.22;
    // sparkles riding the surface line
    float sp=pow(n2(vec2(tuv.x*260.+t*6.,t*2.)),18.)*band*3.;
    col+=vec3(.6,.8,1.)*sp;
    col+=vec3(.1,.35,1.)*rGlow*.25*under;
  }

  // ---------- bottom image ----------
  vec2 buv=(px-uBotRect.xy)/uBotRect.zw;
  if(buv.x>=0.&&buv.x<=1.&&buv.y>=0.&&buv.y<=1.){
    vec2 uv=buv;
    uv.x+=.0025*sin(buv.y*16.+t*.9)+.0015*sin(buv.y*37.-t*1.4); // current sway
    uv.y+=.0015*sin(buv.x*12.+t*.7);
    uv+=rOff/uBotRect.zw*.6;
    vec3 b=texture2D(uBot,clamp(uv,0.,1.)).rgb;
    float c=caust(vec2(buv.x*2.6,buv.y*2.)+vec2(t*.01,0.),t*.3);
    float reef=smoothstep(.35,.8,buv.y);
    b+=vec3(.2,.45,1.)*c*(.18+.5*reef)*dot(b,vec3(.6))*2.2;
    float fade=smoothstep(0.,.42,buv.y);   // grows out of the black above
    col=mix(col,b,fade);
  }
  // subtle drifting particles everywhere in the water areas
  vec2 g=px/uDpr/vec2(90.,90.)+vec2(0.,t*.12);
  vec2 id=floor(g);vec2 f=fract(g)-.5;vec2 o=vec2(h21(id),h21(id+7.))-.5;
  float dot1=smoothstep(.06,.0,length(f-o*.7))*step(h21(id+3.),.18);
  col+=vec3(.5,.7,1.)*dot1*.18;
  // dither
  col+=(h21(gl_FragCoord.xy+t)-.5)/255.;
  gl_FragColor=vec4(col,1.);
}`;

  const S = { rip: [] };
  function tex(gl, url, unit, done) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([1, 1, 1, 255]));
    const im = new Image();
    im.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      done && done();
    };
    im.src = url;
  }
  function init(canvas) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, "p"); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { console.warn("water shader", e); return false; }
    gl.useProgram(prog);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const U = n => gl.getUniformLocation(prog, n);
    const L = { top: U("uTop"), bot: U("uBot"), res: U("uRes"), tr: U("uTopRect"), br: U("uBotRect"), time: U("uTime"), dpr: U("uDpr"), ptr: U("uPtr"), rip: U("uRip[0]"), water: U("uWater") };
    gl.uniform1i(L.top, 0); gl.uniform1i(L.bot, 1);
    gl.uniform1f(L.water, 0.465);
    let loaded = 0; const ready = () => { if (++loaded === 2) document.documentElement.classList.add("has-water"); };
    tex(gl, "assets/bg-top.jpg", 0, ready); tex(gl, "assets/bg-bottom.jpg", 1, ready);

    const topEl = document.getElementById("bgTop"), botEl = document.getElementById("bgBottom");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scale = 0.75, dpr = 1, W = 0, H = 0;
    function resize() {
      dpr = Math.min(devicePixelRatio || 1, 1.5) * scale;
      W = Math.round(document.documentElement.clientWidth * dpr); H = Math.round(innerHeight * dpr);
      canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H);
    }
    resize(); addEventListener("resize", resize);
    const ptr = [-9999, -9999];
    addEventListener("pointermove", e => { ptr[0] = e.clientX; ptr[1] = e.clientY; }, { passive: true });
    S.burst = (x, y) => { S.rip.push({ x, y, t0: performance.now() }); if (S.rip.length > 6) S.rip.shift(); };
    const ripArr = new Float32Array(18);
    let t0 = performance.now(), last = t0, slow = 0, idle = false;
    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      const dt = now - last; last = now;
      if (dt > 30) { if (++slow > 90 && scale > 0.5) { scale -= 0.125; slow = 0; resize(); } } else slow = Math.max(0, slow - 1);
      const tr = topEl.getBoundingClientRect(), br = botEl.getBoundingClientRect();
      const visible = (tr.bottom > 0 && tr.top < innerHeight) || (br.bottom > 0 && br.top < innerHeight);
      if (!visible) { if (!idle) { gl.clearColor(0.004, 0.004, 0.004, 1); gl.clear(gl.COLOR_BUFFER_BIT); idle = true; } return; }
      idle = false;
      const time = ((now - t0) / 1000) * (reduce ? 0.2 : 1);
      gl.uniform2f(L.res, W, H); gl.uniform1f(L.time, time); gl.uniform1f(L.dpr, dpr);
      gl.uniform4f(L.tr, tr.left * dpr, tr.top * dpr, tr.width * dpr, tr.height * dpr);
      gl.uniform4f(L.br, br.left * dpr, br.top * dpr, br.width * dpr, br.height * dpr);
      gl.uniform2f(L.ptr, reduce ? -9999 : ptr[0] * dpr, ptr[1] * dpr);
      for (let i = 0; i < 6; i++) {
        const r = S.rip[i];
        ripArr[i * 3] = r ? r.x * dpr : 0; ripArr[i * 3 + 1] = r ? r.y * dpr : 0; ripArr[i * 3 + 2] = r && !reduce ? (now - r.t0) / 1000 : -1;
      }
      gl.uniform3fv(L.rip, ripArr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    requestAnimationFrame(frame);
    return true;
  }
  window.Water = { init, burst: (x, y) => S.burst && S.burst(x, y) };
})();
