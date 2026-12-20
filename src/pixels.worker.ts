import { adjustPixels } from "./pixels";
self.onmessage = (event) => {
  try {
    const { data, settings } = event.data;
    const result = adjustPixels(data, settings);
    self.postMessage({ result }, { transfer: [result.data.buffer] });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
