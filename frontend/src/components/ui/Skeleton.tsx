"use client";

import { motion } from "framer-motion";

interface SkeletonProps {
  className?: string;
  width?: string | number;
  height?: string | number;
  radius?: string;
}

export default function Skeleton({ className, width = "100%", height = 16, radius = "8px" }: SkeletonProps) {
  return (
    <motion.div
      initial={{ opacity: 0.4 }}
      animate={{ opacity: [0.4, 0.8, 0.4] }}
      transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
      className={`animate-pulse rounded-${radius} bg-[rgba(148,163,184,0.10)] border border-[rgba(148,163,184,0.12)] ${className || ""}`}
      style={{ width, height }}
    />
  );
}

interface SkeletonLineProps {
  className?: string;
  width?: string | number;
  height?: string | number;
  last?: boolean;
}

export function SkeletonLine({ className, width = "100%", height = 12, last = false }: SkeletonLineProps) {
  return (
    <motion.div
      initial={{ opacity: 0.4 }}
      animate={{ opacity: [0.4, 0.8, 0.4] }}
      transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut", delay: last ? 0.2 : 0 }}
      className={`rounded-md bg-[rgba(148,163,184,0.10)] border border-[rgba(148,163,184,0.12)] ${className || ""}`}
      style={{ width, height }}
    />
  );
}
