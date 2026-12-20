import { test, expect } from "@playwright/test";
async function upload(page: any, n = 1) {
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 1200;
    const x = c.getContext("2d")!;
    x.fillStyle = "#d1e4ff";
    x.fillRect(0, 0, 900, 1200);
    x.fillStyle = "#e5aa7f";
    x.fillRect(300, 150, 300, 450);
    x.fillStyle = "#244675";
    x.fillRect(200, 650, 500, 550);
    return c.toDataURL().split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles(
    Array.from({ length: n }, (_, i) => ({
      name: `portrait-${i + 1}.png`,
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    })),
  );
  await expect(
    page.getByRole("img", { name: "Rendered export preview" }),
  ).toBeVisible();
}
test("upload, custom DPI, JPEG metadata and per-photo history", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await upload(page, 2);
  await expect(page.getByText("413 × 531")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Preset", exact: true })
    .selectOption("2,2,in");
  await page.getByRole("button", { name: "600", exact: true }).click();
  await expect(page.getByText("1200 × 1200")).toBeVisible();
  await page
    .getByRole("button", { name: "Select portrait-2.png", exact: true })
    .click();
  await expect(page.getByText("413 × 531")).toBeVisible();
  await page
    .getByRole("button", { name: "Select portrait-1.png", exact: true })
    .click();
  await expect(page.getByText("1200 × 1200")).toBeVisible();
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download photo", exact: true })
    .click();
  const download = await pending;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const data = Buffer.concat(chunks);
  expect(data.subarray(6, 11).toString()).toBe("JFIF\0");
  expect(data.readUInt16BE(14)).toBe(600);
  await page.getByLabel("Width", { exact: true }).fill("0");
  await expect(
    page.getByRole("button", { name: "Download photo", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByLabel("Width", { exact: true })).toHaveValue("2");
  await expect(
    page.getByRole("button", { name: "Redo", exact: true }),
  ).toBeEnabled();
  expect(errors).toEqual([]);
});
test("print validation, physical PDF and ZIP export", async ({ page }) => {
  await page.goto("/");
  await upload(page);
  await page.getByRole("button", { name: "04 Print Studio" }).click();
  await expect(page.getByLabel("Page size")).toHaveValue("A4");
  await page.getByLabel("Page size").selectOption("custom");
  await page.getByLabel("Paper height (mm)", { exact: true }).fill("152.4");
  await page.getByLabel("Paper width (mm)", { exact: true }).fill("0");
  await expect(
    page.getByRole("button", { name: "Download print PDF" }),
  ).toBeDisabled();
  await page.getByLabel("Paper width (mm)", { exact: true }).fill("101.6");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download print PDF" }).click();
  const file = await pending;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("latin1");
  expect(text).toMatch(/\/Count 2/);
  expect(text).toMatch(/\/MediaBox \[0 0 288(?:\.0*)? 432(?:\.0*)?\]/);
  await page.getByRole("button", { name: "05 Export Settings" }).click();
  const zip = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all as ZIP" }).click();
  expect((await zip).suggestedFilename()).toMatch(/\.zip$/);
});
test("manual mask, local AI fallback, PNG export and layout", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await upload(page);
  await page.getByRole("button", { name: "02 Background Remover" }).click();
  await page.getByRole("button", { name: "Manual erase / restore" }).click();
  await page.getByRole("button", { name: "Save mask" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Remove background", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Background removed", {
    timeout: 45000,
  });
  await page.getByRole("button", { name: "05 Export Settings" }).click();
  await page
    .getByRole("combobox", { name: "Format", exact: true })
    .selectOption("png");
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download photo", exact: true })
    .click();
  const file = await pending;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const data = Buffer.concat(chunks),
    pos = data.indexOf("pHYs");
  expect(pos).toBeGreaterThan(0);
  expect(data.readUInt32BE(pos + 4)).toBe(Math.round(300 / 0.0254));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
