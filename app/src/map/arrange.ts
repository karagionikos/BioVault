// Asks the layout worker, one question at a time per answer.

import type { LayoutTask, Places } from "./layout";

let worker: Worker | null = null;
let asked = 0;
const waiting = new Map<number, (places: Places) => void>();

export function arrange(task: LayoutTask): Promise<Places> {
  // No workers in the tests' page.
  if (typeof Worker === "undefined") return import("./layout").then((l) => l.layout(task));
  if (!worker) {
    worker = new Worker(new URL("./layout.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ n: number; places: Places }>) => {
      waiting.get(data.n)?.(data.places);
      waiting.delete(data.n);
    };
  }
  const n = ++asked;
  worker.postMessage({ n, task });
  return new Promise((resolve) => waiting.set(n, resolve));
}
