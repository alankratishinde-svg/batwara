"use client";
// Browser helpers: image prep, API calls, recent tabs list.

// muted, KOH-toned identities; each passes white-text contrast
export const PALETTE = ["#c8553d", "#3f7f7a", "#6a5390", "#a07a1f", "#b2506f", "#4a74a6", "#5f7a3a", "#8a4d7f", "#b0643a", "#3d7a58"];
export const colorOf = (i: number) => PALETTE[i % PALETTE.length];

export const CAT_META: Record<string, { icon: string; label: string }> = {
  food: { icon: "🍽️", label: "Food & drinks" },
  grocery: { icon: "🛒", label: "Groceries" },
  shopping: { icon: "🛍️", label: "Shopping" },
  travel: { icon: "🚕", label: "Travel" },
  entertainment: { icon: "🎬", label: "Entertainment" },
  accommodation: { icon: "🏨", label: "Stay" },
  other: { icon: "🧾", label: "Other" },
};

/** Downscale to ≤1600px JPEG: smaller upload, and models read it just as well. */
export async function toJpeg(src: Blob | string): Promise<string> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const c = document.createElement("canvas");
    c.width = Math.round((img.naturalWidth || 800) * s);
    c.height = Math.round((img.naturalHeight || 1200) * s);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } finally {
    if (typeof src !== "string") URL.revokeObjectURL(url);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new Error("You're offline or the server can't be reached.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `Request failed (${res.status})`), { status: res.status });
  return body as T;
}

const KEY = "batwara.tabs";
export const recentIds = (): string[] => {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
};
export const remember = (id: string) => localStorage.setItem(KEY, JSON.stringify([id, ...recentIds().filter((x) => x !== id)].slice(0, 30)));
