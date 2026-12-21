"use client";

import { useEffect, useRef } from "react";

export default function AmbientBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);

  const prefersReduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (prefersReduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let particles: Array<{ x: number; y: number; vx: number; vy: number; size: number; alpha: number }> =
      [];

    const resize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      particles = Array.from({ length: 60 }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        size: Math.random() * 2 + 0.5,
        alpha: Math.random() * 0.1 + 0.05,
      }));
    };

    window.addEventListener("resize", resize);
    resize();

    const hiddenListener = () => {
      if (document.hidden) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      } else {
        loop();
      }
    };
    document.addEventListener("visibilitychange", hiddenListener);

    const loop = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > width) p.vx *= -1;
        if (p.y < 0 || p.y > height) p.vy *= -1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(148, 163, 184, ${p.alpha})`;
        ctx.fill();
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", hiddenListener);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [prefersReduced]);

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none"
      aria-hidden="true"
      style={{ overflow: "hidden" }}
    >
      <div className="fixed inset-0 opacity-30" style={{ maskImage: "radial-gradient(circle at 50% 50%, #000 40%, transparent 100%)" }}>
        <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(transparent, #050811)" }} />
        <svg className="absolute inset-0 w-full h-full opacity-10" width="100%" height="100%">
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148, 163, 184, 0.08)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>
      </div>

      <div className="aurora-orb w-[600px] h-[600px] bg-cyan/20 rounded-full top-[-10%] left-[-10%] animate-aurora-move" style={{ animationDuration: "20s" }} />
      <div className="aurora-orb w-[500px] h-[500px] bg-indigo-500/20 rounded-full bottom-[-10%] right-[-10%] animate-aurora-move" style={{ animationDuration: "26s", animationDelay: "-6s" }} />
      <div className="aurora-orb w-[450px] h-[450px] bg-emerald-500/20 rounded-full top-[40%] left-[40%] animate-aurora-move" style={{ animationDuration: "30s", animationDelay: "-12s" }} />

      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full" />
    </div>
  );
}
