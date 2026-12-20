import { writeFile } from "node:fs/promises";
const files = {
  "selfie_segmenter.tflite":
    "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite",
  "face_detector.tflite":
    "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
};
for (const [name, url] of Object.entries(files)) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  await writeFile(
    `public/models/${name}`,
    Buffer.from(await response.arrayBuffer()),
  );
  console.log(`Saved ${name}`);
}
