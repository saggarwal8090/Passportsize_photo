import fs from "node:fs";
let imaging = fs.readFileSync("src/imaging.ts", "utf8");
imaging = "import {processPixels} from './processing';\n" + imaging;
const start = imaging.indexOf("    const data = ctx.getImageData");
const end = imaging.indexOf("    ctx.putImageData(data, 0, 0);", start);
if (start < 0 || end < 0) throw Error("Cannot find adjustment block");
imaging =
  imaging.slice(0, start) +
  "    const data = await processPixels(ctx.getImageData(0,0,pic.width,pic.height),s);\n" +
  imaging.slice(end);
fs.writeFileSync("src/imaging.ts", imaging);
let mask = fs.readFileSync("src/MaskEditor.tsx", "utf8");
mask = mask.replace(
  '[error, ErrorText] = useState("");',
  '[error, ErrorText] = useState(""), [ready, Ready] = useState(false);',
);
mask = mask.replace(
  'source.current.getContext("2d")!.drawImage(original, 0, 0);',
  'source.current.getContext("2d")!.drawImage(original, 0, 0);\n        Ready(true);',
);
mask = mask.replace(
  'className="primary"',
  'className="primary" disabled={!ready}',
);
fs.writeFileSync("src/MaskEditor.tsx", mask);
let app = fs.readFileSync("src/main.tsx", "utf8");
app = app
  .replace(
    "if (s.lock && patch.w !== undefined)",
    "if (s.lock && patch.lock !== false && patch.w !== undefined)",
  )
  .replace(
    "if (s.lock && patch.h !== undefined)",
    "if (s.lock && patch.lock !== false && patch.h !== undefined)",
  );
app = app.replace(
  '    if (popup && popup.location.href === "about:blank") popup.close();',
  '    if (popup) { try { if(popup.location.href === "about:blank") popup.close(); } catch { /* PDF viewer may have navigated to its own origin. */ } }',
);
fs.writeFileSync("src/main.tsx", app);
let tests = fs.readFileSync("playwright.config.ts", "utf8");
tests = tests.replace(
  "launchOptions:{channel:'msedge'}",
  "launchOptions:process.platform==='win32'?{channel:'msedge'}:{}",
);
fs.writeFileSync("playwright.config.ts", tests);
