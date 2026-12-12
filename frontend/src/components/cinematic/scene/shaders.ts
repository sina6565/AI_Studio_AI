/* GLSL for the SINA cosmos: fully procedural planets (no textures) — terran
   worlds with oceans, continents, clouds and city lights, banded gas giants
   with storms and rings, cratered volcanic and icy worlds — all lit by one
   distant sun so each body shows a real day/night terminator, plus a molten
   gold core, fiery particle rings and a soft nebula. Value-noise fbm only —
   cheap enough for integrated GPUs and phones. */

export const NOISE = /* glsl */ `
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
    for (int i = 0; i < OCTAVES; i++) {
      v += a * noise(p);
      p = p * 2.02 + vec3(1.7, 9.2, 3.1);
      a *= 0.5;
    }
    return v;
  }
`;

export const PLANET_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  void main() {
    vObj = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/* Shared lighting helpers: a distant "sun" (uSun, world-space direction towards
   the light) gives every body a real day/night terminator. Surface relief is
   done with screen-space derivative bump mapping (no textures, no extra fbm). */
const LIGHTING = /* glsl */ `
  vec3 bumpNormal(vec3 N, vec3 pos, float h, float k) {
    vec3 dpx = dFdx(pos);
    vec3 dpy = dFdy(pos);
    float dhx = dFdx(h);
    float dhy = dFdy(h);
    vec3 r1 = cross(dpy, N);
    vec3 r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    vec3 g = sign(det) * (dhx * r1 + dhy * r2);
    return normalize(abs(det) * N - k * g);
  }
  // Cellular craters: bowl + raised rim, one feature per cell.
  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453123);
  }
  float craters(vec3 p) {
    #ifdef LOWEND
    return 0.0;
    #endif
    vec3 i = floor(p);
    vec3 f = fract(p);
    float h = 0.0;
    for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec3 g = vec3(float(x), float(y), float(z));
      vec3 o = hash3(i + g);
      float r = 0.22 + 0.3 * o.z;
      float d = length(g + o - f) / r;
      if (o.x > 0.55) continue;
      float bowl = (d * d - 1.0) * 0.9;
      float rim = exp(-pow((d - 1.0) * 4.0, 2.0)) * 0.35;
      h += (d < 1.0 ? bowl : 0.0) + rim;
    }
    return h;
  }
`;

export const PLANET_FRAG = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHigh;
  uniform vec3 uAtmo;
  uniform vec3 uNight;
  uniform vec3 uSun;
  uniform float uKind;
  uniform float uTime;
  uniform float uSeed;
  uniform float uBoost;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  ${NOISE}
  ${LIGHTING}
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uSun);
    vec3 s = normalize(vObj);
    vec3 p = s * 1.9 + vec3(uSeed);
    float ndv = max(dot(N, V), 0.0);

    vec3 albedo;
    vec3 night = vec3(0.0);   // self-lit features (city lights, lava, cracks)
    float height = 0.0;
    float bumpK = 0.0;
    float spec = 0.0;          // ocean / ice gloss
    float clouds = 0.0;
    float atmo = 1.0;          // atmosphere thickness

    if (uKind < 0.5) {
      // ---- Terran: oceans, continents, polar caps, clouds, city lights.
      vec3 w = vec3(fbm(p * 1.3), fbm(p * 1.3 + 5.2), fbm(p * 1.3 + 9.7));
      float n = fbm(p * 1.15 + w * 1.25);
      float coast = 0.47;
      float land = smoothstep(coast, coast + 0.025, n);
      float elev = clamp((n - coast) * 4.0, 0.0, 1.0);
      float d2 = fbm(p * 6.0 + 3.0);
      vec3 ocean = mix(uDeep * 0.55, uDeep * 1.35, smoothstep(0.25, coast, n));
      vec3 ground = mix(uMid, uHigh, smoothstep(0.15, 0.85, elev + (d2 - 0.5) * 0.6));
      ground *= 0.8 + 0.4 * d2;
      albedo = mix(ocean, ground, land);
      float pole = smoothstep(0.78, 0.9, abs(s.y) + (d2 - 0.5) * 0.25);
      albedo = mix(albedo, vec3(0.92, 0.95, 1.0), pole);
      height = land * (elev * 0.6 + d2 * 0.4);
      bumpK = 0.035;
      spec = (1.0 - land) * (1.0 - pole);
      vec3 cp = p * 2.2 + vec3(uTime * 0.004, 0.0, uTime * 0.002) + w;
      clouds = smoothstep(0.58, 0.82, fbm(cp * vec3(1.0, 2.2, 1.0))) * smoothstep(0.2, 0.6, fbm(cp * 3.0 + 1.0)) * 0.9;
      float lights = smoothstep(0.62, 0.9, fbm(p * 14.0 + 2.0)) * land * (1.0 - pole) * smoothstep(0.02, 0.4, elev);
      night = uNight * lights * 1.6;
    } else if (uKind < 1.5) {
      // ---- Gas giant: latitude bands with turbulent edges and a great storm.
      float turb = fbm(vec3(s.x * 3.0, s.y * 10.0, s.z * 3.0) + uSeed + vec3(uTime * 0.01, 0.0, 0.0));
      float lat = s.y + (turb - 0.5) * 0.2;
      float b1 = sin(lat * 15.0 + uSeed) * 0.5 + 0.5;
      float b2 = sin(lat * 33.0 + turb * 4.0) * 0.5 + 0.5;
      albedo = mix(uDeep * 1.15, uMid, 0.35 + 0.4 * b1);
      albedo = mix(albedo, uHigh, smoothstep(0.45, 1.0, b2) * 0.35 + smoothstep(0.55, 0.95, abs(s.y)) * 0.0);
      albedo = mix(albedo, uMid * 0.9, smoothstep(0.7, 0.98, abs(s.y)) * 0.5);
      float lon = atan(s.z, s.x);
      vec2 st = vec2(lon - 0.9 - uTime * 0.004, (s.y + 0.32) * 3.2);
      st.x = mod(st.x + 3.14159, 6.28318) - 3.14159;
      float storm = exp(-dot(st * vec2(2.6, 3.4), st * vec2(2.6, 3.4)));
      float swirl = sin(length(st) * 18.0 - atan(st.y, st.x) * 2.0) * 0.5 + 0.5;
      albedo = mix(albedo, mix(uHigh, uMid * 1.4, swirl), storm * 0.85);
      albedo *= 0.85 + 0.3 * fbm(p * 5.0);
      atmo = 1.3;
    } else if (uKind < 2.5) {
      // ---- Rocky / volcanic: cratered highlands, dark basalt plains, lava rifts.
      float n = fbm(p * 2.0);
      float d2 = fbm(p * 7.0 + 1.0);
      float c = craters(s * 5.0 + uSeed) * 0.6 + craters(s * 11.0 + uSeed * 2.0) * 0.25;
      float plains = smoothstep(0.42, 0.58, n);
      albedo = mix(uMid, uDeep * 1.4, plains) * (0.75 + 0.5 * d2);
      albedo = mix(albedo, uHigh, smoothstep(0.66, 0.8, fbm(p * 3.0 + 4.0)) * 0.45);
      height = c * 0.5 + n * 0.8 + d2 * 0.3;
      bumpK = 0.05;
      float rift = pow(1.0 - abs(fbm(p * 3.4 + 7.0) * 2.0 - 1.0), 14.0);
      night = uNight * rift * plains * 2.2;
      atmo = 0.55;
    } else {
      // ---- Ice world: bright frost, blue-green plains, cracked crust, craters.
      float n = fbm(p * 1.8);
      float d2 = fbm(p * 8.0 + 2.0);
      float c = craters(s * 4.0 + uSeed) * 0.5;
      albedo = mix(uMid, uHigh, smoothstep(0.38, 0.65, n)) * (0.85 + 0.25 * d2);
      float crack = pow(1.0 - abs(fbm(p * 4.0 + 3.0) * 2.0 - 1.0), 18.0);
      albedo = mix(albedo, uDeep, crack * 0.8);
      height = c * 0.5 + n * 0.5;
      bumpK = 0.02;
      spec = 0.12;
      night = uNight * crack * 0.9;
      atmo = 0.7;
    }

    vec3 Nb = bumpK > 0.0 ? bumpNormal(N, vPosW, height, bumpK) : N;
    float ndlGeo = dot(N, L);
    float ndl = dot(Nb, L);
    // Soft twilight band at the terminator; relief only shades the day side.
    float day = smoothstep(-0.12, 0.22, ndlGeo);
    float diff = max(ndl, 0.0) * day + max(ndlGeo, 0.0) * 0.15;
    vec3 sunCol = vec3(1.0, 0.96, 0.9) * 1.55 * uBoost;
    vec3 col = albedo * (diff * sunCol + 0.018);
    // Twilight reddening along the terminator.
    col += albedo * vec3(1.0, 0.55, 0.3) * 0.18 * exp(-pow(ndlGeo * 7.0, 2.0));
    if (clouds > 0.0) {
      vec3 cc = vec3(1.0) * (max(ndlGeo, 0.0) * 1.5 * uBoost + 0.012);
      col = mix(col, cc, clouds);
    }
    vec3 H = normalize(L + V);
    col += sunCol * 0.32 * spec * (1.0 - clouds) * pow(max(dot(N, H), 0.0), 90.0) * day;
    // Night side features, hidden by daylight and clouds.
    col += night * (1.0 - day) * (1.0 - clouds * 0.8);
    // Atmospheric rim (Rayleigh-ish): bright on the lit limb, faint around the dark one.
    float fr = pow(1.0 - ndv, 3.0);
    float limb = smoothstep(-0.35, 0.45, ndlGeo);
    col += uAtmo * fr * atmo * (0.08 + 1.1 * limb);
    // Limb darkening on the disc.
    col *= mix(0.72, 1.0, pow(ndv, 0.35));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const ATMO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vNW;
  void main() {
    vN = normalize(normalMatrix * normal);
    vNW = normalize(mat3(modelMatrix) * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

/* Thin outer halo (rendered on the back faces of a slightly larger sphere):
   brightest just outside the limb, fading into space, stronger towards the sun. */
export const ATMO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSun;
  uniform float uStrength;
  uniform float uEdge;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vNW;
  void main() {
    float d = dot(normalize(vN), normalize(vView));
    float i = pow(clamp(-d / uEdge, 0.0, 1.0), 3.0);
    float lit = 0.12 + 0.95 * smoothstep(-0.45, 0.6, dot(normalize(vNW), normalize(uSun)));
    gl_FragColor = vec4(uColor * i * lit * uStrength, 1.0);
  }
`;

/* Planetary rings: banded ice/dust, lit by the sun, with the planet's shadow. */
export const PRING_VERT = /* glsl */ `
  varying vec2 vLocal;
  varying vec3 vPosW;
  void main() {
    vLocal = position.xy;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PRING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColor2;
  uniform vec3 uSun;
  uniform vec3 uCenter;
  uniform float uPlanetR;
  uniform float uInner;
  uniform float uOuter;
  uniform float uSeed;
  varying vec2 vLocal;
  varying vec3 vPosW;
  ${NOISE}
  void main() {
    float r = length(vLocal);
    float t = (r - uInner) / (uOuter - uInner);
    if (t < 0.0 || t > 1.0) discard;
    float bands = fbm(vec3(t * 22.0, uSeed, 0.5));
    float fine = noise(vec3(t * 140.0, uSeed * 2.0, 1.0));
    float gap = smoothstep(0.02, 0.0, abs(t - 0.62) - 0.025);
    float a = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t);
    a *= (0.35 + 0.9 * bands) * (0.75 + 0.35 * fine) * (1.0 - gap * 0.9);
    vec3 col = mix(uColor, uColor2, smoothstep(0.3, 0.8, bands));
    // Planet shadow: is the sun blocked by the sphere when looking from here?
    vec3 L = normalize(uSun);
    vec3 toC = uCenter - vPosW;
    float tc = dot(toC, L);
    float dist = length(toC - L * tc);
    float shadow = tc > 0.0 ? smoothstep(uPlanetR * 0.92, uPlanetR * 1.04, dist) : 1.0;
    col *= (0.12 + 1.15 * shadow);
    gl_FragColor = vec4(col, clamp(a, 0.0, 0.95));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* The SINA core: a molten-gold giant. Real terminator from the sun, glowing
   gold rivers across its night side and a hot golden atmosphere. */
export const CORE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSun;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  ${NOISE}
  ${LIGHTING}
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uSun);
    vec3 s = normalize(vObj);
    vec3 p = s * 2.4;
    vec3 w = vec3(fbm(p + vec3(0.0, uTime * 0.01, 0.0)), fbm(p + 4.3), fbm(p + 8.1));
    float n = fbm(p * 1.5 + w * 1.4);
    float d2 = fbm(p * 6.0 + 2.0);
    float veins = pow(1.0 - abs(fbm(p * 2.2 + w * 0.8 + vec3(uTime * 0.006, 0.0, 0.0)) * 2.0 - 1.0), 10.0);
    float lat = s.y + (n - 0.5) * 0.25;
    float band = sin(lat * 11.0) * 0.5 + 0.5;
    vec3 rock = mix(vec3(0.20, 0.10, 0.035), vec3(0.62, 0.40, 0.14), n);
    rock = mix(rock, vec3(0.85, 0.62, 0.28), band * 0.35) * (0.8 + 0.4 * d2);
    float height = n + d2 * 0.4 - veins * 0.5;
    vec3 Nb = bumpNormal(N, vPosW, height, 0.03);
    float ndlGeo = dot(N, L);
    float day = smoothstep(-0.15, 0.25, ndlGeo);
    float diff = max(dot(Nb, L), 0.0) * day;
    // v2: darker bronze body so the gold reel and molten veins carry the light (key art).
    vec3 col = rock * (diff * vec3(1.0, 0.9, 0.78) * 1.0 + 0.04);
    vec3 gold = vec3(1.0, 0.62, 0.18);
    // Molten rivers glow everywhere but dominate the night side.
    col += gold * veins * (0.6 + 1.2 * (1.0 - day));
    col += vec3(1.0, 0.42, 0.08) * smoothstep(0.62, 0.8, n) * (1.0 - day) * 0.35;
    vec3 H = normalize(L + V);
    col += vec3(1.0, 0.85, 0.6) * 0.25 * pow(max(dot(N, H), 0.0), 40.0) * day;
    float ndv = max(dot(N, V), 0.0);
    float fr = pow(1.0 - ndv, 2.6);
    col += vec3(1.0, 0.66, 0.26) * fr * (0.35 + 0.9 * smoothstep(-0.4, 0.5, ndlGeo));
    col *= mix(0.75, 1.0, pow(ndv, 0.35));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const RING_POINTS_VERT = /* glsl */ `
  attribute float aRadius;
  attribute float aAngle;
  attribute float aY;
  attribute float aSize;
  attribute float aHue;
  attribute float aSpeed;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vHue;
  varying float vTw;
  void main() {
    float ang = aAngle + uTime * aSpeed;
    vec3 pos = vec3(cos(ang) * aRadius, aY, sin(ang) * aRadius);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(26.0 * uPixelRatio, aSize * uPixelRatio * (80.0 / max(0.5, -mv.z)));
    vHue = aHue;
    vTw = 0.65 + 0.35 * sin(uTime * (0.6 + aSpeed * 40.0) + aAngle * 13.0);
    // Fade particles that drift right in front of the lens (no giant blobs).
    vTw *= smoothstep(1.0, 4.0, -mv.z);
  }
`;

export const RING_POINTS_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying float vHue;
  varying float vTw;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    a *= a;
    vec3 gold = vec3(1.0, 0.72, 0.28);
    vec3 ember = vec3(1.0, 0.38, 0.08);
    vec3 blue = vec3(0.35, 0.65, 1.0);
    vec3 c = vHue < 0.85 ? mix(gold, ember, vHue / 0.85) : blue;
    gl_FragColor = vec4(c * 1.6 * vTw, a * uOpacity);
  }
`;

export const RING_BAND_VERT = /* glsl */ `
  varying vec2 vLocal;
  void main() {
    vLocal = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const RING_BAND_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uMid;
  uniform float uWidth;
  uniform float uTime;
  uniform float uSeed;
  uniform float uOpacity;
  uniform float uSpeed;
  varying vec2 vLocal;
  ${NOISE}
  void main() {
    float r = length(vLocal);
    float a = atan(vLocal.y, vLocal.x);
    float radial = exp(-pow((r - uMid) / uWidth, 2.0) * 2.2);
    vec3 q = vec3(cos(a + uTime * uSpeed) * 2.2, sin(a + uTime * uSpeed) * 2.2, r * 3.0 + uSeed);
    float st = fbm(q * vec3(1.0, 1.0, 2.5));
    float streak = smoothstep(0.38, 0.78, st);
    float alpha = radial * (0.18 + 0.82 * streak) * uOpacity;
    vec3 col = uColor * (0.9 + 1.6 * streak * streak);
    gl_FragColor = vec4(col * alpha, 1.0);
  }
`;

export const NEBULA_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const NEBULA_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vDir;
  ${NOISE}
  void main() {
    vec3 d = normalize(vDir);
    float n = fbm(d * 2.4 + vec3(0.0, 0.0, uTime * 0.004));
    float n2 = fbm(d * 4.8 + vec3(5.0, 1.0, 2.0));
    vec3 col = vec3(0.004, 0.006, 0.02);
    col += vec3(0.03, 0.08, 0.24) * smoothstep(0.42, 0.85, n) * (0.6 + 0.8 * n2);
    col += vec3(0.20, 0.05, 0.30) * smoothstep(0.52, 0.9, n2) * smoothstep(0.35, 0.75, n) * 0.9;
    float warm = smoothstep(0.2, -0.6, d.x) * smoothstep(0.4, -0.5, d.y);
    col += vec3(0.30, 0.16, 0.05) * warm * smoothstep(0.5, 0.85, n2) * 0.6;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/* Horizon world under the hero: dark oceans and continents, warm city lights
   on the night side and a gold-to-blue atmospheric limb. Uses ATMO_VERT. */
export const HORIZON_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vNW;
  ${NOISE}
  void main() {
    vec3 p = vNW * 9.0;
    float land = smoothstep(0.48, 0.56, fbm(p * 0.8 + vec3(0.0, 0.0, uTime * 0.002)));
    vec3 ocean = vec3(0.006, 0.016, 0.045);
    vec3 ground = vec3(0.03, 0.04, 0.06);
    vec3 col = mix(ocean, ground, land);
    float c = fbm(p * 7.0 + 3.1);
    float lights = land * smoothstep(0.62, 0.78, c) * (0.55 + 0.45 * fbm(p * 26.0));
    col += vec3(1.0, 0.62, 0.22) * lights * 0.9;
    float rim = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 3.0);
    col += mix(vec3(1.0, 0.62, 0.2), vec3(0.35, 0.6, 1.0), smoothstep(0.0, 1.0, abs(vNW.x))) * rim * 1.4;
    gl_FragColor = vec4(col, 1.0);
  }
`;
