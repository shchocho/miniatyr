// shaders.js — 스테이지의 GLSL: 전체 화면 삼각형, 누적 렌더 합성(톤·비네트·필름 입자·도면선 분할), 외곽선, 창밖 풍경.

export const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export const PRESENT_FRAG = `
uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tL;
uniform float uMix; uniform float uSplit; uniform float uExposure; uniform float uVignette; uniform float uOpaque;
varying vec2 vUv;
vec3 neutral(vec3 color){
  const float sc = 0.76; const float ds = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= off;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < sc) return color;
  float d = 1.0 - sc;
  float np = 1.0 - d * d / (peak + d - sc);
  color *= np / peak;
  float g = 1.0 - 1.0 / (ds * (peak - np) + 1.0);
  return mix(color, vec3(np), g);
}
vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), c)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec4 a = texture2D(tA, vUv); vec4 b = texture2D(tB, vUv);
  vec4 c = mix(a, b, uMix);
  float al = mix(c.a, 1.0, uOpaque);
  vec3 col = c.a > 0.0001 ? c.rgb / max(c.a, 0.0001) : vec3(0.0);
  col = neutral(col * uExposure);
  col = pow(col, vec3(1.04));
  vec2 q = vUv - 0.5;
  col *= 1.0 - uVignette * dot(q, q) * 1.5;
  col = srgb(col) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  vec4 photo = vec4(col * al, al);
  if (uSplit > 0.0 && vUv.x < uSplit) {
    vec4 l = texture2D(tL, vUv);
    photo = vec4(srgb(l.rgb), 1.0);
  }
  gl_FragColor = photo;
}`;
export const OUTLINE_VERT = 'uniform float uT; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * uT, 1.0); }';
export const OUTLINE_FRAG = 'uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }';

// 창밖 풍경: 세트장의 배경막처럼 창 뒤 1.5m 에 걸린 5×2.5m 그림을 시선으로 찾아 그린다(카메라가 움직이면 시차가 생기고, 얕은 심도에서는 흐려진다)
export const VIEW_VERT = 'varying vec3 vW; varying vec3 vC; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
export const VIEW_FRAG = `
uniform sampler2D tV; uniform float uK; varying vec3 vW; varying vec3 vC;
void main(){
  vec3 d = normalize(vW - cameraPosition);
  vec3 p = vW + d * (1500.0 / max(0.12, -d.x)) - vC;
  gl_FragColor = vec4(texture2D(tV, vec2(0.5 + p.z / 5000.0, 0.6 + p.y / 2500.0)).rgb * uK, 1.0);
}`;
