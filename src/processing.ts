import type { Settings } from "./types";
import { adjustPixels } from "./pixels";
export async function processPixels(
  data: ImageData,
  settings: Settings,
): Promise<ImageData> {
  if (typeof Worker === "undefined" || data.width * data.height < 1000000)
    return adjustPixels(data, settings);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./pixels.worker.ts", import.meta.url), {
      type: "module",
    });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(Error("Image adjustment timed out. Reduce output dimensions."));
    }, 60000);
    worker.onmessage = (e) => {
      clearTimeout(timer);
      worker.terminate();
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data.result);
    };
    worker.onerror = () => {
      clearTimeout(timer);
      worker.terminate();
      reject(Error("Unable to process the image. Try a smaller output size."));
    };
    worker.postMessage({ data, settings }, [data.data.buffer]);
  });
}
