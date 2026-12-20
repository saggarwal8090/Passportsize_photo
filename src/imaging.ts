import { processPixels } from "./processing";
import { canvas, load, dimensions, mm } from "./engine";
import type { Photo, Settings, Area } from "./types";
export function outputSize(s: Settings) {
  const d = dimensions(s.w, s.h, s.unit, s.dpi);
  for (const k of [
    "thick",
    "margin",
    "radius",
    "gap",
    "gapY",
    "pm",
    "left",
    "right",
    "bottom",
    "cutWidth",
    "target",
  ] as const)
    if (!Number.isFinite(s[k]) || s[k] < 0)
      throw Error(`${k} must be a non-negative number.`);
  if (
    !Number.isInteger(s.dpi) ||
    !Number.isInteger(s.count) ||
    s.count < 1 ||
    s.count > 500
  )
    throw Error("Use a whole DPI and 1–500 copies.");
  const border = s.border ? s.thick : 0;
  const mw = d.mw + (s.outside ? 2 * border : 0),
    mh = d.mh + (s.outside ? 2 * border : 0);
  if (s.margin * 2 + (!s.outside ? border * 2 : 0) >= Math.min(d.mw, d.mh))
    throw Error("Border and margin leave no room for the photograph.");
  if (s.radius > Math.min(mw, mh) / 2)
    throw Error("Corner radius cannot exceed half the photo size.");
  return { ...dimensions(mw, mh, "mm", s.dpi), mw, mh };
}
export function sheetLayout(s: Settings, sizes: { mw: number; mh: number }[]) {
  if (![s.pw, s.ph].every((v) => Number.isFinite(v) && v > 0 && v <= 1000))
    throw Error("Paper dimensions must be between 0 and 1000 mm.");
  if (!sizes.length) sizes = [outputSize(s)];
  const w = Math.max(...sizes.map((x) => x.mw)),
    h = Math.max(...sizes.map((x) => x.mh));
  const aw = s.pw - s.left - s.right,
    ah = s.ph - s.pm - s.bottom;
  const maxCols = Math.max(0, Math.floor((aw + s.gap) / (w + s.gap))),
    maxRows = Math.max(0, Math.floor((ah + s.gapY) / (h + s.gapY)));
  if (![s.rows, s.cols].every((n) => Number.isInteger(n) && n >= 0))
    throw Error("Rows and columns must be whole numbers (0 = automatic).");
  const cols = s.cols || maxCols,
    rows = s.rows || maxRows;
  if (cols > maxCols || rows > maxRows)
    throw Error("Requested rows or columns exceed the printable area.");
  const capacity = cols * rows;
  const x =
      s.left +
      (s.center ? (aw - (cols * w + Math.max(0, cols - 1) * s.gap)) / 2 : 0),
    y =
      s.pm +
      (s.center ? (ah - (rows * h + Math.max(0, rows - 1) * s.gapY)) / 2 : 0);
  return {
    cols,
    rows,
    capacity,
    w,
    h,
    x,
    y,
    positions: Array.from({ length: Math.min(capacity, s.count) }, (_, i) => ({
      x: x + (i % cols) * (w + s.gap),
      y: y + Math.floor(i / cols) * (h + s.gapY),
    })),
  };
}
export function centeredArea(
  width: number,
  height: number,
  aspect: number,
): Area {
  const w = Math.min(width, height * aspect),
    h = w / aspect;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}
export function faceArea(
  width: number,
  height: number,
  box: Area,
  aspect: number,
): Area {
  const h = Math.min(height, box.height * 2.6, width / aspect),
    w = h * aspect;
  return {
    x: Math.max(0, Math.min(width - w, box.x + box.width / 2 - w / 2)),
    y: Math.max(0, Math.min(height - h, box.y + box.height * 0.45 - h * 0.42)),
    width: w,
    height: h,
  };
}
export async function oriented(p: Photo) {
  const s = p.settings,
    img = await load(s.bg === "original" ? p.src : p.cut || p.src),
    r = (s.rotation * Math.PI) / 180;
  const w = Math.round(
      Math.abs(img.width * Math.cos(r)) + Math.abs(img.height * Math.sin(r)),
    ),
    h = Math.round(
      Math.abs(img.height * Math.cos(r)) + Math.abs(img.width * Math.sin(r)),
    );
  dimensions(w, h, "px", s.dpi);
  const c = canvas(w, h),
    x = c.getContext("2d")!;
  x.translate(w / 2, h / 2);
  x.rotate(r);
  x.scale(s.flipX ? -1 : 1, s.flipY ? -1 : 1);
  x.drawImage(img, -img.width / 2, -img.height / 2);
  return c;
}
export async function renderPhoto(p: Photo, preview = false) {
  const s = p.settings,
    d = outputSize(s),
    base = await oriented(p),
    area =
      p.area ||
      centeredArea(
        base.width,
        base.height,
        mm(s.w, s.unit, s.dpi) / mm(s.h, s.unit, s.dpi),
      );
  const scale = preview ? Math.min(1, 700 / Math.max(d.width, d.height)) : 1;
  const c = canvas(
      Math.max(1, Math.round(d.width * scale)),
      Math.max(1, Math.round(d.height * scale)),
    ),
    x = c.getContext("2d", { willReadFrequently: true })!;
  const px = c.width / d.mw,
    b = s.border ? s.thick * px : 0,
    inset = s.margin * px + (s.outside ? b : 0);
  x.save();
  x.beginPath();
  x.roundRect(0, 0, c.width, c.height, s.radius * px);
  x.clip();
  if (s.bg !== "transparent") {
    x.fillStyle = s.bg === "original" ? "#ffffff" : s.bg;
    x.fillRect(0, 0, c.width, c.height);
  }
  const pic = canvas(
      Math.max(1, Math.round(c.width - inset * 2)),
      Math.max(1, Math.round(c.height - inset * 2)),
    ),
    ctx = pic.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = `brightness(${s.brightness * Math.pow(2, s.exposure)}%) contrast(${s.contrast}%) saturate(${s.saturation}%) grayscale(${s.gray ? 1 : 0})`;
  // Fit the crop inside the margin without stretching it.
  const ratio = Math.min(pic.width / area.width, pic.height / area.height),
    dw = area.width * ratio,
    dh = area.height * ratio;
  ctx.drawImage(
    base,
    area.x,
    area.y,
    area.width,
    area.height,
    (pic.width - dw) / 2,
    (pic.height - dh) / 2,
    dw,
    dh,
  );
  ctx.filter = "none";
  if (s.warmth || s.highlights || s.shadows || s.sharpness) {
    const data = await processPixels(
      ctx.getImageData(0, 0, pic.width, pic.height),
      s,
    );
    ctx.putImageData(data, 0, 0);
  }
  if (s.margin) {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
  }
  x.drawImage(pic, inset, inset);
  pic.width = 1;
  base.width = 1;
  if (b) {
    x.strokeStyle = s.bc;
    x.lineWidth = s.style === "double" ? b / 3 : b;
    x.setLineDash(s.style === "dashed" ? [b * 4, b * 3] : []);
    const stroke = (offset: number) => {
      x.beginPath();
      x.roundRect(
        offset,
        offset,
        c.width - offset * 2,
        c.height - offset * 2,
        Math.max(0, s.radius * px - offset),
      );
      x.stroke();
    };
    if (s.style === "double") {
      stroke(b / 6);
      stroke((b * 5) / 6);
    } else stroke(b / 2);
  }
  x.restore();
  return c;
}
export async function toURL(c: HTMLCanvasElement) {
  return URL.createObjectURL(
    await new Promise<Blob>((resolve, reject) =>
      c.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Image encoding failed"))),
        "image/png",
      ),
    ),
  );
}
