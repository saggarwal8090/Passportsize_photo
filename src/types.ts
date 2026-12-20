import type { Unit } from "./engine";
export const initial = {
  w: 35,
  h: 45,
  unit: "mm" as Unit,
  dpi: 300,
  bg: "#ffffff",
  border: true,
  thick: 0.3,
  bc: "#000000",
  style: "solid",
  outside: false,
  margin: 0,
  radius: 0,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  exposure: 0,
  warmth: 0,
  highlights: 0,
  shadows: 0,
  sharpness: 0,
  rotation: 0,
  flipX: false,
  flipY: false,
  gray: false,
  paperPreset: "A4",
  pw: 210,
  ph: 297,
  gap: 2,
  gapY: 2,
  pm: 5,
  right: 5,
  bottom: 5,
  left: 5,
  count: 8,
  rows: 0,
  cols: 0,
  center: false,
  cutlines: true,
  cutColor: "#999999",
  cutWidth: 0.1,
  quality: 1,
  target: 0,
  format: "jpeg",
  filename: "passport-photo",
  lock: false,
  smooth: 1,
};
export type Settings = typeof initial;
export type Area = { x: number; y: number; width: number; height: number };
export type Photo = {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  cut?: string;
  crop: { x: number; y: number };
  zoom: number;
  area?: Area;
  settings: Settings;
};
export const freshPhoto = (
  src: string,
  name: string,
  width: number,
  height: number,
  settings: Settings,
): Photo => ({
  id: crypto.randomUUID(),
  src,
  name,
  width,
  height,
  crop: { x: 0, y: 0 },
  zoom: 1,
  settings: { ...settings },
});
export type Project = { settings: Settings; photos: Photo[]; active: string };
