import { canvas, load } from "./engine";
import { toURL } from "./imaging";
export async function segment(src: string, progress: (text: string) => void) {
  progress("Loading local segmentation model…");
  const { ImageSegmenter, FilesetResolver } =
    await import("@mediapipe/tasks-vision");
  const runtime = await FilesetResolver.forVisionTasks("/wasm");
  const task = await ImageSegmenter.createFromOptions(runtime, {
    baseOptions: {
      modelAssetPath: "/models/selfie_segmenter.tflite",
      delegate: "CPU",
    },
    runningMode: "IMAGE",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  try {
    const image = await load(src);
    progress("Separating the person from the background…");
    await new Promise((r) => setTimeout(r, 20));
    const result = task.segment(image);
    try {
      const mask = result.confidenceMasks?.[0];
      if (!mask)
        throw Error("No person mask was produced. Use the manual brush.");
      const values = mask.getAsFloat32Array(),
        m = canvas(mask.width, mask.height),
        mx = m.getContext("2d")!,
        data = mx.createImageData(m.width, m.height);
      for (let i = 0; i < values.length; i++) {
        data.data[i * 4] = 255;
        data.data[i * 4 + 1] = 255;
        data.data[i * 4 + 2] = 255;
        data.data[i * 4 + 3] = Math.round(
          Math.max(0, Math.min(1, (values[i] - 0.15) / 0.7)) * 255,
        );
      }
      mx.putImageData(data, 0, 0);
      const c = canvas(image.width, image.height),
        x = c.getContext("2d")!;
      x.drawImage(image, 0, 0);
      x.globalCompositeOperation = "destination-in";
      x.drawImage(m, 0, 0, c.width, c.height);
      return await toURL(c);
    } finally {
      result.close();
    }
  } finally {
    task.close();
  }
}
export async function detect(src: string) {
  const { FaceDetector, FilesetResolver } =
    await import("@mediapipe/tasks-vision");
  const runtime = await FilesetResolver.forVisionTasks("/wasm");
  const task = await FaceDetector.createFromOptions(runtime, {
    baseOptions: {
      modelAssetPath: "/models/face_detector.tflite",
      delegate: "CPU",
    },
    runningMode: "IMAGE",
  });
  try {
    const image = await load(src),
      result = task.detect(image);
    if (result.detections.length !== 1)
      throw Error(
        "Use one clearly visible face or position the crop manually.",
      );
    const b = result.detections[0].boundingBox!;
    return { x: b.originX, y: b.originY, width: b.width, height: b.height };
  } finally {
    task.close();
  }
}
