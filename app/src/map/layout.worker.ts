// The layout, off the main thread, so the interface never waits for it (D72).

import { layout, type LayoutTask } from "./layout";

self.onmessage = ({ data }: MessageEvent<{ n: number; task: LayoutTask }>) =>
  self.postMessage({ n: data.n, places: layout(data.task) });
