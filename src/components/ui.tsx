import type { Person } from "@/lib/types";
import { colorOf } from "@/lib/client";

export const Logo = () => (
  <a href="/" className="flex items-center gap-2" aria-label="Batwara home">
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
      <rect width="34" height="34" rx="10" fill="#251e23" />
      <path d="M17 7 A10 10 0 1 1 7 17 L17 17 Z" fill="#ff4f6d" />
      <path d="M15 5 A10 10 0 0 0 5 15 L15 15 Z" fill="#f3f0f1" />
    </svg>
    <span className="text-xl font-normal tracking-tight">batwara</span>
  </a>
);

export function Avatar({ p, size = 32, dim = false }: { p: Person; size?: number; dim?: boolean }) {
  return (
    <span
      title={p.name}
      className="inline-grid shrink-0 place-items-center rounded-full font-medium text-white ring-2 ring-[#1a1418] transition"
      style={{ width: size, height: size, fontSize: size * 0.42, background: dim ? "#3a3137" : colorOf(p.color) }}
    >
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
