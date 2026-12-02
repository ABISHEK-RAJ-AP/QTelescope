import { useEffect, useRef } from 'react';
import { fbm3, loopCircle, simplex3 } from './dot-field-noise';

export type DotFieldDropsProps = {
  className?: string;
  /** Seeded field — same seed yields identical motion across renders */
  seed?: string | number;
  /** Spacing between dot centres (px) */
  spacing?: number;
  /** discovery: pulsing scan suitable for Discover step */
  variant?: 'ambient' | 'scan';
};

/**
 * Canvas dot lattice animated with seeded simplex noise (Remotion craft pattern, no Remotion dep).
 */
export function DotFieldDrops({
  className = '',
  seed = 'qtelescope-discover',
  spacing = 22,
  variant = 'ambient',
}: DotFieldDropsProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const noise = simplex3(seed);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let frame = 0;
    let rgb = '14,165,233';

    const readColor = () => {
      const m = getComputedStyle(canvas).color.match(/\d+(\.\d+)?/g);
      if (m && m.length >= 3) rgb = `${m[0]},${m[1]},${m[2]}`;
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / spacing) + 1;
      const rows = Math.ceil(h / spacing) + 1;
      const [cx, cy] = loopCircle(t, 180, 0.35);
      const scanY = variant === 'scan' ? ((t % 180) / 180) * (h + spacing) - spacing * 0.5 : -9999;
      const scanBand = spacing * 3.2;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const x = col * spacing;
          const y = row * spacing;
          const n = fbm3(noise, x * 0.012, y * 0.012, t * 0.02 + cx, 3);
          let alpha = 0.12 + (n + 1) * 0.14;
          if (variant === 'scan') {
            const dist = Math.abs(y - scanY);
            const boost = dist < scanBand ? (1 - dist / scanBand) * 0.55 : 0;
            alpha = Math.min(0.85, alpha + boost);
          }
          const r = variant === 'scan' ? 1.1 + alpha * 1.4 : 0.9 + alpha;
          ctx.fillStyle = `rgba(${rgb},${alpha})`;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      readColor();
      draw(reduce ? 0 : frame);
    };

    const tick = () => {
      frame++;
      draw(frame);
      raf = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(tick);
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    if (!reduce) raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [seed, spacing, variant]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={`pointer-events-none absolute inset-0 h-full w-full text-cyan-500 dark:text-cyan-400 ${className}`}
    />
  );
}