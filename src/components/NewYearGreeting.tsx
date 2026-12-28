import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

const DURATION_MS = 5000;
const STORAGE_KEY = 'bf_ny2027_seen';

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  size: number;
  color: string;
};

type Rocket = {
  x: number;
  y: number;
  vy: number;
  targetY: number;
  color: string;
};

const PALETTE = ['#F5D08A', '#E6B655', '#FFFFFF', '#7FB3F0', '#FDE6B8', '#9CC8F7'];

function hasSeenGreeting(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markGreetingSeen() {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Ignore storage access errors in restricted iframes.
  }
}

/**
 * 5-second animated New Year 2027 greeting shown once per browser session.
 * Uses a lightweight Canvas 2D fireworks animation with reduced-motion fallback.
 */
export function NewYearGreeting() {
  const [visible, setVisible] = useState(() => !hasSeenGreeting());
  const [fading, setFading] = useState(false);
  const [progress, setProgress] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hideTimerRef = useRef<number | undefined>(undefined);
  const dismissingRef = useRef(false);

  const dismiss = () => {
    if (dismissingRef.current) return;
    dismissingRef.current = true;
    markGreetingSeen();
    setFading(true);
    hideTimerRef.current = window.setTimeout(() => setVisible(false), 320);
  };

  useEffect(() => {
    if (!visible) return;
    markGreetingSeen();

    const start = performance.now();
    let timerId: number | undefined;
    let fadeId: number | undefined;

    const tickProgress = () => {
      const elapsed = performance.now() - start;
      const pct = Math.min(100, (elapsed / DURATION_MS) * 100);
      setProgress(pct);
      if (elapsed < DURATION_MS) {
        timerId = window.requestAnimationFrame(tickProgress);
      }
    };
    timerId = window.requestAnimationFrame(tickProgress);

    fadeId = window.setTimeout(() => {
      if (dismissingRef.current) return;
      dismissingRef.current = true;
      setFading(true);
      hideTimerRef.current = window.setTimeout(() => setVisible(false), 340);
    }, DURATION_MS);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (timerId !== undefined) window.cancelAnimationFrame(timerId);
      if (fadeId !== undefined) window.clearTimeout(fadeId);
      if (hideTimerRef.current !== undefined) window.clearTimeout(hideTimerRef.current);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0C121E';
      ctx.fillRect(0, 0, w, h);
    };
    resize();
    window.addEventListener('resize', resize);

    // Subtle static golden stars for reduced-motion preference.
    if (reducedMotion) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (let i = 0; i < 42; i++) {
        const sx = ((i * 97) % 100) / 100 * w;
        const sy = ((i * 53) % 100) / 100 * h;
        ctx.fillStyle = PALETTE[i % PALETTE.length];
        ctx.globalAlpha = 0.35 + (i % 4) * 0.12;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 3) + 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return () => window.removeEventListener('resize', resize);
    }

    const particles: Particle[] = [];
    const rockets: Rocket[] = [];
    let rafId = 0;
    let lastBurst = 0;

    const spawnBurst = (cx: number, cy: number, color: string) => {
      const count = 38;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.22;
        const speed = 1.4 + Math.random() * 3.6;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.012,
          size: 1.6 + Math.random() * 2.2,
          color: Math.random() > 0.3 ? color : '#FFFFFF',
        });
      }
    };

    const launchRocket = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      rockets.push({
        x: w * (0.14 + Math.random() * 0.72),
        y: h + 10,
        vy: -(7 + Math.random() * 3.2),
        targetY: h * (0.16 + Math.random() * 0.34),
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      });
    };

    // Immediate opening bursts so frame 1 looks alive and celebratory.
    spawnBurst(window.innerWidth * 0.24, window.innerHeight * 0.28, '#F5D08A');
    spawnBurst(window.innerWidth * 0.76, window.innerHeight * 0.24, '#7FB3F0');

    const loop = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.fillStyle = 'rgba(12, 18, 30, 0.22)';
      ctx.fillRect(0, 0, w, h);

      if (now - lastBurst > 580 && rockets.length < 4) {
        launchRocket();
        lastBurst = now;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.y += r.vy;
        r.vy += 0.07;

        ctx.fillStyle = r.color;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= 0) {
          spawnBurst(r.x, r.y, r.color);
          rockets.splice(i, 1);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.045;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }

        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Year 2027 Greeting"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#0C121E] transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" aria-hidden="true" />

      <div className="absolute inset-0 bg-gradient-to-b from-[#0C121E]/35 via-transparent to-[#0C121E]/65 pointer-events-none" />

      <button
        type="button"
        onClick={dismiss}
        className="absolute top-5 right-5 z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-medium text-white backdrop-blur-sm transition-colors cursor-pointer"
        aria-label="Skip New Year greeting"
      >
        <span>Skip</span>
        <X className="w-3.5 h-3.5" />
      </button>

      <div className="relative z-10 max-w-2xl mx-auto px-6 text-center select-none">
        <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.22em] uppercase text-[#F5D08A]">
          <Sparkles className="w-4 h-4" />
          <span>BabaFintek Research</span>
          <Sparkles className="w-4 h-4" />
        </div>

        <h2 className="mt-5 font-display text-4xl sm:text-6xl font-medium tracking-tight text-white leading-[1.1]">
          Happy and Prosperous
          <span className="block mt-2 text-[#F5D08A] tabular-nums">New Year 2027</span>
        </h2>

        <p className="mt-5 text-sm sm:text-base text-white/80 max-w-md mx-auto leading-relaxed">
          Wishing you and your family good health, wealth, prosperity, and disciplined long-term investing.
        </p>

        <div className="mt-8 w-56 mx-auto">
          <div className="h-[2px] w-full bg-white/20 rounded-full overflow-hidden">
            <div
              className="h-full w-full bg-[#F5D08A] origin-left"
              style={{ transform: `scaleX(${progress / 100})` }}
            />
          </div>
          <p className="mt-2 text-[11px] font-mono tabular-nums text-white/60">
            Continuing in {Math.max(1, Math.ceil((DURATION_MS - (progress / 100) * DURATION_MS) / 1000))}s
          </p>
        </div>
      </div>
    </div>
  );
}
