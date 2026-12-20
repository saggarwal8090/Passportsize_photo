import type { Settings } from "./types";
export function adjustPixels(data: ImageData, s: Settings) {
  const a = data.data,
    copy = s.sharpness ? new Uint8ClampedArray(a) : null;
  for (let i = 0; i < a.length; i += 4) {
    const light = (a[i] + a[i + 1] + a[i + 2]) / 765,
      delta =
        s.highlights * light * light * 0.8 +
        s.shadows * (1 - light) * (1 - light) * 0.8;
    a[i] += delta + s.warmth * 0.6;
    a[i + 1] += delta;
    a[i + 2] += delta - s.warmth * 0.6;
    if (copy) {
      const pos = i / 4,
        col = pos % data.width,
        row = Math.floor(pos / data.width);
      if (col > 0 && col < data.width - 1 && row > 0 && row < data.height - 1)
        for (let ch = 0; ch < 3; ch++)
          a[i + ch] +=
            ((copy[i + ch] * 4 -
              copy[i - 4 + ch] -
              copy[i + 4 + ch] -
              copy[i - data.width * 4 + ch] -
              copy[i + data.width * 4 + ch]) *
              s.sharpness) /
            200;
    }
  }
  return data;
}
