/// <reference lib="webworker" />
/**
 * Runs the circuit engine and the Uno's chip off the main thread, so the page
 * stays smooth even while 16 million instructions a second are emulated.
 */
import { Engine, type Snapshot } from "./engine";
import type { Doc } from "./model";
import { Pacer } from "./pace";

export type ToWorker =
  | { t: "doc"; doc: Doc }
  | { t: "pressed"; ids: string[] }
  | { t: "run"; on: boolean }
  /** Slow motion: simulated seconds per real second. */
  | { t: "pace"; pace: number }
  /** Move on by a fixed stretch of simulated time while paused. */
  | { t: "step"; seconds: number }
  | { t: "reset"; epoch: number }
  | { t: "program"; hex: string | null }
  | { t: "serialIn"; text: string }
  | { t: "replace"; id: string };

export type FromWorker =
  | { t: "frame"; snapshot: Snapshot; serial: string; speed: number; epoch: number }
  | { t: "error"; message: string };

const FRAME_MS = 16;

const engine = new Engine();
let doc: Doc = { parts: [], wires: [] };
let pressed = new Set<string>();
let running = false;
let last = 0;
const pacer = new Pacer();
/** Which reset the simulation is on, so the page can drop frames that were already on their way. */
let epoch = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

/** Simulate this long and send the result; false if the engine failed. */
function advance(seconds: number): boolean {
  try {
    const snapshot = engine.advance(doc, pressed, seconds);
    post({ t: "frame", snapshot, serial: engine.takeSerial(), speed: pacer.speed, epoch });
    return true;
  } catch (e) {
    running = false;
    post({ t: "error", message: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

function tick() {
  if (!running) return;
  const started = performance.now();
  const dt = pacer.take(Math.max(0.001, (started - last) / 1000));
  last = started;
  if (dt > 0 && !advance(dt)) return;
  timer = setTimeout(tick, Math.max(0, FRAME_MS - (performance.now() - started)));
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const m = event.data;
  switch (m.t) {
    case "doc":
      doc = m.doc;
      break;
    case "pressed":
      pressed = new Set(m.ids);
      break;
    case "run":
      if (m.on && !running) {
        running = true;
        last = performance.now() - FRAME_MS;
        pacer.restart();
        tick();
      } else if (!m.on) {
        running = false;
        clearTimeout(timer);
      }
      break;
    case "pace":
      pacer.restart(m.pace);
      break;
    case "step":
      if (!running) advance(m.seconds);
      break;
    case "reset":
      engine.reset();
      pacer.restart();
      epoch = m.epoch;
      break;
    case "program":
      try {
        engine.loadProgram(m.hex);
      } catch (e) {
        post({ t: "error", message: e instanceof Error ? e.message : String(e) });
      }
      break;
    case "serialIn":
      engine.serialIn(m.text);
      break;
    case "replace":
      engine.replace(m.id);
      break;
  }
};
