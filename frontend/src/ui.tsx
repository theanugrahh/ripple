import type { ReactNode } from "react";
import { motion } from "motion/react";
import { item } from "./motion-tokens";

export function Kpi({ label, value }: { label: string; value: string }) {
  return <motion.div variants={item} className="kpi"><div className="label">{label}</div><div className="value">{value}</div></motion.div>;
}

export function Card({ title, children, level = "h2" }: { title: string; children: ReactNode; level?: "h1" | "h2" }) {
  const Heading = level;
  return <motion.section variants={item} className="card"><Heading>{title}</Heading>{children}</motion.section>;
}

export function ColdStartWarning() {
  return <p className="notice" data-testid="cold-start-warning">Free hosting may sleep. The first request can take about 1 minute to wake the server.</p>;
}
