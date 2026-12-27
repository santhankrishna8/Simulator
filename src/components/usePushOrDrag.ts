import { useRef, type PointerEvent } from "react";
import { useStore } from "@/store";

const HOLD_MS = 160;
const SLOP_PX = 4;

/**
 * For a control that can be both pushed and moved, such as a joystick. A tap, or holding still,
 * pushes it; moving first only moves it. Put the handlers on a group that does not itself move:
 * `drag` gets the pointer's place in that group's own units, whatever the zoom or rotation,
 * starting with where it was pressed (`first`).
 */
export function usePushOrDrag(id: string, drag: (x: number, y: number, first: boolean) => void, end?: () => void) {
  const set = useStore((s) => s.setPressed);
  const grip = useRef<{ pointer: number; x: number; y: number; timer: ReturnType<typeof setTimeout>; pushed: boolean; moved: boolean } | null>(null);

  const finish = (tapCounts: boolean) => {
    const g = grip.current;
    if (!g) return;
    grip.current = null;
    clearTimeout(g.timer);
    if (g.pushed) set(id, false);
    else if (tapCounts && !g.moved) {
      set(id, true);
      setTimeout(() => set(id, false), 120); // long enough for a sketch to see
    }
    if (g.moved) end?.();
  };

  return {
    onPointerDown: (e: PointerEvent<SVGGElement>) => {
      e.stopPropagation();
      if (grip.current || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const timer = setTimeout(() => {
        if (!grip.current || grip.current.moved) return;
        grip.current.pushed = true;
        set(id, true);
      }, HOLD_MS);
      grip.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, timer, pushed: false, moved: false };
    },
    onPointerMove: (e: PointerEvent<SVGGElement>) => {
      const g = grip.current;
      if (!g || g.pointer !== e.pointerId) return;
      const first = !g.moved;
      if (first && Math.hypot(e.clientX - g.x, e.clientY - g.y) < SLOP_PX) return;
      g.moved = true;
      const toLocal = e.currentTarget.getScreenCTM()?.inverse();
      if (!toLocal) return;
      const at = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(toLocal);
      if (first) {
        const from = at(g.x, g.y);
        drag(from.x, from.y, true);
      }
      const p = at(e.clientX, e.clientY);
      drag(p.x, p.y, false);
    },
    onPointerUp: (e: PointerEvent) => grip.current?.pointer === e.pointerId && finish(true),
    onPointerCancel: (e: PointerEvent) => grip.current?.pointer === e.pointerId && finish(false),
    onLostPointerCapture: (e: PointerEvent) => grip.current?.pointer === e.pointerId && finish(false),
  };
}
