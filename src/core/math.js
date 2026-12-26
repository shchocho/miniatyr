// math.js — 여러 곳에서 쓰는 작은 계산(DOM·three.js 없음).

/** x 를 [a, b] 안으로. 인자를 하나만 주면 0~1. */
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** a 와 b 사이를 t(0~1)만큼. */
export const lerp = (a, b, t) => a + (b - a) * t;
/** 0~1 → 0~1, 양 끝에서 천천히(입력은 이미 0~1이라고 본다). */
export const ease = (t) => t * t * (3 - 2 * t);
/** x 가 a 에서 b 로 갈 때 0 → 1, 범위 밖은 0 또는 1. */
export const smoothstep = (a, b, x) => ease(clamp((x - a) / (b - a)));
/** 소수 둘째 자리까지(SVG 좌표 등). */
export const round2 = (x) => Math.round(x * 100) / 100;
/** '#rrggbb' → [r, g, b] (0~255). */
export const hexRgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
