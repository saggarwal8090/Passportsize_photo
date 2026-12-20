import { jsPDF } from "jspdf";
import { encode, download, canvas } from "./engine";
import { outputSize, renderPhoto, sheetLayout } from "./imaging";
import type { Photo, Settings } from "./types";
export const filename = (s: string) =>
  s
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .trim()
    .slice(0, 100) || "passport-photo";
export function createPDF(w: number, h: number) {
  return new jsPDF({
    unit: "mm",
    format: [w, h],
    orientation: w > h ? "landscape" : "portrait",
    compress: true,
    precision: 8,
  });
}
export async function photoBlob(p: Photo) {
  const s = p.settings,
    c = await renderPhoto(p);
  try {
    if (s.format === "pdf") {
      const d = outputSize(s),
        pdf = createPDF(d.mw, d.mh);
      pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, d.mw, d.mh);
      return pdf.output("blob");
    }
    return await encode(c, s.format, s.quality, s.dpi, s.target);
  } finally {
    c.width = 1;
  }
}
export async function exportPhotos(photos: Photo[], all: boolean) {
  if (!photos.length) throw Error("Upload a photograph first.");
  if (all) {
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    for (const [i, p] of photos.entries())
      zip.file(
        `${i + 1}-${filename(p.settings.filename)}.${p.settings.format}`,
        await photoBlob(p),
      );
    const blob = await zip.generateAsync({ type: "blob" });
    download(blob, "passport-photos.zip");
    return blob.size;
  }
  const p = photos[0],
    blob = await photoBlob(p);
  download(blob, `${filename(p.settings.filename)}.${p.settings.format}`);
  return blob.size;
}
export async function sheetPDF(photos: Photo[], s: Settings) {
  if (!photos.length) throw Error("Upload a photograph first.");
  const sizes = photos.map((p) => outputSize(p.settings)),
    fit = sheetLayout(s, sizes);
  if (!fit.capacity)
    throw Error("The photo does not fit within the paper margins.");
  const pdf = createPDF(s.pw, s.ph);
  const images: string[] = [];
  for (const p of photos) {
    const c = await renderPhoto(p);
    images.push(c.toDataURL("image/png"));
    c.width = 1;
  }
  for (let i = 0; i < s.count; i++) {
    const n = i % photos.length,
      j = i % fit.capacity;
    if (i && j === 0)
      pdf.addPage([s.pw, s.ph], s.pw > s.ph ? "landscape" : "portrait");
    const pos = fit.positions[j],
      d = sizes[n],
      x = pos.x + (fit.w - d.mw) / 2,
      y = pos.y + (fit.h - d.mh) / 2;
    pdf.addImage(images[n], "PNG", x, y, d.mw, d.mh, `photo-${n}`);
    if (s.cutlines) {
      pdf.setDrawColor(s.cutColor);
      pdf.setLineWidth(s.cutWidth);
      pdf.rect(x, y, d.mw, d.mh);
    }
  }
  return pdf;
}
export async function sheetRaster(photos: Photo[], s: Settings) {
  const sizes = photos.map((p) => outputSize(p.settings)),
    fit = sheetLayout(s, sizes);
  if (!photos.length || !fit.capacity)
    throw Error("Upload photos and choose paper that fits.");
  const w = Math.round((s.pw / 25.4) * s.dpi),
    h = Math.round((s.ph / 25.4) * s.dpi);
  if (w * h > 40000000 || w > 16384 || h > 16384)
    throw Error(
      "Sheet exceeds the 40 megapixel export limit. Use PDF or lower DPI.",
    );
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (let page = 0; page < Math.ceil(s.count / fit.capacity); page++) {
    const c = canvas(w, h),
      x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, w, h);
    const scale = s.dpi / 25.4;
    for (
      let j = 0;
      j < fit.capacity && page * fit.capacity + j < s.count;
      j++
    ) {
      const n = (page * fit.capacity + j) % photos.length,
        p = photos[n],
        d = sizes[n],
        pos = fit.positions[j],
        img = await renderPhoto(p),
        px = pos.x + (fit.w - d.mw) / 2,
        py = pos.y + (fit.h - d.mh) / 2;
      x.drawImage(img, px * scale, py * scale, d.mw * scale, d.mh * scale);
      img.width = 1;
      if (s.cutlines) {
        x.strokeStyle = s.cutColor;
        x.lineWidth = s.cutWidth * scale;
        x.strokeRect(px * scale, py * scale, d.mw * scale, d.mh * scale);
      }
    }
    zip.file(`sheet-${page + 1}.png`, await encode(c, "png", 1, s.dpi, 0));
    c.width = 1;
  }
  download(
    await zip.generateAsync({ type: "blob" }),
    `${filename(s.filename)}-sheets.zip`,
  );
}
