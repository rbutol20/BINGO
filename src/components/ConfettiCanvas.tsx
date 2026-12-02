import React, { useEffect, useRef } from 'react';

interface ConfettiCanvasProps {
  burstKey: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  shape: 'ribbon' | 'star' | 'snow';
  life: number;
  maxLife: number;
}

const FESTIVE_COLORS = ['#B91C1C', '#14532D', '#D97706', '#FDE68A', '#FFFFFF'];

function drawFivePointStar(ctx: CanvasRenderingContext2D, r: number): void {
  const inner = r * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : inner;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export const ConfettiCanvas: React.FC<ConfettiCanvasProps> = ({ burstKey }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstKey <= 0) return;

    // Respect prefers-reduced-motion
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const w = window.innerWidth;
    const h = window.innerHeight;

    const particles: Particle[] = [];
    const shapes: Particle['shape'][] = ['ribbon', 'ribbon', 'star', 'snow'];

    for (let i = 0; i < 160; i++) {
      const fromLeft = i % 3 === 0;
      const fromRight = i % 3 === 1;
      const startX = fromLeft
        ? w * 0.15 + Math.random() * 80
        : fromRight
        ? w * 0.85 - Math.random() * 80
        : w * 0.5 + (Math.random() - 0.5) * w * 0.6;
      const startY = fromLeft || fromRight ? h * 0.72 : -20 - Math.random() * 140;

      particles.push({
        x: startX,
        y: startY,
        vx: (Math.random() - 0.5) * 11 + (fromLeft ? 3.5 : fromRight ? -3.5 : 0),
        vy: fromLeft || fromRight ? -10 - Math.random() * 9 : 2 + Math.random() * 4,
        size: 6 + Math.random() * 7,
        color: FESTIVE_COLORS[i % FESTIVE_COLORS.length],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.22,
        shape: shapes[i % shapes.length],
        life: 0,
        maxLife: 150 + Math.random() * 90,
      });
    }

    let frameId = 0;
    const tick = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      let alive = 0;

      for (const p of particles) {
        p.life++;
        if (p.life > p.maxLife) continue;
        alive++;

        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.18; // gentle gravity
        p.vx *= 0.99;
        p.rotation += p.vr;

        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'ribbon') {
          ctx.fillRect(-p.size * 0.7, -p.size * 0.35, p.size * 1.4, p.size * 0.7);
        } else if (p.shape === 'star') {
          drawFivePointStar(ctx, p.size * 0.75);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (alive > 0) {
        frameId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    };

    frameId = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    };
  }, [burstKey]);

  if (burstKey <= 0) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 pointer-events-none w-full h-full"
    />
  );
};
