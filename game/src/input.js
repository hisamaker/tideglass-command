// Mouse and keyboard input, translated into fixed 1280x800 stage
// coordinates so the controller never deals with CSS scaling.

import { STAGE_H, STAGE_W } from './render.js';

export function stagePoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return [
    (event.clientX - rect.left) * (STAGE_W / rect.width),
    (event.clientY - rect.top) * (STAGE_H / rect.height),
  ];
}

// handlers: { onClick(x, y), onHover(x, y), onKey(key) }
export function attachInput(canvas, handlers) {
  canvas.addEventListener('pointermove', (event) => {
    const [x, y] = stagePoint(canvas, event);
    handlers.onHover(x, y);
  });
  canvas.addEventListener('pointerdown', (event) => {
    const [x, y] = stagePoint(canvas, event);
    handlers.onClick(x, y);
  });
  window.addEventListener('keydown', (event) => {
    const key = event.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key)) {
      event.preventDefault();
    }
    handlers.onKey(key);
  });
}

export function hitButton(buttons, x, y) {
  return buttons.find(
    (b) => !b.disabled && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
  ) || null;
}
