import { describe, it, expect } from "vitest";
import { initial } from "./types";
import { outputSize, sheetLayout, faceArea } from "./imaging";
import { createPDF, filename } from "./export";
describe("release regression checks", () => {
  it("keeps exact requested PDF size", () => {
    const p = createPDF(50.8, 50.8);
    expect(p.internal.pageSize.getWidth()).toBeCloseTo(50.8, 6);
  });
  it("supports landscape custom PDF", () => {
    const p = createPDF(120, 70);
    expect(p.internal.pageSize.getWidth()).toBeCloseTo(120, 6);
    expect(p.internal.pageSize.getHeight()).toBeCloseTo(70, 6);
  });
  it("outside border expands physical dimensions", () =>
    expect(outputSize({ ...initial, outside: true })).toMatchObject({
      mw: 35.6,
      mh: 45.6,
    }));
  it("disabled border does not expand", () =>
    expect(
      outputSize({ ...initial, outside: true, border: false }),
    ).toMatchObject({ mw: 35, mh: 45 }));
  it("rejects negative border", () =>
    expect(() => outputSize({ ...initial, thick: -1 })).toThrow());
  it("rejects margin that consumes photo", () =>
    expect(() => outputSize({ ...initial, margin: 20 })).toThrow());
  it("rejects fractional DPI", () =>
    expect(() => outputSize({ ...initial, dpi: 300.5 })).toThrow());
  it("rejects invalid paper without unbounded allocation", () =>
    expect(() => sheetLayout({ ...initial, pw: 0 }, [])).toThrow());
  it("rejects manual overflow", () =>
    expect(() => sheetLayout({ ...initial, cols: 20 }, [])).toThrow());
  it("A4 starts at the printable top-left corner", () => {
    const f = sheetLayout(initial, []);
    expect(f.capacity).toBe(30);
    expect(f.positions[0]).toEqual({ x: 5, y: 5 });
    expect(f.positions[1]).toEqual({ x: 42, y: 5 });
    expect(f.x).toBeGreaterThanOrEqual(initial.left);
    expect(f.positions.at(-1)!.y + 45).toBeLessThanOrEqual(
      initial.ph - initial.bottom,
    );
  });
  it("mixed photos reserve maximum cell size", () =>
    expect(
      sheetLayout(initial, [
        { mw: 35, mh: 45 },
        { mw: 50, mh: 50 },
      ]).capacity,
    ).toBe(15));
  it("face crop is within source and preserves ratio", () => {
    const a = faceArea(
      900,
      1200,
      { x: 300, y: 100, width: 300, height: 400 },
      35 / 45,
    );
    expect(a.width / a.height).toBeCloseTo(35 / 45);
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y + a.height).toBeLessThanOrEqual(1200);
  });
  it("safe filename", () =>
    expect(filename("../name:file")).toBe("..-name-file"));
});
