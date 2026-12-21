import{r as f,j as l,e as ge,u as Ye}from"./index-J6YsLmBP.js";import{u as Te,b as Ee,a as P,e as Je,C as et}from"./react-three-fiber.esm-CoIvx3vf.js";import{j as ne,k as be,l as Re,m as Me,A as I,V as te,n as tt,o as O,p as $,i as st,q as Oe,r as H,h as L,U as k,a as _,S as y,s as he,t as rt,u as it,F as Ne,v as C,L as ae,w as nt,N as oe,x as Q,E as ye,y as Ge,z as He,b as Ue,O as at,d as ot,I as lt,J as q,K as x,Q as Le,P as ct,X as ut,Y as De,Z as dt,_ as ht}from"./three.module-CPj-PsFd.js";import{g as j,i as V,u as X,e as ft,s as xe,I as Z,c as ke,a as je,W as fe,o as pt,b as vt}from"./UniverseLanding-CJHFN-NB.js";import"./createSvgIcon-kG-ti_95.js";import"./createSvgIcon-BBxVfLWi.js";import"./useControlled-BueBP0gp.js";import"./UniverseLanding-DGwFDoZy.js";import"./Close-DEYel2GJ.js";import"./Check-B-5ms3nY.js";let J;function mt(){var e;if(J!==void 0)return J;try{let t;const s=document.createElement("canvas");return J=!!(window.WebGL2RenderingContext&&(t=s.getContext("webgl2"))),t&&((e=t.getExtension("WEBGL_lose_context"))==null||e.loseContext()),J}catch{return J=!1}}const pe=e=>e===Object(e)&&!Array.isArray(e)&&typeof e!="function";function ce(e,t){const s=Te(n=>n.gl),r=Ee(be,pe(e)?Object.values(e):e);return f.useLayoutEffect(()=>{t==null||t(r)},[t]),f.useEffect(()=>{if("initTexture"in s){let n=[];Array.isArray(r)?n=r:r instanceof ne?n=[r]:pe(r)&&(n=Object.values(r)),n.forEach(a=>{a instanceof ne&&s.initTexture(a)})}},[s,r]),f.useMemo(()=>{if(pe(e)){const n={};let a=0;for(const c in e)n[c]=r[a++];return n}else return r},[e,r])}ce.preload=e=>Ee.preload(be,e);ce.clear=e=>Ee.clear(be,e);const gt=()=>parseInt(Re.replace(/\D+/g,"")),xt=gt();class St extends O{constructor(){super({uniforms:{time:{value:0},fade:{value:1}},vertexShader:`
      uniform float time;
      attribute float size;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 0.5);
        gl_PointSize = size * (30.0 / -mvPosition.z) * (3.0 + sin(time + 100.0));
        gl_Position = projectionMatrix * mvPosition;
      }`,fragmentShader:`
      uniform sampler2D pointTexture;
      uniform float fade;
      varying vec3 vColor;
      void main() {
        float opacity = 1.0;
        if (fade == 1.0) {
          float d = distance(gl_PointCoord, vec2(0.5, 0.5));
          opacity = 1.0 / (1.0 + exp(16.0 * (d - 0.25)));
        }
        gl_FragColor = vec4(vColor, opacity);

        #include <tonemapping_fragment>
	      #include <${xt>=154?"colorspace_fragment":"encodings_fragment"}>
      }`})}}const Tt=e=>new te().setFromSpherical(new tt(e,Math.acos(1-Math.random()*2),Math.random()*2*Math.PI)),Et=f.forwardRef(({radius:e=100,depth:t=50,count:s=5e3,saturation:r=0,factor:i=4,fade:n=!1,speed:a=1},c)=>{const u=f.useRef(),[o,d,h]=f.useMemo(()=>{const v=[],S=[],b=Array.from({length:s},()=>(.5+.5*Math.random())*i),M=new Me;let R=e+t;const E=t/s;for(let g=0;g<s;g++)R-=E*Math.random(),v.push(...Tt(R).toArray()),M.setHSL(g/s,r,.9),S.push(M.r,M.g,M.b);return[new Float32Array(v),new Float32Array(S),new Float32Array(b)]},[s,t,i,e,r]);P(v=>u.current&&(u.current.uniforms.time.value=v.clock.elapsedTime*a));const[p]=f.useState(()=>new St);return f.createElement("points",{ref:c},f.createElement("bufferGeometry",null,f.createElement("bufferAttribute",{attach:"attributes-position",args:[o,3]}),f.createElement("bufferAttribute",{attach:"attributes-color",args:[d,3]}),f.createElement("bufferAttribute",{attach:"attributes-size",args:[h,1]})),f.createElement("primitive",{ref:u,object:p,attach:"material",blending:I,"uniforms-fade-value":n,depthWrite:!1,transparent:!0,vertexColors:!0}))}),bt=`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`,Rt=`
  uniform float uTime;
  uniform float uReveal;
  uniform float uFlash;
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.1;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float clouds = fbm(dir * 3.1 + vec3(uTime * 0.008, 0.0, uTime * 0.005));
    float wisps = fbm(dir * 6.5 - vec3(0.0, uTime * 0.006, 0.0));

    vec3 deepSpace = vec3(0.008, 0.012, 0.045);
    vec3 violet = vec3(0.23, 0.07, 0.52);
    vec3 cyan = vec3(0.0, 0.45, 0.65);
    vec3 magenta = vec3(0.42, 0.05, 0.30);

    vec3 color = deepSpace;
    color += violet * smoothstep(0.42, 0.95, clouds) * 0.55;
    color += cyan * smoothstep(0.55, 1.0, wisps) * 0.34;
    color += magenta * smoothstep(0.62, 1.05, clouds * wisps * 2.2) * 0.30;

    // A warm galactic core glow low on the horizon.
    float core = pow(max(dot(dir, normalize(vec3(-0.45, -0.28, -0.85))), 0.0), 6.0);
    color += vec3(0.55, 0.28, 0.08) * core * 0.35;

    color *= mix(0.04, 1.0, uReveal);
    color += vec3(0.55, 0.8, 1.0) * uFlash * 0.22;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;function Mt(){const e=f.useRef(null),t=f.useMemo(()=>({uTime:{value:0},uReveal:{value:0},uFlash:{value:0}}),[]);return P(s=>{const r=j(V());t.uTime.value=s.clock.elapsedTime,t.uReveal.value=r.nebula,t.uFlash.value=r.flash}),l.jsxs("mesh",{scale:90,frustumCulled:!1,children:[l.jsx("sphereGeometry",{args:[1,32,24]}),l.jsx("shaderMaterial",{ref:e,vertexShader:bt,fragmentShader:Rt,uniforms:t,side:$,depthWrite:!1})]})}let se=null;function ue(){if(se)return se;const e=256,t=document.createElement("canvas");t.width=e,t.height=e;const s=t.getContext("2d"),r=s.createRadialGradient(e/2,e/2,0,e/2,e/2,e/2);return r.addColorStop(0,"rgba(255,255,255,1)"),r.addColorStop(.25,"rgba(255,255,255,0.55)"),r.addColorStop(.55,"rgba(255,255,255,0.16)"),r.addColorStop(1,"rgba(255,255,255,0)"),s.fillStyle=r,s.fillRect(0,0,e,e),se=new st(t),se}const ie=2.1,Ve=`
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }
`,Ae=`
  varying vec3 vObj;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vObj = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`,yt=`
  uniform float uTime;
  uniform float uReveal;
  uniform float uFlash;
  varying vec3 vObj;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${Ve}

  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(vViewDir);
    vec3 dir = normalize(vObj);
    vec3 sunDir = normalize(vec3(0.55, 0.38, 0.74));

    // --- Terrain: procedural continents in object space (fixed to surface).
    float continents = fbm(dir * 2.3 + vec3(11.3, 4.7, 8.9));
    float detail = fbm(dir * 8.5 + vec3(3.1));
    float land = smoothstep(0.50, 0.545, continents + (detail - 0.5) * 0.14);
    float elevation = smoothstep(0.50, 0.88, continents);

    vec3 oceanDeep = vec3(0.012, 0.07, 0.22);
    vec3 oceanHigh = vec3(0.03, 0.22, 0.50);
    vec3 ocean = mix(oceanDeep, oceanHigh, fbm(dir * 5.0 + vec3(7.7)));

    vec3 landLow = vec3(0.13, 0.06, 0.30);   // violet rock
    vec3 landHigh = vec3(0.05, 0.42, 0.45);  // teal highlands
    vec3 landCol = mix(landLow, landHigh, elevation);
    landCol += vec3(0.35, 0.20, 0.05) * smoothstep(0.72, 0.95, detail) * elevation * 0.5;

    float ice = smoothstep(0.80, 0.93, abs(dir.y) + (detail - 0.5) * 0.28);
    vec3 surface = mix(ocean, landCol, land);
    surface = mix(surface, vec3(0.78, 0.92, 1.0), ice * 0.85);

    // --- Lighting: day/night terminator, ocean sun-glint, fresnel rim.
    float ndl = dot(n, sunDir);
    float day = smoothstep(-0.16, 0.42, ndl);
    float spec = pow(max(dot(reflect(-sunDir, n), viewDir), 0.0), 72.0) * (1.0 - land) * day;
    float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.6);

    vec3 color = surface * (0.045 + day * 1.1);
    color += vec3(0.65, 0.9, 1.0) * spec * 0.9;

    // Night side: glowing energy veins / city lights on land.
    float veins = smoothstep(0.60, 0.72, fbm(dir * 10.0 + vec3(3.7, 9.1, 1.3))) * land * (1.0 - day);
    color += mix(vec3(0.0, 0.85, 1.0), vec3(1.0, 0.7, 0.3), detail) * veins * 1.7;

    // Atmosphere rim in brand cyan → violet.
    color += mix(vec3(0.0, 0.65, 1.0), vec3(0.45, 0.2, 1.0), 0.5 + 0.5 * dir.y)
      * fresnel * (0.30 + 0.85 * day);

    // Birth & explosion energy.
    color += vec3(0.55, 0.9, 1.15) * uFlash * (0.30 + 0.9 * fresnel);
    color *= mix(0.0, 1.0, uReveal);
    color += vec3(0.0, 0.55, 0.85) * (1.0 - uReveal) * fresnel * 0.8 * uReveal;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`,wt=`
  uniform float uTime;
  uniform float uReveal;
  varying vec3 vObj;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${Ve}

  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(vViewDir);
    vec3 dir = normalize(vObj);
    vec3 sunDir = normalize(vec3(0.55, 0.38, 0.74));
    float day = smoothstep(-0.2, 0.45, dot(n, sunDir));

    float clouds = fbm(dir * 3.4 + vec3(uTime * 0.012, 0.0, uTime * 0.004));
    float alpha = smoothstep(0.52, 0.78, clouds) * 0.5 * uReveal;
    vec3 color = mix(vec3(0.10, 0.16, 0.34), vec3(0.92, 0.98, 1.05), day);
    float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.0);
    alpha *= 0.55 + 0.45 * fresnel + 0.3 * day;

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`,_t=`
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,Bt=`
  uniform float uReveal;
  uniform float uFlash;
  varying vec3 vNormal;
  void main() {
    float intensity = pow(0.72 - dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 3.5);
    vec3 color = mix(vec3(0.0, 0.55, 1.0), vec3(0.5, 0.25, 1.0), 0.45);
    gl_FragColor = vec4(color, 1.0) * intensity * (0.9 * uReveal + uFlash * 1.4);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;function Ut(){const e=f.useRef(null),t=f.useRef(null),s=f.useRef(null),r=f.useRef(null),i=f.useMemo(()=>({uTime:{value:0},uReveal:{value:0},uFlash:{value:0}}),[]),n=f.useMemo(()=>({uTime:{value:0},uReveal:{value:0}}),[]),a=f.useMemo(()=>({uReveal:{value:0},uFlash:{value:0}}),[]),c=f.useMemo(()=>ue(),[]);return P(u=>{const o=j(V()),d=X.getState().scrollProgress,h=u.clock.elapsedTime;if(i.uTime.value=h,i.uReveal.value=o.planetReveal,i.uFlash.value=o.flash,n.uTime.value=h,n.uReveal.value=o.planetReveal,a.uReveal.value=o.planetReveal,a.uFlash.value=o.flash,e.current){const p=(.86+.14*o.planetReveal)*(1+o.flash*.025);e.current.scale.setScalar(p)}if(t.current&&(t.current.rotation.y=h*.021+d*1.5),s.current&&(s.current.rotation.y=h*.03+d*1.5),r.current){const p=r.current.material;p.opacity=.32*o.nebula+o.flash*.55;const v=10.5+o.flash*5;r.current.scale.set(v,v,1)}}),l.jsxs("group",{ref:e,children:[l.jsx("sprite",{ref:r,position:[0,0,-1.6],children:l.jsx("spriteMaterial",{map:c,color:"#2563eb",transparent:!0,opacity:0,depthWrite:!1,blending:I})}),l.jsxs("mesh",{ref:t,children:[l.jsx("sphereGeometry",{args:[ie,96,64]}),l.jsx("shaderMaterial",{vertexShader:Ae,fragmentShader:yt,uniforms:i})]}),l.jsxs("mesh",{ref:s,scale:1.018,children:[l.jsx("sphereGeometry",{args:[ie,64,48]}),l.jsx("shaderMaterial",{vertexShader:Ae,fragmentShader:wt,uniforms:n,transparent:!0,depthWrite:!1})]}),l.jsxs("mesh",{scale:1.22,children:[l.jsx("sphereGeometry",{args:[ie,64,48]}),l.jsx("shaderMaterial",{vertexShader:_t,fragmentShader:Bt,uniforms:a,side:$,transparent:!0,depthWrite:!1,blending:I})]})]})}const Dt=`
  attribute vec3 aTarget;
  attribute float aDelay;
  attribute float aScale;
  attribute float aColorMix;
  attribute float aSeed;

  uniform float uTime;
  uniform float uGather;
  uniform float uBurst;
  uniform float uFlash;
  uniform float uPixelRatio;

  varying float vColorMix;
  varying float vAlpha;
  varying float vTwinkle;

  vec3 rotateY(vec3 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  }

  void main() {
    vColorMix = aColorMix;

    // Per-particle cascade: each mote starts moving at its own delay.
    float g = smoothstep(aDelay, aDelay + 0.45, uGather);
    g = g * g * (3.0 - 2.0 * g);

    // The scattered cloud slowly swirls; the swirl tightens as it converges.
    vec3 start = rotateY(position, uTime * 0.03 * (0.5 + aSeed) + (1.0 - g) * aSeed * 2.4);
    start.y += sin(uTime * 0.25 + aSeed * 40.0) * 0.35 * (1.0 - g);

    vec3 pos = mix(start, aTarget, g);

    // Explosion: the shell bursts outward, then settles as orbiting dust.
    pos += normalize(aTarget) * uBurst * (0.9 + aSeed * 1.6);
    // Living shimmer on the formed shell.
    pos += normalize(aTarget) * sin(uTime * 0.8 + aSeed * 60.0) * 0.035 * g;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + aSeed * 2.0) + aSeed * 90.0);
    vTwinkle = twinkle;
    vAlpha = mix(0.35, 1.0, g) * (0.75 + uFlash * 0.9);

    gl_PointSize = aScale * uPixelRatio * twinkle * (120.0 / -mv.z) * (0.65 + 0.55 * g + uFlash * 0.5);
    gl_Position = projectionMatrix * mv;
  }
`,At=`
  uniform float uFlash;
  varying float vColorMix;
  varying float vAlpha;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float alpha = smoothstep(0.5, 0.06, d) * vAlpha;

    vec3 cyan = vec3(0.15, 0.85, 1.0);
    vec3 violet = vec3(0.55, 0.32, 1.0);
    vec3 gold = vec3(1.0, 0.72, 0.30);

    vec3 color = mix(cyan, violet, smoothstep(0.1, 0.75, vColorMix));
    color = mix(color, gold, smoothstep(0.78, 0.98, vColorMix));
    color *= (0.75 + vTwinkle * 0.6 + uFlash * 1.6);

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;function Ct({count:e=9e3}){const{geometry:t,uniforms:s}=f.useMemo(()=>{const r=new Float32Array(e*3),i=new Float32Array(e*3),n=new Float32Array(e),a=new Float32Array(e),c=new Float32Array(e),u=new Float32Array(e),o=Math.PI*(3-Math.sqrt(5)),d=(p,v)=>p+Math.random()*(v-p);for(let p=0;p<e;p++){const v=new te().randomDirection(),S=d(6.5,17);r[p*3]=v.x*S,r[p*3+1]=v.y*S*d(.35,1),r[p*3+2]=v.z*S;const b=1-p/(e-1)*2,M=Math.sqrt(Math.max(0,1-b*b)),R=o*p,E=ie*d(1.01,1.09);i[p*3]=Math.cos(R)*M*E,i[p*3+1]=b*E,i[p*3+2]=Math.sin(R)*M*E,n[p]=Math.random()*.55,a[p]=d(.55,1.9),c[p]=Math.random(),u[p]=Math.random()}const h=new Oe;return h.setAttribute("position",new H(r,3)),h.setAttribute("aTarget",new H(i,3)),h.setAttribute("aDelay",new H(n,1)),h.setAttribute("aScale",new H(a,1)),h.setAttribute("aColorMix",new H(c,1)),h.setAttribute("aSeed",new H(u,1)),{geometry:h,uniforms:{uTime:{value:0},uGather:{value:0},uBurst:{value:0},uFlash:{value:0},uPixelRatio:{value:Math.min(window.devicePixelRatio,1.75)}}}},[e]);return P(r=>{const i=j(V());s.uTime.value=r.clock.elapsedTime,s.uGather.value=i.gather,s.uBurst.value=i.burst,s.uFlash.value=i.flash,s.uPixelRatio.value=Math.min(r.viewport.dpr,1.75)}),l.jsx("points",{geometry:t,frustumCulled:!1,children:l.jsx("shaderMaterial",{vertexShader:Dt,fragmentShader:At,uniforms:s,transparent:!0,depthWrite:!1,blending:I})})}function Pt(){const e=f.useRef(null),t=f.useRef(null),s=f.useRef(null),r=f.useRef(null),i=f.useRef(null),n=f.useRef(null),a=f.useRef(null),c=f.useRef(null);return P(u=>{const o=V(),d=j(o),h=X.getState().scrollProgress,p=je(xe(o,Z.igniteStart+.12,Z.explosionAt+.42)),v=ft(xe(o,Z.explosionAt,Z.logoStart+.42)),S=p*ke(1-h*2.35),b=.62*v;e.current&&(e.current.position.x=-b,e.current.rotation.z=-.11*v),t.current&&(t.current.position.x=b,t.current.rotation.z=Math.PI+.11*v),s.current&&(s.current.position.x=-b*1.015,s.current.rotation.z=-.11*v),r.current&&(r.current.position.x=b*1.015,r.current.rotation.z=Math.PI+.11*v),[i.current,n.current].forEach(R=>{R&&(R.opacity=S,R.emissiveIntensity=.42+d.flash*2.1)}),[a.current,c.current].forEach(R=>{R&&(R.opacity=S*.72)});const M=u.clock.elapsedTime*.018+h*.18;[e.current,t.current,s.current,r.current].forEach(R=>{R&&(R.rotation.y=M)})}),l.jsxs("group",{rotation:[1.12,.04,.18],children:[l.jsx("group",{ref:e,children:l.jsxs("mesh",{children:[l.jsx("torusGeometry",{args:[2.76,.052,16,128,Math.PI-.16]}),l.jsx("meshStandardMaterial",{ref:i,color:"#E8C36A",emissive:"#9A5B16",emissiveIntensity:.42,metalness:.92,roughness:.24,transparent:!0,opacity:0,depthWrite:!1,side:L})]})}),l.jsx("group",{ref:t,children:l.jsxs("mesh",{children:[l.jsx("torusGeometry",{args:[2.76,.052,16,128,Math.PI-.16]}),l.jsx("meshStandardMaterial",{ref:n,color:"#E8C36A",emissive:"#9A5B16",emissiveIntensity:.42,metalness:.92,roughness:.24,transparent:!0,opacity:0,depthWrite:!1,side:L})]})}),l.jsx("group",{ref:s,children:l.jsxs("mesh",{children:[l.jsx("torusGeometry",{args:[2.91,.012,8,128,Math.PI-.16]}),l.jsx("meshBasicMaterial",{ref:a,color:"#FFE7A3",transparent:!0,opacity:0,depthWrite:!1})]})}),l.jsx("group",{ref:r,children:l.jsxs("mesh",{children:[l.jsx("torusGeometry",{args:[2.91,.012,8,128,Math.PI-.16]}),l.jsx("meshBasicMaterial",{ref:c,color:"#FFE7A3",transparent:!0,opacity:0,depthWrite:!1})]})})]})}function It(){const e=f.useRef(null),t=f.useRef(null),s=f.useRef(null),r=ce("/assets/logo-sina-cropped.png"),i=f.useMemo(()=>ue(),[]);return P(n=>{const a=j(V()),c=X.getState().scrollProgress,u=n.clock.elapsedTime,o=a.logoReveal,d=ke(1-c*2.4);if(e.current&&(e.current.visible=o>.001&&d>.001,e.current.position.y=.12+Math.sin(u*.7)*.05,e.current.lookAt(n.camera.position)),t.current){const h=.55+.45*je(o)+Math.sin(o*Math.PI)*.1;t.current.scale.setScalar(Math.max(1e-4,h));const p=t.current.material;p.opacity=o*d}if(s.current){const h=s.current.material;h.opacity=(.35*o+a.flash*.4)*d;const p=4.6*(.6+.4*o)+a.flash*2.5;s.current.scale.set(p,p,1)}}),l.jsxs("group",{ref:e,position:[0,.12,1.62],children:[l.jsx("sprite",{ref:s,position:[0,0,-.4],children:l.jsx("spriteMaterial",{map:i,color:"#3b82f6",transparent:!0,opacity:0,depthWrite:!1,blending:I})}),l.jsxs("mesh",{ref:t,children:[l.jsx("planeGeometry",{args:[2.5,2.56]}),l.jsx("meshBasicMaterial",{map:r,transparent:!0,opacity:0,depthWrite:!1,blending:I,toneMapped:!1})]})]})}ce.preload("/assets/logo-sina-cropped.png");const re=3.45;function Ft({onSelectWorld:e}){const t=f.useRef(null),s=f.useRef([]),r=f.useRef([]),i=f.useMemo(()=>ue(),[]),n=X(o=>o.setActiveWorld);P(o=>{const d=j(V()),{activeWorld:h}=X.getState(),p=o.clock.elapsedTime;t.current&&(t.current.rotation.y=p*.045),s.current.forEach((v,S)=>{if(!v)return;const b=pt(d.worldsReveal,S,fe.length),M=S/fe.length*Math.PI*2,R=new te(Math.cos(M)*re,Math.sin(p*.6+S*1.7)*.1,Math.sin(M)*re);v.position.lerpVectors(new te(0,0,0),R,b);const E=h===S?1.45:1,g=1+Math.sin(p*1.8+S*2.1)*.07;v.scale.setScalar(Math.max(1e-4,b*E*g)),v.visible=b>.002}),r.current.forEach((v,S)=>{if(!v)return;const b=v.material;b.opacity=(S===0?.5:.32)*d.worldsReveal,v.rotation.z=p*(S===0?.05:-.035)})});const a=o=>d=>{d.stopPropagation(),n(o),document.body.style.cursor="pointer"},c=()=>{n(-1),document.body.style.cursor="auto"},u=o=>d=>{d.stopPropagation(),e(o)};return l.jsxs("group",{rotation:[1.08,0,.16],children:[l.jsx("group",{ref:t,children:fe.map((o,d)=>l.jsxs("group",{ref:h=>{s.current[d]=h},onPointerOver:a(d),onPointerOut:c,onClick:u(d),children:[l.jsxs("mesh",{children:[l.jsx("sphereGeometry",{args:[.165,32,24]}),l.jsx("meshStandardMaterial",{color:"#0a1128",emissive:o,emissiveIntensity:2.4,metalness:.4,roughness:.25})]}),l.jsx("sprite",{scale:[.95,.95,1],children:l.jsx("spriteMaterial",{map:i,color:o,transparent:!0,opacity:.75,depthWrite:!1,blending:I})}),l.jsx("pointLight",{color:o,intensity:2.2,distance:5.5,decay:0})]},o))}),l.jsxs("mesh",{ref:o=>{r.current[0]=o},rotation:[Math.PI/2,0,0],children:[l.jsx("torusGeometry",{args:[re,.012,8,220]}),l.jsx("meshBasicMaterial",{color:"#22d3ee",transparent:!0,opacity:0,toneMapped:!1})]}),l.jsxs("mesh",{ref:o=>{r.current[1]=o},rotation:[Math.PI/2+.22,.3,0],children:[l.jsx("torusGeometry",{args:[re*1.14,.009,8,220]}),l.jsx("meshBasicMaterial",{color:"#8b5cf6",transparent:!0,opacity:0,toneMapped:!1})]})]})}function zt(){const e=f.useRef(null),t=f.useRef(null),s=f.useRef(null),r=f.useMemo(()=>ue(),[]);return P(i=>{const n=V(),a=j(n);if(e.current){const o=e.current.material;o.opacity=a.flash*.9;const d=13+a.flash*9;e.current.scale.set(d,d,1),e.current.visible=a.flash>.01}const c=(o,d,h,p)=>{if(!o)return;const v=o.material,S=.4+d*h;o.scale.set(S,S,1),v.opacity=(1-d)*p,o.visible=d>0&&d<1,o.lookAt(i.camera.position)};c(t.current,a.shockwave,12,.95);const u=vt(xe(n,Z.explosionAt+.16,Z.explosionEnd+1));c(s.current,u,9.5,.6)}),l.jsxs("group",{children:[l.jsx("sprite",{ref:e,children:l.jsx("spriteMaterial",{map:r,color:"#d9f7ff",transparent:!0,opacity:0,depthWrite:!1,blending:I,toneMapped:!1})}),l.jsxs("mesh",{ref:t,children:[l.jsx("ringGeometry",{args:[.93,1,96]}),l.jsx("meshBasicMaterial",{color:"#a5f3fc",transparent:!0,opacity:0,side:L,depthWrite:!1,blending:I,toneMapped:!1})]}),l.jsxs("mesh",{ref:s,children:[l.jsx("ringGeometry",{args:[.95,1,96]}),l.jsx("meshBasicMaterial",{color:"#8b5cf6",transparent:!0,opacity:0,side:L,depthWrite:!1,blending:I,toneMapped:!1})]})]})}/**
 * postprocessing v6.39.6 build Sun Nov 01 2026
 * https://github.com/pmndrs/postprocessing
 * Copyright 2015-2026 Raoul van Rüschen
 * @license Zlib
 */var Ot=(()=>{const e=new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),t=new Float32Array([0,0,2,0,0,2]),s=new Oe;return s.setAttribute("position",new H(e,3)),s.setAttribute("uv",new H(t,2)),s})(),B=class Se{static get fullscreenGeometry(){return Ot}constructor(t="Pass",s=new Ue,r=new at){this.name=t,this.renderer=null,this.scene=s,this.camera=r,this.screen=null,this.rtt=!0,this.needsSwap=!0,this.needsDepthBlit=!1,this.needsDepthTexture=!1,this.enabled=!0}get renderToScreen(){return!this.rtt}set renderToScreen(t){if(this.rtt===t){const s=this.fullscreenMaterial;s!==null&&(s.needsUpdate=!0),this.rtt=!t}}set mainScene(t){}set mainCamera(t){}setRenderer(t){this.renderer=t}isEnabled(){return this.enabled}setEnabled(t){this.enabled=t}get fullscreenMaterial(){return this.screen!==null?this.screen.material:null}set fullscreenMaterial(t){let s=this.screen;s!==null?s.material=t:(s=new ot(Se.fullscreenGeometry,t),s.frustumCulled=!1,this.scene===null&&(this.scene=new Ue),this.scene.add(s),this.screen=s)}getFullscreenMaterial(){return this.fullscreenMaterial}setFullscreenMaterial(t){this.fullscreenMaterial=t}getDepthTexture(){return null}setDepthTexture(t,s=Q){}render(t,s,r,i,n){throw new Error("Render method not implemented!")}setSize(t,s){}initialize(t,s,r){}dispose(){for(const t of Object.keys(this)){const s=this[t];(s instanceof C||s instanceof Le||s instanceof ne||s instanceof Se)&&this[t].dispose()}this.fullscreenMaterial!==null&&this.fullscreenMaterial.dispose()}},Nt=class extends B{constructor(){super("ClearMaskPass",null,null),this.needsSwap=!1}render(e,t,s,r,i){const n=e.state.buffers.stencil;n.setLocked(!1),n.setTest(!1)}},Gt=`#ifdef COLOR_WRITE
#include <common>
#include <dithering_pars_fragment>
#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
#endif
#ifdef DEPTH_WRITE
#include <packing>
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D depthBuffer;
#else
uniform mediump sampler2D depthBuffer;
#endif
float readDepth(const in vec2 uv){
#if DEPTH_PACKING == 3201
return unpackRGBAToDepth(texture2D(depthBuffer,uv));
#else
return texture2D(depthBuffer,uv).r;
#endif
}
#endif
#ifdef USE_WEIGHTS
uniform vec4 channelWeights;
#endif
uniform float opacity;varying vec2 vUv;void main(){
#ifdef COLOR_WRITE
vec4 texel=texture2D(inputBuffer,vUv);
#ifdef USE_WEIGHTS
texel*=channelWeights;
#endif
gl_FragColor=opacity*texel;
#ifdef COLOR_SPACE_CONVERSION
#include <colorspace_fragment>
#endif
#include <dithering_fragment>
#else
gl_FragColor=vec4(0.0);
#endif
#ifdef DEPTH_WRITE
gl_FragDepth=readDepth(vUv);
#endif
}`,We="varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,1.0,1.0);}",Ke=class extends O{constructor(){super({name:"CopyMaterial",defines:{COLOR_SPACE_CONVERSION:"1",DEPTH_PACKING:"0",COLOR_WRITE:"1"},uniforms:{inputBuffer:new x(null),depthBuffer:new x(null),channelWeights:new x(null),opacity:new x(1)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,fragmentShader:Gt,vertexShader:We}),this.depthFunc=ut}get inputBuffer(){return this.uniforms.inputBuffer.value}set inputBuffer(e){const t=e!==null;this.colorWrite!==t&&(t?this.defines.COLOR_WRITE=!0:delete this.defines.COLOR_WRITE,this.colorWrite=t,this.needsUpdate=!0),this.uniforms.inputBuffer.value=e}get depthBuffer(){return this.uniforms.depthBuffer.value}set depthBuffer(e){const t=e!==null;this.depthWrite!==t&&(t?this.defines.DEPTH_WRITE=!0:delete this.defines.DEPTH_WRITE,this.depthTest=t,this.depthWrite=t,this.needsUpdate=!0),this.uniforms.depthBuffer.value=e}set depthPacking(e){this.defines.DEPTH_PACKING=e.toFixed(0),this.needsUpdate=!0}get colorSpaceConversion(){return this.defines.COLOR_SPACE_CONVERSION!==void 0}set colorSpaceConversion(e){this.colorSpaceConversion!==e&&(e?this.defines.COLOR_SPACE_CONVERSION=!0:delete this.defines.COLOR_SPACE_CONVERSION,this.needsUpdate=!0)}get channelWeights(){return this.uniforms.channelWeights.value}set channelWeights(e){e!==null?(this.defines.USE_WEIGHTS="1",this.uniforms.channelWeights.value=e):delete this.defines.USE_WEIGHTS,this.needsUpdate=!0}setInputBuffer(e){this.uniforms.inputBuffer.value=e}getOpacity(e){return this.uniforms.opacity.value}setOpacity(e){this.uniforms.opacity.value=e}},Ht=class extends B{constructor(e,t=!0){super("CopyPass"),this.fullscreenMaterial=new Ke,this.needsSwap=!1,this.renderTarget=e,e===void 0&&(this.renderTarget=new C(1,1,{minFilter:ae,magFilter:ae,stencilBuffer:!1,depthBuffer:!1}),this.renderTarget.texture.name="CopyPass.Target"),this.autoResize=t}get resize(){return this.autoResize}set resize(e){this.autoResize=e}get texture(){return this.renderTarget.texture}getTexture(){return this.renderTarget.texture}setAutoResizeEnabled(e){this.autoResize=e}render(e,t,s,r,i){this.fullscreenMaterial.inputBuffer=t.texture,e.setRenderTarget(this.renderToScreen?null:this.renderTarget),e.render(this.scene,this.camera)}setSize(e,t){this.autoResize&&this.renderTarget.setSize(e,t)}initialize(e,t,s){s!==void 0&&(this.renderTarget.texture.type=s,s!==k?this.fullscreenMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1":e!==null&&e.outputColorSpace===y&&(this.renderTarget.texture.colorSpace=y))}},Ce=new Me,Xe=class extends B{constructor(e=!0,t=!0,s=!1){super("ClearPass",null,null),this.needsSwap=!1,this.color=e,this.depth=t,this.stencil=s,this.overrideClearColor=null,this.overrideClearAlpha=-1}setClearFlags(e,t,s){this.color=e,this.depth=t,this.stencil=s}getOverrideClearColor(){return this.overrideClearColor}setOverrideClearColor(e){this.overrideClearColor=e}getOverrideClearAlpha(){return this.overrideClearAlpha}setOverrideClearAlpha(e){this.overrideClearAlpha=e}render(e,t,s,r,i){const n=this.overrideClearColor,a=this.overrideClearAlpha,c=e.getClearAlpha(),u=n!==null,o=a>=0;u?(e.getClearColor(Ce),e.setClearColor(n,o?a:c)):o&&e.setClearAlpha(a),e.setRenderTarget(this.renderToScreen?null:t),e.clear(this.color,this.depth,this.stencil),u?e.setClearColor(Ce,c):o&&e.setClearAlpha(c)}},Lt=class extends B{constructor(e,t){super("MaskPass",e,t),this.needsSwap=!1,this.clearPass=new Xe(!1,!1,!0),this.inverse=!1}set mainScene(e){this.scene=e}set mainCamera(e){this.camera=e}get inverted(){return this.inverse}set inverted(e){this.inverse=e}get clear(){return this.clearPass.enabled}set clear(e){this.clearPass.enabled=e}getClearPass(){return this.clearPass}isInverted(){return this.inverted}setInverted(e){this.inverted=e}render(e,t,s,r,i){const n=e.getContext(),a=e.state.buffers,c=this.scene,u=this.camera,o=this.clearPass,d=this.inverted?0:1,h=1-d;a.color.setMask(!1),a.depth.setMask(!1),a.color.setLocked(!0),a.depth.setLocked(!0),a.stencil.setTest(!0),a.stencil.setOp(n.REPLACE,n.REPLACE,n.REPLACE),a.stencil.setFunc(n.ALWAYS,d,4294967295),a.stencil.setClear(h),a.stencil.setLocked(!0),this.clearPass.enabled&&(this.renderToScreen?o.render(e,null):(o.render(e,t),o.render(e,s))),this.renderToScreen?(e.setRenderTarget(null),e.render(c,u)):(e.setRenderTarget(t),e.render(c,u),e.setRenderTarget(s),e.render(c,u)),a.color.setLocked(!1),a.depth.setLocked(!1),a.stencil.setLocked(!1),a.stencil.setFunc(n.EQUAL,1,4294967295),a.stencil.setOp(n.KEEP,n.KEEP,n.KEEP),a.stencil.setLocked(!0)}};function kt(e,t){const s=e.getContext();if(t<=0||typeof s.renderbufferStorageMultisample!="function")return 0;const r=s.getParameter(s.MAX_SAMPLES),i=Math.min(t,r);if(i<=0)return 0;const n=s.getParameter(s.RENDERBUFFER_BINDING),a=s.createRenderbuffer();try{return s.bindRenderbuffer(s.RENDERBUFFER,a),s.renderbufferStorageMultisample(s.RENDERBUFFER,i,s.RGBA8,1,1),i}catch{return 0}finally{s.bindRenderbuffer(s.RENDERBUFFER,n),s.deleteRenderbuffer(a)}}var ve=1/1e3,jt=1e3,Vt=class{constructor(){this.startTime=performance.now(),this.previousTime=0,this.currentTime=0,this._delta=0,this._elapsed=0,this._fixedDelta=1e3/60,this.timescale=1,this.useFixedDelta=!1,this._autoReset=!1}get autoReset(){return this._autoReset}set autoReset(e){typeof document<"u"&&document.hidden!==void 0&&(e?document.addEventListener("visibilitychange",this):document.removeEventListener("visibilitychange",this),this._autoReset=e)}get delta(){return this._delta*ve}get fixedDelta(){return this._fixedDelta*ve}set fixedDelta(e){this._fixedDelta=e*jt}get elapsed(){return this._elapsed*ve}update(e){this.useFixedDelta?this._delta=this.fixedDelta:(this.previousTime=this.currentTime,this.currentTime=(e!==void 0?e:performance.now())-this.startTime,this._delta=this.currentTime-this.previousTime),this._delta*=this.timescale,this._elapsed+=this._delta}reset(){this._delta=0,this._elapsed=0,this.currentTime=performance.now()-this.startTime}getDelta(){return this.delta}getElapsed(){return this.elapsed}handleEvent(e){document.hidden||(this.currentTime=performance.now()-this.startTime)}dispose(){this.autoReset=!1}},Wt=class{constructor(t=null,{depthBuffer:s=!0,stencilBuffer:r=!1,multisampling:i=0,frameBufferType:n=k}={}){this.renderer=null,this.inputBuffer=this.createBuffer(s,r,n,i),this.outputBuffer=this.inputBuffer.clone(),this.copyPass=new Ht,this.depthRenderTarget=null,this.passes=[],this.timer=new Vt,this.autoRenderToScreen=!0,this.setRenderer(t)}get stableDepthTexture(){return this.depthRenderTarget===null?null:this.depthRenderTarget.depthTexture}get multisampling(){return this.inputBuffer.samples}set multisampling(t){const s=this.renderer===null?t:kt(this.renderer,t);this.multisampling!==s&&(this.inputBuffer.samples=s,this.outputBuffer.samples=s,this.inputBuffer.dispose(),this.outputBuffer.dispose())}getTimer(){return this.timer}getRenderer(){return this.renderer}setRenderer(t){if(this.renderer=t,t!==null){const s=t.getSize(new _),r=t.getContext().getContextAttributes().alpha,i=this.inputBuffer.texture.type;i===k&&t.outputColorSpace===y&&(this.inputBuffer.texture.colorSpace=y,this.outputBuffer.texture.colorSpace=y,this.inputBuffer.dispose(),this.outputBuffer.dispose());const n=this.multisampling;this.multisampling=n,t.autoClear=!1,this.setSize(s.width,s.height);for(const a of this.passes)a.initialize(t,r,i)}}replaceRenderer(t,s=!0){const r=this.renderer,i=r.domElement.parentNode;return this.setRenderer(t),s&&i!==null&&(i.removeChild(r.domElement),i.appendChild(t.domElement)),r}createDepthTexture(){const t=new he;t.name="EffectComposer.InputDepth",this.inputBuffer.stencilBuffer?(t.format=rt,t.type=it):t.type=Ne;const s=new he;s.format=t.format,s.type=t.type,s.name="EffectComposer.OutputDepth";const r=new he;r.format=t.format,r.type=t.type,r.name="EffectComposer.StableDepth",this.inputBuffer.depthTexture=t,this.outputBuffer.depthTexture=s,this.inputBuffer.dispose(),this.outputBuffer.dispose();const{width:i,height:n}=this.inputBuffer;this.depthRenderTarget=new C(i,n,{depthBuffer:!0,stencilBuffer:this.inputBuffer.stencilBuffer,depthTexture:r})}blitDepthBuffer(t){const s=this.renderer,r=this.depthRenderTarget,i=s.properties,n=s.getContext();s.setRenderTarget(r);const a=i.get(t).__webglFramebuffer,c=i.get(r).__webglFramebuffer,u=t.stencilBuffer?n.DEPTH_BUFFER_BIT|n.STENCIL_BUFFER_BIT:n.DEPTH_BUFFER_BIT;n.bindFramebuffer(n.READ_FRAMEBUFFER,a),n.bindFramebuffer(n.DRAW_FRAMEBUFFER,c),n.blitFramebuffer(0,0,t.width,t.height,0,0,r.width,r.height,u,n.NEAREST),n.bindFramebuffer(n.READ_FRAMEBUFFER,null),n.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),s.setRenderTarget(null)}deleteDepthTexture(){const t=this.stableDepthTexture;for(const s of this.passes)s.getDepthTexture()===t&&s.setDepthTexture(null);this.depthRenderTarget!==null&&(this.depthRenderTarget.dispose(),this.depthRenderTarget=null),this.inputBuffer.depthTexture!==null&&(this.inputBuffer.depthTexture.dispose(),this.inputBuffer.depthTexture=null),this.outputBuffer.depthTexture!==null&&(this.outputBuffer.depthTexture.dispose(),this.outputBuffer.depthTexture=null)}createBuffer(t,s,r,i){const n=this.renderer,a=n===null?new _:n.getDrawingBufferSize(new _),c=new C(a.width,a.height,{minFilter:ae,magFilter:ae,samples:i,stencilBuffer:s,depthBuffer:t,type:r});return r===k&&n!==null&&n.outputColorSpace===y&&(c.texture.colorSpace=y),c.texture.name="EffectComposer.Buffer",c.texture.generateMipmaps=!1,c}setMainScene(t){for(const s of this.passes)s.mainScene=t}setMainCamera(t){for(const s of this.passes)s.mainCamera=t}addPass(t,s){const r=this.passes,i=this.renderer,n=i.getDrawingBufferSize(new _),a=i.getContext().getContextAttributes().alpha,c=this.inputBuffer.texture.type;if(t.renderer=i,t.setSize(n.width,n.height),t.initialize(i,a,c),this.autoRenderToScreen&&(r.length>0&&(r[r.length-1].renderToScreen=!1),t.renderToScreen&&(this.autoRenderToScreen=!1)),s!==void 0?r.splice(s,0,t):r.push(t),this.autoRenderToScreen&&(r[r.length-1].renderToScreen=!0),t.needsDepthTexture||this.depthRenderTarget!==null)if(this.depthRenderTarget===null){this.createDepthTexture();for(const u of r)u.setDepthTexture(this.stableDepthTexture)}else t.setDepthTexture(this.stableDepthTexture)}removePass(t){const s=this.passes,r=s.indexOf(t);if(r!==-1&&s.splice(r,1).length>0){const a=this.stableDepthTexture;if(a!==null){const c=(o,d)=>o||d.needsDepthTexture;s.reduce(c,!1)||(t.getDepthTexture()===a&&t.setDepthTexture(null),this.deleteDepthTexture())}this.autoRenderToScreen&&r===s.length&&(t.renderToScreen=!1,s.length>0&&(s[s.length-1].renderToScreen=!0))}}removeAllPasses(){const t=this.passes;this.deleteDepthTexture(),t.length>0&&(this.autoRenderToScreen&&(t[t.length-1].renderToScreen=!1),this.passes=[])}render(t){const s=this.renderer,r=this.copyPass;let i=this.inputBuffer,n=this.outputBuffer,a,c=!1;t===void 0&&(this.timer.update(),t=this.timer.getDelta());for(const u of this.passes)if(u.enabled){if(u.render(s,i,n,t,c),u.needsDepthBlit&&this.depthRenderTarget!==null&&this.blitDepthBuffer(i),u.needsSwap){if(c){r.renderToScreen=u.renderToScreen;const o=s.getContext(),d=s.state.buffers.stencil;d.setFunc(o.NOTEQUAL,1,4294967295),r.render(s,i,n,t,c),d.setFunc(o.EQUAL,1,4294967295)}a=i,i=n,n=a}u instanceof Lt?c=!0:u instanceof Nt&&(c=!1)}}setSize(t,s,r){const i=this.renderer,n=i.getSize(new _);(t===void 0||s===void 0)&&(t=n.width,s=n.height),(n.width!==t||n.height!==s)&&i.setSize(t,s,r);const a=i.getDrawingBufferSize(new _);this.inputBuffer.setSize(a.width,a.height),this.outputBuffer.setSize(a.width,a.height),this.depthRenderTarget!==null&&this.depthRenderTarget.setSize(a.width,a.height);for(const c of this.passes)c.setSize(a.width,a.height)}reset(){this.dispose(),this.autoRenderToScreen=!0}dispose(){for(const t of this.passes)t.dispose();this.deleteDepthTexture(),this.inputBuffer.dispose(),this.outputBuffer.dispose(),this.copyPass.dispose(),this.timer.dispose(),this.passes=[],B.fullscreenGeometry.dispose()}},z={NONE:0,DEPTH:1,CONVOLUTION:2},T={FRAGMENT_HEAD:"FRAGMENT_HEAD",FRAGMENT_MAIN_UV:"FRAGMENT_MAIN_UV",FRAGMENT_MAIN_IMAGE:"FRAGMENT_MAIN_IMAGE",VERTEX_HEAD:"VERTEX_HEAD",VERTEX_MAIN_SUPPORT:"VERTEX_MAIN_SUPPORT"},Kt=class{constructor(){this.shaderParts=new Map([[T.FRAGMENT_HEAD,null],[T.FRAGMENT_MAIN_UV,null],[T.FRAGMENT_MAIN_IMAGE,null],[T.VERTEX_HEAD,null],[T.VERTEX_MAIN_SUPPORT,null]]),this.defines=new Map,this.uniforms=new Map,this.blendModes=new Map,this.extensions=new Set,this.attributes=z.NONE,this.varyings=new Set,this.uvTransformation=!1,this.readDepth=!1,this.colorSpace=Ge}},me=!1,Pe=class{constructor(e=null){this.originalMaterials=new Map,this.material=null,this.materials=null,this.materialsBackSide=null,this.materialsDoubleSide=null,this.materialsFlatShaded=null,this.materialsFlatShadedBackSide=null,this.materialsFlatShadedDoubleSide=null,this.setMaterial(e),this.meshCount=0,this.replaceMaterial=t=>{if(t.isMesh){let s;if(t.material.flatShading)switch(t.material.side){case L:s=this.materialsFlatShadedDoubleSide;break;case $:s=this.materialsFlatShadedBackSide;break;default:s=this.materialsFlatShaded;break}else switch(t.material.side){case L:s=this.materialsDoubleSide;break;case $:s=this.materialsBackSide;break;default:s=this.materials;break}this.originalMaterials.set(t,t.material),t.isSkinnedMesh?t.material=s[2]:t.isInstancedMesh?t.material=s[1]:t.material=s[0],++this.meshCount}}}cloneMaterial(e){if(!(e instanceof O))return e.clone();const t=e.uniforms,s=new Map;for(const i in t){const n=t[i].value;n.isRenderTargetTexture&&(t[i].value=null,s.set(i,n))}const r=e.clone();for(const i of s)t[i[0]].value=i[1],r.uniforms[i[0]].value=i[1];return r}setMaterial(e){if(this.disposeMaterials(),this.material=e,e!==null){const t=this.materials=[this.cloneMaterial(e),this.cloneMaterial(e),this.cloneMaterial(e)];for(const s of t)s.uniforms=Object.assign({},e.uniforms),s.side=lt;t[2].skinning=!0,this.materialsBackSide=t.map(s=>{const r=this.cloneMaterial(s);return r.uniforms=Object.assign({},e.uniforms),r.side=$,r}),this.materialsDoubleSide=t.map(s=>{const r=this.cloneMaterial(s);return r.uniforms=Object.assign({},e.uniforms),r.side=L,r}),this.materialsFlatShaded=t.map(s=>{const r=this.cloneMaterial(s);return r.uniforms=Object.assign({},e.uniforms),r.flatShading=!0,r}),this.materialsFlatShadedBackSide=t.map(s=>{const r=this.cloneMaterial(s);return r.uniforms=Object.assign({},e.uniforms),r.flatShading=!0,r.side=$,r}),this.materialsFlatShadedDoubleSide=t.map(s=>{const r=this.cloneMaterial(s);return r.uniforms=Object.assign({},e.uniforms),r.flatShading=!0,r.side=L,r})}}render(e,t,s){const r=e.shadowMap.enabled;if(e.shadowMap.enabled=!1,me){const i=this.originalMaterials;this.meshCount=0,t.traverse(this.replaceMaterial),e.render(t,s);for(const n of i)n[0].material=n[1];this.meshCount!==i.size&&i.clear()}else{const i=t.overrideMaterial;t.overrideMaterial=this.material,e.render(t,s),t.overrideMaterial=i}e.shadowMap.enabled=r}disposeMaterials(){if(this.material!==null){const e=this.materials.concat(this.materialsBackSide).concat(this.materialsDoubleSide).concat(this.materialsFlatShaded).concat(this.materialsFlatShadedBackSide).concat(this.materialsFlatShadedDoubleSide);for(const t of e)t.dispose()}}dispose(){this.originalMaterials.clear(),this.disposeMaterials()}static get workaroundEnabled(){return me}static set workaroundEnabled(e){me=e}},G=-1,w=class extends ye{constructor(e=null,t=G,s=G,r=1){super(),e!==null&&this.addEventListener("change",()=>e.setSize(this.baseSize.width,this.baseSize.height)),this.baseSize=new _(1,1),this.preferredSize=new _(t,s),this.target=this.preferredSize,this.s=r,this.effectiveSize=new _,this.addEventListener("change",()=>this.updateEffectiveSize()),this.updateEffectiveSize()}updateEffectiveSize(){const e=this.baseSize,t=this.preferredSize,s=this.effectiveSize,r=this.scale;t.width!==G?s.width=t.width:t.height!==G?s.width=Math.round(t.height*(e.width/Math.max(e.height,1))):s.width=Math.round(e.width*r),t.height!==G?s.height=t.height:t.width!==G?s.height=Math.round(t.width/Math.max(e.width/Math.max(e.height,1),1)):s.height=Math.round(e.height*r)}get width(){return this.effectiveSize.width}set width(e){this.preferredWidth=e}get height(){return this.effectiveSize.height}set height(e){this.preferredHeight=e}getWidth(){return this.width}getHeight(){return this.height}get scale(){return this.s}set scale(e){this.s!==e&&(this.s=e,this.preferredSize.setScalar(G),this.dispatchEvent({type:"change"}))}getScale(){return this.scale}setScale(e){this.scale=e}get baseWidth(){return this.baseSize.width}set baseWidth(e){this.baseSize.width!==e&&(this.baseSize.width=e,this.dispatchEvent({type:"change"}))}getBaseWidth(){return this.baseWidth}setBaseWidth(e){this.baseWidth=e}get baseHeight(){return this.baseSize.height}set baseHeight(e){this.baseSize.height!==e&&(this.baseSize.height=e,this.dispatchEvent({type:"change"}))}getBaseHeight(){return this.baseHeight}setBaseHeight(e){this.baseHeight=e}setBaseSize(e,t){(this.baseSize.width!==e||this.baseSize.height!==t)&&(this.baseSize.set(e,t),this.dispatchEvent({type:"change"}))}get preferredWidth(){return this.preferredSize.width}set preferredWidth(e){this.preferredSize.width!==e&&(this.preferredSize.width=e,this.dispatchEvent({type:"change"}))}getPreferredWidth(){return this.preferredWidth}setPreferredWidth(e){this.preferredWidth=e}get preferredHeight(){return this.preferredSize.height}set preferredHeight(e){this.preferredSize.height!==e&&(this.preferredSize.height=e,this.dispatchEvent({type:"change"}))}getPreferredHeight(){return this.preferredHeight}setPreferredHeight(e){this.preferredHeight=e}setPreferredSize(e,t){(this.preferredSize.width!==e||this.preferredSize.height!==t)&&(this.preferredSize.set(e,t),this.dispatchEvent({type:"change"}))}copy(e){this.s=e.scale,this.baseSize.set(e.baseWidth,e.baseHeight),this.preferredSize.set(e.preferredWidth,e.preferredHeight),this.dispatchEvent({type:"change"})}static get AUTO_SIZE(){return G}},m={ADD:0,ALPHA:1,AVERAGE:2,COLOR:3,COLOR_BURN:4,COLOR_DODGE:5,DARKEN:6,DIFFERENCE:7,DIVIDE:8,DST:9,EXCLUSION:10,HARD_LIGHT:11,HARD_MIX:12,HUE:13,INVERT:14,INVERT_RGB:15,LIGHTEN:16,LINEAR_BURN:17,LINEAR_DODGE:18,LINEAR_LIGHT:19,LUMINOSITY:20,MULTIPLY:21,NEGATION:22,NORMAL:23,OVERLAY:24,PIN_LIGHT:25,REFLECT:26,SATURATION:27,SCREEN:28,SOFT_LIGHT:29,SRC:30,SUBTRACT:31,VIVID_LIGHT:32},Xt="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=dst.rgb+src.rgb;return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",qt="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){return mix(dst,src,src.a*opacity);}",$t="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=(dst.rgb+src.rgb)*0.5;return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Zt="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=RGBToHSL(dst.rgb);vec3 b=RGBToHSL(src.rgb);vec3 c=HSLToRGB(vec3(b.xy,a.z));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Qt="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=dst.rgb,b=src.rgb;vec3 c=mix(step(0.0,b)*(1.0-min(vec3(1.0),(1.0-a)/max(b,1e-9))),vec3(1.0),step(1.0,a));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Yt="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=dst.rgb,b=src.rgb;vec3 c=step(0.0,a)*mix(min(vec3(1.0),a/max(1.0-b,1e-9)),vec3(1.0),step(1.0,b));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Jt="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=min(dst.rgb,src.rgb);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",es="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=abs(dst.rgb-src.rgb);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ts="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=dst.rgb/max(src.rgb,1e-9);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ss="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=dst.rgb+src.rgb-2.0*dst.rgb*src.rgb;return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",rs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=min(dst.rgb,1.0);vec3 b=min(src.rgb,1.0);vec3 c=mix(2.0*a*b,1.0-2.0*(1.0-a)*(1.0-b),step(0.5,b));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",is="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=step(1.0,dst.rgb+src.rgb);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ns="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=RGBToHSL(dst.rgb);vec3 b=RGBToHSL(src.rgb);vec3 c=HSLToRGB(vec3(b.x,a.yz));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",as="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=max(1.0-src.rgb,0.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",os="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=src.rgb*max(1.0-dst.rgb,0.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ls="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=max(dst.rgb,src.rgb);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",cs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=clamp(src.rgb+dst.rgb-1.0,0.0,1.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",us="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=min(dst.rgb+src.rgb,1.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ds="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=clamp(2.0*src.rgb+dst.rgb-1.0,0.0,1.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",hs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=RGBToHSL(dst.rgb);vec3 b=RGBToHSL(src.rgb);vec3 c=HSLToRGB(vec3(a.xy,b.z));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",fs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=dst.rgb*src.rgb;return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ps="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=max(1.0-abs(1.0-dst.rgb-src.rgb),0.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",vs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){return mix(dst,src,opacity);}",ms="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=2.0*src.rgb*dst.rgb;vec3 b=1.0-2.0*(1.0-src.rgb)*(1.0-dst.rgb);vec3 c=mix(a,b,step(0.5,dst.rgb));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",gs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 src2=2.0*src.rgb;vec3 c=mix(mix(src2,dst.rgb,step(0.5*dst.rgb,src.rgb)),max(src2-1.0,vec3(0.0)),step(dst.rgb,src2-1.0));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",xs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=min(dst.rgb*dst.rgb/max(1.0-src.rgb,1e-9),1.0);vec3 c=mix(a,src.rgb,step(1.0,src.rgb));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Ss="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 a=RGBToHSL(dst.rgb);vec3 b=RGBToHSL(src.rgb);vec3 c=HSLToRGB(vec3(a.x,b.y,a.z));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Ts="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=dst.rgb+src.rgb-min(dst.rgb*src.rgb,1.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Es="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 src2=2.0*src.rgb;vec3 d=dst.rgb+(src2-1.0);vec3 w=step(0.5,src.rgb);vec3 a=dst.rgb-(1.0-src2)*dst.rgb*(1.0-dst.rgb);vec3 b=mix(d*(sqrt(dst.rgb)-dst.rgb),d*dst.rgb*((16.0*dst.rgb-12.0)*dst.rgb+3.0),w*(1.0-step(0.25,dst.rgb)));vec3 c=mix(a,b,w);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",bs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){return src;}",Rs="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=max(dst.rgb-src.rgb,0.0);return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",Ms="vec4 blend(const in vec4 dst,const in vec4 src,const in float opacity){vec3 c=mix(max(1.0-min((1.0-dst.rgb)/(2.0*src.rgb),1.0),0.0),min(dst.rgb/(2.0*(1.0-src.rgb)),1.0),step(0.5,src.rgb));return mix(dst,vec4(c,max(dst.a,src.a)),opacity);}",ys=new Map([[m.ADD,Xt],[m.ALPHA,qt],[m.AVERAGE,$t],[m.COLOR,Zt],[m.COLOR_BURN,Qt],[m.COLOR_DODGE,Yt],[m.DARKEN,Jt],[m.DIFFERENCE,es],[m.DIVIDE,ts],[m.DST,null],[m.EXCLUSION,ss],[m.HARD_LIGHT,rs],[m.HARD_MIX,is],[m.HUE,ns],[m.INVERT,as],[m.INVERT_RGB,os],[m.LIGHTEN,ls],[m.LINEAR_BURN,cs],[m.LINEAR_DODGE,us],[m.LINEAR_LIGHT,ds],[m.LUMINOSITY,hs],[m.MULTIPLY,fs],[m.NEGATION,ps],[m.NORMAL,vs],[m.OVERLAY,ms],[m.PIN_LIGHT,gs],[m.REFLECT,xs],[m.SATURATION,Ss],[m.SCREEN,Ts],[m.SOFT_LIGHT,Es],[m.SRC,bs],[m.SUBTRACT,Rs],[m.VIVID_LIGHT,Ms]]),ws=class extends ye{constructor(e,t=1){super(),this._blendFunction=e,this.opacity=new x(t)}getOpacity(){return this.opacity.value}setOpacity(e){this.opacity.value=e}get blendFunction(){return this._blendFunction}set blendFunction(e){this._blendFunction=e,this.dispatchEvent({type:"change"})}getBlendFunction(){return this.blendFunction}setBlendFunction(e){this.blendFunction=e}getShaderCode(){return ys.get(this.blendFunction)}},le=class extends ye{constructor(e,t,{attributes:s=z.NONE,blendFunction:r=m.NORMAL,defines:i=new Map,uniforms:n=new Map,extensions:a=null,vertexShader:c=null}={}){super(),this.name=e,this.renderer=null,this.attributes=s,this.fragmentShader=t,this.vertexShader=c,this.defines=i,this.uniforms=n,this.extensions=a,this.blendMode=new ws(r),this.blendMode.addEventListener("change",u=>this.setChanged()),this._inputColorSpace=Ge,this._outputColorSpace=He}get inputColorSpace(){return this._inputColorSpace}set inputColorSpace(e){this._inputColorSpace=e,this.setChanged()}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(e){this._outputColorSpace=e,this.setChanged()}set mainScene(e){}set mainCamera(e){}getName(){return this.name}setRenderer(e){this.renderer=e}getDefines(){return this.defines}getUniforms(){return this.uniforms}getExtensions(){return this.extensions}getBlendMode(){return this.blendMode}getAttributes(){return this.attributes}setAttributes(e){this.attributes=e,this.setChanged()}getFragmentShader(){return this.fragmentShader}setFragmentShader(e){this.fragmentShader=e,this.setChanged()}getVertexShader(){return this.vertexShader}setVertexShader(e){this.vertexShader=e,this.setChanged()}setChanged(){this.dispatchEvent({type:"change"})}setDepthTexture(e,t=Q){}update(e,t,s){}setSize(e,t){}initialize(e,t,s){}dispose(){for(const e of Object.keys(this)){const t=this[e];(t instanceof C||t instanceof Le||t instanceof ne||t instanceof B)&&this[e].dispose()}}},we={MEDIUM:2,LARGE:3},_s=`#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
varying vec2 vUv0;varying vec2 vUv1;varying vec2 vUv2;varying vec2 vUv3;void main(){vec4 sum=texture2D(inputBuffer,vUv0);sum+=texture2D(inputBuffer,vUv1);sum+=texture2D(inputBuffer,vUv2);sum+=texture2D(inputBuffer,vUv3);gl_FragColor=sum*0.25;
#include <colorspace_fragment>
}`,Bs="uniform vec4 texelSize;uniform float kernel;uniform float scale;varying vec2 vUv0;varying vec2 vUv1;varying vec2 vUv2;varying vec2 vUv3;void main(){vec2 uv=position.xy*0.5+0.5;vec2 dUv=(texelSize.xy*vec2(kernel)+texelSize.zw)*scale;vUv0=vec2(uv.x-dUv.x,uv.y+dUv.y);vUv1=vec2(uv.x+dUv.x,uv.y+dUv.y);vUv2=vec2(uv.x+dUv.x,uv.y-dUv.y);vUv3=vec2(uv.x-dUv.x,uv.y-dUv.y);gl_Position=vec4(position.xy,1.0,1.0);}",Us=[new Float32Array([0,0]),new Float32Array([0,1,1]),new Float32Array([0,1,1,2]),new Float32Array([0,1,2,2,3]),new Float32Array([0,1,2,3,4,4,5]),new Float32Array([0,1,2,3,4,5,7,8,9,10])],Ds=class extends O{constructor(e=new De){super({name:"KawaseBlurMaterial",uniforms:{inputBuffer:new x(null),texelSize:new x(new De),scale:new x(1),kernel:new x(0)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,fragmentShader:_s,vertexShader:Bs}),this.setTexelSize(e.x,e.y),this.kernelSize=we.MEDIUM}set inputBuffer(e){this.uniforms.inputBuffer.value=e}setInputBuffer(e){this.inputBuffer=e}get kernelSequence(){return Us[this.kernelSize]}get scale(){return this.uniforms.scale.value}set scale(e){this.uniforms.scale.value=e}getScale(){return this.uniforms.scale.value}setScale(e){this.uniforms.scale.value=e}getKernel(){return null}get kernel(){return this.uniforms.kernel.value}set kernel(e){this.uniforms.kernel.value=e}setKernel(e){this.kernel=e}setTexelSize(e,t){this.uniforms.texelSize.value.set(e,t,e*.5,t*.5)}setSize(e,t){const s=1/e,r=1/t;this.uniforms.texelSize.value.set(s,r,s*.5,r*.5)}},As=class extends B{constructor({kernelSize:e=we.MEDIUM,resolutionScale:t=.5,width:s=w.AUTO_SIZE,height:r=w.AUTO_SIZE,resolutionX:i=s,resolutionY:n=r}={}){super("KawaseBlurPass"),this.renderTargetA=new C(1,1,{depthBuffer:!1}),this.renderTargetA.texture.name="Blur.Target.A",this.renderTargetB=this.renderTargetA.clone(),this.renderTargetB.texture.name="Blur.Target.B";const a=this.resolution=new w(this,i,n,t);a.addEventListener("change",c=>this.setSize(a.baseWidth,a.baseHeight)),this._blurMaterial=new Ds,this._blurMaterial.kernelSize=e,this.copyMaterial=new Ke}getResolution(){return this.resolution}get blurMaterial(){return this._blurMaterial}set blurMaterial(e){this._blurMaterial=e}get dithering(){return this.copyMaterial.dithering}set dithering(e){this.copyMaterial.dithering=e}get kernelSize(){return this.blurMaterial.kernelSize}set kernelSize(e){this.blurMaterial.kernelSize=e}get width(){return this.resolution.width}set width(e){this.resolution.preferredWidth=e}get height(){return this.resolution.height}set height(e){this.resolution.preferredHeight=e}get scale(){return this.blurMaterial.scale}set scale(e){this.blurMaterial.scale=e}getScale(){return this.blurMaterial.scale}setScale(e){this.blurMaterial.scale=e}getKernelSize(){return this.kernelSize}setKernelSize(e){this.kernelSize=e}getResolutionScale(){return this.resolution.scale}setResolutionScale(e){this.resolution.scale=e}render(e,t,s,r,i){const n=this.scene,a=this.camera,c=this.renderTargetA,u=this.renderTargetB,o=this.blurMaterial,d=o.kernelSequence;let h=t;this.fullscreenMaterial=o;for(let p=0,v=d.length;p<v;++p){const S=(p&1)===0?c:u;o.kernel=d[p],o.inputBuffer=h.texture,e.setRenderTarget(S),e.render(n,a),h=S}this.fullscreenMaterial=this.copyMaterial,this.copyMaterial.inputBuffer=h.texture,e.setRenderTarget(this.renderToScreen?null:s),e.render(n,a)}setSize(e,t){const s=this.resolution;s.setBaseSize(e,t);const r=s.width,i=s.height;this.renderTargetA.setSize(r,i),this.renderTargetB.setSize(r,i),this.blurMaterial.setSize(e,t)}initialize(e,t,s){s!==void 0&&(this.renderTargetA.texture.type=s,this.renderTargetB.texture.type=s,s!==k?(this.blurMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1",this.copyMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1"):e!==null&&e.outputColorSpace===y&&(this.renderTargetA.texture.colorSpace=y,this.renderTargetB.texture.colorSpace=y))}static get AUTO_SIZE(){return w.AUTO_SIZE}},Cs=`#include <common>
#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
#ifdef RANGE
uniform vec2 range;
#elif defined(THRESHOLD)
uniform float threshold;uniform float smoothing;
#endif
varying vec2 vUv;void main(){vec4 texel=texture2D(inputBuffer,vUv);float l=luminance(texel.rgb);float mask=1.0;
#ifdef RANGE
float low=step(range.x,l);float high=step(l,range.y);mask=low*high;
#elif defined(THRESHOLD)
mask=smoothstep(threshold,threshold+smoothing,l);
#endif
#ifdef COLOR
gl_FragColor=texel*mask;
#else
gl_FragColor=vec4(l*mask);
#endif
}`,Ps=class extends O{constructor(e=!1,t=null){super({name:"LuminanceMaterial",defines:{THREE_REVISION:Re.replace(/\D+/g,"")},uniforms:{inputBuffer:new x(null),threshold:new x(0),smoothing:new x(1),range:new x(null)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,fragmentShader:Cs,vertexShader:We}),this.colorOutput=e,this.luminanceRange=t}set inputBuffer(e){this.uniforms.inputBuffer.value=e}setInputBuffer(e){this.uniforms.inputBuffer.value=e}get threshold(){return this.uniforms.threshold.value}set threshold(e){this.smoothing>0||e>0?this.defines.THRESHOLD="1":delete this.defines.THRESHOLD,this.uniforms.threshold.value=e}getThreshold(){return this.threshold}setThreshold(e){this.threshold=e}get smoothing(){return this.uniforms.smoothing.value}set smoothing(e){this.threshold>0||e>0?this.defines.THRESHOLD="1":delete this.defines.THRESHOLD,this.uniforms.smoothing.value=e}getSmoothingFactor(){return this.smoothing}setSmoothingFactor(e){this.smoothing=e}get useThreshold(){return this.threshold>0||this.smoothing>0}set useThreshold(e){}get colorOutput(){return this.defines.COLOR!==void 0}set colorOutput(e){e?this.defines.COLOR="1":delete this.defines.COLOR,this.needsUpdate=!0}isColorOutputEnabled(e){return this.colorOutput}setColorOutputEnabled(e){this.colorOutput=e}get useRange(){return this.luminanceRange!==null}set useRange(e){this.luminanceRange=null}get luminanceRange(){return this.uniforms.range.value}set luminanceRange(e){e!==null?this.defines.RANGE="1":delete this.defines.RANGE,this.uniforms.range.value=e,this.needsUpdate=!0}getLuminanceRange(){return this.luminanceRange}setLuminanceRange(e){this.luminanceRange=e}},Is=class extends B{constructor({renderTarget:e,luminanceRange:t,colorOutput:s,resolutionScale:r=1,width:i=w.AUTO_SIZE,height:n=w.AUTO_SIZE,resolutionX:a=i,resolutionY:c=n}={}){super("LuminancePass"),this.fullscreenMaterial=new Ps(s,t),this.needsSwap=!1,this.renderTarget=e,this.renderTarget===void 0&&(this.renderTarget=new C(1,1,{depthBuffer:!1}),this.renderTarget.texture.name="LuminancePass.Target");const u=this.resolution=new w(this,a,c,r);u.addEventListener("change",o=>this.setSize(u.baseWidth,u.baseHeight))}get texture(){return this.renderTarget.texture}getTexture(){return this.renderTarget.texture}getResolution(){return this.resolution}render(e,t,s,r,i){const n=this.fullscreenMaterial;n.inputBuffer=t.texture,e.setRenderTarget(this.renderToScreen?null:this.renderTarget),e.render(this.scene,this.camera)}setSize(e,t){const s=this.resolution;s.setBaseSize(e,t),this.renderTarget.setSize(s.width,s.height)}initialize(e,t,s){s!==void 0&&s!==k&&(this.renderTarget.texture.type=s,this.fullscreenMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1")}},Fs=`#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
#define WEIGHT_INNER 0.125
#define WEIGHT_OUTER 0.05556
varying vec2 vUv;varying vec2 vUv00;varying vec2 vUv01;varying vec2 vUv02;varying vec2 vUv03;varying vec2 vUv04;varying vec2 vUv05;varying vec2 vUv06;varying vec2 vUv07;varying vec2 vUv08;varying vec2 vUv09;varying vec2 vUv10;varying vec2 vUv11;float clampToBorder(const in vec2 uv){return float(uv.s>=0.0&&uv.s<=1.0&&uv.t>=0.0&&uv.t<=1.0);}void main(){vec4 c=vec4(0.0);vec4 w=WEIGHT_INNER*vec4(clampToBorder(vUv00),clampToBorder(vUv01),clampToBorder(vUv02),clampToBorder(vUv03));c+=w.x*texture2D(inputBuffer,vUv00);c+=w.y*texture2D(inputBuffer,vUv01);c+=w.z*texture2D(inputBuffer,vUv02);c+=w.w*texture2D(inputBuffer,vUv03);w=WEIGHT_OUTER*vec4(clampToBorder(vUv04),clampToBorder(vUv05),clampToBorder(vUv06),clampToBorder(vUv07));c+=w.x*texture2D(inputBuffer,vUv04);c+=w.y*texture2D(inputBuffer,vUv05);c+=w.z*texture2D(inputBuffer,vUv06);c+=w.w*texture2D(inputBuffer,vUv07);w=WEIGHT_OUTER*vec4(clampToBorder(vUv08),clampToBorder(vUv09),clampToBorder(vUv10),clampToBorder(vUv11));c+=w.x*texture2D(inputBuffer,vUv08);c+=w.y*texture2D(inputBuffer,vUv09);c+=w.z*texture2D(inputBuffer,vUv10);c+=w.w*texture2D(inputBuffer,vUv11);c+=WEIGHT_OUTER*texture2D(inputBuffer,vUv);gl_FragColor=c;
#include <colorspace_fragment>
}`,zs="uniform vec2 texelSize;varying vec2 vUv;varying vec2 vUv00;varying vec2 vUv01;varying vec2 vUv02;varying vec2 vUv03;varying vec2 vUv04;varying vec2 vUv05;varying vec2 vUv06;varying vec2 vUv07;varying vec2 vUv08;varying vec2 vUv09;varying vec2 vUv10;varying vec2 vUv11;void main(){vUv=position.xy*0.5+0.5;vUv00=vUv+texelSize*vec2(-1.0,1.0);vUv01=vUv+texelSize*vec2(1.0,1.0);vUv02=vUv+texelSize*vec2(-1.0,-1.0);vUv03=vUv+texelSize*vec2(1.0,-1.0);vUv04=vUv+texelSize*vec2(-2.0,2.0);vUv05=vUv+texelSize*vec2(0.0,2.0);vUv06=vUv+texelSize*vec2(2.0,2.0);vUv07=vUv+texelSize*vec2(-2.0,0.0);vUv08=vUv+texelSize*vec2(2.0,0.0);vUv09=vUv+texelSize*vec2(-2.0,-2.0);vUv10=vUv+texelSize*vec2(0.0,-2.0);vUv11=vUv+texelSize*vec2(2.0,-2.0);gl_Position=vec4(position.xy,1.0,1.0);}",Os=class extends O{constructor(){super({name:"DownsamplingMaterial",uniforms:{inputBuffer:new x(null),texelSize:new x(new _)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,fragmentShader:Fs,vertexShader:zs})}set inputBuffer(e){this.uniforms.inputBuffer.value=e}setSize(e,t){this.uniforms.texelSize.value.set(1/e,1/t)}},Ns=`#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;uniform mediump sampler2D supportBuffer;
#else
uniform lowp sampler2D inputBuffer;uniform lowp sampler2D supportBuffer;
#endif
uniform float radius;varying vec2 vUv;varying vec2 vUv0;varying vec2 vUv1;varying vec2 vUv2;varying vec2 vUv3;varying vec2 vUv4;varying vec2 vUv5;varying vec2 vUv6;varying vec2 vUv7;void main(){vec4 c=vec4(0.0);c+=texture2D(inputBuffer,vUv0)*0.0625;c+=texture2D(inputBuffer,vUv1)*0.125;c+=texture2D(inputBuffer,vUv2)*0.0625;c+=texture2D(inputBuffer,vUv3)*0.125;c+=texture2D(inputBuffer,vUv)*0.25;c+=texture2D(inputBuffer,vUv4)*0.125;c+=texture2D(inputBuffer,vUv5)*0.0625;c+=texture2D(inputBuffer,vUv6)*0.125;c+=texture2D(inputBuffer,vUv7)*0.0625;vec4 baseColor=texture2D(supportBuffer,vUv);gl_FragColor=mix(baseColor,c,radius);
#include <colorspace_fragment>
}`,Gs="uniform vec2 texelSize;varying vec2 vUv;varying vec2 vUv0;varying vec2 vUv1;varying vec2 vUv2;varying vec2 vUv3;varying vec2 vUv4;varying vec2 vUv5;varying vec2 vUv6;varying vec2 vUv7;void main(){vUv=position.xy*0.5+0.5;vUv0=vUv+texelSize*vec2(-1.0,1.0);vUv1=vUv+texelSize*vec2(0.0,1.0);vUv2=vUv+texelSize*vec2(1.0,1.0);vUv3=vUv+texelSize*vec2(-1.0,0.0);vUv4=vUv+texelSize*vec2(1.0,0.0);vUv5=vUv+texelSize*vec2(-1.0,-1.0);vUv6=vUv+texelSize*vec2(0.0,-1.0);vUv7=vUv+texelSize*vec2(1.0,-1.0);gl_Position=vec4(position.xy,1.0,1.0);}",Hs=class extends O{constructor(){super({name:"UpsamplingMaterial",uniforms:{inputBuffer:new x(null),supportBuffer:new x(null),texelSize:new x(new _),radius:new x(.85)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,fragmentShader:Ns,vertexShader:Gs})}set inputBuffer(e){this.uniforms.inputBuffer.value=e}set supportBuffer(e){this.uniforms.supportBuffer.value=e}get radius(){return this.uniforms.radius.value}set radius(e){this.uniforms.radius.value=e}setSize(e,t){this.uniforms.texelSize.value.set(1/e,1/t)}},Ls=class extends B{constructor(){super("MipmapBlurPass"),this.needsSwap=!1,this.renderTarget=new C(1,1,{depthBuffer:!1}),this.renderTarget.texture.name="Upsampling.Mipmap0",this.downsamplingMipmaps=[],this.upsamplingMipmaps=[],this.downsamplingMaterial=new Os,this.upsamplingMaterial=new Hs,this.resolution=new _}get texture(){return this.renderTarget.texture}get levels(){return this.downsamplingMipmaps.length}set levels(e){if(this.levels!==e){const t=this.renderTarget;this.dispose(),this.downsamplingMipmaps=[],this.upsamplingMipmaps=[];for(let s=0;s<e;++s){const r=t.clone();r.texture.name="Downsampling.Mipmap"+s,this.downsamplingMipmaps.push(r)}this.upsamplingMipmaps.push(t);for(let s=1,r=e-1;s<r;++s){const i=t.clone();i.texture.name="Upsampling.Mipmap"+s,this.upsamplingMipmaps.push(i)}this.setSize(this.resolution.x,this.resolution.y)}}get radius(){return this.upsamplingMaterial.radius}set radius(e){this.upsamplingMaterial.radius=e}render(e,t,s,r,i){const{scene:n,camera:a}=this,{downsamplingMaterial:c,upsamplingMaterial:u}=this,{downsamplingMipmaps:o,upsamplingMipmaps:d}=this;let h=t;this.fullscreenMaterial=c;for(let p=0,v=o.length;p<v;++p){const S=o[p];c.setSize(h.width,h.height),c.inputBuffer=h.texture,e.setRenderTarget(S),e.render(n,a),h=S}this.fullscreenMaterial=u;for(let p=d.length-1;p>=0;--p){const v=d[p];u.setSize(h.width,h.height),u.inputBuffer=h.texture,u.supportBuffer=o[p].texture,e.setRenderTarget(v),e.render(n,a),h=v}}setSize(e,t){const s=this.resolution;s.set(e,t);let r=s.width,i=s.height;for(let n=0,a=this.downsamplingMipmaps.length;n<a;++n)r=Math.round(r*.5),i=Math.round(i*.5),this.downsamplingMipmaps[n].setSize(r,i),n<this.upsamplingMipmaps.length&&this.upsamplingMipmaps[n].setSize(r,i)}initialize(e,t,s){if(s!==void 0){const r=this.downsamplingMipmaps.concat(this.upsamplingMipmaps);for(const i of r)i.texture.type=s;if(s!==k)this.downsamplingMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1",this.upsamplingMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1";else if(e!==null&&e.outputColorSpace===y)for(const i of r)i.texture.colorSpace=y}}dispose(){super.dispose();for(const e of this.downsamplingMipmaps.concat(this.upsamplingMipmaps))e.dispose()}},ks=`#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D map;
#else
uniform lowp sampler2D map;
#endif
uniform float intensity;void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){outputColor=texture2D(map,uv)*intensity;}`,js=class extends le{constructor({blendFunction:e=m.SCREEN,luminanceThreshold:t=1,luminanceSmoothing:s=.03,mipmapBlur:r=!0,intensity:i=1,radius:n=.85,levels:a=8,kernelSize:c=we.LARGE,resolutionScale:u=.5,width:o=w.AUTO_SIZE,height:d=w.AUTO_SIZE,resolutionX:h=o,resolutionY:p=d}={}){super("BloomEffect",ks,{blendFunction:e,uniforms:new Map([["map",new x(null)],["intensity",new x(i)]])}),this.renderTarget=new C(1,1,{depthBuffer:!1}),this.renderTarget.texture.name="Bloom.Target",this.blurPass=new As({kernelSize:c}),this.luminancePass=new Is({colorOutput:!0}),this.luminanceMaterial.threshold=t,this.luminanceMaterial.smoothing=s,this.mipmapBlurPass=new Ls,this.mipmapBlurPass.enabled=r,this.mipmapBlurPass.radius=n,this.mipmapBlurPass.levels=a,this.uniforms.get("map").value=r?this.mipmapBlurPass.texture:this.renderTarget.texture;const v=this.resolution=new w(this,h,p,u);v.addEventListener("change",S=>this.setSize(v.baseWidth,v.baseHeight))}get texture(){return this.mipmapBlurPass.enabled?this.mipmapBlurPass.texture:this.renderTarget.texture}getTexture(){return this.texture}getResolution(){return this.resolution}getBlurPass(){return this.blurPass}getLuminancePass(){return this.luminancePass}get luminanceMaterial(){return this.luminancePass.fullscreenMaterial}getLuminanceMaterial(){return this.luminancePass.fullscreenMaterial}get width(){return this.resolution.width}set width(e){this.resolution.preferredWidth=e}get height(){return this.resolution.height}set height(e){this.resolution.preferredHeight=e}get dithering(){return this.blurPass.dithering}set dithering(e){this.blurPass.dithering=e}get kernelSize(){return this.blurPass.kernelSize}set kernelSize(e){this.blurPass.kernelSize=e}get distinction(){return console.warn(this.name,"distinction was removed"),1}set distinction(e){console.warn(this.name,"distinction was removed")}get intensity(){return this.uniforms.get("intensity").value}set intensity(e){this.uniforms.get("intensity").value=e}getIntensity(){return this.intensity}setIntensity(e){this.intensity=e}getResolutionScale(){return this.resolution.scale}setResolutionScale(e){this.resolution.scale=e}update(e,t,s){const r=this.renderTarget,i=this.luminancePass;i.enabled?(i.render(e,t),this.mipmapBlurPass.enabled?this.mipmapBlurPass.render(e,i.renderTarget):this.blurPass.render(e,i.renderTarget,r)):this.mipmapBlurPass.enabled?this.mipmapBlurPass.render(e,t):this.blurPass.render(e,t,r)}setSize(e,t){const s=this.resolution;s.setBaseSize(e,t),this.renderTarget.setSize(s.width,s.height),this.blurPass.resolution.copy(s),this.luminancePass.setSize(e,t),this.mipmapBlurPass.setSize(e,t)}initialize(e,t,s){this.blurPass.initialize(e,t,s),this.luminancePass.initialize(e,t,s),this.mipmapBlurPass.initialize(e,t,s),s!==void 0&&(this.renderTarget.texture.type=s,e!==null&&e.outputColorSpace===y&&(this.renderTarget.texture.colorSpace=y))}},qe=class extends B{constructor(e,t,s=null){super("RenderPass",e,t),this.needsSwap=!1,this.needsDepthBlit=!0,this.clearPass=new Xe,this.overrideMaterialManager=s===null?null:new Pe(s),this.ignoreBackground=!1,this.skipShadowMapUpdate=!1,this.selection=null}set mainScene(e){this.scene=e}set mainCamera(e){this.camera=e}get renderToScreen(){return super.renderToScreen}set renderToScreen(e){super.renderToScreen=e,this.clearPass.renderToScreen=e}get overrideMaterial(){const e=this.overrideMaterialManager;return e!==null?e.material:null}set overrideMaterial(e){const t=this.overrideMaterialManager;e!==null?t!==null?t.setMaterial(e):this.overrideMaterialManager=new Pe(e):t!==null&&(t.dispose(),this.overrideMaterialManager=null)}getOverrideMaterial(){return this.overrideMaterial}setOverrideMaterial(e){this.overrideMaterial=e}get clear(){return this.clearPass.enabled}set clear(e){this.clearPass.enabled=e}getSelection(){return this.selection}setSelection(e){this.selection=e}isBackgroundDisabled(){return this.ignoreBackground}setBackgroundDisabled(e){this.ignoreBackground=e}isShadowMapDisabled(){return this.skipShadowMapUpdate}setShadowMapDisabled(e){this.skipShadowMapUpdate=e}getClearPass(){return this.clearPass}render(e,t,s,r,i){const n=this.scene,a=this.camera,c=this.selection,u=a.layers.mask,o=n.background,d=e.shadowMap.autoUpdate,h=this.renderToScreen?null:t;c!==null&&a.layers.set(c.getLayer()),this.skipShadowMapUpdate&&(e.shadowMap.autoUpdate=!1),(this.ignoreBackground||this.clearPass.overrideClearColor!==null)&&(n.background=null),this.clearPass.enabled&&this.clearPass.render(e,t),e.setRenderTarget(h),this.overrideMaterialManager!==null?this.overrideMaterialManager.render(e,n,a):e.render(n,a),a.layers.mask=u,n.background=o,e.shadowMap.autoUpdate=d}},ee={DEFAULT:0,ESKIL:1},Vs=`#include <packing>
#ifdef GL_FRAGMENT_PRECISION_HIGH
uniform highp sampler2D depthBuffer;
#else
uniform mediump sampler2D depthBuffer;
#endif
#ifdef DOWNSAMPLE_NORMALS
uniform lowp sampler2D normalBuffer;
#endif
varying vec2 vUv0;varying vec2 vUv1;varying vec2 vUv2;varying vec2 vUv3;float readDepth(const in vec2 uv){
#if DEPTH_PACKING == 3201
return unpackRGBAToDepth(texture2D(depthBuffer,uv));
#else
return texture2D(depthBuffer,uv).r;
#endif
}int findBestDepth(const in float samples[4]){float c=(samples[0]+samples[1]+samples[2]+samples[3])*0.25;float distances[4];distances[0]=abs(c-samples[0]);distances[1]=abs(c-samples[1]);distances[2]=abs(c-samples[2]);distances[3]=abs(c-samples[3]);float maxDistance=max(max(distances[0],distances[1]),max(distances[2],distances[3]));int remaining[3];int rejected[3];int i,j,k;for(i=0,j=0,k=0;i<4;++i){if(distances[i]<maxDistance){remaining[j++]=i;}else{rejected[k++]=i;}}for(;j<3;++j){remaining[j]=rejected[--k];}vec3 s=vec3(samples[remaining[0]],samples[remaining[1]],samples[remaining[2]]);c=(s.x+s.y+s.z)/3.0;distances[0]=abs(c-s.x);distances[1]=abs(c-s.y);distances[2]=abs(c-s.z);float minDistance=min(distances[0],min(distances[1],distances[2]));for(i=0;i<3;++i){if(distances[i]==minDistance){break;}}return remaining[i];}void main(){float d[4];d[0]=readDepth(vUv0);d[1]=readDepth(vUv1);d[2]=readDepth(vUv2);d[3]=readDepth(vUv3);int index=findBestDepth(d);
#ifdef DOWNSAMPLE_NORMALS
vec3 n[4];n[0]=texture2D(normalBuffer,vUv0).rgb;n[1]=texture2D(normalBuffer,vUv1).rgb;n[2]=texture2D(normalBuffer,vUv2).rgb;n[3]=texture2D(normalBuffer,vUv3).rgb;
#else
vec3 n[4];n[0]=vec3(0.0);n[1]=vec3(0.0);n[2]=vec3(0.0);n[3]=vec3(0.0);
#endif
gl_FragColor=vec4(n[index],d[index]);}`,Ws="uniform vec2 texelSize;varying vec2 vUv0;varying vec2 vUv1;varying vec2 vUv2;varying vec2 vUv3;void main(){vec2 uv=position.xy*0.5+0.5;vUv0=uv;vUv1=vec2(uv.x,uv.y+texelSize.y);vUv2=vec2(uv.x+texelSize.x,uv.y);vUv3=uv+texelSize;gl_Position=vec4(position.xy,1.0,1.0);}",Ks=class extends O{constructor(){super({name:"DepthDownsamplingMaterial",defines:{DEPTH_PACKING:"0"},uniforms:{depthBuffer:new x(null),normalBuffer:new x(null),texelSize:new x(new _)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,fragmentShader:Vs,vertexShader:Ws})}set depthBuffer(e){this.uniforms.depthBuffer.value=e}set depthPacking(e){this.defines.DEPTH_PACKING=e.toFixed(0),this.needsUpdate=!0}setDepthBuffer(e,t=Q){this.depthBuffer=e,this.depthPacking=t}set normalBuffer(e){this.uniforms.normalBuffer.value=e,e!==null?this.defines.DOWNSAMPLE_NORMALS="1":delete this.defines.DOWNSAMPLE_NORMALS,this.needsUpdate=!0}setNormalBuffer(e){this.normalBuffer=e}setTexelSize(e,t){this.uniforms.texelSize.value.set(e,t)}setSize(e,t){this.uniforms.texelSize.value.set(1/e,1/t)}},Xs=class extends B{constructor({normalBuffer:e=null,resolutionScale:t=.5,width:s=w.AUTO_SIZE,height:r=w.AUTO_SIZE,resolutionX:i=s,resolutionY:n=r}={}){super("DepthDownsamplingPass");const a=new Ks;a.normalBuffer=e,this.fullscreenMaterial=a,this.needsDepthTexture=!0,this.needsSwap=!1,this.renderTarget=new C(1,1,{minFilter:oe,magFilter:oe,depthBuffer:!1,type:Ne}),this.renderTarget.texture.name="DepthDownsamplingPass.Target",this.renderTarget.texture.generateMipmaps=!1;const c=this.resolution=new w(this,i,n,t);c.addEventListener("change",u=>this.setSize(c.baseWidth,c.baseHeight))}get texture(){return this.renderTarget.texture}getTexture(){return this.renderTarget.texture}getResolution(){return this.resolution}setDepthTexture(e,t=Q){this.fullscreenMaterial.depthBuffer=e,this.fullscreenMaterial.depthPacking=t}render(e,t,s,r,i){e.setRenderTarget(this.renderToScreen?null:this.renderTarget),e.render(this.scene,this.camera)}setSize(e,t){const s=this.resolution;s.setBaseSize(e,t),this.renderTarget.setSize(s.width,s.height),this.fullscreenMaterial.setSize(e,t)}initialize(e,t,s){const r=e.getContext();if(!(r.getExtension("EXT_color_buffer_float")||r.getExtension("EXT_color_buffer_half_float")))throw new Error("Rendering to float texture is not supported.")}},qs=`uniform float offset;uniform float darkness;void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){const vec2 center=vec2(0.5);vec3 color=inputColor.rgb;
#if VIGNETTE_TECHNIQUE == 0
float d=distance(uv,center);color*=smoothstep(0.8,offset*0.799,d*(darkness+offset));
#else
vec2 coord=(uv-center)*vec2(offset);color=mix(color,vec3(1.0-darkness),dot(coord,coord));
#endif
outputColor=vec4(color,inputColor.a);}`,$s=class extends le{constructor({blendFunction:e,eskil:t=!1,technique:s=t?ee.ESKIL:ee.DEFAULT,offset:r=.5,darkness:i=.5}={}){super("VignetteEffect",qs,{blendFunction:e,defines:new Map([["VIGNETTE_TECHNIQUE",s.toFixed(0)]]),uniforms:new Map([["offset",new x(r)],["darkness",new x(i)]])})}get technique(){return Number(this.defines.get("VIGNETTE_TECHNIQUE"))}set technique(e){this.technique!==e&&(this.defines.set("VIGNETTE_TECHNIQUE",e.toFixed(0)),this.setChanged())}get eskil(){return this.technique===ee.ESKIL}set eskil(e){this.technique=e?ee.ESKIL:ee.DEFAULT}getTechnique(){return this.technique}setTechnique(e){this.technique=e}get offset(){return this.uniforms.get("offset").value}set offset(e){this.uniforms.get("offset").value=e}getOffset(){return this.offset}setOffset(e){this.offset=e}get darkness(){return this.uniforms.get("darkness").value}set darkness(e){this.uniforms.get("darkness").value=e}getDarkness(){return this.darkness}setDarkness(e){this.darkness=e}},Zs=`#include <common>
#include <packing>
#include <dithering_pars_fragment>
#define packFloatToRGBA(v) packDepthToRGBA(v)
#define unpackRGBAToFloat(v) unpackRGBAToDepth(v)
#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
#if DEPTH_PACKING == 3201
uniform lowp sampler2D depthBuffer;
#elif defined(GL_FRAGMENT_PRECISION_HIGH)
uniform highp sampler2D depthBuffer;
#else
uniform mediump sampler2D depthBuffer;
#endif
uniform vec2 resolution;uniform vec2 texelSize;uniform float cameraNear;uniform float cameraFar;uniform float aspect;uniform float time;varying vec2 vUv;vec4 sRGBToLinear(const in vec4 value){return vec4(mix(pow(value.rgb*0.9478672986+vec3(0.0521327014),vec3(2.4)),value.rgb*0.0773993808,vec3(lessThanEqual(value.rgb,vec3(0.04045)))),value.a);}float readDepth(const in vec2 uv){
#if DEPTH_PACKING == 3201
float depth=unpackRGBAToDepth(texture2D(depthBuffer,uv));
#else
float depth=texture2D(depthBuffer,uv).r;
#endif
#if defined(USE_LOGARITHMIC_DEPTH_BUFFER) || defined(LOG_DEPTH)
float d=pow(2.0,depth*log2(cameraFar+1.0))-1.0;float a=cameraFar/(cameraFar-cameraNear);float b=cameraFar*cameraNear/(cameraNear-cameraFar);depth=a+b/d;
#elif defined(USE_REVERSED_DEPTH_BUFFER)
depth=1.0-depth;
#endif
return depth;}float getViewZ(const in float depth){
#ifdef PERSPECTIVE_CAMERA
return perspectiveDepthToViewZ(depth,cameraNear,cameraFar);
#else
return orthographicDepthToViewZ(depth,cameraNear,cameraFar);
#endif
}vec3 RGBToHCV(const in vec3 RGB){vec4 P=mix(vec4(RGB.bg,-1.0,2.0/3.0),vec4(RGB.gb,0.0,-1.0/3.0),step(RGB.b,RGB.g));vec4 Q=mix(vec4(P.xyw,RGB.r),vec4(RGB.r,P.yzx),step(P.x,RGB.r));float C=Q.x-min(Q.w,Q.y);float H=abs((Q.w-Q.y)/(6.0*C+EPSILON)+Q.z);return vec3(H,C,Q.x);}vec3 RGBToHSL(const in vec3 RGB){vec3 HCV=RGBToHCV(RGB);float L=HCV.z-HCV.y*0.5;float S=HCV.y/(1.0-abs(L*2.0-1.0)+EPSILON);return vec3(HCV.x,S,L);}vec3 HueToRGB(const in float H){float R=abs(H*6.0-3.0)-1.0;float G=2.0-abs(H*6.0-2.0);float B=2.0-abs(H*6.0-4.0);return clamp(vec3(R,G,B),0.0,1.0);}vec3 HSLToRGB(const in vec3 HSL){vec3 RGB=HueToRGB(HSL.x);float C=(1.0-abs(2.0*HSL.z-1.0))*HSL.y;return(RGB-0.5)*C+HSL.z;}FRAGMENT_HEAD void main(){FRAGMENT_MAIN_UV vec4 color0=texture2D(inputBuffer,UV);vec4 color1=vec4(0.0);FRAGMENT_MAIN_IMAGE color0.a=clamp(color0.a,0.0,1.0);gl_FragColor=color0;
#ifdef ENCODE_OUTPUT
#include <colorspace_fragment>
#endif
#include <dithering_fragment>
}`,Qs="uniform vec2 resolution;uniform vec2 texelSize;uniform float cameraNear;uniform float cameraFar;uniform float aspect;uniform float time;varying vec2 vUv;VERTEX_HEAD void main(){vUv=position.xy*0.5+0.5;VERTEX_MAIN_SUPPORT gl_Position=vec4(position.xy,1.0,1.0);}",Ys=class extends O{constructor(e,t,s,r,i=!1){super({name:"EffectMaterial",defines:{THREE_REVISION:Re.replace(/\D+/g,""),DEPTH_PACKING:"0",ENCODE_OUTPUT:"1"},uniforms:{inputBuffer:new x(null),depthBuffer:new x(null),resolution:new x(new _),texelSize:new x(new _),cameraNear:new x(.3),cameraFar:new x(1e3),aspect:new x(1),time:new x(0)},blending:q,toneMapped:!1,depthWrite:!1,depthTest:!1,dithering:i}),e&&this.setShaderParts(e),t&&this.setDefines(t),s&&this.setUniforms(s),this.copyCameraSettings(r)}set inputBuffer(e){this.uniforms.inputBuffer.value=e}setInputBuffer(e){this.uniforms.inputBuffer.value=e}get depthBuffer(){return this.uniforms.depthBuffer.value}set depthBuffer(e){this.uniforms.depthBuffer.value=e}get depthPacking(){return Number(this.defines.DEPTH_PACKING)}set depthPacking(e){this.defines.DEPTH_PACKING=e.toFixed(0),this.needsUpdate=!0}setDepthBuffer(e,t=Q){this.depthBuffer=e,this.depthPacking=t}setShaderData(e){this.setShaderParts(e.shaderParts),this.setDefines(e.defines),this.setUniforms(e.uniforms),this.setExtensions(e.extensions)}setShaderParts(e){return this.fragmentShader=Zs.replace(T.FRAGMENT_HEAD,e.get(T.FRAGMENT_HEAD)||"").replace(T.FRAGMENT_MAIN_UV,e.get(T.FRAGMENT_MAIN_UV)||"").replace(T.FRAGMENT_MAIN_IMAGE,e.get(T.FRAGMENT_MAIN_IMAGE)||""),this.vertexShader=Qs.replace(T.VERTEX_HEAD,e.get(T.VERTEX_HEAD)||"").replace(T.VERTEX_MAIN_SUPPORT,e.get(T.VERTEX_MAIN_SUPPORT)||""),this.needsUpdate=!0,this}setDefines(e){for(const t of e.entries())this.defines[t[0]]=t[1];return this.needsUpdate=!0,this}setUniforms(e){for(const t of e.entries())this.uniforms[t[0]]=t[1];return this}setExtensions(e){this.extensions={};for(const t of e)this.extensions[t]=!0;return this}get encodeOutput(){return this.defines.ENCODE_OUTPUT!==void 0}set encodeOutput(e){this.encodeOutput!==e&&(e?this.defines.ENCODE_OUTPUT="1":delete this.defines.ENCODE_OUTPUT,this.needsUpdate=!0)}isOutputEncodingEnabled(e){return this.encodeOutput}setOutputEncodingEnabled(e){this.encodeOutput=e}get time(){return this.uniforms.time.value}set time(e){this.uniforms.time.value=e}setDeltaTime(e){this.uniforms.time.value+=e}adoptCameraSettings(e){this.copyCameraSettings(e)}copyCameraSettings(e){e&&(this.uniforms.cameraNear.value=e.near,this.uniforms.cameraFar.value=e.far,e instanceof ct?this.defines.PERSPECTIVE_CAMERA="1":delete this.defines.PERSPECTIVE_CAMERA,this.needsUpdate=!0)}setSize(e,t){const s=this.uniforms;s.resolution.value.set(e,t),s.texelSize.value.set(1/e,1/t),s.aspect.value=e/t}static get Section(){return T}};function Ie(e,t,s){for(const r of t){const i="$1"+e+r.charAt(0).toUpperCase()+r.slice(1),n=new RegExp("([^\\.])(\\b"+r+"\\b)","g");for(const a of s.entries())a[1]!==null&&s.set(a[0],a[1].replace(n,i))}}function Js(e,t,s){let r=t.getFragmentShader(),i=t.getVertexShader();const n=r!==void 0&&/mainImage/.test(r),a=r!==void 0&&/mainUv/.test(r);if(s.attributes|=t.getAttributes(),r===void 0)throw new Error(`Missing fragment shader (${t.name})`);if(a&&(s.attributes&z.CONVOLUTION)!==0)throw new Error(`Effects that transform UVs are incompatible with convolution effects (${t.name})`);if(!n&&!a)throw new Error(`Could not find mainImage or mainUv function (${t.name})`);{const c=/\w+\s+(\w+)\([\w\s,]*\)\s*{/g,u=s.shaderParts;let o=u.get(T.FRAGMENT_HEAD)||"",d=u.get(T.FRAGMENT_MAIN_UV)||"",h=u.get(T.FRAGMENT_MAIN_IMAGE)||"",p=u.get(T.VERTEX_HEAD)||"",v=u.get(T.VERTEX_MAIN_SUPPORT)||"";const S=new Set,b=new Set;if(a&&(d+=`	${e}MainUv(UV);
`,s.uvTransformation=!0),i!==null&&/mainSupport/.test(i)){const E=/mainSupport *\([\w\s]*?uv\s*?\)/.test(i);v+=`	${e}MainSupport(`,v+=E?`vUv);
`:`);
`;for(const g of i.matchAll(/(?:varying\s+\w+\s+([\S\s]*?);)/g))for(const U of g[1].split(/\s*,\s*/))s.varyings.add(U),S.add(U),b.add(U);for(const g of i.matchAll(c))b.add(g[1])}for(const E of r.matchAll(c))b.add(E[1]);for(const E of t.defines.keys())b.add(E.replace(/\([\w\s,]*\)/g,""));for(const E of t.uniforms.keys())b.add(E);b.delete("while"),b.delete("for"),b.delete("if"),t.uniforms.forEach((E,g)=>s.uniforms.set(e+g.charAt(0).toUpperCase()+g.slice(1),E)),t.defines.forEach((E,g)=>s.defines.set(e+g.charAt(0).toUpperCase()+g.slice(1),E));const M=new Map([["fragment",r],["vertex",i]]);Ie(e,b,s.defines),Ie(e,b,M),r=M.get("fragment"),i=M.get("vertex");const R=t.blendMode;if(s.blendModes.set(R.blendFunction,R),n){t.inputColorSpace!==null&&t.inputColorSpace!==s.colorSpace&&(h+=t.inputColorSpace===y?`color0 = sRGBTransferOETF(color0);
	`:`color0 = sRGBToLinear(color0);
	`),t.outputColorSpace!==He?s.colorSpace=t.outputColorSpace:t.inputColorSpace!==null&&(s.colorSpace=t.inputColorSpace);const E=/MainImage *\([\w\s,]*?depth[\w\s,]*?\)/;h+=`${e}MainImage(color0, UV, `,(s.attributes&z.DEPTH)!==0&&E.test(r)&&(h+="depth, ",s.readDepth=!0),h+=`color1);
	`;const g=e+"BlendOpacity";s.uniforms.set(g,R.opacity),h+=`color0 = blend${R.blendFunction}(color0, color1, ${g});

	`,o+=`uniform float ${g};

`}if(o+=r+`
`,i!==null&&(p+=i+`
`),u.set(T.FRAGMENT_HEAD,o),u.set(T.FRAGMENT_MAIN_UV,d),u.set(T.FRAGMENT_MAIN_IMAGE,h),u.set(T.VERTEX_HEAD,p),u.set(T.VERTEX_MAIN_SUPPORT,v),t.extensions!==null)for(const E of t.extensions)s.extensions.add(E)}}var er=class extends B{constructor(e,...t){super("EffectPass"),this.fullscreenMaterial=new Ys(null,null,null,e),this.listener=s=>this.handleEvent(s),this.effects=[],this.setEffects(t),this.skipRendering=!1,this.minTime=1,this.maxTime=Number.POSITIVE_INFINITY,this.timeScale=1}set mainScene(e){for(const t of this.effects)t.mainScene=e}set mainCamera(e){this.fullscreenMaterial.copyCameraSettings(e);for(const t of this.effects)t.mainCamera=e}get encodeOutput(){return this.fullscreenMaterial.encodeOutput}set encodeOutput(e){this.fullscreenMaterial.encodeOutput=e}get dithering(){return this.fullscreenMaterial.dithering}set dithering(e){const t=this.fullscreenMaterial;t.dithering=e,t.needsUpdate=!0}setEffects(e){for(const t of this.effects)t.removeEventListener("change",this.listener);this.effects=e.sort((t,s)=>s.attributes-t.attributes);for(const t of this.effects)t.addEventListener("change",this.listener)}updateMaterial(){const e=new Kt;let t=0;for(const a of this.effects)if(a.blendMode.blendFunction===m.DST)e.attributes|=a.getAttributes()&z.DEPTH;else{if((e.attributes&a.getAttributes()&z.CONVOLUTION)!==0)throw new Error(`Convolution effects cannot be merged (${a.name})`);Js("e"+t++,a,e)}let s=e.shaderParts.get(T.FRAGMENT_HEAD),r=e.shaderParts.get(T.FRAGMENT_MAIN_IMAGE),i=e.shaderParts.get(T.FRAGMENT_MAIN_UV);const n=/\bblend\b/g;for(const a of e.blendModes.values())s+=a.getShaderCode().replace(n,`blend${a.blendFunction}`)+`
`;(e.attributes&z.DEPTH)!==0?(e.readDepth&&(r=`float depth = readDepth(UV);

	`+r),this.needsDepthTexture=this.getDepthTexture()===null):this.needsDepthTexture=!1,e.colorSpace===y&&(r+=`color0 = sRGBToLinear(color0);
	`),e.uvTransformation?(i=`vec2 transformedUv = vUv;
`+i,e.defines.set("UV","transformedUv")):e.defines.set("UV","vUv"),e.shaderParts.set(T.FRAGMENT_HEAD,s),e.shaderParts.set(T.FRAGMENT_MAIN_IMAGE,r),e.shaderParts.set(T.FRAGMENT_MAIN_UV,i);for(const[a,c]of e.shaderParts)c!==null&&e.shaderParts.set(a,c.trim().replace(/^#/,`
#`));this.skipRendering=t===0,this.needsSwap=!this.skipRendering,this.fullscreenMaterial.setShaderData(e)}recompile(){this.updateMaterial()}getDepthTexture(){return this.fullscreenMaterial.depthBuffer}setDepthTexture(e,t=Q){this.fullscreenMaterial.depthBuffer=e,this.fullscreenMaterial.depthPacking=t;for(const s of this.effects)s.setDepthTexture(e,t)}render(e,t,s,r,i){for(const n of this.effects)n.update(e,t,r);if(!this.skipRendering||this.renderToScreen){const n=this.fullscreenMaterial;n.inputBuffer=t.texture,n.time+=r*this.timeScale,e.setRenderTarget(this.renderToScreen?null:s),e.render(this.scene,this.camera)}}setSize(e,t){this.fullscreenMaterial.setSize(e,t);for(const s of this.effects)s.setSize(e,t)}initialize(e,t,s){this.renderer=e;for(const r of this.effects)r.initialize(e,t,s);this.updateMaterial(),s!==void 0&&s!==k&&(this.fullscreenMaterial.defines.FRAMEBUFFER_PRECISION_HIGH="1")}dispose(){super.dispose();for(const e of this.effects)e.removeEventListener("change",this.listener),e.dispose()}handleEvent(e){switch(e.type){case"change":this.recompile();break}}},tr=class extends B{constructor(e,t,{renderTarget:s,resolutionScale:r=1,width:i=w.AUTO_SIZE,height:n=w.AUTO_SIZE,resolutionX:a=i,resolutionY:c=n}={}){super("NormalPass"),this.needsSwap=!1,this.renderPass=new qe(e,t,new nt);const u=this.renderPass;u.ignoreBackground=!0,u.skipShadowMapUpdate=!0;const o=u.getClearPass();o.overrideClearColor=new Me(7829503),o.overrideClearAlpha=1,this.renderTarget=s,this.renderTarget===void 0&&(this.renderTarget=new C(1,1,{minFilter:oe,magFilter:oe}),this.renderTarget.texture.name="NormalPass.Target");const d=this.resolution=new w(this,a,c,r);d.addEventListener("change",h=>this.setSize(d.baseWidth,d.baseHeight))}set mainScene(e){this.renderPass.mainScene=e}set mainCamera(e){this.renderPass.mainCamera=e}get texture(){return this.renderTarget.texture}getTexture(){return this.renderTarget.texture}getResolution(){return this.resolution}getResolutionScale(){return this.resolution.scale}setResolutionScale(e){this.resolution.scale=e}render(e,t,s,r,i){const n=this.renderToScreen?null:this.renderTarget;this.renderPass.render(e,n,n)}setSize(e,t){const s=this.resolution;s.setBaseSize(e,t),this.renderTarget.setSize(s.width,s.height)}};const sr=f.createContext(null),Fe=e=>(e.getAttributes()&z.CONVOLUTION)===z.CONVOLUTION,rr=ge.memo(f.forwardRef(({children:e,camera:t,scene:s,resolutionScale:r,enabled:i=!0,renderPriority:n=1,autoClear:a=!0,depthBuffer:c,enableNormalPass:u,stencilBuffer:o,multisampling:d=8,frameBufferType:h=dt},p)=>{const{gl:v,scene:S,camera:b,size:M}=Te(),R=s||S,E=t||b,[g,U,W]=f.useMemo(()=>{const N=mt(),D=new Wt(v,{depthBuffer:c,stencilBuffer:o,multisampling:d>0&&N?d:0,frameBufferType:h});D.addPass(new qe(R,E));let F=null,A=null;return u&&(A=new tr(R,E),A.enabled=!1,D.addPass(A),r!==void 0&&N&&(F=new Xs({normalBuffer:A.texture,resolutionScale:r}),F.enabled=!1,D.addPass(F))),[D,A,F]},[E,v,c,o,d,h,R,u,r]);f.useEffect(()=>g==null?void 0:g.setSize(M.width,M.height),[g,M]),P((N,D)=>{if(i){const F=v.autoClear;v.autoClear=a,o&&!a&&v.clearStencil(),g.render(D),v.autoClear=F}},i?n:0);const _e=f.useRef(null);f.useLayoutEffect(()=>{var N;const D=[],F=(N=_e.current)==null?void 0:N.__r3f;if(F&&g){const A=F.objects;for(let K=0;K<A.length;K++){const Y=A[K];if(Y instanceof le){const Be=[Y];if(!Fe(Y)){let de=null;for(;(de=A[K+1])instanceof le&&!Fe(de);)Be.push(de),K++}const Qe=new er(E,...Be);D.push(Qe)}else Y instanceof B&&D.push(Y)}for(const K of D)g==null||g.addPass(K);U&&(U.enabled=!0),W&&(W.enabled=!0)}return()=>{for(const A of D)g==null||g.removePass(A);U&&(U.enabled=!1),W&&(W.enabled=!1)}},[g,e,E,U,W]),f.useEffect(()=>{const N=v.toneMapping;return v.toneMapping=ht,()=>{v.toneMapping=N}},[v]);const Ze=f.useMemo(()=>({composer:g,normalPass:U,downSamplingPass:W,resolutionScale:r,camera:E,scene:R}),[g,U,W,r,E,R]);return f.useImperativeHandle(p,()=>g,[g]),l.jsx(sr.Provider,{value:Ze,children:l.jsx("group",{ref:_e,children:e})})}));let ir=0;const ze=new WeakMap,$e=(e,t)=>ge.forwardRef(function({blendFunction:r=t==null?void 0:t.blendFunction,opacity:i=t==null?void 0:t.opacity,...n},a){let c=ze.get(e);if(!c){const d=`@react-three/postprocessing/${e.name}-${ir++}`;Je({[d]:e}),ze.set(e,c=d)}const u=Te(d=>d.camera),o=ge.useMemo(()=>{var d,h;return[...(d=t==null?void 0:t.args)!=null?d:[],...(h=n.args)!=null?h:[{...t,...n}]]},[JSON.stringify(n)]);return l.jsx(c,{camera:u,"blendMode-blendFunction":r,"blendMode-opacity-value":i,...n,ref:a,args:o})}),nr=$e(js,{blendFunction:m.ADD}),ar=$e($s);function or({samples:e=4}){return l.jsxs(rr,{multisampling:e,children:[l.jsx(nr,{mipmapBlur:!0,intensity:1.15,luminanceThreshold:.16,luminanceSmoothing:.22}),l.jsx(ar,{offset:.2,darkness:.62})]})}function lr(){const e=f.useRef({x:0,y:0}),t=f.useRef(new te(0,.62,15.5));return f.useEffect(()=>{const s=r=>{e.current.x=r.clientX/window.innerWidth*2-1,e.current.y=-(r.clientY/window.innerHeight*2-1)};return window.addEventListener("mousemove",s,{passive:!0}),()=>window.removeEventListener("mousemove",s)},[]),P(s=>{const r=V(),i=j(r),n=X.getState(),a=n.scrollProgress;i.done&&!n.introDone&&n.finishIntro();const c=s.size.width/Math.max(1,s.size.height);let u=i.cameraZ+a*3.4;c<1&&(u*=Math.pow(1/Math.max(c,.4),.55));const o=s.clock.elapsedTime,d=Math.sin(o*85)*.07*i.flash,h=Math.cos(o*97)*.055*i.flash;t.current.set(e.current.x*.55+d,.62+e.current.y*.32+h-a*.45,u),s.camera.position.lerp(t.current,.05),s.camera.lookAt(0,.48+a*1.1,0)}),null}function cr({children:e}){const t=f.useRef(null);return P(()=>{if(!t.current)return;const s=X.getState().scrollProgress;t.current.position.y=.95+s*2.7,t.current.rotation.y=s*.85;const r=1-s*.16;t.current.scale.setScalar(r)}),l.jsx("group",{ref:t,children:e})}function Er({onSelectWorld:e}){const{t}=Ye(),[s,r]=f.useState("always"),i=typeof window<"u"&&(window.matchMedia("(pointer: coarse)").matches||window.innerWidth<760),n=f.useMemo(()=>typeof window<"u"&&(window.matchMedia("(pointer: coarse)").matches||window.innerWidth<760)?{particles:1800,dpr:[1,1.2],samples:0}:{particles:6500,dpr:[1,1.5],samples:2},[]);return f.useEffect(()=>{const a=()=>r(document.hidden?"never":"always");return document.addEventListener("visibilitychange",a),()=>document.removeEventListener("visibilitychange",a)},[]),l.jsxs(et,{dpr:n.dpr,frameloop:s,camera:{position:[0,.62,15.5],fov:48,near:.1,far:260},gl:{antialias:!1,alpha:!1,powerPreference:"high-performance"},style:{touchAction:"pan-y"},fallback:l.jsx("div",{className:"hero-scene-fallback",role:"img","aria-label":t("landing.sceneAria")}),children:[l.jsx("color",{attach:"background",args:["#010208"]}),l.jsx("ambientLight",{intensity:.65}),l.jsx("pointLight",{position:[6,4,6],intensity:1.6,decay:0,color:"#00e5ff"}),l.jsx("pointLight",{position:[-6,-3,2],intensity:1.1,decay:0,color:"#7c3aed"}),l.jsxs(f.Suspense,{fallback:null,children:[l.jsx(Mt,{}),l.jsx(Et,{radius:85,depth:45,count:i?1600:3200,factor:i?3:4,saturation:.15,fade:!0,speed:.6}),l.jsxs(cr,{children:[l.jsx(Ct,{count:n.particles}),l.jsx(Ut,{}),l.jsx(Pt,{}),l.jsx(It,{}),l.jsx(Ft,{onSelectWorld:e}),l.jsx(zt,{})]}),l.jsx(lr,{})]}),l.jsx(or,{samples:n.samples})]})}export{Er as default};
//# sourceMappingURL=HeroScene-DZpqrO7p.js.map
