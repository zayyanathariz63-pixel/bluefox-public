import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { cn } from '../lib/utils';

export interface AccountIceAnimationHandle {
  notifyActivity: () => void;
  triggerHelicopter: () => void;
}

interface AccountIceAnimationProps {
  /** Ref elemen konten akun (avatar, info, tombol) yang diberi efek blur lembut saat membeku */
  contentRef: React.RefObject<HTMLDivElement | null>;
  /** Ref elemen container bagian akun untuk mengukur dimensi asli */
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** Jeda sebelum es mulai muncul (default: 3000 ms) */
  freezeDelayMs?: number;
  /** Gaya tema aktif */
  isBlueRilis?: boolean;
}

interface Actor {
  x: number;
  y: number;
  coat: string;
  s: number;
  face: number;
  kid: boolean;
}

interface AshParticle {
  x: number;
  y: number;
  r: number;
  col: string;
  go: number;
}

const W = 771;
const H = 543;
const R = 28;
const LOOP = 71.5;
const G = 505;
const CX = 385;
const LV = 7;
const BH = 34;
const B0 = 27;
const BD = 1.7;
const HOME = [190, 265, 520, 595];
const HIT = 2.3;
const END = 10;
const LAND: [number, number] = [385, 390];

const END_AT: Record<string, [number, number, number]> = {
  hit: [688, G - 36, 100],
  back: [748, G - 5, 190],
  mid: [385, G - 6, 90],
  wall: [537, G - 32, 75],
};

const CABLES: Array<[[number, number], [number, number], [string, string], number]> = [
  [[W + 80, 390], [-80, 30], ['#d5544a', '#4f8fc9'], -1],
  [[-80, 150], [W + 80, 480], ['#e3a32f', '#5c9e6a'], 1],
];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const cy = (a: [number, number], b: [number, number], x: number) =>
  lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));

export const AccountIceAnimation = React.forwardRef<
  AccountIceAnimationHandle,
  AccountIceAnimationProps
>(function AccountIceAnimation(
  { contentRef, containerRef, freezeDelayMs = 3000, isBlueRilis = false },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [interceptClicks, setInterceptClicks] = useState(false);

  const engineRef = useRef<{
    triggerHelicopter: () => void;
    notifyActivity: () => void;
    meltNow: () => void;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      notifyActivity: () => {
        engineRef.current?.notifyActivity();
      },
      triggerHelicopter: () => {
        engineRef.current?.triggerHelicopter();
      },
    }),
    []
  );

  useEffect(() => {
    const cv = canvasRef.current;
    const containerEl = containerRef.current;
    if (!cv || !containerEl) return;

    const mainCtx = cv.getContext('2d');
    if (!mainCtx) return;

    let c: CanvasRenderingContext2D = mainCtx;

    // Kanvas terpisah untuk lapisan es (ukuran logis 771x543)
    const iceCanvas = document.createElement('canvas');
    iceCanvas.width = W;
    iceCanvas.height = H;
    const ic = iceCanvas.getContext('2d');
    if (!ic) return;

    // Kanvas terpisah untuk adegan + efek
    const sceneCanvas = document.createElement('canvas');
    sceneCanvas.width = W;
    sceneCanvas.height = H;
    const sc = sceneCanvas.getContext('2d');
    if (!sc) return;

    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const noise = Array.from({ length: 180 }, () => rnd() - 0.5);
    const snow = Array.from({ length: 45 }, () => [rnd() * W, rnd() * H, 1 + rnd() * 2.5]);
    const ferns: Array<[number, number, number, number]> = [];

    const buildFern = (px: number, py: number, a: number, len: number, d: number) => {
      const ex = px + Math.cos(a) * len;
      const ey = py + Math.sin(a) * len;
      ferns.push([px, py, ex, ey]);
      if (d) {
        for (let i = 1; i < 5; i++) {
          const k = i / 5;
          for (const s of [-1, 1]) {
            buildFern(
              px + (ex - px) * k,
              py + (ey - py) * k,
              a + s * 0.9,
              len * 0.32 * (1 - k * 0.5),
              d - 1
            );
          }
        }
      }
    };

    [2.2, 2.55, 2.9].forEach((a, i) => buildFern(W, 0, a, 130 + i * 15, 1));
    [
      [0, 0, 0.7],
      [0, H, -0.7],
      [W, H, 3.9],
    ].forEach((p) => buildFern(p[0], p[1], p[2], 70, 1));

    let boxW = Math.max(120, Math.round(containerEl.clientWidth || 300));
    let boxH = Math.max(120, Math.round(containerEl.clientHeight || 220));
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const resizeCanvas = () => {
      const rect = containerEl.getBoundingClientRect();
      boxW = Math.max(120, Math.round(rect.width || containerEl.clientWidth || 300));
      boxH = Math.max(120, Math.round(rect.height || containerEl.clientHeight || 220));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(boxW * dpr);
      cv.height = Math.round(boxH * dpr);
    };

    resizeCanvas();

    const drawBoxPath = (g: CanvasRenderingContext2D) => {
      g.beginPath();
      g.roundRect(1, 1, W - 2, H - 2, R);
    };

    const drawBlob = (g: CanvasRenderingContext2D, k: number) => {
      const n = noise.length;
      for (let i = 0; i <= n; i++) {
        const j = i % n;
        const a = (j / n) * Math.PI * 2;
        const co = Math.cos(a);
        const si = Math.sin(a);
        const s =
          (1 - k) *
          (1 +
            ((noise[j] + noise[(j + 1) % n] + noise[(j + 2) % n]) / 3) * 0.12 +
            Math.sin(a * 7 + 1) * 0.05 +
            Math.sin(a * 13) * 0.035);
        const x = W / 2 + Math.sign(co) * Math.abs(co) ** 0.55 * W * 0.55 * s;
        const y = H / 2 + Math.sign(si) * Math.abs(si) ** 0.55 * H * 0.55 * s;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
    };

    const drawIce = (t: number) => {
      const g = ic;
      const rim = ramp(t, 0, 0.6);
      const k = ramp(t, 0.3, 1.7);
      const full = ramp(t, 1.3, 2);
      g.clearRect(0, 0, W, H);
      if (!rim) return;
      g.save();
      drawBoxPath(g);
      g.clip();
      if (k > 0) {
        drawBoxPath(g);
        if (k < 1) drawBlob(g, k);
        g.fillStyle = `rgba(176,222,248,${0.32 + 0.32 * k})`;
        g.fill('evenodd');
        if (k < 1) {
          g.beginPath();
          drawBlob(g, k);
          g.strokeStyle = 'rgba(95,170,215,.5)';
          g.lineWidth = 10;
          g.stroke();
        }
      }
      g.shadowColor = g.strokeStyle = `rgba(80,170,225,${rim})`;
      g.shadowBlur = 38;
      g.lineWidth = 20;
      g.beginPath();
      g.roundRect(-10, -10, W + 20, H + 20, R + 10);
      g.stroke();
      g.shadowBlur = 0;
      g.lineWidth = 1.3;
      g.strokeStyle = `rgba(95,170,215,${rim * 0.55})`;
      ferns.forEach((f) => {
        g.beginPath();
        g.moveTo(f[0], f[1]);
        g.lineTo(lerp(f[0], f[2], rim), lerp(f[1], f[3], rim));
        g.stroke();
      });
      if (full) {
        g.globalAlpha = full;
        g.strokeStyle = '#fff';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(0, 285);
        g.quadraticCurveTo(60, 270, 135, 272);
        g.quadraticCurveTo(160, 285, 158, 305);
        g.moveTo(560, 120);
        g.quadraticCurveTo(640, 55, 771, 15);
        g.stroke();
        g.globalAlpha = 1;
      }
      g.restore();
      drawBoxPath(g);
      g.strokeStyle = `rgba(75,160,210,${rim * 0.8})`;
      g.lineWidth = 3;
      g.stroke();
    };

    const rect = (col: string, x: number, y: number, w: number, h: number) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };
    const dot = (x: number, y: number, r: number, col: string) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
      c.fill();
    };

    let rec: Array<{ x: number; y: number; coat: string; s: number; face: number }> | null = null;
    let t0 = performance.now() + freezeDelayMs; // es mulai muncul tepat di detik ke-3
    let heli: number | null = null;
    let frozenAt = 0;
    let actors: Actor[] = [];
    let ash: AshParticle[] = [];
    let lastIntercept = false;

    const syncIntercept = (next: boolean) => {
      if (next !== lastIntercept) {
        lastIntercept = next;
        setInterceptClicks(next);
      }
    };

    const person = (
      x: number,
      y: number,
      coat: string,
      o: {
        s?: number;
        walk?: number;
        arm?: number;
        head?: number;
        laugh?: number;
        face?: number;
        up?: number;
        look?: number;
        mood?: string;
      } = {}
    ) => {
      const { s = 3.4, walk = 0, arm = 0, head = 0, laugh = 0, face = 1, up = 0, look = 0, mood = '' } = o;
      if (rec) {
        rec.push({ x, y, coat, s, face });
        return;
      }
      c.save();
      c.translate(x, y + (laugh ? Math.sin(laugh * 14) * 2 : 0));
      c.fillStyle = 'rgba(60,100,130,.22)';
      c.beginPath();
      c.ellipse(4, 1, 6 * s, s * 1.4, 0, 0, Math.PI * 2);
      c.fill();
      const P = (col: string, a: number, b: number, w: number, h: number) =>
        rect(col, a * s, b * s, w * s, h * s);
      const st = walk ? Math.round(Math.sin(walk * 14)) : 0;
      P('#35404c', -3, -4, 2, 4 - Math.max(0, st));
      P('#35404c', 1, -4, 2, 4 + Math.min(0, st));
      P(coat, -4, -11, 8, 7);
      if (arm) {
        P(coat, face > 0 ? 3 : -6, -11 - arm * 3, 3, 2);
        P('#e8a878', face > 0 ? 5 : -7, -12 - arm * 3, 2, 2);
      } else {
        P(coat, -6, -10, 2, 5);
        P(coat, 4, -10, 2, 5);
      }
      P('#d9622b', -3, -11, 6, 2);
      c.translate(head * s, 0);
      P('#e8a878', -3, -16, 6, 5);
      P('#27313c', -3, -18, 6, 3);
      P(coat, -1, -20, 2, 2);
      const fx = head * 0.5 * s;
      const ey = -13.7 * s - up * s * 0.6;
      c.lineCap = 'round';
      if (laugh) {
        c.strokeStyle = '#1b232c';
        c.lineWidth = s * 0.5;
        [-1.5, 1.5].forEach((e) => {
          c.beginPath();
          c.moveTo(fx + (e - 0.8) * s, ey + s * 0.3);
          c.lineTo(fx + e * s, ey - s * 0.5);
          c.lineTo(fx + (e + 0.8) * s, ey + s * 0.3);
          c.stroke();
        });
        const mouthH = 1.1 + Math.abs(Math.sin(laugh * 11)) * 0.7;
        c.fillStyle = '#7a2e24';
        c.beginPath();
        c.ellipse(fx, -12.9 * s, 1.7 * s, mouthH * s, 0, 0, Math.PI);
        c.fill();
        dot(fx - 2.4 * s, -12.6 * s, s * 0.6, 'rgba(235,90,90,.6)');
        dot(fx + 2.4 * s, -12.6 * s, s * 0.6, 'rgba(235,90,90,.6)');
      } else {
        const blink = (performance.now() / 1000 + coat.charCodeAt(2) * 0.37) % 2.9 < 0.13;
        [-1.5, 1.5].forEach((e) => {
          if (blink) {
            rect('#1b232c', fx + (e - 0.8) * s, ey, 1.6 * s, s * 0.35);
            return;
          }
          rect('#fff', fx + (e - 0.8) * s, ey - 0.7 * s, 1.6 * s, 1.5 * s);
          rect('#1b232c', fx + (e - 0.4 + look * 0.45) * s, ey - 0.35 * s, 0.85 * s, 0.9 * s);
        });
        c.strokeStyle = '#7a2e24';
        c.lineWidth = s * 0.45;
        if (mood === 'o' || up) {
          dot(fx, -11.9 * s, s * 0.8, '#7a2e24');
        } else if (mood === 'smile') {
          c.beginPath();
          c.arc(fx, -12.6 * s, 1.2 * s, 0.25, Math.PI - 0.25);
          c.stroke();
        } else {
          rect('#7a2e24', fx - 0.8 * s, -12.1 * s, 1.6 * s, s * 0.4);
        }
      }
      c.restore();
    };

    const skaters = (t: number) => {
      if (t < 2 || t > 7) return;
      const q = ramp(t, 2, 7);
      (
        [
          [1, '#d8d2c4', 310],
          [-1, '#8fae9c', 430],
        ] as Array<[number, string, number]>
      ).forEach(([d, col, y0]) => {
        const pos = (qv: number): [number, number] => [
          d > 0 ? lerp(-50, W + 50, qv) : lerp(W + 50, -50, qv),
          y0 + Math.sin(qv * 7 + d) * 40,
        ];
        c.strokeStyle = 'rgba(255,255,255,.85)';
        c.lineWidth = 3;
        c.beginPath();
        for (let i = Math.max(0, q - 0.22); i <= q; i += 0.01) {
          const p = pos(i);
          c.lineTo(p[0], p[1]);
        }
        c.stroke();
        const pt = pos(q);
        person(pt[0], pt[1], col, { face: d });
      });
    };

    const fort = (x: number, k: number) => {
      const n = Math.floor(k * 12);
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / 4);
        const col = i % 4;
        const bx = x - 56 + col * 28 + (row % 2) * 5;
        const by = G - 20 - row * 20;
        c.fillStyle = '#eefaff';
        c.strokeStyle = '#73b4da';
        c.lineWidth = 2;
        c.beginPath();
        c.roundRect(bx, by, 27, 19, 4);
        c.fill();
        c.stroke();
      }
    };

    const throws = () => {
      const L: Array<{ i: number; kind: string; start: number; x: number; y: number; arc: number }> = [];
      for (let i = 0; i < 2; i++) {
        for (let k = 0; k < 9; k++) {
          const r = Math.abs(Math.sin(t0 * 0.0137 + i * 31.7 + k * 12.9898) * 43758.5) % 1;
          const kind = ['hit', 'wall', 'back', 'mid'][Math.floor(r * 4)];
          const [x, y, arc] = END_AT[kind];
          L.push({ i, kind, start: 12 + i * 0.55 + k * 1.1, x: i ? 770 - x : x, y, arc });
        }
      }
      return L;
    };

    const snowfight = (t: number) => {
      if (t < 7 || t > 24) return;
      const L = throws();
      c.globalAlpha = 1 - ramp(t, 23, 24);
      (
        [
          [1, '#c8574f', 130],
          [-1, '#3f78b5', 640],
        ] as Array<[number, string, number]>
      ).forEach(([d, col, bx], i) => {
        const edge = d > 0 ? -60 : W + 60;
        const behind = bx - d * 48;
        let x = lerp(edge, behind, ramp(t, 7, 9));
        let walk = t < 9 ? t : 0;
        let arm = 0;
        let face = d;
        let mood = 'smile';
        let look = d;
        let laugh = 0;
        if (t > 9 && t < 12) {
          x = behind + Math.sin(t * 5 + i) * 10;
          arm = Math.sin(t * 10) > 0 ? 0.4 : 0;
          walk = t;
        }
        if (t >= 12 && t < 22) arm = (t + i * 0.55) % 1.1 < 0.3 ? 1 : 0;
        const got = L.find((b) => b.i !== i && b.kind === 'hit' && t >= b.start + 0.8 && t < b.start + 1.35);
        if (got) {
          x -= d * 7 * Math.sin(ramp(t, got.start + 0.8, got.start + 1.35) * Math.PI);
          mood = 'o';
          arm = 0;
        }
        if (L.some((b) => b.i === i && b.kind === 'hit' && t > b.start + 0.8 && t < b.start + 1.5) && !got) {
          laugh = t;
        }
        if (t >= 22) {
          x = lerp(behind, edge, ramp(t, 22, 23.6));
          walk = t * 1.6;
          face = -d;
          look = -d;
        }
        person(x, G, col, { walk, arm, face, mood, look, laugh });
        if (got && !rec) {
          const q = ramp(t, got.start + 0.8, got.start + 1.35);
          for (let j = 0; j < 9; j++) {
            dot(
              x + Math.cos(j * 0.7) * (6 + q * 22),
              G - 38 + Math.sin(j * 0.7) * (6 + q * 18) + q * q * 30,
              5 * (1 - q) + 1,
              '#fff'
            );
          }
        }
      });
      c.globalAlpha = 1 - ramp(t, 22, 24);
      if (!rec) {
        fort(180, ramp(t, 9, 12));
        fort(590, ramp(t, 9, 12));
      }
      c.globalAlpha = 1;
      if (rec) return;
      L.forEach((b) => {
        const q = (t - b.start) / 0.8;
        if (q < 0 || q > 2.4) return;
        const a = b.i ? 660 : 110;
        if (q < 1) {
          const x = lerp(a, b.x, q);
          const y = lerp(G - 55, b.y, q) - Math.sin(q * Math.PI) * b.arc;
          dot(x, y, 9, '#fff');
          dot(x + 3, y + 3, 4, '#cfeafa');
          return;
        }
        const p = (q - 1) / 1.4;
        if (b.kind === 'mid' || b.kind === 'back') {
          c.globalAlpha = 1 - p;
          c.fillStyle = '#fff';
          c.beginPath();
          c.ellipse(b.x, G, 9 + p * 9, 7 * (1 - p * 0.5), 0, 0, Math.PI * 2);
          c.fill();
        }
        if (p < 0.35) {
          for (let j = 0; j < 8; j++) {
            dot(b.x + Math.cos(j * 0.8) * p * 60, b.y + Math.sin(j * 0.8) * p * 50, 4, '#fff');
          }
        }
        if (b.kind === 'wall') {
          c.globalAlpha = 1 - p;
          dot(b.x, b.y, 9, '#fff');
          dot(b.x, b.y + 7 + p * 8, 6, '#fff');
        }
        c.globalAlpha = 1;
      });
    };

    const tower = (t: number) => {
      const sway = t > 47 && t < 50.5 ? Math.sin((t - 47) * 4.2) * 0.09 * ramp(t, 47, 48) : 0;
      return t >= 50 ? lerp(sway, -0.42, ramp(t, 50, 50.7)) : sway;
    };

    const block = (x: number, y: number, w: number, a: number) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.fillStyle = '#e6f7ff';
      c.strokeStyle = '#5ea8d4';
      c.lineWidth = 2.5;
      c.beginPath();
      c.roundRect(-w / 2, -BH / 2, w, BH, 5);
      c.fill();
      c.stroke();
      rect('#fff', -w / 2 + 6, -BH / 2 + 5, w * 0.3, 4);
      c.restore();
    };

    const building = (t: number) => {
      const lean = tower(t);
      const fall = ramp(t, 50.7, 51.6);
      c.globalAlpha = 1 - ramp(t, 58.5, 60.5);
      for (let i = 0; i < LV; i++) {
        const q = (t - B0 - i * BD) / BD;
        if (q < 0) break;
        const w = 130 - i * 11;
        const h = i * BH + BH / 2;
        const d = i % 4 < 2 ? 1 : -1;
        const sx = HOME[i % 4];
        const ex = CX - d * (w / 2 + 20);
        if (q < 0.6) {
          const k = q / 0.6;
          const r = 9 + k * 13;
          const x = lerp(sx + d * 24, ex, k);
          dot(x, G - r, r, '#fff');
          c.strokeStyle = '#8cc4e4';
          c.lineWidth = 2.5;
          c.beginPath();
          c.arc(x, G - r, r * 0.65, d * k * 12, d * k * 12 + 2.2);
          c.stroke();
          c.beginPath();
          c.arc(x, G - r, r, 0, Math.PI * 2);
          c.stroke();
          continue;
        }
        if (q < 1) {
          const k = ramp(q, 0.6, 0.75);
          const m = ramp(q, 0.75, 1);
          const bw = lerp(44, w, k);
          const bh = lerp(44, BH, k);
          const x = lerp(ex, CX, m);
          const y = lerp(G - 22, G - h, m) - Math.sin(m * Math.PI) * 45;
          c.fillStyle = '#e6f7ff';
          c.strokeStyle = '#5ea8d4';
          c.lineWidth = 2.5;
          c.beginPath();
          c.roundRect(x - bw / 2, y - bh / 2, bw, bh, lerp(22, 5, k));
          c.fill();
          c.stroke();
          continue;
        }
        let x = CX + Math.sin(lean) * h;
        let y = G - Math.cos(lean) * h;
        let a = lean;
        if (fall) {
          x = lerp(x, CX - 40 - i * 34, fall);
          y = lerp(y, G - 22 - (i % 3) * 12, fall * fall);
          a = lerp(lean, ((i % 3) - 1) * 0.3, fall);
        }
        block(x, y, w, a);
        if (i === LV - 1 && !fall) {
          rect('#5ea8d4', x - 2, y - 48, 4, 32);
          rect('#e05a4f', x + 2, y - 48, 22, 13);
        }
      }
      c.globalAlpha = 1;
    };

    const kids = (t: number) => {
      if (t < 24 || t > 61) return;
      if (!rec) building(t);
      const lean = tower(t);
      const cols = ['#c8574f', '#3f78b5', '#5c9e6a', '#b77bc0', '#e0a23a'];
      HOME.forEach((home, i) => {
        const d = i < 2 ? 1 : -1;
        const edge = d > 0 ? -60 - i * 40 : W + 60 + (i - 2) * 40;
        const safe = d > 0 ? 55 + i * 55 : 610 + (i - 2) * 60;
        let x = lerp(edge, home, ramp(t, 24, 27));
        let walk = t < 27 ? t : 0;
        let arm = 0;
        let face = d;
        let laugh = 0;
        const n = Math.floor((t - B0) / BD);
        if (t > B0 && n < LV && n % 4 === i) {
          const q = (t - B0) / BD - n;
          const w = 130 - n * 11;
          const ex = CX - d * (w / 2 + 20);
          if (q < 0.6) {
            const k = q / 0.6;
            x = lerp(home + d * 24, ex, k) - d * (9 + k * 13 + 14);
            walk = t * 1.4;
            arm = 0.15;
          } else {
            x = lerp(ex - d * 36, home, ramp(q, 0.6, 1));
            arm = q < 0.8 ? 1 : 0;
            walk = q > 0.8 ? t : 0;
          }
        }
        if (t > 50.4) {
          x = lerp(home, safe, ramp(t, 50.4, 51.6));
          walk = t < 51.6 ? t * 1.7 : 0;
          face = -d;
        }
        let look = d;
        let mood = 'smile';
        let turn = 0;
        if (t > 27 && t < 50.4) {
          const q = Math.sin(t * (1.3 + i * 0.17) + i * 2);
          turn = q > 0.55 ? 1 : q < -0.55 ? -1 : 0;
          look = turn || (t > 39 ? Math.sign(CX - x) : d);
          mood = t > 47 ? 'o' : Math.sin(t * 0.9 + i) > 0 ? 'smile' : '';
        }
        if (t > 56.3 && t < 58.3) laugh = t + i;
        if (t > 58.3) {
          x = lerp(safe, d > 0 ? -70 : W + 70, ramp(t, 58.3, 60.6));
          walk = t * 1.4;
          face = -d;
        }
        person(x, G, cols[i], {
          walk,
          arm,
          face,
          laugh,
          look,
          mood,
          head: turn,
          up: t > 39 && t < 50 && Math.sin(t * 2 + i) > 0.3 ? 1 : 0,
          s: 3.5,
        });
      });

      const top = LV * BH;
      let x = lerp(W + 110, CX + 95, ramp(t, 24, 27));
      let y = G;
      let walk = t < 27 ? t : 0;
      let arm = 0;
      let laugh = 0;
      let head = 0;
      if (t >= 39) {
        const q = ramp(t, 39, 42);
        const h = top * q;
        x = lerp(CX + 95, CX + Math.sin(lean) * h, ramp(t, 39, 39.6)) + (q < 1 ? Math.sin(t * 9) * 5 : 0);
        y = G - Math.cos(lean) * h;
        arm = q < 1 ? 1 : 0;
        if (t > 47) arm = 0.6;
      }
      if (t > 50.4) {
        const q = ramp(t, 50.4, 51.6);
        x = lerp(CX + Math.sin(lean) * top, CX - 90, q);
        y = lerp(G - Math.cos(lean) * top, G, q * q);
        arm = 1;
      }
      if (t >= 51.6) {
        x = CX - 90;
        y = G;
        arm = 0;
      }
      let look = -1;
      let mood = 'smile';
      if (t >= 42 && t < 47) {
        const step = Math.floor((t - 42) / 0.7) % 7;
        head = [0, -1, -1, 1, 1, 0, 0][step];
        look = [0, -1, -1, 1, 1, 0, 0][step];
        mood = ['smile', '', 'o', 'smile', 'smile', 'o', 'smile'][step];
      }
      if (t >= 47 && t < 50.4) {
        mood = 'o';
        look = Math.sin(t * 4.2) > 0 ? 1 : -1;
      }
      if (t >= 53.8 && t < 56.3) {
        head = Math.round(Math.sin((t - 53.8) * 4.5));
        look = head;
        mood = '';
      }
      if (t > 56.3 && t < 58.3) laugh = t;
      if (t > 58.3) {
        x = lerp(CX - 90, -70, ramp(t, 58.3, 60.8));
        walk = t * 1.4;
      }
      person(x, y, cols[4], { walk, arm, head, look, mood, laugh, s: 3.5, face: -1 });
      if (rec) return;
      if (t >= 51.3 && t < 54) {
        const off = ramp(t, 53.2, 54);
        c.globalAlpha = (1 - off) * ramp(t, 51.3, 51.6);
        [
          [0, -8, 20],
          [-14, -4, 15],
          [14, -4, 15],
          [-9, -24, 15],
          [9, -24, 15],
          [0, -38, 17],
          [0, -52, 13],
        ].forEach(([a, b, r]) => dot(CX - 90 + a * (1 + off * 2), G + b + off * off * -b, r, '#fff'));
        c.globalAlpha = 1;
      }
    };

    const gondola = (t: number) => {
      if (t < 61 || t > 71) return;
      c.save();
      c.globalAlpha = ramp(t, 61, 61.6) * (1 - ramp(t, 70, 71));
      [110, 660].forEach((x) => {
        const ys = CABLES.map(([a, b]) => cy(a, b, x));
        const top = Math.min(...ys) - 12;
        c.strokeStyle = '#6b8499';
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(x, top);
        c.lineTo(x, H);
        c.stroke();
        c.lineWidth = 2;
        c.beginPath();
        for (let y = top + 20; y < H; y += 36) {
          c.moveTo(x - 14, y + 36);
          c.lineTo(x, y);
          c.lineTo(x + 14, y + 36);
        }
        c.moveTo(x, top + 40);
        c.lineTo(x - 24, H);
        c.moveTo(x, top + 40);
        c.lineTo(x + 24, H);
        c.stroke();
        ys.forEach((y) => rect('#34495e', x - 18, y - 4, 36, 8));
      });
      const q = (t - 61) / 10;
      CABLES.forEach(([a, b, cols]) => {
        c.strokeStyle = '#54718a';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(a[0], a[1]);
        c.lineTo(b[0], b[1]);
        c.stroke();
        cols.forEach((col, i) => {
          const p = q * 1.45 - i * 0.4;
          if (p < 0 || p > 1) return;
          const x = lerp(a[0], b[0], p);
          const y = lerp(a[1], b[1], p);
          dot(x, y, 6, '#34495e');
          rect('#34495e', x - 2, y, 4, 28);
          c.fillStyle = col;
          c.beginPath();
          c.roundRect(x - 38, y + 26, 76, 58, 13);
          c.fill();
          rect('#dff4ff', x - 29, y + 36, 26, 22);
          rect('#dff4ff', x + 3, y + 36, 26, 22);
          dot(x - 16, y + 52, 6, '#8a5a44');
          dot(x + 16, y + 52, 6, '#27313c');
        });
      });
      c.restore();
    };

    const flame = (x: number, y: number, r: number, t: number) => {
      (
        [
          ['#e8601c', 1],
          ['#ffa51f', 0.66],
          ['#ffe066', 0.34],
        ] as Array<[string, number]>
      ).forEach(([col, k]) => {
        c.fillStyle = col;
        const R2 = r * k;
        c.beginPath();
        c.moveTo(x - R2, y);
        c.quadraticCurveTo(x - R2, y - R2, x + Math.sin(t * 22 + x) * 4, y - R2 * 2.4);
        c.quadraticCurveTo(x + R2, y - R2, x + R2, y);
        c.arc(x, y, R2, 0, Math.PI);
        c.fill();
      });
    };

    const torch = (x: number, y: number, a: number, t: number) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      rect('#6b4226', -4, -4, 8, 38);
      c.restore();
      flame(x + Math.sin(a) * 8, y - Math.cos(a) * 8, 11, t);
    };

    const helicopter = (h: number) => {
      const x =
        h < 1.2
          ? lerp(W + 140, 402, 1 - (1 - h / 1.2) ** 2)
          : lerp(402, -190, ramp(h, 2.8, 4.2));
      const y = 90 + Math.sin(h * 8) * 4;
      c.save();
      c.translate(x, y);
      rect('#3f5566', 40, -8, 85, 11);
      rect('#3f5566', 116, -30, 9, 30);
      rect('#222', 104 + Math.sin(h * 60) * 14, -33, 28, 4);
      c.fillStyle = '#d5473f';
      c.beginPath();
      c.ellipse(0, 0, 62, 36, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#cdeeff';
      c.beginPath();
      c.ellipse(-32, -6, 23, 18, 0, 0, Math.PI * 2);
      c.fill();
      const bl = 190 * Math.abs(Math.cos(h * 35));
      rect('#222', -3, -50, 6, 16);
      rect('#222', -bl / 2, -54, bl, 5);
      rect('#222', -42, 46, 84, 5);
      rect('#222', -28, 32, 4, 15);
      rect('#222', 24, 32, 4, 15);
      rect('#26333d', 2, -17, 30, 36);
      person(17, 24, '#f0b63c', { s: 2, arm: h > 1 && h < 1.4 ? 1 : 0, face: -1 });
      c.restore();
    };

    const thrown = (h: number) => {
      if (h < 1.4 || h > 3.6) return;
      const q = ramp(h, 1.4, HIT);
      const at = (p: number): [number, number] => [LAND[0], lerp(115, LAND[1], p * p)];
      c.globalAlpha = 1 - ramp(h, 3, 3.6);
      for (let i = 1; i < 8; i++) {
        const p = q - i * 0.09;
        if (p > 0 && h < HIT + 0.3) {
          dot(at(p)[0] + Math.sin(i * 2) * 6, at(p)[1], 4 + i, 'rgba(140,155,170,.25)');
        }
      }
      const tp = at(q);
      torch(tp[0], tp[1], q < 1 ? q * 9 : -2.1, h);
      c.globalAlpha = 1;
    };

    const collectAsh = (t: number) => {
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const offCtx = off.getContext('2d');
      if (!offCtx) {
        ash = [];
        return;
      }
      const prev = c;
      c = offCtx;
      if (t > 9 && t < 24) {
        fort(180, ramp(t, 9, 12));
        fort(590, ramp(t, 9, 12));
      }
      if (t >= 24 && t < 61) building(t);
      c = prev;
      const pxData = offCtx.getImageData(0, 0, W, H).data;
      ash = [];
      for (let y = 0; y < H; y += 4) {
        for (let x = 0; x < W; x += 4) {
          const idx = (y * W + x) * 4;
          if (pxData[idx + 3] > 90) {
            ash.push({
              x,
              y,
              r: Math.random(),
              col: `rgb(${pxData[idx]},${pxData[idx + 1]},${pxData[idx + 2]})`,
              go: HIT + 2,
            });
          }
        }
      }
      if (ash.length > 0) {
        const ys = ash.map((a) => a.y);
        const top = Math.min(...ys);
        const bot = Math.max(...ys);
        ash.forEach((a) => {
          a.go = HIT + 2 + ((a.y - top) / (bot - top || 1)) * 1.6 + a.r * 0.5;
        });
      }
    };

    const burnProps = (h: number) => {
      ash.forEach((a, n) => {
        const char = clamp((h - HIT - (1 - a.y / H) * 0.3 - a.r * 0.6) / 1.2);
        const q = Math.max(0, h - a.go);
        const x = a.x + q * q * (70 + a.r * 110) + Math.sin(q * 5 + n) * q * 7;
        const y = a.y - q * q * (20 + a.r * 55) - Math.sin(q * 3 + a.r * 6) * q * 10;
        if (x > W || y < 0) return;
        const size = 4 * (1 - clamp(q / 3) * 0.6);
        rect(a.col, x, y, size, size);
        if (char) {
          c.globalAlpha = char;
          rect(n % 3 ? '#3b3a3c' : '#6f6d6c', x, y, size, size);
          c.globalAlpha = 1;
        }
      });
      if (h > HIT && ash.length) {
        for (let i = 0; i < ash.length; i += 55) {
          const a = ash[i];
          const k = ramp(h, HIT, HIT + 0.4) * (1 - ramp(h, a.go - 0.3, a.go + 0.2));
          if (k > 0) flame(a.x, a.y, 10 * k, h + i);
        }
      }
    };

    const people = (h: number) => {
      actors.forEach((rawP, n) => {
        const p = { ...rawP, kid: true };
        const d = p.x < W / 2 ? -1 : 1;
        const x = p.kid
          ? p.x + d * Math.max(0, h - 0.9) * 600
          : Math.max(45, Math.min(W - 45, p.x + d * Math.max(0, Math.min(h, HIT) - 1.2) * 60));
        if (p.kid || h < HIT + 3) {
          const burn = !p.kid && h > HIT;
          person(x, p.y, burn && h > HIT + 1.8 ? '#3a3330' : p.coat, {
            s: p.s,
            face: d,
            walk: h > 1.2 && (p.kid || h < HIT) ? h * 2 : 0,
            up: h > 0.3 && h < 1.2 ? 1 : 0,
            arm: burn ? (Math.sin(h * 18 + n) > 0 ? 1 : 0.3) : 0,
          });
          if (h > 0.6 && h < HIT) {
            rect('#d8242c', x - 3, p.y - p.s * 18 - 30, 6, 15);
            rect('#d8242c', x - 3, p.y - p.s * 18 - 11, 6, 6);
          }
          if (burn) {
            flame(x - 9, p.y - 8, 12, h + n);
            flame(x + 9, p.y - 16, 11, h * 1.3 + n);
            flame(x, p.y - p.s * 13, 9, h * 1.7);
          }
        } else if (h < HIT + 3.6) {
          dot(x, p.y - 12, 15, '#15161a');
          dot(x - 10, p.y - 6, 10, '#15161a');
          dot(x + 10, p.y - 7, 11, '#15161a');
        } else if (h < HIT + 4.2) {
          for (let j = 0; j < 18; j++) {
            rect(j % 2 ? '#3c3d42' : '#77797f', x - 22 + ((j * 7) % 44), p.y - 3 - ((j * 5) % 11), 4, 3);
          }
        } else {
          for (let j = 0; j < 40; j++) {
            const q = clamp((h - HIT - 4.2 - j * 0.02) / 2);
            if (q >= 1) continue;
            rect(
              j % 2 ? '#34353a' : '#70737a',
              x - 22 + ((j * 7) % 44) + q * q * (W + 150 - x) + Math.sin(q * 9 + j) * 14,
              p.y - 3 - ((j * 5) % 11) - q * (60 + ((j * 23) % 200)),
              3,
              3
            );
          }
        }
      });
    };

    const gondolaFade = (t: number, a: number) => {
      if (t < 61 || t > 71) return;
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const offCtx = off.getContext('2d');
      if (!offCtx) return;
      const prev = c;
      c = offCtx;
      gondola(t);
      c = prev;
      c.globalAlpha = a;
      c.drawImage(off, 0, 0);
      c.globalAlpha = 1;
    };

    const triggerHelicopter = () => {
      if (heli !== null) return;
      const now = performance.now();
      const elapsed = (now - t0) / 1000;
      if (elapsed <= 0) return;
      frozenAt = Math.min(elapsed, LOOP);
      heli = now;
      actors = [];
      rec = [];
      skaters(frozenAt);
      snowfight(frozenAt);
      actors = rec.map((p) => ({ ...p, kid: false }));
      rec = [];
      kids(frozenAt);
      actors = actors.concat(rec.map((p) => ({ ...p, y: G, kid: true })));
      rec = null;
      actors = actors.filter((p) => p.x > 0 && p.x < W);
      collectAsh(frozenAt);
      syncIntercept(false);
    };

    const notifyActivity = () => {
      const now = performance.now();
      const elapsed = (now - t0) / 1000;
      if (heli !== null) return;
      if (elapsed > 0.25) {
        triggerHelicopter();
      } else {
        // Belum beku -> tunda lagi 3 detik sejak sentuhan terakhir
        t0 = now + freezeDelayMs;
      }
    };

    const meltNow = () => {
      const now = performance.now();
      const elapsed = (now - t0) / 1000;
      if (elapsed > 0 && heli === null) {
        triggerHelicopter();
      } else if (elapsed <= 0) {
        t0 = now;
      }
    };

    engineRef.current = { triggerHelicopter, notifyActivity, meltNow };

    let rafId = 0;
    let alive = true;

    const draw = (now: number) => {
      if (!alive) return;

      const rawElapsed = (now - t0) / 1000;
      let t = rawElapsed;
      let h: number | null = null;

      if (heli !== null) {
        h = (now - heli) / 1000;
        t = frozenAt + h;
        if (h > END) {
          heli = null;
          t0 = now + freezeDelayMs;
          t = -freezeDelayMs / 1000;
          h = null;
        }
      } else if (t > LOOP) {
        t0 = now - 2000;
        t = 2;
      }

      // Bersihkan kanvas utama
      mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mainCtx.clearRect(0, 0, boxW, boxH);

      if (t <= 0 && h === null) {
        if (contentRef.current && contentRef.current.style.filter) {
          contentRef.current.style.filter = '';
        }
        syncIntercept(false);
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      let melt = 0;
      if (h === null) {
        drawIce(t);
      } else {
        melt = ramp(h, HIT, HIT + 1.2);
        drawIce(frozenAt);
        if (melt > 0) {
          ic.save();
          ic.globalCompositeOperation = 'destination-out';
          ic.beginPath();
          const rx = melt * W * 0.95;
          const ry = melt * melt * H * 0.95 + 14 * (melt > 0 ? 1 : 0);
          for (let i = 0; i <= 72; i++) {
            const a = (i / 72) * Math.PI * 2;
            const k = 1 + 0.09 * Math.sin(a * 11) + 0.06 * Math.sin(a * 23);
            const x = W / 2 + Math.cos(a) * rx * k;
            const y = H / 2 + Math.sin(a) * ry * k;
            if (i) ic.lineTo(x, y);
            else ic.moveTo(x, y);
          }
          ic.fill();
          ic.restore();
        }
        if (melt >= 1) ic.clearRect(0, 0, W, H);
      }

      const full = h === null ? ramp(t, 1.3, 2) : ramp(frozenAt, 1.3, 2) * (1 - melt);
      if (contentRef.current) {
        contentRef.current.style.filter =
          full > 0.01 ? `blur(${(full * 2.6).toFixed(2)}px) opacity(${(1 - full * 0.35).toFixed(3)})` : '';
      }

      syncIntercept(h === null && t > 0.35);

      // Gambar adegan di sceneCanvas logis 771x543
      c = sc;
      sc.clearRect(0, 0, W, H);
      sc.save();
      drawBoxPath(sc);
      sc.clip();
      const st = h === null ? t : frozenAt;
      if (st > 1.5 && melt < 1) {
        sc.globalAlpha = 1 - melt;
        snow.forEach(([a, b, r], i) => dot(a, (b + t * (8 + (i % 5) * 3)) % H, r, '#fff'));
        sc.globalAlpha = 1;
      }
      if (h === null) {
        gondola(t);
        skaters(t);
        snowfight(t);
        kids(t);
      } else {
        const a = 1 - ramp(h, HIT, HIT + 1.2);
        if (a > 0) gondolaFade(frozenAt, a);
      }
      sc.restore();

      if (h !== null) {
        burnProps(h);
        people(h);
        thrown(h);
        helicopter(h);
      }

      // Gambar iceCanvas menutupi penuh container (stretch halus untuk frost border)
      mainCtx.drawImage(iceCanvas, 0, 0, boxW, boxH);

      // Gambar sceneCanvas dengan proporsi karakter terjaga (tanpa gepeng)
      const scale = Math.min(boxW / W, boxH / H);
      const drawW = W * scale;
      const drawH = H * scale;
      const dx = (boxW - drawW) / 2;
      const dy = boxH - drawH;
      mainCtx.drawImage(sceneCanvas, dx, dy, drawW, drawH);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => resizeCanvas())
        : null;
    resizeObserver?.observe(containerEl);

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      if (contentRef.current) {
        contentRef.current.style.filter = '';
      }
      engineRef.current = null;
    };
  }, [containerRef, contentRef, freezeDelayMs]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      />

      {/* Lapisan klik saat beku: ketuk sekali untuk memanggil helikopter & mencairkan es tanpa sengaja menekan tombol Logout */}
      {interceptClicks && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            engineRef.current?.triggerHelicopter();
          }}
          aria-label="Cairkan es dengan helikopter"
          className="absolute inset-0 z-30 cursor-pointer bg-transparent focus:outline-none"
        />
      )}

      {/* Tombol kecil di sudut kanan atas untuk memanggil helikopter / bekukan manual */}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          engineRef.current?.meltNow();
        }}
        aria-label={interceptClicks ? 'Cairkan es menu akun' : 'Bekukan menu akun'}
        title={interceptClicks ? 'Cairkan es' : 'Jalankan animasi es'}
        className={cn(
          'absolute top-2 right-2 z-40 flex h-6 w-6 items-center justify-center rounded-full border shadow-sm transition-transform cursor-pointer active:scale-90',
          isBlueRilis
            ? 'border-blue-400/40 bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            : 'border-slate-300 bg-white/95 text-slate-600 hover:bg-slate-50'
        )}
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          {interceptClicks ? (
            <path d="M7 7l10 10M17 7L7 17" />
          ) : (
            <path d="M12 4v16M5.5 8l13 8M18.5 8l-13 8" />
          )}
        </svg>
      </button>
    </>
  );
});
