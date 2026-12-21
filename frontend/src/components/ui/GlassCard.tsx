"use client";

import { useCallback, useRef } from "react";
import { motion } from "framer-motion";

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
}

export default function GlassCard({ children, className }: GlassCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const mxRef = useRef(0);
  const myRef = useRef(0);

  const handleMouseMove = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      mxRef.current = (event.clientX - rect.left) / rect.width;
      myRef.current = (event.clientY - rect.top) / rect.height;
      node.style.setProperty("--mx", String(mxRef.current));
      node.style.setProperty("--my", String(myRef.current));
    },
    [],
  );

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        const node = ref.current;
        if (node) {
          node.style.setProperty("--mx", "0.5");
          node.style.setProperty("--my", "0.5");
        }
      }}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      className={`glass glass-highlight relative overflow-hidden ${className || ""}`}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `radial-gradient(600px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.04), transparent 40%)`,
        }}
      />
      {children}
    </motion.div>
  );
}
