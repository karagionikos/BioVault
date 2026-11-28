import { Application, Container, Graphics, type Ticker } from "pixi.js";
import { useEffect, useRef, useState } from "react";
import { frameStats, makeGraph, moveCamera, zoomAt, type Camera, type Point } from "./map.ts";

// shortcut: Spike 0 colors live here, not in the theme file (D75); P1's map reads them from the theme.
const BACKGROUND = 0x101318;
const LINE = 0x8a94a6;
const CLUSTERS = [0x5b8def, 0xef8a5b, 0x5bd1a4, 0xd15b8f, 0xe3c25b, 0x8f6be8, 0x5bc4e3, 0xa3d15b];
const TEST_MS = 10_000;
const RUNNING = "Running the test…";

/** Spike 0 criterion 4: 1,000 dots and 3,000 lines that pan and zoom (drag, pinch, mouse wheel). */
export default function MapView({ onClose }: { onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const runTest = useRef<() => void>(null);
  const [live, setLive] = useState("Starting the renderer…");
  const [result, setResult] = useState("");

  useEffect(() => {
    const el = host.current!;
    const app = new Application();
    let alive = true;
    let ready = false;
    app
      .init({
        resizeTo: el,
        background: BACKGROUND,
        antialias: true,
        resolution: devicePixelRatio, // full phone resolution: the realistic, harder case
        autoDensity: true,
      })
      .then(
        () => {
          // StrictMode unmounts once before init finishes.
          if (!alive) return app.destroy(true, true);
          ready = true;
          const canvas = app.canvas;
          canvas.style.display = "block";
          canvas.style.touchAction = "none";
          el.appendChild(canvas);

          const { dots, lines } = makeGraph(1000, 3000);
          const edges = new Graphics();
          for (const [a, b] of lines)
            edges.moveTo(dots[a].x, dots[a].y).lineTo(dots[b].x, dots[b].y);
          edges.stroke({ width: 1, color: LINE, alpha: 0.35 });
          const nodes = new Graphics();
          for (const d of dots) nodes.circle(d.x, d.y, 4).fill(CLUSTERS[d.cluster]);
          const world = new Container({ children: [edges, nodes] });
          app.stage.addChild(world);

          // Pan and zoom only move the container: the geometry is built once.
          const fit = (): Camera => ({
            x: app.screen.width / 2,
            y: app.screen.height / 2,
            scale: Math.min(app.screen.width, app.screen.height) / 800,
          });
          let cam = fit();
          const show = (next: Camera) => {
            cam = next;
            world.position.set(cam.x, cam.y);
            world.scale.set(cam.scale);
          };
          show(cam);

          const pointers = new Map<number, Point>();
          const fingers = (): [Point, Point] => {
            const [a, b = a] = pointers.values();
            return [a, b];
          };
          canvas.addEventListener("pointerdown", (e) => {
            canvas.setPointerCapture(e.pointerId);
            pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
          });
          canvas.addEventListener("pointermove", (e) => {
            if (!pointers.has(e.pointerId)) return;
            const before = fingers();
            pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
            show(moveCamera(cam, before, fingers()));
          });
          const lift = (e: PointerEvent) => pointers.delete(e.pointerId);
          canvas.addEventListener("pointerup", lift);
          canvas.addEventListener("pointercancel", lift);
          canvas.addEventListener(
            "wheel",
            (e) => {
              e.preventDefault();
              show(zoomAt(cam, Math.exp(-e.deltaY / 500), e.offsetX, e.offsetY));
            },
            { passive: false },
          );

          let sinceShown = 0;
          app.ticker.add((t) => {
            sinceShown += t.elapsedMS;
            if (sinceShown < 500) return;
            sinceShown = 0;
            // The window moved to a monitor with another pixel density: redraw sharp at the new one.
            if (app.renderer.resolution !== devicePixelRatio)
              app.renderer.resize(app.screen.width, app.screen.height, devicePixelRatio);
            setLive(
              `${app.renderer.name} · ${Math.round(t.FPS)} fps · ${app.screen.width}×${app.screen.height} px at ${devicePixelRatio}×`,
            );
          });

          // A scripted lap around the ring while zooming ¼× → 4× and back twice: repeatable, no hands.
          runTest.current = () => {
            setResult(RUNNING);
            const start = fit();
            const intervals: number[] = [];
            let elapsed = 0;
            const step = (t: Ticker) => {
              intervals.push(t.elapsedMS);
              elapsed += t.elapsedMS;
              const turn = 2 * Math.PI * Math.min(elapsed / TEST_MS, 1);
              const scale = start.scale * 4 ** Math.sin(2 * turn);
              show({
                scale,
                x: start.x - 250 * Math.cos(turn) * scale,
                y: start.y - 250 * Math.sin(turn) * scale,
              });
              if (elapsed < TEST_MS) return;
              app.ticker.remove(step);
              const s = frameStats(intervals);
              setResult(
                `${s.fps.toFixed(0)} fps average · 95% of frames within ${s.p95.toFixed(1)} ms · worst ${s.worst.toFixed(1)} ms · ${intervals.length} frames`,
              );
            };
            app.ticker.add(step);
          };
        },
        (err) => setLive(`error: ${String(err)}`),
      );
    return () => {
      alive = false;
      if (ready) app.destroy(true, true);
    };
  }, []);

  return (
    <div ref={host} style={{ position: "fixed", inset: 0, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          top: "max(8px, env(safe-area-inset-top))", // Android draws the app under the status bar
          left: 8,
          right: 8,
          padding: 8,
          background: "rgba(0, 0, 0, 0.6)",
          color: "#fff",
          font: "13px system-ui, sans-serif",
        }}
      >
        <div>{live}</div>
        <div>{result}</div>
        <button type="button" onClick={() => runTest.current?.()} disabled={result === RUNNING}>
          Run the 10 s pan/zoom test
        </button>{" "}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
