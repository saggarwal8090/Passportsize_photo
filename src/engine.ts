export type Unit = "mm" | "cm" | "in" | "px";
export const mm = (n: number, u: Unit, d: number) =>
  u === "mm" ? n : u === "cm" ? n * 10 : u === "in" ? n * 25.4 : (n * 25.4) / d;
export function dimensions(w: number, h: number, u: Unit, d: number) {
  if (![w, h, d].every((n) => Number.isFinite(n) && n > 0) || d > 65535)
    throw Error("Enter positive dimensions and DPI (maximum 65535).");
  const width = Math.round((mm(w, u, d) / 25.4) * d),
    height = Math.round((mm(h, u, d) / 25.4) * d);
  if (
    width < 1 ||
    height < 1 ||
    width > 16384 ||
    height > 16384 ||
    width * height > 40000000
  )
    throw Error(
      "Output must be at least 1 pixel and below 40 megapixels / 16384 pixels per side.",
    );
  return { width, height, mw: mm(w, u, d), mh: mm(h, u, d) };
}
export function layout(
  pw: number,
  ph: number,
  w: number,
  h: number,
  gap: number,
  margin: number,
) {
  if (
    ![pw, ph, w, h].every((n) => isFinite(n) && n > 0) ||
    gap < 0 ||
    margin < 0
  )
    throw Error("Invalid layout dimensions");
  const cols = Math.max(0, Math.floor((pw - 2 * margin + gap) / (w + gap))),
    rows = Math.max(0, Math.floor((ph - 2 * margin + gap) / (h + gap)));
  return { cols, rows, capacity: cols * rows };
}
function crc(b: Uint8Array) {
  let c = 0xffffffff;
  for (const v of b) {
    c ^= v;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function density(bytes: Uint8Array, dpi: number, png: boolean) {
  if (!png) {
    const app = new Uint8Array([
      255,
      224,
      0,
      16,
      74,
      70,
      73,
      70,
      0,
      1,
      1,
      1,
      dpi >> 8,
      dpi & 255,
      dpi >> 8,
      dpi & 255,
      0,
      0,
    ]);
    let start = 2;
    if (bytes[2] === 255 && bytes[3] === 224)
      start = 4 + ((bytes[4] << 8) | bytes[5]);
    const out = new Uint8Array(2 + app.length + bytes.length - start);
    out.set(bytes.slice(0, 2));
    out.set(app, 2);
    out.set(bytes.slice(start), 20);
    return out;
  }
  const chunk = new Uint8Array(21),
    dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4);
  dv.setUint32(8, Math.round(dpi / 0.0254));
  dv.setUint32(12, Math.round(dpi / 0.0254));
  chunk[16] = 1;
  dv.setUint32(17, crc(chunk.slice(4, 17)));
  const parts = [bytes.slice(0, 33), chunk];
  let pos = 33;
  while (pos < bytes.length) {
    let len =
      new DataView(bytes.buffer, bytes.byteOffset + pos, 4).getUint32(0) + 12;
    if (String.fromCharCode(...bytes.slice(pos + 4, pos + 8)) !== "pHYs")
      parts.push(bytes.slice(pos, pos + len));
    pos += len;
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
export const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(Error("Cannot decode image"));
    i.src = src;
  });
export const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
export async function encode(
  c: HTMLCanvasElement,
  format: string,
  quality: number,
  dpi: number,
  target: number,
) {
  if (!["jpeg", "png", "webp"].includes(format))
    throw Error("Unsupported export format.");
  if (!Number.isFinite(target) || target < 0 || quality < 0.05 || quality > 1)
    throw Error("Invalid compression settings.");
  let input = c;
  if (format === "jpeg") {
    input = canvas(c.width, c.height);
    const x = input.getContext("2d")!;
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(c, 0, 0);
  }
  let blob: Blob | null = null;
  let q = quality;
  do {
    blob = await new Promise<Blob | null>((r) =>
      input.toBlob(r, "image/" + format, q),
    );
    if (!blob) throw Error("Image encoding failed");
    if (blob.type !== "image/" + format)
      throw Error("This browser does not support the selected format.");
    if (format === "jpeg" || format === "png")
      blob = new Blob(
        [
          density(
            new Uint8Array(await blob.arrayBuffer()),
            dpi,
            format === "png",
          ).buffer as ArrayBuffer,
        ],
        { type: blob.type },
      );
    if (!target || blob.size <= target * 1024 || format === "png" || q <= 0.05)
      break;
    q = Math.max(0.05, q - 0.05);
  } while (true);
  if (target && blob.size > target * 1024)
    throw Error(
      `Target cannot be reached at these dimensions. Smallest result: ${(blob.size / 1024).toFixed(1)} KB.`,
    );
  return blob;
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
