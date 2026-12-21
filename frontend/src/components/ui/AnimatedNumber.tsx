"use client";

import { useEffect, useRef } from "react";
import { useMotionValue, useSpring, useTransform } from "framer-motion";
import { currency, percent } from "@/lib/format";

interface AnimatedNumberProps {
  value: number;
  format?: "currency" | "percent" | "signedCurrency" | "number";
  prefix?: string;
  suffix?: string;
  digits?: number;
}

export default function AnimatedNumber({
  value,
  format = "currency",
  prefix,
  suffix,
  digits,
}: AnimatedNumberProps) {
  const motionValue = useMotionValue(value);
  const spring = useSpring(motionValue, { damping: 22, stiffness: 300 });

  const formatted = useRef<string>("");
  const previous = useRef(value);

  useEffect(() => {
    const unsubscribe = spring.on("change", (latest) => {
      const target = formatValue(latest);
      if (target !== formatted.current) {
        formatted.current = target;
      }
    });
    return () => unsubscribe();
  }, [spring, format, digits]);

  const display = formatValue(value);

  function formatValue(v: number): string {
    let base = "";
    if (format === "currency") base = currency(v);
    else if (format === "percent") base = percent(v);
    else if (format === "signedCurrency") base = v >= 0 ? `+${currency(v)}` : `-${currency(Math.abs(v))}`;
    else if (format === "number") base = v.toFixed(digits ?? 2);
    return `${prefix ?? ""}${base}${suffix ?? ""}`;
  }

  return <span className="tabular-nums font-mono">{display}</span>;
}
