import { motion, useReducedMotion } from "motion/react";
import { motionTokens, springs } from "./motion-tokens";

export function Isometric({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const smooth = motionTokens.easing.smooth;
  return (
    <svg viewBox="0 0 320 220" className={className} role="img" aria-label="Supply chain network in motion" fill="none">
      <defs>
        <linearGradient id="iso-floor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#182231" /><stop offset="1" stopColor="#0b1220" /></linearGradient>
        <linearGradient id="iso-link" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3b82f6" stopOpacity="0.15" /><stop offset="1" stopColor="#3b82f6" /></linearGradient>
      </defs>

      <ellipse cx="160" cy="196" rx="150" ry="22" fill="#080b11" stroke="#1c2735" />
      <polygon points="160,150 262,184 160,218 58,184" fill="url(#iso-floor)" stroke="#223043" />

      {[["M58 184 C 100 150, 130 150, 160 150", 0], ["M160 150 C 200 150, 240 168, 262 184", 0.15]].map(([d, delay], i) => (
        <motion.path key={i} d={d as string} stroke="url(#iso-link)" strokeWidth="1.5"
          initial={{ pathLength: reduce ? 1 : 0, opacity: reduce ? 1 : 0 }} animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: motionTokens.duration.slow, delay: reduce ? 0 : (delay as number), ease: smooth }} />
      ))}

      {[
        { x: 58, y: 184, h: 30, c: "#3b82f6" },
        { x: 160, y: 150, h: 42, c: "#8b5cf6" },
        { x: 262, y: 184, h: 28, c: "#f59e0b" },
      ].map((b, i) => (
        <motion.g key={i} initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springs.gentle, delay: reduce ? 0 : 0.2 + i * 0.08 }}>
          <polygon points={`${b.x},${b.y - b.h} ${b.x + 16},${b.y - b.h + 8} ${b.x},${b.y - b.h + 16} ${b.x - 16},${b.y - b.h + 8}`} fill={b.c} />
          <polygon points={`${b.x - 16},${b.y - b.h + 8} ${b.x},${b.y - b.h + 16} ${b.x},${b.y} ${b.x - 16},${b.y - 8}`} fill={b.c} fillOpacity="0.72" />
          <polygon points={`${b.x + 16},${b.y - b.h + 8} ${b.x},${b.y - b.h + 16} ${b.x},${b.y} ${b.x + 16},${b.y - 8}`} fill={b.c} fillOpacity="0.5" />
          {!reduce && <motion.circle cx={b.x} cy={b.y - b.h + 8} r="2.5" fill="#fff" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: motionTokens.duration.crawl, repeat: Infinity, delay: i * 0.3 }} />}
        </motion.g>
      ))}

      <motion.g animate={reduce ? { x: 0 } : { x: [0, 100, 0] }} transition={{ duration: motionTokens.duration.crawl * 5, repeat: reduce ? 0 : Infinity, ease: smooth }}>
        <rect x="46" y="178" width="13" height="7" rx="1" fill="#22c55e" />
        <rect x="59" y="179" width="5" height="5" fill="#86efac" />
      </motion.g>
    </svg>
  );
}
