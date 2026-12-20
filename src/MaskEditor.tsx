import { useEffect, useRef, useState } from "react";
import { load, canvas } from "./engine";
import { toURL } from "./imaging";
import type { Photo } from "./types";
export function MaskEditor({
  photo,
  onSave,
  onCancel,
}: {
  photo: Photo;
  onSave: (url: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    source = useRef<HTMLCanvasElement | null>(null),
    drawing = useRef(false),
    last = useRef<{ x: number; y: number } | null>(null);
  const [mode, Mode] = useState("erase"),
    [size, Size] = useState(30),
    [error, ErrorText] = useState(""),
    [ready, Ready] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all([load(photo.src), load(photo.cut || photo.src)])
      .then(([original, edited]) => {
        if (!live || !ref.current) return;
        const c = ref.current;
        c.width = original.width;
        c.height = original.height;
        c.getContext("2d")!.drawImage(edited, 0, 0);
        source.current = canvas(c.width, c.height);
        source.current.getContext("2d")!.drawImage(original, 0, 0);
        Ready(true);
      })
      .catch((e) => ErrorText(String(e)));
    return () => {
      live = false;
    };
  }, [photo.id]);
  function paint(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const c = ref.current!,
      x = c.getContext("2d")!,
      rect = c.getBoundingClientRect(),
      point = {
        x: ((e.clientX - rect.left) * c.width) / rect.width,
        y: ((e.clientY - rect.top) * c.height) / rect.height,
      },
      r = (size * c.width) / rect.width / 2;
    const prev = last.current || point,
      steps = Math.max(
        1,
        Math.ceil(
          Math.hypot(point.x - prev.x, point.y - prev.y) / Math.max(1, r / 3),
        ),
      );
    for (let i = 0; i <= steps; i++) {
      const px = prev.x + ((point.x - prev.x) * i) / steps,
        py = prev.y + ((point.y - prev.y) * i) / steps;
      x.save();
      x.beginPath();
      x.arc(px, py, r, 0, Math.PI * 2);
      x.clip();
      if (mode === "erase") {
        x.clearRect(px - r, py - r, r * 2, r * 2);
      } else if (source.current) {
        x.clearRect(px - r, py - r, r * 2, r * 2);
        x.drawImage(source.current, 0, 0);
      }
      x.restore();
    }
    last.current = point;
  }
  return (
    <div className="modal-backdrop">
      <section
        className="mask-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Refine background"
      >
        <h2>Refine the background</h2>
        <p>
          Brush directly on the photo. Save to apply; undo restores the previous
          mask.
        </p>
        <div className="row">
          <button onClick={() => Mode("erase")} aria-pressed={mode === "erase"}>
            Erase
          </button>
          <button
            onClick={() => Mode("restore")}
            aria-pressed={mode === "restore"}
          >
            Restore
          </button>
          <label>
            Brush size
            <input
              type="range"
              min="5"
              max="100"
              value={size}
              onChange={(e) => Size(+e.target.value)}
            />
          </label>
        </div>
        <canvas
          ref={ref}
          onPointerDown={(e) => {
            drawing.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            paint(e);
          }}
          onPointerMove={paint}
          onPointerUp={() => {
            drawing.current = false;
            last.current = null;
          }}
          onPointerCancel={() => {
            drawing.current = false;
            last.current = null;
          }}
        />
        <p role="alert">{error}</p>
        <button
          className="primary"
          disabled={!ready}
          onClick={async () => {
            try {
              onSave(await toURL(ref.current!));
            } catch (e) {
              ErrorText(String(e));
            }
          }}
        >
          Save mask
        </button>
        <button onClick={onCancel}>Cancel</button>
      </section>
    </div>
  );
}
