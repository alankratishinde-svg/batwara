"use client";
// Browser helpers: image prep, API calls, recent tabs list.

// person identities: distinct on the plum ground, each readable with white initials
export const PALETTE = ["#e0603e", "#2f8f86", "#7d62c9", "#b3871c", "#c94677", "#3f78c2", "#5f8f34", "#a654b0", "#c9503f", "#2f8f5c"];
export const colorOf = (i: number) => PALETTE[i % PALETTE.length];

export const CAT_META: Record<string, { icon: string; label: string }> = {
  food: { icon: "", label: "Food & drinks" },
  grocery: { icon: "", label: "Groceries" },
  shopping: { icon: "", label: "Shopping" },
  travel: { icon: "", label: "Travel" },
  entertainment: { icon: "", label: "Entertainment" },
  accommodation: { icon: "", label: "Stay" },
  other: { icon: "", label: "Other" },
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

/** Any bill file → JPEG data URL. Photos are downscaled; PDFs render their first page. */
export async function fileToJpeg(f: File): Promise<string> {
  const name = f.name.toLowerCase();
  if (f.type === "application/pdf" || name.endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    // shortcut: worker copied into /public from node_modules, re-copy after upgrading pdfjs-dist
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const pdf = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 1600 / Math.max(base.width, base.height)) });
    const c = document.createElement("canvas");
    c.width = Math.round(viewport.width);
    c.height = Math.round(viewport.height);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: g, viewport }).promise;
    return c.toDataURL("image/jpeg", 0.88);
  }
  if (/heic|heif/.test(f.type) || /\.(heic|heif)$/.test(name)) {
    try { return await toJpeg(f); } catch { throw new Error("This browser can't open HEIC photos. Open it in Photos/Preview and export as JPEG, or use Safari."); }
  }
  if (f.type && !f.type.startsWith("image/")) throw new Error("That file isn't a photo or PDF of a bill.");
  try { return await toJpeg(f); } catch { throw new Error("Couldn't open that image. Try a JPEG, PNG or PDF."); }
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
export const remember = (id: string) => localStorage.setItem(KEY, JSON.stringify([id, ...recentIds().filter((x) => x !== id)].slice(0, 200)));
