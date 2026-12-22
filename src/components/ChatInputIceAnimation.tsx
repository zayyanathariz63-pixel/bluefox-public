import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { cn } from '../lib/utils';

export interface ChatInputIceAnimationHandle {
  notifyActivity: () => void;
  triggerBurn: () => void;
}

interface ChatInputIceAnimationProps {
  /** Ref elemen konten di dalam kotak input yang akan diberi efek blur lembut saat membeku */
  contentRef: React.RefObject<HTMLDivElement | null>;
  /** Ref elemen form kotak input untuk mengukur ukuran asli secara responsif */
  containerRef: React.RefObject<HTMLFormElement | null>;
  /** Nonaktifkan / cairkan otomatis saat perekaman, loading, popup terbuka, dll. */
  paused?: boolean;
  /** Lama diam tanpa sentuhan sebelum animasi mulai (default: 5000 ms) */
  idleDelayMs?: number;
  /** Gaya tema aktif */
  isBlueRilis?: boolean;
}

const LOGICAL_W = 494;
const LOGICAL_H = 110;
const CYCLE = 47 + 43.5;

type DrawCall = [WrappedFn, any[]];
type WrappedFn = ((...args: any[]) => void) & { raw: (...args: any[]) => void };

export const ChatInputIceAnimation = React.forwardRef<
  ChatInputIceAnimationHandle,
  ChatInputIceAnimationProps
>(function ChatInputIceAnimation(
  { contentRef, containerRef, paused = false, idleDelayMs = 5000, isBlueRilis = false },
  ref
) {
  const iceCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const [isFrozenUi, setIsFrozenUi] = useState(false);

  const engineRef = useRef<{
    target: number;
    rate: number;
    p: number;
    T: number;
    fire: number;
    drawn: number;
    lastTime: number;
    victims: DrawCall[];
    idleTimer: number | null;
    burn: () => void;
    toggle: () => void;
    resetIdleTimer: () => void;
    clearIdleTimer: () => void;
    setPaused: (v: boolean) => void;
    isPaused: boolean;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      notifyActivity: () => {
        const eng = engineRef.current;
        if (!eng) return;
        if (eng.target === 1) {
          eng.burn();
        }
        eng.resetIdleTimer();
      },
      triggerBurn: () => {
        engineRef.current?.burn();
      },
    }),
    []
  );

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    const iceCanvas = iceCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    const containerEl = containerRef.current;
    if (!iceCanvas || !fxCanvas || !containerEl) return;

    const ctx = iceCanvas.getContext('2d');
    const fg = fxCanvas.getContext('2d');
    if (!ctx || !fg) return;

    let g: CanvasRenderingContext2D = ctx;

    // PRNG deterministik untuk kristal es, pola noise, dan kawanan penguin
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lat = Array.from({ length: 4096 }, rnd);
    const nz = (x: number, y: number) => {
      const i = x | 0;
      const j = y | 0;
      const u = x - i;
      const v = y - j;
      const h = (a: number, b: number) => lat[(a + b * 61) & 4095];
      return (
        (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) +
        (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v
      );
    };

    // Dimensi piksel aktual kotak input (resolusi 0.5x untuk frost field agar ringan & tajam)
    let boxW = Math.max(120, Math.round(containerEl.clientWidth));
    let boxH = Math.max(52, Math.round(containerEl.clientHeight));
    let fieldW = Math.max(60, Math.round(boxW / 2));
    let fieldH = Math.max(26, Math.round(boxH / 2));
    let boxRadius = 16; // sesuai rounded-2xl (16px)
    let fieldR = Math.max(6, Math.round(boxRadius / 2));
    let fxPadX = 24;
    let fxTopPx = 112;
    let fxBottomPx = 28;

    let field = new Float32Array(fieldW * fieldH);
    const layer = document.createElement('canvas');
    let lCtx = layer.getContext('2d')!;
    let imgData = lCtx.createImageData(fieldW, fieldH);
    let px = imgData.data;

    let dots: Array<[number, number, number]> = [];

    const rebuildFrostGeometry = () => {
      const rect = containerEl.getBoundingClientRect();
      boxW = Math.max(120, Math.round(rect.width || containerEl.clientWidth || 320));
      boxH = Math.max(52, Math.round(rect.height || containerEl.clientHeight || 58));

      // Resolusi frost field (setengah ukuran CSS agar lembut & cepat di GPU/CPU)
      fieldW = Math.max(80, Math.min(540, Math.round(boxW / 2)));
      fieldH = Math.max(28, Math.min(180, Math.round(boxH / 2)));
      fieldR = Math.max(6, Math.round((boxRadius / boxW) * fieldW));

      const maxEdgeDepth = Math.hypot(fieldW / 2, fieldH / 2) * 0.65;
      field = new Float32Array(fieldW * fieldH);
      for (let y = 0; y < fieldH; y++) {
        for (let x = 0; x < fieldW; x++) {
          const qx = Math.abs(x - fieldW / 2) - (fieldW / 2 - fieldR);
          const qy = Math.abs(y - fieldH / 2) - (fieldH / 2 - fieldR);
          const d = -(
            Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
            Math.min(Math.max(qx, qy), 0) -
            fieldR
          );
          const n1 = (nz(x / (fieldW / 18), y / (fieldW / 18)) - 0.5) * (maxEdgeDepth * 0.36);
          const n2 = (nz(x / 7, y / 7) - 0.5) * (maxEdgeDepth * 0.14);
          field[y * fieldW + x] = d < 0 ? -99 : d + n1 + n2;
        }
      }

      layer.width = fieldW;
      layer.height = fieldH;
      lCtx = layer.getContext('2d')!;
      imgData = lCtx.createImageData(fieldW, fieldH);
      px = imgData.data;

      iceCanvas.width = boxW;
      iceCanvas.height = boxH;

      // Ruang fx di atas kotak input untuk karakter peeker & obor
      const peekerScale = Math.max(0.65, Math.min(1.0, boxW / 640));
      fxTopPx = Math.round(112 * peekerScale);
      fxPadX = 24;
      fxBottomPx = 28;
      fxCanvas.width = boxW + fxPadX * 2;
      fxCanvas.height = fxTopPx + boxH + fxBottomPx;
      fxCanvas.style.left = `-${fxPadX}px`;
      fxCanvas.style.top = `-${fxTopPx}px`;
      fxCanvas.style.width = `${boxW + fxPadX * 2}px`;
      fxCanvas.style.height = `${fxTopPx + boxH + fxBottomPx}px`;

      dots = Array.from({ length: 28 }, () => [
        rnd() * boxW,
        rnd() * boxH,
        (rnd() * 0.9 + 0.4) * Math.max(0.85, boxH / 65),
      ]);

      engine.drawn = -1;
    };

    // Hitung transformasi adegan yang menjaga proporsi karakter (tidak gepeng)
    const getSceneTransform = () => {
      const scale = Math.max(0.56, Math.min(1.0, boxH / 100));
      const scaledW = LOGICAL_W * scale;
      const offsetX = (boxW - scaledW) / 2;
      // Taruh lantai/horizon adegan pas di bagian bawah-tengah kotak input
      const offsetY = boxH - LOGICAL_H * scale + Math.round(8 * scale);
      return { scale, offsetX, offsetY };
    };

    let rec: DrawCall[] | null = null;
    let up = 0;

    const drawFrostLayer = (p: number) => {
      const maxFront = Math.max(fieldW, fieldH) * 0.62;
      const front = p * p * maxFront;
      const edgeBand = Math.max(3, Math.min(5, fieldH * 0.08));
      const rimBand = Math.max(3, Math.min(6, fieldH * 0.09));

      for (let i = 0; i < fieldW * fieldH; i++) {
        const f = field[i];
        let r = 205;
        let gr = 233;
        let b = 249;
        let a = 0;
        if (f > -50 && p > 0) {
          if (f < front) {
            const e = front - f;
            a = 172;
            if (e < edgeBand) {
              r = 135;
              gr = 192;
              b = 232;
              a = 196;
            }
            if (f < rimBand) {
              r = 150;
              gr = 205;
              b = 240;
              a = 216;
            }
          } else if (f < front + edgeBand) {
            a = 68;
          }
        }
        const idx = i * 4;
        px[idx] = r;
        px[idx + 1] = gr;
        px[idx + 2] = b;
        px[idx + 3] = a;
      }
      lCtx.putImageData(imgData, 0, 0);
    };

    const line = (pts: Array<[number, number]>, col: string, w: number) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
      g.stroke();
    };
    const box = (col: string, x: number, y: number, w: number, h: number) => {
      g.fillStyle = col;
      g.fillRect(x, y, w, h);
    };
    const oval = (col: string, x: number, y: number, a: number, b: number) => {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(x, y, Math.max(0.1, a), Math.max(0.1, b), 0, 0, Math.PI * 2);
      g.fill();
    };
    const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.max(0, Math.min(1, k));

    const fern = (k: number) => {
      const fScale = Math.max(0.65, Math.min(1.25, boxH / 64));
      g.save();
      g.globalAlpha = k;
      const branches: Array<[number, number]> = [
        [-38 * fScale, 30 * fScale],
        [-42 * fScale, 10 * fScale],
        [-18 * fScale, 38 * fScale],
      ];
      branches.forEach(([dx, dy]) => {
        const ox = boxW - 6;
        const oy = 6;
        line(
          [
            [ox, oy],
            [ox + dx, oy + dy],
          ],
          '#6fb3e6',
          1.1
        );
        for (let t = 0.25; t < 1; t += 0.17) {
          const x = ox + dx * t;
          const y = oy + dy * t;
          const n = (10 * (1 - t) + 3) * fScale;
          const an = Math.atan2(dy, dx);
          for (const s of [-0.8, 0.8]) {
            line(
              [
                [x, y],
                [x + Math.cos(an + s) * n, y + Math.sin(an + s) * n],
              ],
              '#6fb3e6',
              0.85
            );
          }
        }
      });
      g.restore();
    };

    const drawCracks = (k: number) => {
      g.save();
      g.globalAlpha = k;
      const sx = boxW / LOGICAL_W;
      const sy = boxH / LOGICAL_H;
      line(
        [
          [2 * sx, 42 * sy],
          [30 * sx, 39 * sy],
          [58 * sx, 40 * sy],
          [62 * sx, 50 * sy],
        ],
        '#8cbfe4',
        1.1
      );
      line(
        [
          [138 * sx, 51 * sy],
          [152 * sx, 66 * sy],
          [160 * sx, 82 * sy],
          [170 * sx, 92 * sy],
        ],
        '#8cbfe4',
        1.1
      );
      line(
        [
          [170 * sx, 108 * sy],
          [178 * sx, 92 * sy],
          [186 * sx, 88 * sy],
        ],
        '#ffffff',
        1.1
      );
      g.restore();
    };

    // Primitif karakter & properti
    const rawSkater = (x: number, y: number, dir: number, scarf: string) => {
      line(
        [
          [x - dir * 75, y + 17 - dir * 6],
          [x, y + 9],
        ],
        'rgba(255,255,255,.95)',
        1.2
      );
      line(
        [
          [x - dir * 75, y + 20 - dir * 6],
          [x, y + 12],
        ],
        'rgba(120,165,200,.5)',
        0.7
      );
      const b = (col: string, a: number, d: number, w: number, h: number) => {
        g.fillStyle = col;
        g.fillRect(Math.round(x + a), Math.round(y + d), w, h);
      };
      b('#2b2f38', -4, -12, 8, 5);
      b('#d9a27a', -3, -8, 6, 4);
      b(scarf, -4, -4, 8, 3);
      b(scarf, dir > 0 ? -10 : 4, -5, 6, 2);
      b('#6e8791', -4, -1, 8, 7);
      b('#2b2f38', -4, 6, 3, 4);
      b('#2b2f38', 1, 6, 3, 4);
      if (up) {
        b('#d9a27a', -3, -11, 6, 5);
        b('#222', -2, -11, 1, 2);
        b('#222', 1, -11, 1, 2);
      }
    };

    const rawPerson = (
      x: number,
      y: number,
      dir: number,
      t: number,
      walk: boolean,
      sit: boolean,
      coat: string
    ) => {
      g.save();
      g.translate(x, y);
      g.scale(dir, 1);
      oval('rgba(70,120,160,.25)', 0, 1, 8, 2);
      const s = walk ? Math.sin(t * 11) * 3 : 0;
      const b = sit ? 5 : 0;
      if (sit) {
        box('#2b2f38', 0, -7, 9, 3);
        box('#2b2f38', 7, -7, 3, 7);
      } else {
        box('#2b2f38', -4 + s, -6, 3, 6);
        box('#2b2f38', 1 - s, -6, 3, 6);
      }
      box(coat, -5, -16 + b, 10, 11);
      box('#e0b25a', -5, -16 + b, 10, 3);
      box('#e0b25a', -9, -15 + b, 4, 2);
      g.save();
      if (up) {
        g.translate(0, -17 + b);
        g.rotate(-0.5);
        g.translate(0, 17 - b);
      }
      box('#d9a27a', -3, -22 + b, 7, 6);
      box('#2b2f38', -4, -25 + b, 9, 4);
      box('#222', 2, up ? -22 + b : -20 + b, 1.4, 1.4);
      g.restore();
      box(coat, 1, -13 + b, 7, 3);
      g.restore();
    };

    const rawStool = (x: number, y: number, open: number) => {
      line(
        [
          [x - 6, y],
          [x + 6 * open, y - 8 * open - 1],
        ],
        '#7a5230',
        1.6
      );
      line(
        [
          [x + 6, y],
          [x - 6 * open, y - 8 * open - 1],
        ],
        '#7a5230',
        1.6
      );
      box('#c0503c', x - 7, y - 9 * open - 2, 14, 2.5);
    };

    const rawAuger = (x: number, y: number, t: number, spin: boolean) => {
      line(
        [
          [x, y - 26],
          [x, y],
        ],
        '#4b5563',
        2
      );
      line(
        [
          [x - 6, y - 25],
          [x + 1, y - 28],
          [x + 6, y - 25],
        ],
        '#c0503c',
        2
      );
      for (let k = 0; k < 4; k++) {
        const yy = y - 12 + ((k * 3 + (spin ? t * 18 : 0)) % 12);
        line(
          [
            [x - 3, yy],
            [x + 3, yy + 2],
          ],
          '#6b7280',
          1.4
        );
      }
    };

    const rawHole = (k: number) => {
      if (k <= 0) return;
      oval('#fff', 222, 82, 13 * k, 5 * k);
      oval('#24618f', 222, 82, 10 * k, 3.4 * k);
    };

    const rawBear = (x: number, y: number, dir: number, t: number) => {
      g.save();
      g.translate(x, y);
      g.scale(dir, 1);
      const s = Math.sin(t * 12) * 4;
      const o = '#8fb4d0';
      oval('rgba(70,120,160,.25)', 0, 1, 19, 3);
      (
        [
          [-13, s],
          [-6, -s],
          [7, s],
          [13, -s],
        ] as Array<[number, number]>
      ).forEach(([a, d]) => {
        line(
          [
            [a, -9],
            [a + d, -1],
          ],
          o,
          6.5
        );
        line(
          [
            [a, -9],
            [a + d, -1],
          ],
          '#fdfdfb',
          5
        );
      });
      oval(o, -1, -13, 18, 10);
      g.save();
      if (up) {
        g.translate(12, -18);
        g.rotate(-0.55);
        g.translate(-12, 18);
      }
      oval(o, 17, -19, 8.5, 7.5);
      oval(o, 14, -26, 3, 3);
      oval('#fdfdfb', -1, -13, 17, 9);
      oval('#fdfdfb', 17, -19, 7.5, 6.5);
      oval('#fdfdfb', 14, -26, 2, 2);
      oval('#e9eef2', 24, -17, 4.5, 3.2);
      box('#222', 27, -19, 2.5, 2.5);
      box('#222', 19, -22, 1.8, 1.8);
      g.restore();
      g.restore();
    };

    const rawBearDown = (x: number, y: number, t: number) => {
      const s = Math.sin(t * 12) * 3;
      const o = '#8fb4d0';
      const w = '#fdfdfb';
      const e = up ? -3 : 0;
      g.save();
      g.translate(x, y);
      oval('rgba(70,120,160,.22)', 0, -14, 18, 17);
      (
        [
          [-12, -28, s],
          [12, -28, -s],
          [-12, -13, -s],
          [12, -13, s],
        ] as Array<[number, number, number]>
      ).forEach(([a, b, d]) => {
        oval(o, a, b + d, 6, 7);
        oval(w, a, b + d, 5, 6);
      });
      oval(o, 0, -22, 13, 17);
      oval(w, 0, -22, 12, 16);
      oval(o, -7, -13, 3.5, 3.5);
      oval(o, 7, -13, 3.5, 3.5);
      oval(o, 0, -7, 10, 9);
      oval(w, 0, -7, 9, 8);
      oval('#e9eef2', 0, -3 + e, 5, 4);
      box('#222', -2, -2 + e, 4, 3);
      box('#222', -5, -10 + e, 2, 2);
      box('#222', 3, -10 + e, 2, 2);
      g.restore();
    };

    const rawPenguin = (x: number, y: number, dir: number, t: number, walk: boolean) => {
      g.save();
      g.translate(x, y);
      g.rotate(walk ? Math.sin(t * 10) * 0.14 : 0);
      g.scale(dir, 1);
      oval('#e8963a', -2, 0, 2.5, 1.3);
      oval('#e8963a', 3, 0, 2.5, 1.3);
      oval('#27303d', 0, -8, 6, 8.5);
      oval('#fff', 1.6, -6.5, 3.8, 6);
      g.save();
      if (up) {
        g.translate(0, -12);
        g.rotate(-0.7);
        g.translate(0, 12);
      }
      oval('#27303d', 0.5, -15, 4.5, 4.2);
      oval('#fff', 2.3, -15.5, 1.5, 1.5);
      box('#111', 2.3, -16, 1.2, 1.2);
      line(
        [
          [4.5, -14.5],
          [8, -13.5],
        ],
        '#e8963a',
        2
      );
      g.restore();
      line(
        [
          [-3.5, -10],
          [-6.5, -4],
        ],
        '#27303d',
        2.2
      );
      g.restore();
    };

    const PROPS = new Set<WrappedFn>();
    const wrap = (f: (...args: any[]) => void, prop = false): WrappedFn => {
      const w = ((...a: any[]) => {
        if (rec) rec.push([w, a]);
        f(...a);
      }) as WrappedFn;
      w.raw = f;
      if (prop) PROPS.add(w);
      return w;
    };

    const person = wrap(rawPerson);
    const skater = wrap(rawSkater);
    const penguin = wrap(rawPenguin);
    const bear = wrap(rawBear);
    const bearDown = wrap(rawBearDown);
    const stool = wrap(rawStool, true);
    const auger = wrap(rawAuger, true);
    const hole = wrap(rawHole, true);

    const angler = (t: number) => {
      const Y = 82;
      const X = 252;
      const red = '#c0503c';
      const end = 21.5;
      hole(t < 4 ? 0 : t < 7 ? Math.min(1, (t - 4) / 3) : t < end ? 1 : Math.max(0, 1 - (t - end) / 2));
      if (t < 4) {
        const x = lerp(LOGICAL_W + 25, 236, t / 4);
        person(x, Y, -1, t, true, false, red);
        auger(x - 10, Y - 2, t, false);
        stool(x + 14, Y - 7, 0.15);
      } else if (t < 7) {
        stool(250, Y, 0.15);
        person(236, Y, -1, t, false, false, red);
        auger(222, Y, t, true);
        for (let k = 0; k < 9; k++) {
          const a = (t * 2 + k / 9) % 1;
          box('#fff', 222 + (k - 4) * 3 * a, Y - 10 * Math.sin(a * Math.PI), 2, 2);
        }
      } else if (t < 8.8) {
        const x = lerp(236, 286, (t - 7) / 1.8);
        stool(250, Y, 0.15);
        person(x, Y, 1, t, true, false, red);
        auger(x + 9, Y - 2, t, false);
      } else if (t < 10) {
        auger(296, Y, t, false);
        stool(X, Y, lerp(0.15, 1, t - 8.8));
        const k = (t - 8.8) / 0.8;
        person(lerp(286, X + 13, k), Y, -1, t, k < 1, false, red);
      } else if (t < 20) {
        const u = t - 10;
        const bite = u > 7.3;
        auger(296, Y, t, false);
        stool(X, Y, 1);
        if (u < 0.4) person(lerp(X + 13, X, u / 0.4), Y, -1, t, false, false, red);
        else person(X, Y, -1, t, false, true, red);
        const tip: [number, number] = [
          226,
          Y - 25 + (bite && u < 8.4 ? Math.sin(u * 30) * 2 + 4 : 0),
        ];
        line([[X - 8, Y - 8], tip], '#5b3a1e', 1.3);
        if (u < 8.4) {
          line([tip, [222, Y]], '#64748b', 0.6);
          oval(
            '#e0453c',
            222,
            Y - 1 + Math.sin(u * (bite ? 25 : 3)) * (bite ? 2.5 : 0.8),
            1.8,
            1.8
          );
        } else {
          const fy = lerp(Y, Y - 18, (u - 8.4) / 0.8);
          line([tip, [222, fy]], '#64748b', 0.6);
          oval('#5d8fb5', 222, fy + 4, 2.5, 5);
          line(
            [
              [219, fy + 11],
              [222, fy + 8],
              [225, fy + 11],
            ],
            '#5d8fb5',
            1.5
          );
        }
      } else if (t < 21.5) {
        auger(296, Y, t, false);
        stool(X, Y, lerp(1, 0.15, t - 20));
        const k = (t - 20) / 1.5;
        person(lerp(X, 286, k), Y, 1, t, true, false, red);
      } else {
        const x = lerp(286, LOGICAL_W + 35, (t - 21.5) / 4);
        person(x, Y, 1, t, true, false, red);
        auger(x + 12, Y - 2, t, false);
        stool(x - 13, Y - 7, 0.15);
      }
    };

    const chase = (t: number) => {
      if (t < 6) {
        const x = -20 + t * 130;
        person(x, 80, 1, t * 1.6, true, false, '#4f7f6a');
        bear(x - 85, 83, 1, t);
      } else {
        const u = t - 6;
        const y = -5 + u * 45;
        bearDown(250, y - 45, u);
        person(268, y, 1, u * 1.6, true, false, '#4f7f6a');
      }
    };

    const flock = Array.from({ length: 18 }, (_, i) => {
      const home: [number, number] = [
        195 + (i % 6) * 21 + rnd() * 8,
        48 + Math.floor(i / 6) * 22 + rnd() * 8,
      ];
      const seg: Array<{ s: number; d: number; a: [number, number]; b: [number, number]; move: boolean }> = [];
      let at: [number, number] = home;
      let time = 0;
      let move = i % 2 === 0;
      while (time < 20) {
        const d = Math.min(20 - time, move ? 2.5 + rnd() * 3 : 1.2 + rnd() * 3);
        let to: [number, number] = at;
        if (move) {
          const an = rnd() * Math.PI * 2;
          const len = d * (8 + rnd() * 6);
          to = [
            Math.max(20, Math.min(LOGICAL_W - 30, at[0] + Math.cos(an) * len)),
            Math.max(26, Math.min(104, at[1] + Math.sin(an) * len * 0.6)),
          ];
        }
        seg.push({ s: time, d, a: at, b: to, move });
        at = to;
        time += d;
        move = !move;
      }
      return { home, seg, end: at };
    });

    const penguins = (t: number) => {
      flock
        .map((q, i) => {
          let x: number;
          let y: number;
          let dir = 1;
          let walk = true;
          if (t < 10) {
            x = lerp(q.home[0] - 340, q.home[0], t / 10);
            y = q.home[1];
          } else if (t < 30) {
            const u = t - 10;
            const m = q.seg.find((segItem) => u < segItem.s + segItem.d) || q.seg[q.seg.length - 1];
            const k = (u - m.s) / m.d;
            x = lerp(m.a[0], m.b[0], k);
            y = lerp(m.a[1], m.b[1], k);
            dir = m.b[0] < m.a[0] ? -1 : 1;
            walk = m.move;
          } else {
            x = q.end[0] + (t - 30) * 40;
            y = q.end[1];
          }
          return [x, y, dir, walk, i] as [number, number, number, boolean, number];
        })
        .sort((a, b) => a[1] - b[1])
        .forEach(([x, y, d, w, i]) => penguin(x, y, d, w ? (t + i) * 0.6 : 0, w));
    };

    const scene = (t: number) => {
      if (t < 10) {
        if (t > 0.3) skater(LOGICAL_W + 40 - t * 62, 45 + Math.sin(t * 1.7) * 9, -1, '#e0b25a');
        if (t > 1.2) skater(-40 + (t - 1.2) * 68, 66 + Math.sin(t * 2.1) * 10, 1, '#c9c2a8');
      } else if (t < 36) angler(t - 10);
      else if (t < 47) chase(t - 36);
      else penguins(t - 47);
    };

    const torch = (x: number, y: number, a: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      line(
        [
          [0, 0],
          [0, -20],
        ],
        '#6b4423',
        3.5
      );
      const f = Math.sin(performance.now() / 60) * 2;
      oval('#f97316', 0, -27, 6, 10 + f);
      oval('#fbbf24', 0, -25, 4, 7 + f * 0.6);
      oval('#fff3b0', 0, -23, 2, 3.5);
      g.restore();
    };

    const head = (x: number, y: number, arm: boolean, headScale: number) => {
      g.save();
      g.translate(x, y);
      g.scale(headScale, headScale);
      const s = Math.sin(performance.now() / 70) * 3;
      (
        [
          [-4, -1],
          [4, 1],
        ] as Array<[number, number]>
      ).forEach(([hx, d]) => {
        const fx = hx + d * (5 + s);
        const fy = 15 - s * d;
        line(
          [
            [hx, 5],
            [hx + d * 6, 10],
            [fx, fy],
          ],
          '#2b2f38',
          4.5
        );
        box('#1f2937', fx - 4, fy - 1, 7, 4);
      });
      box('#4f6fb0', -8, -12, 16, 18);
      box('#e0b25a', -8, -12, 16, 3);
      box('#d9a27a', -6, -23, 12, 11);
      box('#c0503c', -7, -28, 14, 6);
      oval('#fff', 0, -29, 3, 3);
      box('#222', -4, -18, 2, 2);
      box('#222', 1, -18, 2, 2);
      box('#d9a27a', -11, -2, 5, 4);
      box('#d9a27a', 6, -2, 5, 4);
      if (arm) {
        line(
          [
            [-6, -9],
            [-15, -12],
          ],
          '#4f6fb0',
          4
        );
      }
      g.restore();
    };

    const flames = (x: number, y: number, k: number) => {
      for (let i = 0; i < 4; i++) {
        const f = Math.sin(performance.now() / 55 + i * 2 + x);
        const h = (5 + (i % 2) * 3 + f * 2) * k;
        const dx = (i - 1.5) * 4;
        oval('#f97316', x + dx, y - 5 - h / 2 - (i % 2) * 7, 2.8 * k, h);
        oval('#fbbf24', x + dx, y - 4 - h / 3 - (i % 2) * 7, 1.6 * k, h * 0.6);
      }
    };

    const drawVictims = (f: number) => {
      const b = f - 2.3;
      const { scale, offsetX, offsetY } = getSceneTransform();

      g.save();
      g.translate(fxPadX + offsetX, fxTopPx + offsetY);
      g.scale(scale, scale);

      engine.victims.forEach(([fn, args], n) => {
        const a = args.slice();
        const draw = fn.raw;
        if (PROPS.has(fn)) {
          g.globalAlpha = engine.p;
          draw(...a);
          g.globalAlpha = 1;
          return;
        }
        if (draw === person.raw || draw === penguin.raw) a[4] = false;
        const x = a[0] as number;
        const y = a[1] as number;
        up = f > 0.8 ? 1 : 0;

        if (b < 0) {
          draw(...a);
          if (up) {
            box('#e0453c', x - 1, y - 42, 3, 7);
            box('#e0453c', x - 1, y - 33, 3, 3);
          }
        } else if (b < 3) {
          g.save();
          g.filter = `brightness(${1 - (0.82 * b) / 3})`;
          g.translate(Math.sin(f * 45 + n) * 1.2, 0);
          draw(...a);
          g.restore();
          flames(x, y, Math.min(1, 0.4 + b));
        } else if (b < 3.6) {
          const k = (b - 3) / 0.6;
          g.save();
          g.filter = 'brightness(.18)';
          g.translate(x, y);
          g.scale(1 + k * 0.3, 1 - k * 0.92);
          g.translate(-x, -y);
          draw(...a);
          g.restore();
          oval('#4b4f57', x, y, 9 * k, 4 * k);
        } else {
          const w0 = b - 4;
          for (let i = 0; i < 22; i++) {
            const r = (i * 0.618) % 1;
            const w = Math.max(0, w0 - r * 0.7);
            g.fillStyle = i % 3 ? '#4b4f57' : '#9aa0a8';
            g.fillRect(
              x + ((i % 11) - 5) * 1.6 + w * w * 240,
              y - (i % 4) * 1.5 - w * (14 + r * 30) + Math.sin(w * 7 + i) * 7 * Math.min(1, w * 2),
              2.2,
              2.2
            );
          }
        }
        up = 0;
      });

      if (b > 3.9 && b < 6) {
        g.globalAlpha = 0.8 * Math.sin(((b - 3.9) / 2.1) * Math.PI);
        for (let i = 0; i < 6; i++) {
          const x = (((b - 3.9) * 330 + i * 97) % 620) - 80;
          const y = 20 + i * 17;
          line(
            [
              [x, y],
              [x + 28, y - 3],
              [x + 52, y + 1],
              [x + 66, y - 4],
            ],
            '#94b8d4',
            1.4
          );
        }
        g.globalAlpha = 1;
      }

      g.restore();
    };

    const drawPeeker = (dt: number) => {
      g = fg;
      g.clearRect(0, 0, fxCanvas.width, fxCanvas.height);

      if (engine.fire >= 0) {
        engine.fire += dt;
        const f = engine.fire;
        const peekerScale = Math.max(0.65, Math.min(1.0, boxW / 640));
        const pxPos = fxPadX + Math.round(boxW * 0.76);
        const top = fxTopPx;
        const targetX = fxPadX + Math.round(boxW * 0.65);
        const targetY = fxTopPx + Math.round(boxH * 0.58);
        const rippleX = fxPadX + Math.round(boxW * 0.3);
        const rippleY = fxTopPx + Math.round(boxH * 0.54);

        drawVictims(f);

        if (f < 0.5) {
          g.strokeStyle = `rgba(71,85,105,${1 - f * 2})`;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(rippleX, rippleY, 4 + f * 44 * peekerScale, 0, Math.PI * 2);
          g.stroke();
        }
        if (f < 3.6) {
          g.save();
          g.beginPath();
          g.rect(0, 0, fxCanvas.width, top);
          g.clip();
          head(pxPos, lerp(top + 58 * peekerScale, top, f / 0.8), f > 0.8 && f < 1.7, 1.8 * peekerScale);
          g.restore();
        }
        if (f > 0.8 && f < 1.7) {
          torch(pxPos - 28 * peekerScale, top - 20 * peekerScale, 0);
        } else if (f >= 1.7 && f < 2.3) {
          const k = (f - 1.7) / 0.6;
          torch(lerp(pxPos - 28 * peekerScale, targetX, k), lerp(top - 20 * peekerScale, targetY, k * k), -k * 4);
        } else if (f >= 2.3 && f < 3.6) {
          if (engine.target) {
            engine.target = 0;
            engine.rate = 1.1;
            setIsFrozenUi(false);
          }
          g.globalAlpha = Math.max(0, 1 - (f - 2.9) / 0.7);
          torch(targetX, targetY, -1.9);
          for (let k = 0; k < 10; k++) {
            const a = (f * 1.3 + k / 10) % 1;
            oval(
              `rgba(148,178,200,${0.55 * (1 - a)})`,
              fxPadX + boxW * 0.5 + (k - 4.5) * 16 * peekerScale,
              targetY - a * 55 * peekerScale,
              (3 + a * 7) * peekerScale,
              (3 + a * 7) * peekerScale
            );
          }
          g.globalAlpha = 1;
        }
        if (f >= 3.6) {
          const k = (f - 3.6) / 1.6;
          head(
            lerp(pxPos, -40, k),
            top - Math.sin(Math.min(1, k) * Math.PI) * 72 * peekerScale + k * 34 * peekerScale,
            false,
            1.8 * peekerScale
          );
        }
        if (f > 8.9) {
          engine.fire = -1;
          engine.victims = [];
          engine.resetIdleTimer();
        }
      }

      g = ctx;
    };

    const engine = {
      target: 0,
      rate: 4,
      p: 0,
      T: 0,
      fire: -1,
      drawn: -1,
      lastTime: performance.now(),
      victims: [] as DrawCall[],
      idleTimer: null as number | null,
      isPaused: paused,
      clearIdleTimer() {
        if (engine.idleTimer !== null) {
          window.clearTimeout(engine.idleTimer);
          engine.idleTimer = null;
        }
      },
      resetIdleTimer() {
        engine.clearIdleTimer();
        if (engine.isPaused) return;
        engine.idleTimer = window.setTimeout(() => {
          if (!engine.isPaused && engine.target === 0 && engine.fire < 0) {
            engine.target = 1;
            engine.rate = 4;
            setIsFrozenUi(true);
          }
        }, idleDelayMs);
      },
      setPaused(nextPaused: boolean) {
        engine.isPaused = nextPaused;
        if (nextPaused) {
          engine.clearIdleTimer();
          if (engine.target === 1) {
            engine.target = 0;
            engine.rate = 1.6;
            setIsFrozenUi(false);
          }
        } else {
          engine.resetIdleTimer();
        }
      },
      burn() {
        if (!engine.target || engine.fire >= 0) return;
        engine.fire = 0;
        engine.victims = [];
        if (engine.T > 0) {
          rec = [];
          g = ctx;
          g.save();
          g.globalAlpha = 0;
          scene(engine.T % CYCLE);
          g.restore();
          engine.victims = rec.filter(
            ([fn, a]) => PROPS.has(fn) || (a[0] > -10 && a[0] < LOGICAL_W + 10 && a[1] > -5 && a[1] < 140)
          );
          rec = null;
        }
        engine.clearIdleTimer();
      },
      toggle() {
        if (engine.fire >= 0 && engine.fire < 8.9) return;
        engine.target = 1 - engine.target;
        engine.rate = 4;
        setIsFrozenUi(engine.target === 1);
        if (engine.target === 0) {
          engine.resetIdleTimer();
        } else {
          engine.clearIdleTimer();
        }
      },
    };

    engineRef.current = engine;
    rebuildFrostGeometry();
    engine.resetIdleTimer();

    let rafId = 0;
    let alive = true;

    const frame = (now: number) => {
      if (!alive) return;
      const dt = Math.min(Math.max(0, (now - engine.lastTime) / 1000), 0.05);
      engine.lastTime = now;

      engine.p = engine.target
        ? Math.min(1, engine.p + dt / 4.5)
        : Math.max(0, engine.p - dt / engine.rate);

      if (engine.p !== engine.drawn) {
        drawFrostLayer(engine.p);
        engine.drawn = engine.p;
        if (contentRef.current) {
          const k = Math.max(0, (engine.p - 0.45) / 0.55);
          contentRef.current.style.filter = k ? `blur(${(2.6 * k).toFixed(2)}px)` : 'none';
        }
      }

      g = ctx;
      g.clearRect(0, 0, boxW, boxH);

      if (engine.p > 0) {
        g.save();
        g.beginPath();
        g.roundRect(0, 0, boxW, boxH, boxRadius);
        g.clip();
        g.drawImage(layer, 0, 0, boxW, boxH);
        fern(Math.min(1, engine.p * 3));
        const crackAlpha = Math.max(0, (engine.p - 0.75) * 4);
        if (crackAlpha > 0) {
          drawCracks(crackAlpha);
          g.globalAlpha = crackAlpha;
          g.fillStyle = '#ffffff';
          dots.forEach(([x, y, r]) => {
            g.beginPath();
            g.arc(x, y, r, 0, Math.PI * 2);
            g.fill();
          });
        }
        g.restore();
      }

      if (engine.p === 0) {
        engine.T = 0;
      } else {
        if (engine.p === 1 && engine.target && engine.fire < 0) {
          engine.T += dt;
        }
        g.save();
        g.beginPath();
        g.roundRect(0, 0, boxW, boxH, boxRadius);
        g.clip();
        g.globalAlpha = engine.target ? 1 : Math.max(0, (engine.p - 0.5) * 2);
        if (engine.T > 0 && engine.fire < 0) {
          const { scale, offsetX, offsetY } = getSceneTransform();
          g.translate(offsetX, offsetY);
          g.scale(scale, scale);
          scene(engine.T % CYCLE);
        }
        g.restore();
      }

      drawPeeker(dt);
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            rebuildFrostGeometry();
          })
        : null;
    resizeObserver?.observe(containerEl);

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      engine.clearIdleTimer();
      resizeObserver?.disconnect();
      if (contentRef.current) {
        contentRef.current.style.filter = 'none';
      }
      engineRef.current = null;
    };
  }, [containerRef, contentRef, idleDelayMs]);

  return (
    <>
      {/* Lapisan es & adegan musim dingin tepat di dalam kotak input */}
      <canvas
        ref={iceCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 h-full w-full rounded-2xl"
      />

      {/* Lapisan efek karakter peeker, obor, api & abu melampaui batas atas kotak input */}
      <canvas
        ref={fxCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute z-40"
      />

      {/* Tombol kecil di sudut kanan atas untuk bekukan/cairkan manual */}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          engineRef.current?.toggle();
        }}
        aria-label={isFrozenUi ? 'Cairkan es kotak input' : 'Bekukan kotak input'}
        title={isFrozenUi ? 'Cairkan es' : 'Jalankan animasi es'}
        className={cn(
          'absolute -top-2.5 -right-2 z-50 flex h-6 w-6 items-center justify-center rounded-full border shadow-sm transition-transform cursor-pointer active:scale-90',
          isBlueRilis
            ? 'border-blue-400/40 bg-slate-900/95 text-slate-200 hover:bg-slate-800'
            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
        )}
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          {isFrozenUi ? (
            <path d="M7 7l10 10M17 7L7 17" />
          ) : (
            <path d="M12 4v16M5.5 8l13 8M18.5 8l-13 8" />
          )}
        </svg>
      </button>
    </>
  );
});
