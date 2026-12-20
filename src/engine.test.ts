import { describe, it, expect } from "vitest";
import { dimensions, layout, density, mm } from "./engine";
describe("physical dimensions", () => {
  it("35 × 45 at 300 DPI", () =>
    expect(dimensions(35, 45, "mm", 300)).toMatchObject({
      width: 413,
      height: 531,
    }));
  it("2 inches at 600", () =>
    expect(dimensions(2, 2, "in", 600)).toMatchObject({
      width: 1200,
      height: 1200,
    }));
  it("preserves pixels", () =>
    expect(dimensions(501, 700, "px", 600).width).toBe(501));
  it("rejects invalid and oversized", () => {
    expect(() => dimensions(0, 45, "mm", 300)).toThrow();
    expect(() => dimensions(10000, 10000, "mm", 1200)).toThrow();
  });
  it("border conversion", () => expect(mm(300, "px", 300)).toBeCloseTo(25.4));
});
describe("layout", () => {
  it("fits six", () =>
    expect(layout(101.6, 152.4, 35, 45, 2, 5).capacity).toBe(6));
  it("oversized photo", () =>
    expect(layout(100, 100, 200, 200, 2, 5).capacity).toBe(0));
});
describe("metadata", () => {
  it("writes JPEG JFIF density", () => {
    const b = density(new Uint8Array([255, 216, 255, 217]), 300, false);
    expect(b[13]).toBe(1);
    expect((b[14] << 8) | b[15]).toBe(300);
  });
  it("writes PNG physical resolution", () => {
    const b = density(new Uint8Array(33), 600, true);
    expect(new DataView(b.buffer).getUint32(41)).toBe(Math.round(600 / 0.0254));
    expect(b[49]).toBe(1);
  });
});
