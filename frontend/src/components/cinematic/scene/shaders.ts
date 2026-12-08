/* GLSL for the SINA cosmos: planets with fresnel atmospheres, a molten-gold
   core, fiery particle rings and a soft nebula. Value-noise fbm only — cheap
   enough for integrated GPUs and phones. */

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

export const PLANET_FRAG = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uGlow;
  uniform vec3 uAtmo;
  uniform vec3 uLight;
  uniform float uPattern;
  uniform float uTime;
  uniform float uSeed;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  ${NOISE}
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uLight - vPosW);
    vec3 s = normalize(vObj);
    vec3 p = s * 2.3 + vec3(uSeed);
    float n = fbm(p);
    float n2 = fbm(p * 3.1 + 7.0);
    vec3 albedo;
    float emissive = 0.0;
    if (uPattern < 0.5) {
      float land = smoothstep(0.46, 0.56, n);
      albedo = mix(uDeep * 1.6, uMid, land) * (0.7 + 0.6 * n2);
      float ridge = 1.0 - abs(n2 * 2.0 - 1.0);
      emissive = pow(ridge, 12.0) * (1.0 - land * 0.5) * 1.3;
    } else if (uPattern < 1.5) {
      float b = sin(s.y * 9.0 + n * 5.0 + uTime * 0.03);
      albedo = mix(uDeep * 1.8, uMid, 0.5 + 0.5 * b) * (0.75 + 0.5 * n2);
      emissive = pow(max(0.0, b), 22.0) * 0.9 + pow(1.0 - abs(n2 * 2.0 - 1.0), 16.0) * 0.6;
    } else {
      albedo = mix(uDeep * 1.7, uMid * 0.85, n) * (0.8 + 0.3 * n2);
      vec2 sp = vec2(atan(s.z, s.x), asin(clamp(s.y, -1.0, 1.0)));
      float g = max(smoothstep(0.985, 1.0, abs(sin(sp.x * 18.0))), smoothstep(0.985, 1.0, abs(sin(sp.y * 18.0))));
      emissive = g * 0.9 * step(0.47, n) + pow(1.0 - abs(n2 * 2.0 - 1.0), 18.0) * 0.9;
    }
    float ndl = dot(N, L);
    float wrap = max((ndl + 0.3) / 1.3, 0.0);
    float fill = 0.16 + 0.22 * max(dot(N, V), 0.0);
    vec3 col = albedo * (wrap * 1.25 + fill);
    col += uGlow * emissive * (0.45 + 0.9 * (1.0 - max(ndl, 0.0)));
    vec3 H = normalize(L + V);
    col += uGlow * 0.35 * pow(max(dot(N, H), 0.0), 48.0) * max(ndl, 0.0);
    float fr = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    col += uAtmo * fr * (0.55 + 1.1 * wrap);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const ATMO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vNW;
  varying vec3 vPosW;
  void main() {
    vN = normalize(normalMatrix * normal);
    vNW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

export const ATMO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uLight;
  uniform float uStrength;
  uniform float uEdge;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vNW;
  varying vec3 vPosW;
  void main() {
    float d = dot(normalize(vN), normalize(vView));
    float i = pow(clamp(-d / uEdge, 0.0, 1.0), 2.2);
    float lit = 0.35 + 0.8 * max(dot(normalize(-vNW), normalize(uLight - vPosW)) * 0.5 + 0.5, 0.0);
    gl_FragColor = vec4(uColor * i * lit * uStrength, 1.0);
  }
`;

export const CORE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vObj;
  ${NOISE}
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 s = normalize(vObj);
    vec3 p = s * 2.6 + vec3(0.0, uTime * 0.012, 0.0);
    float n = fbm(p);
    float n2 = fbm(p * 2.7 + vec3(uTime * 0.02, 3.0, 1.0));
    float veins = pow(1.0 - abs(n2 * 2.0 - 1.0), 9.0);
    float magma = smoothstep(0.55, 0.75, n);
    vec3 rock = mix(vec3(0.06, 0.035, 0.015), vec3(0.32, 0.18, 0.06), n);
    vec3 gold = vec3(1.0, 0.62, 0.18);
    float key = max(dot(N, normalize(vec3(-0.4, 0.6, 0.7))), 0.0);
    vec3 col = rock * (0.35 + 0.9 * key);
    col += gold * veins * 1.15;
    col += vec3(1.0, 0.45, 0.08) * magma * 0.4;
    float fr = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    col += vec3(1.0, 0.66, 0.26) * fr * 1.0;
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
