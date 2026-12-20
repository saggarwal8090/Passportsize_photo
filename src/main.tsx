import React, { useState, useEffect, useRef, useCallback } from "react";
import { createRoot } from "react-dom/client";
import Cropper from "react-easy-crop";
import {
  Camera,
  Upload,
  Download,
  ScanFace,
  Undo2,
  Redo2,
  ShieldCheck,
  ImagePlus,
  Sun,
  Moon,
  Trash2,
} from "lucide-react";
import { dimensions, mm, canvas, download } from "./engine";
import {
  initial,
  freshPhoto,
  type Settings,
  type Project,
  type Photo,
  type Area,
} from "./types";
import {
  outputSize,
  renderPhoto,
  oriented,
  toURL,
  faceArea,
  sheetLayout,
} from "./imaging";
import { MaskEditor } from "./MaskEditor";
import "./style.css";
const tabs = [
  "Photo Editor",
  "Background Remover",
  "Border Editor",
  "Print Studio",
  "Export Settings",
];
const photoPresets = [
  "35,45,mm",
  "35,35,mm",
  "2,2,in",
  "25,35,mm",
  "30,40,mm",
  "50,50,mm",
];
const papers: [string, number, number][] = [
  ["4 × 6 inches", 101.6, 152.4],
  ["A4", 210, 297],
  ["A3", 297, 420],
  ["A5", 148, 210],
  ["A6", 105, 148],
  ["5 × 7 inches", 127, 177.8],
  ["6 × 8 inches", 152.4, 203.2],
  ["Letter", 215.9, 279.4],
  ["Legal", 215.9, 355.6],
];
const initialProject: Project = { settings: initial, photos: [], active: "" };
class ErrorBoundary extends React.Component<
  React.PropsWithChildren,
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <main>
        <section>
          <h1>The studio encountered an error.</h1>
          <p>Reload to start a fresh session. Photos are never uploaded.</p>
          <button onClick={() => location.reload()}>Reload studio</button>
        </section>
      </main>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [project, ProjectState] = useState(initialProject),
    [history, History] = useState<Project[]>([]),
    [future, Future] = useState<Project[]>([]),
    [tab, Tab] = useState(tabs[0]),
    [busy, Busy] = useState(""),
    [message, Message] = useState(""),
    [dark, Dark] = useState(false),
    [compare, Compare] = useState(false),
    [guides, Guides] = useState(true),
    [preview, Preview] = useState(""),
    [source, Source] = useState(""),
    [mask, Mask] = useState(false),
    [estimated, Estimated] = useState<number | null>(null),
    [cropInitial, CropInitial] = useState<Area | undefined>(),
    [cropKey, CropKey] = useState(0),
    [stream, Stream] = useState<MediaStream | null>(null),
    [ready, Ready] = useState(false),
    [largeAck, LargeAck] = useState(false),
    [sheetImages, SheetImages] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null),
    replace = useRef(false),
    video = useRef<HTMLVideoElement>(null),
    urls = useRef(new Set<string>()),
    working = useRef(false),
    gesture = useRef<Project | null>(null),
    projectRef = useRef(project);
  projectRef.current = project;
  const photo = project.photos.find((p) => p.id === project.active),
    s = photo?.settings || project.settings;
  function remember(url: string) {
    urls.current.add(url);
    return url;
  }
  const commit = useCallback((next: Project) => {
    History((h) => [...h, projectRef.current].slice(-30));
    Future([]);
    ProjectState(next);
  }, []);
  function update(patch: Partial<Settings>) {
    const next = { ...s, ...patch };
    if (s.lock && patch.lock !== false && patch.w !== undefined)
      next.h = (s.h * patch.w) / s.w;
    if (s.lock && patch.lock !== false && patch.h !== undefined)
      next.w = (s.w * patch.h) / s.h;
    const changedGeometry = [
      "w",
      "h",
      "unit",
      "rotation",
      "flipX",
      "flipY",
    ].some((k) => k in patch);
    const sheetKeys = new Set([
      "paperPreset",
      "pw",
      "ph",
      "count",
      "gap",
      "gapY",
      "pm",
      "right",
      "bottom",
      "left",
      "rows",
      "cols",
      "center",
      "cutlines",
      "cutColor",
      "cutWidth",
    ]);
    const sheetPatch = Object.fromEntries(
      Object.entries(patch).filter(([key]) => sheetKeys.has(key)),
    );
    commit({
      ...project,
      settings: next,
      photos: project.photos.map((p) =>
        p.id === photo?.id
          ? {
              ...p,
              settings: next,
              ...(changedGeometry
                ? { area: undefined, crop: { x: 0, y: 0 }, zoom: 1 }
                : {}),
            }
          : Object.keys(sheetPatch).length
            ? { ...p, settings: { ...p.settings, ...sheetPatch } }
            : p,
      ),
    });
    if (changedGeometry) {
      CropInitial(undefined);
      CropKey((k) => k + 1);
    }
    LargeAck(false);
  }
  function patchPhoto(patch: Partial<Photo>) {
    if (photo)
      commit({
        ...project,
        photos: project.photos.map((p) =>
          p.id === photo.id ? { ...p, ...patch } : p,
        ),
      });
  }
  function cropChange(patch: Partial<Photo>) {
    if (!photo) return;
    ProjectState((p) => ({
      ...p,
      photos: p.photos.map((x) => (x.id === photo.id ? { ...x, ...patch } : x)),
    }));
  }
  function undo(direction: number) {
    const list = direction < 0 ? history : future;
    if (!list.length) return;
    const restored = list[list.length - 1];
    if (direction < 0) {
      History((h) => h.slice(0, -1));
      Future((f) => [...f, project]);
    } else {
      Future((f) => f.slice(0, -1));
      History((h) => [...h, project]);
    }
    ProjectState(restored);
    const p = restored.photos.find((p) => p.id === restored.active);
    CropInitial(p?.area);
    CropKey((k) => k + 1);
  }
  function select(p: Photo) {
    ProjectState({ ...project, active: p.id });
    CropInitial(p.area);
    CropKey((k) => k + 1);
    Compare(false);
  }
  async function run(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    Busy("Processing…");
    Message("");
    try {
      await fn();
    } catch (e) {
      Message(e instanceof Error ? e.message : String(e));
    } finally {
      Busy("");
      working.current = false;
    }
  }
  let size: ReturnType<typeof outputSize> | undefined,
    error = "",
    fit: ReturnType<typeof sheetLayout> | undefined,
    sheetError = "";
  try {
    size = outputSize(s);
  } catch (e) {
    error = (e as Error).message;
  }
  try {
    fit = sheetLayout(
      s,
      project.photos.map((p) => outputSize(p.settings)),
    );
  } catch (e) {
    sheetError = (e as Error).message;
  }
  const large = !!size && size.width * size.height > 16000000;
  useEffect(() => {
    const liveURLs = urls.current;
    return () => {
      for (const u of liveURLs) URL.revokeObjectURL(u);
    };
  }, []);
  useEffect(() => {
    const keep = new Set<string>();
    for (const state of [project, ...history, ...future])
      for (const p of state.photos) {
        keep.add(p.src);
        if (p.cut) keep.add(p.cut);
      }
    for (const url of urls.current)
      if (!keep.has(url)) {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
      }
  }, [project, history, future]);
  useEffect(() => {
    let live = true,
      url = "";
    if (!photo) {
      Source("");
      return;
    }
    oriented(photo)
      .then(async (c) => {
        url = await toURL(c);
        c.width = 1;
        if (live) Source(url);
        else URL.revokeObjectURL(url);
      })
      .catch((e) => Message(String(e)));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    photo?.id,
    photo?.cut,
    photo?.settings.rotation,
    photo?.settings.flipX,
    photo?.settings.flipY,
    photo?.settings.bg,
  ]);
  useEffect(() => {
    let live = true,
      url = "";
    Preview("");
    Estimated(null);
    if (!photo || error) return;
    const timer = setTimeout(async () => {
      try {
        const c = await renderPhoto(photo, true);
        url = await toURL(c);
        c.width = 1;
        if (live) Preview(url);
        else URL.revokeObjectURL(url);
      } catch (e) {
        if (live) Message(String(e));
      }
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo, error]);
  useEffect(() => {
    if (tab !== "Print Studio") return;
    let live = true;
    const allocated: string[] = [];
    const timer = setTimeout(async () => {
      const images: Record<string, string> = {};
      try {
        for (const p of project.photos) {
          const c = await renderPhoto(p, true),
            u = await toURL(c);
          c.width = 1;
          allocated.push(u);
          images[p.id] = u;
        }
        if (live) SheetImages(images);
        else allocated.forEach(URL.revokeObjectURL);
      } catch (e) {
        if (live) Message(String(e));
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
      allocated.forEach(URL.revokeObjectURL);
    };
  }, [tab, project.photos]);
  useEffect(() => {
    Ready(false);
    if (stream && video.current) {
      video.current.srcObject = stream;
      video.current.play().catch((e) => Message(e.message));
    }
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "z" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      ) {
        e.preventDefault();
        undo(e.shiftKey ? 1 : -1);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [history, future, project]);
  async function upload(files: FileList | File[]) {
    const batch = Array.from(files);
    if (!batch.length) return;
    await run(async () => {
      if (project.photos.length + batch.length > 20 && !replace.current)
        throw Error("A session can contain up to 20 photographs.");
      const result: Photo[] = [];
      const allocated: string[] = [];
      try {
        let pixels = replace.current
          ? 0
          : project.photos.reduce((n, p) => n + p.width * p.height, 0);
        for (const f of batch) {
          if (!["image/jpeg", "image/png", "image/webp"].includes(f.type))
            throw Error("Choose JPEG, PNG or WebP images.");
          if (f.size > 30e6) throw Error("Maximum file size is 30 MB.");
          const bitmap = await createImageBitmap(f, {
            imageOrientation: "from-image",
          });
          try {
            if (bitmap.width * bitmap.height > 20000000)
              throw Error(
                "Source exceeds 20 megapixels. Resize it before uploading.",
              );
            pixels += bitmap.width * bitmap.height;
            if (pixels > 60000000)
              throw Error(
                "This session exceeds the 60 megapixel memory budget. Delete unused photos first.",
              );
            const c = canvas(bitmap.width, bitmap.height);
            c.getContext("2d")!.drawImage(bitmap, 0, 0);
            const url = await toURL(c);
            allocated.push(url);
            result.push(freshPhoto(url, f.name, c.width, c.height, s));
            c.width = 1;
          } finally {
            bitmap.close();
          }
        }
        allocated.forEach(remember);
        const photos =
          replace.current && photo
            ? project.photos.map((p) => (p.id === photo.id ? result[0] : p))
            : [...project.photos, ...result];
        commit({ ...project, photos, active: result[0].id });
        CropInitial(undefined);
        CropKey((k) => k + 1);
      } catch (e) {
        allocated.forEach(URL.revokeObjectURL);
        throw e;
      } finally {
        replace.current = false;
        if (input.current) input.current.value = "";
      }
    });
  }
  async function removeBackground() {
    await run(async () => {
      if (!photo) throw Error("Upload a photograph first.");
      const { segment } = await import("./ai");
      const cut = remember(await segment(photo.src, Busy));
      patchPhoto({ cut });
      Message(
        "Background removed. Refine edges with the manual brush if needed.",
      );
    });
  }
  async function autoFace() {
    await run(async () => {
      if (!photo || !size) throw Error("Upload a photograph first.");
      const { detect } = await import("./ai");
      const box = await detect(photo.src),
        a = faceArea(
          photo.width,
          photo.height,
          box,
          mm(s.w, s.unit, s.dpi) / mm(s.h, s.unit, s.dpi),
        );
      patchPhoto({
        settings: { ...s, rotation: 0, flipX: false, flipY: false },
        area: a,
        crop: { x: 0, y: 0 },
        zoom: 1,
      });
      CropInitial(a);
      CropKey((k) => k + 1);
    });
  }
  async function exportPhoto(all = false) {
    await run(async () => {
      if (!photo) throw Error("Upload a photograph first.");
      const list = all ? project.photos : [photo];
      if (
        list.some((p) => {
          const d = outputSize(p.settings);
          return d.width * d.height > 16000000;
        }) &&
        !largeAck
      )
        throw Error(
          "Large export: enable the memory warning acknowledgement before exporting.",
        );
      const { exportPhotos } = await import("./export");
      const bytes = await exportPhotos(list, all);
      Estimated(bytes);
      Message(`Downloaded ${(bytes / 1024).toFixed(1)} KB.`);
    });
  }
  async function sheet(action: "pdf" | "print" | "png") {
    const popup =
      action === "print" ? window.open("about:blank", "_blank") : null;
    await run(async () => {
      if (sheetError) throw Error(sheetError);
      const { sheetPDF, sheetRaster, filename } = await import("./export");
      if (action === "png") {
        await sheetRaster(project.photos, s);
        return;
      }
      const pdf = await sheetPDF(project.photos, s);
      if (action === "print") {
        if (!popup)
          throw Error(
            "The browser blocked the print window. Allow pop-ups or download the PDF.",
          );
        pdf.autoPrint();
        const url = URL.createObjectURL(pdf.output("blob"));
        popup.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else download(pdf.output("blob"), `${filename(s.filename)}-sheets.pdf`);
    });
    if (popup) {
      try {
        if (popup.location.href === "about:blank") popup.close();
      } catch {
        /* PDF viewer may have navigated to its own origin. */
      }
    }
  }
  async function smooth() {
    await run(async () => {
      if (!photo?.cut)
        throw Error("Remove the background or use the brush first.");
      const { load } = await import("./engine");
      const img = await load(photo.cut),
        original = await load(photo.src),
        c = canvas(img.width, img.height),
        x = c.getContext("2d")!;
      x.filter = `blur(${s.smooth}px)`;
      x.drawImage(img, 0, 0);
      x.filter = "none";
      x.globalCompositeOperation = "source-in";
      x.drawImage(original, 0, 0);
      patchPhoto({ cut: remember(await toURL(c)) });
    });
  }
  async function enhance() {
    await run(async () => {
      if (!photo) throw Error("Upload a photograph first.");
      const c = await renderPhoto(
          {
            ...photo,
            settings: { ...s, brightness: 100, contrast: 100, saturation: 100 },
          },
          true,
        ),
        x = c.getContext("2d")!,
        data = x.getImageData(0, 0, c.width, c.height).data;
      let sum = 0,
        n = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i + 3] > 128) {
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          n++;
        }
      update({
        brightness: Math.round(
          Math.max(
            90,
            Math.min(115, (128 / (sum / Math.max(1, n) || 128)) * 100),
          ),
        ),
        contrast: 103,
        saturation: 102,
      });
    });
  }
  const num = (label: string, k: keyof Settings, min = 0, max = 10000) => (
    <label>
      {label}
      <input
        type="number"
        value={s[k] as number}
        min={min}
        max={max}
        step="any"
        onChange={(e) => update({ [k]: Number(e.target.value) })}
      />
    </label>
  );
  const range = (
    label: string,
    k: keyof Settings,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label>
      {label}
      <span>{String(s[k])}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={s[k] as number}
        onChange={(e) => update({ [k]: +e.target.value })}
      />
    </label>
  );
  const check = (label: string, k: keyof Settings) => (
    <label className="check">
      <input
        type="checkbox"
        checked={s[k] as boolean}
        onChange={(e) => update({ [k]: e.target.checked })}
      />
      {label}
    </label>
  );
  const currentPreset =
    photoPresets.find((v) => v === `${s.w},${s.h},${s.unit}`) || "custom";
  return (
    <div className={dark ? "app dark" : "app"} aria-busy={!!busy}>
      <a className="skip-link" href="#workspace">
        Skip to photo workspace
      </a>
      <header>
        <div className="brand">
          <div className="logo">
            <ScanFace />
          </div>
          <div>
            Passport Photo <b>Studio</b>
            <small>YOUR PHOTO. PERFECTLY PREPARED.</small>
          </div>
        </div>
        <div className="privacy">
          <ShieldCheck size={16} /> Private by design · processed on your device
        </div>
        <button aria-label="Toggle theme" onClick={() => Dark(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </button>
      </header>
      <nav aria-label="Studio tools">
        {tabs.map((t, i) => (
          <button
            aria-current={tab === t ? "page" : undefined}
            className={tab === t ? "selected" : ""}
            onClick={() => Tab(t)}
            key={t}
          >
            <span>0{i + 1}</span>
            {t}
          </button>
        ))}
      </nav>
      <div className="intro">
        <div>
          <p className="eyebrow">YOUR PERSONAL PHOTO STUDIO</p>
          <h1>A great photo. Ready for what’s next.</h1>
          <p>
            Create precisely sized photos and print sheets, all in your browser.
          </p>
        </div>
        <button
          className="primary"
          disabled={!!busy}
          onClick={() => {
            replace.current = false;
            input.current?.click();
          }}
        >
          <Upload size={17} /> Upload photos
        </button>
      </div>
      <input
        ref={input}
        aria-label="Upload photos"
        type="file"
        hidden
        multiple
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => e.target.files && upload(e.target.files)}
      />
      <main>
        <aside>
          <fieldset disabled={!!busy}>
            <h2>{tab}</h2>
            {tab === "Photo Editor" && (
              <>
                <p className="muted">
                  Edits and crop positions are saved for each photo during this
                  session.
                </p>
                <button className="wide" disabled={!photo} onClick={autoFace}>
                  <ScanFace size={16} /> Auto-centre face
                </button>
                <label>
                  Zoom
                  <input
                    type="range"
                    min="1"
                    max="6"
                    step=".01"
                    value={photo?.zoom || 1}
                    onPointerDown={() => {
                      gesture.current = project;
                    }}
                    onPointerUp={() => {
                      if (gesture.current) {
                        History((h) => [...h, gesture.current!].slice(-30));
                        Future([]);
                        gesture.current = null;
                      }
                    }}
                    onChange={(e) => cropChange({ zoom: +e.target.value })}
                  />
                </label>
                {range("Rotation", "rotation", -180, 180)}
                {range("Brightness", "brightness", 0, 200)}
                {range("Contrast", "contrast", 0, 200)}
                {range("Saturation", "saturation", 0, 200)}
                {range("Exposure", "exposure", -2, 2, 0.1)}
                {range("Warmth", "warmth", -100, 100)}
                {range("Highlights", "highlights", -100, 100)}
                {range("Shadows", "shadows", -100, 100)}
                {range("Sharpness", "sharpness", 0, 100)}
                <div className="row">
                  <button
                    aria-pressed={s.flipX}
                    onClick={() => update({ flipX: !s.flipX })}
                  >
                    Flip ↔
                  </button>
                  <button
                    aria-pressed={s.flipY}
                    onClick={() => update({ flipY: !s.flipY })}
                  >
                    Flip ↕
                  </button>
                </div>
                {check("Grayscale", "gray")}
                <button disabled={!photo} onClick={enhance}>
                  Auto enhance
                </button>
                <button
                  onClick={() =>
                    update({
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
                    })
                  }
                >
                  Reset adjustments
                </button>
              </>
            )}
            {tab === "Background Remover" && (
              <>
                <p className="muted">
                  The local AI separates the person from the background. Review
                  hair and clothing edges before export.
                </p>
                <button
                  className="primary wide"
                  disabled={!photo}
                  onClick={removeBackground}
                >
                  Remove background
                </button>
                <button
                  className="wide"
                  disabled={!photo}
                  onClick={() => Mask(true)}
                >
                  Manual erase / restore
                </button>
                {range("Edge smoothing (px)", "smooth", 0, 5, 0.25)}
                <button disabled={!photo?.cut} onClick={smooth}>
                  Apply smoothing
                </button>
                <div className="swatches">
                  {[
                    "#ffffff",
                    "#dce8f5",
                    "#eeeeee",
                    "#cb3434",
                    "transparent",
                    "original",
                  ].map((v) => (
                    <button
                      aria-label={`${v} background`}
                      aria-pressed={s.bg === v}
                      key={v}
                      style={{ background: v.startsWith("#") ? v : undefined }}
                      onClick={() => update({ bg: v })}
                    >
                      {v === "original"
                        ? "Original"
                        : v === "transparent"
                          ? "∅"
                          : ""}
                    </button>
                  ))}
                </div>
                <label>
                  Custom background
                  <input
                    type="color"
                    value={s.bg.startsWith("#") ? s.bg : "#ffffff"}
                    onChange={(e) => update({ bg: e.target.value })}
                  />
                </label>
                <button
                  disabled={!photo?.cut}
                  onClick={() => patchPhoto({ cut: undefined })}
                >
                  Restore original background
                </button>
              </>
            )}
            {tab === "Border Editor" && (
              <>
                {check("Enable border", "border")}
                {num("Thickness (mm)", "thick")}
                <label>
                  Border colour
                  <input
                    type="color"
                    value={s.bc}
                    onChange={(e) => update({ bc: e.target.value })}
                  />
                </label>
                <label>
                  Border style
                  <select
                    value={s.style}
                    onChange={(e) => update({ style: e.target.value })}
                  >
                    {["solid", "dashed", "double"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {num("Corner radius (mm)", "radius")}
                {num("White margin (mm)", "margin")}
                {check("Expand dimensions for outside border", "outside")}
                <p className="muted">
                  Inside borders preserve the final dimensions. Outside borders
                  increase the exported dimensions shown on the right.
                </p>
              </>
            )}
            {tab === "Print Studio" && (
              <>
                <label>
                  Page size
                  <select
                    aria-label="Page size"
                    value={s.paperPreset}
                    onChange={(e) => {
                      const paperPreset = e.target.value,
                        preset = papers.find(([name]) => name === paperPreset);
                      update(
                        preset
                          ? { paperPreset, pw: preset[1], ph: preset[2] }
                          : { paperPreset },
                      );
                    }}
                  >
                    <option>A4</option>
                    {papers
                      .filter(([name]) => name !== "A4")
                      .map(([name]) => (
                        <option key={name}>{name}</option>
                      ))}
                    <option value="custom">Custom size…</option>
                  </select>
                </label>
                {s.paperPreset === "custom" && (
                  <div className="row">
                    {num("Paper width (mm)", "pw", 1, 1000)}
                    {num("Paper height (mm)", "ph", 1, 1000)}
                  </div>
                )}
                <p className="muted">
                  {s.pw} × {s.ph} mm · {s.pw > s.ph ? "Landscape" : "Portrait"}
                </p>
                {num("Copies", "count", 1, 500)}
                <details>
                  <summary>Advanced layout</summary>
                  <button onClick={() => update({ pw: s.ph, ph: s.pw })}>
                    Rotate paper
                  </button>
                  {num("Horizontal spacing (mm)", "gap")}
                  {num("Vertical spacing (mm)", "gapY")}
                  {num("Top margin (mm)", "pm")}
                  {num("Bottom margin (mm)", "bottom")}
                  {num("Left margin (mm)", "left")}
                  {num("Right margin (mm)", "right")}
                  {num("Rows (0 = automatic)", "rows", 0, 100)}
                  {num("Columns (0 = automatic)", "cols", 0, 100)}
                  {check("Centre layout", "center")}
                  {check("Cut lines", "cutlines")}
                  <label>
                    Cut line colour
                    <input
                      type="color"
                      value={s.cutColor}
                      onChange={(e) => update({ cutColor: e.target.value })}
                    />
                  </label>
                  {num("Cut line thickness (mm)", "cutWidth", 0, 5)}
                </details>
                <button
                  className="primary wide"
                  disabled={!photo || !!sheetError || !fit?.capacity}
                  onClick={() => sheet("pdf")}
                >
                  Download print PDF
                </button>
                <button
                  disabled={!photo || !!sheetError || !fit?.capacity}
                  onClick={() => sheet("print")}
                >
                  Print sheets
                </button>
                <button
                  disabled={!photo || !!sheetError || !fit?.capacity}
                  onClick={() => sheet("png")}
                >
                  Download PNG sheets
                </button>
                <p className="muted">
                  Print at Actual Size / 100%. Disable Fit to Page. All photos
                  repeat in upload order across pages.
                </p>
              </>
            )}
            {tab === "Export Settings" && (
              <>
                <label>
                  Filename
                  <input
                    value={s.filename}
                    maxLength={100}
                    onChange={(e) => update({ filename: e.target.value })}
                  />
                </label>
                <label>
                  Format
                  <select
                    value={s.format}
                    onChange={(e) => update({ format: e.target.value })}
                  >
                    {["jpeg", "png", "webp", "pdf"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {range("JPEG / WebP quality", "quality", 0.05, 1, 0.01)}
                {num("Target size (KB, 0 = unlimited)", "target")}
                <p className="muted">
                  JPEG and PNG include DPI metadata. PDF preserves physical
                  dimensions. WebP preserves pixel dimensions; its print DPI is
                  not portable.
                </p>
                {s.bg === "transparent" && s.format === "jpeg" && (
                  <p className="warning">
                    JPEG does not support transparency. Transparent pixels
                    export as white.
                  </p>
                )}
                <button
                  disabled={!photo || !!error}
                  onClick={() => exportPhoto(true)}
                >
                  Download all as ZIP
                </button>
                <button
                  disabled={!photo}
                  onClick={() =>
                    commit({
                      ...project,
                      photos: project.photos.map((p) => ({
                        ...p,
                        settings: { ...s },
                        area: undefined,
                        crop: { x: 0, y: 0 },
                        zoom: 1,
                      })),
                    })
                  }
                >
                  Apply settings to all photos
                </button>
              </>
            )}
          </fieldset>
        </aside>
        <section className="workspace" id="workspace" tabIndex={-1}>
          <div className="workspace-head">
            <strong>
              {tab === "Print Studio"
                ? "Print preview · page 1"
                : photo?.name || "Photo workspace"}
            </strong>
            <div>
              <button
                aria-label="Undo"
                disabled={!history.length || !!busy}
                onClick={() => undo(-1)}
              >
                <Undo2 size={17} />
              </button>
              <button
                aria-label="Redo"
                disabled={!future.length || !!busy}
                onClick={() => undo(1)}
              >
                <Redo2 size={17} />
              </button>
            </div>
          </div>
          <div
            className="stage"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy) {
                replace.current = false;
                upload(e.dataTransfer.files);
              }
            }}
          >
            {!photo ? (
              <div className="empty">
                <div className="upload-icon">
                  <ImagePlus size={36} />
                </div>
                <h2>Your next chapter starts here</h2>
                <p>
                  Drop your photo into the studio
                  <br />
                  or choose one from your device.
                </p>
                <button
                  className="primary"
                  disabled={!!busy}
                  onClick={() => input.current?.click()}
                >
                  Choose a photo
                </button>
                <small>JPG, PNG or WebP · up to 30 MB / 20 MP</small>
                <button
                  disabled={!!busy}
                  onClick={() =>
                    run(async () => {
                      if (!navigator.mediaDevices?.getUserMedia)
                        throw Error(
                          "Camera access requires HTTPS or localhost.",
                        );
                      Stream(
                        await navigator.mediaDevices.getUserMedia({
                          video: true,
                        }),
                      );
                    })
                  }
                >
                  <Camera size={16} /> Use camera
                </button>
              </div>
            ) : tab === "Print Studio" ? (
              fit && fit.capacity > 0 && !sheetError ? (
                <div
                  className="paper accurate-paper"
                  style={{ aspectRatio: `${s.pw}/${s.ph}` }}
                >
                  {fit.positions.map((pos, i) => {
                    const p = project.photos[i % project.photos.length],
                      d = outputSize(p.settings);
                    return (
                      <img
                        alt={`Print photo ${i + 1}`}
                        src={sheetImages[p.id]}
                        key={i}
                        style={{
                          position: "absolute",
                          left: `${((pos.x + (fit.w - d.mw) / 2) / s.pw) * 100}%`,
                          top: `${((pos.y + (fit.h - d.mh) / 2) / s.ph) * 100}%`,
                          width: `${(d.mw / s.pw) * 100}%`,
                          height: `${(d.mh / s.ph) * 100}%`,
                          outline: s.cutlines
                            ? `1px solid ${s.cutColor}`
                            : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              ) : (
                <p role="alert">
                  {sheetError || "The photo does not fit the paper."}
                </p>
              )
            ) : compare ? (
              <img
                className="comparison"
                src={photo.src}
                alt="Original photograph"
              />
            ) : tab !== "Photo Editor" ? (
              <img
                className="comparison"
                src={preview || undefined}
                alt="Edited photograph"
              />
            ) : (
              <div
                className="cropframe"
                style={{
                  aspectRatio: `${mm(s.w, s.unit, s.dpi) / mm(s.h, s.unit, s.dpi)}`,
                  background: s.bg.startsWith("#") ? s.bg : "white",
                }}
              >
                {source && !error && (
                  <Cropper
                    key={`${photo.id}-${cropKey}`}
                    image={source}
                    crop={photo.crop}
                    zoom={photo.zoom}
                    minZoom={1}
                    maxZoom={6}
                    initialCroppedAreaPixels={cropInitial}
                    aspect={mm(s.w, s.unit, s.dpi) / mm(s.h, s.unit, s.dpi)}
                    onCropChange={(crop) => cropChange({ crop })}
                    onZoomChange={(zoom) => cropChange({ zoom })}
                    onCropComplete={(_, area) => {
                      if (JSON.stringify(area) !== JSON.stringify(photo.area))
                        cropChange({ area });
                    }}
                    onInteractionStart={() => {
                      gesture.current = projectRef.current;
                    }}
                    onInteractionEnd={() => {
                      if (gesture.current) {
                        History((h) => [...h, gesture.current!].slice(-30));
                        Future([]);
                        gesture.current = null;
                      }
                    }}
                    showGrid={guides}
                  />
                )}
              </div>
            )}
          </div>
          {stream && (
            <div className="camera" role="dialog" aria-label="Camera capture">
              <video
                ref={video}
                muted
                playsInline
                onLoadedMetadata={() => Ready(true)}
              />
              <button
                disabled={!ready}
                onClick={() =>
                  run(async () => {
                    const v = video.current!;
                    if (!v.videoWidth)
                      throw Error("Wait for the camera to become ready.");
                    const c = canvas(v.videoWidth, v.videoHeight);
                    c.getContext("2d")!.drawImage(v, 0, 0);
                    const p = freshPhoto(
                      remember(await toURL(c)),
                      "Camera photo",
                      c.width,
                      c.height,
                      s,
                    );
                    commit({
                      ...project,
                      photos: [...project.photos, p],
                      active: p.id,
                    });
                    Stream(null);
                  })
                }
              >
                Capture
              </button>
              <button onClick={() => Stream(null)}>Cancel</button>
            </div>
          )}
          <div className="workspace-foot">
            <button disabled={!photo} onClick={() => Compare(!compare)}>
              {compare ? "Back to editing" : "Compare original"}
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={guides}
                onChange={(e) => Guides(e.target.checked)}
              />{" "}
              Guidelines
            </label>
            <span>Drag to reposition</span>
          </div>
          <div className="filmstrip">
            {project.photos.map((p) => (
              <div
                key={p.id}
                className={p.id === photo?.id ? "active-thumb" : ""}
              >
                <button
                  aria-label={`Select ${p.name}`}
                  disabled={!!busy}
                  onClick={() => select(p)}
                >
                  <img src={p.src} alt={p.name} />
                </button>
                <button
                  aria-label={`Delete ${p.name}`}
                  disabled={!!busy}
                  onClick={() =>
                    commit({
                      ...project,
                      photos: project.photos.filter((x) => x.id !== p.id),
                      active:
                        project.photos.find((x) => x.id !== p.id)?.id || "",
                    })
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <button
              onClick={() => {
                replace.current = false;
                input.current?.click();
              }}
              aria-label="Add photo"
              disabled={!!busy}
            >
              ＋
            </button>
            {photo && (
              <button
                disabled={!!busy}
                onClick={() => {
                  replace.current = true;
                  input.current?.click();
                }}
              >
                Replace photo
              </button>
            )}
          </div>
        </section>
        <aside>
          <fieldset disabled={!!busy}>
            <h2>Photo dimensions</h2>
            <label>
              Preset
              <select
                value={currentPreset}
                onChange={(e) => {
                  if (e.target.value === "custom") return;
                  const [w, h, unit] = e.target.value.split(",");
                  update({
                    w: +w,
                    h: +h,
                    unit: unit as Settings["unit"],
                    lock: false,
                  });
                }}
              >
                <option value="custom">Custom size</option>
                {photoPresets.map((v) => (
                  <option key={v} value={v}>
                    {v.replaceAll(",", " ")}
                  </option>
                ))}
              </select>
            </label>
            <div className="row">
              {num("Width", "w", 0.01)}
              {num("Height", "h", 0.01)}
            </div>
            {check("Lock aspect ratio", "lock")}
            <label>
              Units
              <select
                value={s.unit}
                onChange={(e) => {
                  const unit = e.target.value as Settings["unit"],
                    factor = mm(1, unit, s.dpi);
                  update({
                    w: mm(s.w, s.unit, s.dpi) / factor,
                    h: mm(s.h, s.unit, s.dpi) / factor,
                    unit,
                    lock: false,
                  });
                }}
              >
                {["mm", "cm", "in", "px"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <hr />
            {num("Resolution (DPI)", "dpi", 1, 65535)}
            <div className="chips">
              {[72, 96, 150, 200, 300, 600, 1200].map((d) => (
                <button
                  className={s.dpi === d ? "selected" : ""}
                  onClick={() => update({ dpi: d })}
                  key={d}
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="resolution">
              <span>OUTPUT RESOLUTION</span>
              <strong>
                {size ? `${size.width} × ${size.height}` : "Invalid size"}{" "}
                <small>px</small>
              </strong>
              <small>
                {size
                  ? `${size.mw.toFixed(2)} × ${size.mh.toFixed(2)} mm`
                  : error}
              </small>
            </div>
            {photo &&
              size &&
              (size.width > (photo.area?.width || photo.width) ||
                size.height > (photo.area?.height || photo.height)) && (
                <p className="warning">
                  Source resolution is below the requested output. Upscaling
                  cannot restore lost detail.
                </p>
              )}
            {large && (
              <label className="check warning">
                <input
                  type="checkbox"
                  checked={largeAck}
                  onChange={(e) => LargeAck(e.target.checked)}
                />{" "}
                Allow this large export (over 16 MP). It may use substantial
                memory.
              </label>
            )}
            {preview && (
              <>
                <img
                  className="result"
                  src={preview}
                  alt="Rendered export preview"
                />
                <p className="muted center">Final output preview</p>
              </>
            )}
            <h3>Output summary</h3>
            {tab !== "Print Studio" && (
              <button
                onClick={() => {
                  Tab("Print Studio");
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLSelectElement>(
                        '[aria-label="Page size"]',
                      )
                      ?.focus(),
                  );
                }}
              >
                Page settings ·{" "}
                {s.paperPreset === "custom" ? "Custom" : s.paperPreset}
              </button>
            )}
            <dl>
              <dt>Border</dt>
              <dd>{s.border ? s.thick + " mm" : "Off"}</dd>
              <dt>DPI</dt>
              <dd>{s.dpi}</dd>
              <dt>Paper</dt>
              <dd>
                {s.pw} × {s.ph} mm
              </dd>
              <dt>Sheet capacity</dt>
              <dd>{fit?.capacity || 0} photos</dd>
              <dt>Pages</dt>
              <dd>
                {fit?.capacity
                  ? Math.ceil(s.count / fit.capacity)
                  : "Does not fit"}
              </dd>
              <dt>Last export</dt>
              <dd>
                {estimated
                  ? `${(estimated / 1024).toFixed(1)} KB`
                  : "Not exported yet"}
              </dd>
            </dl>
            <button
              className="primary wide"
              disabled={!photo || !!error || !!busy || (large && !largeAck)}
              onClick={() => exportPhoto()}
            >
              <Download size={17} /> Download photo
            </button>
            <p className="muted center">
              Check the destination’s photo requirements before submitting.
            </p>
          </fieldset>
        </aside>
      </main>
      {(busy || message || error) && (
        <div role="status" aria-live="polite" className="notice">
          {busy && <span className="spinner" />}
          {busy || error || message}
          {!busy && (
            <button aria-label="Dismiss message" onClick={() => Message("")}>
              ×
            </button>
          )}
        </div>
      )}
      {mask && photo && (
        <MaskEditor
          photo={photo}
          onSave={(url) => {
            patchPhoto({ cut: remember(url) });
            Mask(false);
          }}
          onCancel={() => Mask(false)}
        />
      )}
      <footer>
        <span>
          <ShieldCheck size={14} /> Your photos stay in this tab. No account. No
          uploads.
        </span>
        <span>Made for your next destination.</span>
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
