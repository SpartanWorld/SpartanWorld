import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * Перетягування рядків за ручку ⠿ (мишею і пальцем).
 * `ids` — поточний порядок; `onCommit` отримує новий порядок, якщо він змінився.
 */
export function useDragOrder(ids: string[], onCommit: (order: string[]) => void) {
  const refs = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const order = drag ? drag.order : ids;

  const handle = (id: string) => ({
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id, order: ids });
    },
    onPointerMove(e: ReactPointerEvent<HTMLElement>) {
      if (!drag) return;
      const others = drag.order.filter((x) => x !== drag.id);
      let index = others.length;
      for (let k = 0; k < others.length; k++) {
        const r = refs.current.get(others[k])?.getBoundingClientRect();
        if (r && e.clientY < r.top + r.height / 2) {
          index = k;
          break;
        }
      }
      const next = [...others.slice(0, index), drag.id, ...others.slice(index)];
      if (next.join() !== drag.order.join()) setDrag({ ...drag, order: next });
    },
    onPointerUp() {
      if (drag && drag.order.join() !== ids.join()) onCommit(drag.order);
      setDrag(null);
    },
    onPointerCancel() {
      setDrag(null);
    },
  });

  const ref = (id: string) => (el: HTMLElement | null) => {
    if (el) refs.current.set(id, el);
    else refs.current.delete(id);
  };

  return { order, dragging: drag?.id ?? null, handle, ref };
}
