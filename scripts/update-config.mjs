import fs from "node:fs";
const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
p.private = true;
p.engines = { node: "22.x" };
p.scripts = {
  ...p.scripts,
  predev: "node scripts/copy-runtime.mjs",
  prebuild: "node scripts/copy-runtime.mjs",
  test: "vitest run src",
  "test:e2e": "playwright test",
  check: "npm test && npm run build && npm run test:e2e",
  format: "prettier --write src scripts tests *.json *.ts",
};
fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
let engine = fs.readFileSync("src/engine.ts", "utf8");
engine = engine.replace(
  "  let blob: Blob | null = null;",
  `  if (!['jpeg','png','webp'].includes(format)) throw Error('Unsupported export format.');
  if (!Number.isFinite(target) || target < 0 || quality < .05 || quality > 1) throw Error('Invalid compression settings.');
  let input = c;
  if (format === 'jpeg') { input=canvas(c.width,c.height);const x=input.getContext('2d')!;x.fillStyle='#ffffff';x.fillRect(0,0,c.width,c.height);x.drawImage(c,0,0); }
  let blob: Blob | null = null;`,
);
engine = engine.replace(
  'c.toBlob(r, "image/" + format, q)',
  'input.toBlob(r, "image/" + format, q)',
);
engine = engine.replace(
  '    if (!blob) throw Error("Image encoding failed");',
  '    if (!blob) throw Error("Image encoding failed");\n    if(blob.type !== "image/" + format) throw Error("This browser does not support the selected format.");',
);
fs.writeFileSync("src/engine.ts", engine);
