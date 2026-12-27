/** Saving drawings as files, in the browser. */

export type PictureKind = "svg" | "png";

/** A file name from a project's name: "My night light!" becomes "my-night-light". */
export const fileName = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "my-circuit";

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Save an SVG document as it is, or drawn as pixels at twice its size and at most 4000 px a side. */
export async function savePicture(svg: string, name: string, kind: PictureKind): Promise<void> {
  const blob = new Blob([svg], { type: "image/svg+xml" });
  if (kind === "svg") return save(blob, `${name}.svg`);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(2, 4000 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!png) throw new Error("The browser could not make the picture");
    save(png, `${name}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A drawing on the page as a file that stands on its own: shared gradients and page colours are copied in. */
export function standalone(el: SVGSVGElement, title: string, background: string): string {
  const copy = el.cloneNode(true) as SVGSVGElement;
  const { x, y, width, height } = el.viewBox.baseVal;
  const ns = "http://www.w3.org/2000/svg";
  copy.removeAttribute("class");
  copy.removeAttribute("style");
  copy.setAttribute("xmlns", ns);
  // The bench is drawn small; twice the size gives crisp lettering.
  copy.setAttribute("width", String(width * 2));
  copy.setAttribute("height", String(height * 2));
  const paper = document.createElementNS(ns, "rect");
  for (const [k, v] of Object.entries({ x, y, width, height, fill: background })) paper.setAttribute(k, String(v));
  const name = document.createElementNS(ns, "title");
  name.textContent = title;
  copy.prepend(name, paper);
  // Follow references, including from one gradient or filter to another.
  const defs = document.createElementNS(ns, "defs");
  const have = new Set([...copy.querySelectorAll("[id]")].map((e) => e.id));
  for (let text = copy.outerHTML; ; ) {
    const missing = [...new Set([...text.matchAll(/url\(["']?#([\w-]+)["']?\)|href="#([\w-]+)"/g)].map((m) => m[1] ?? m[2]))].filter((id) => !have.has(id));
    if (!missing.length) break;
    text = "";
    for (const id of missing) {
      have.add(id);
      const def = document.getElementById(id);
      if (def) {
        defs.append(def.cloneNode(true));
        text += def.outerHTML;
      }
    }
  }
  copy.prepend(defs);
  const css = getComputedStyle(document.documentElement);
  return new XMLSerializer().serializeToString(copy)
    .replace(/var\((--[\w-]+)\)/g, (_, v: string) => (v === "--font-mono" ? "Menlo, Consolas, monospace" : v === "--font-sans" ? "Helvetica, Arial, sans-serif" : css.getPropertyValue(v).trim() || "currentColor"));
}
