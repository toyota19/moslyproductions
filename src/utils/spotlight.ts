import type React from 'react';

let cachedReducedMotion: MediaQueryList | null = null;
let cachedCanHover: MediaQueryList | null = null;

function isMotionAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  if (!cachedReducedMotion) {
    cachedReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  }
  if (!cachedCanHover) {
    cachedCanHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  }
  return cachedCanHover.matches && !cachedReducedMotion.matches;
}

/**
 * Actualiza directamente las variables CSS --mouse-x y --mouse-y en el nodo
 * sin provocar re-renders en React (60 fps).
 */
export function handleSpotlightMove(e: React.PointerEvent<HTMLElement>): void {
  if (e.pointerType === 'touch') return;
  if (!isMotionAllowed()) return;

  const target = e.currentTarget;
  const rect = target.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  target.style.setProperty('--mouse-x', `${x.toFixed(1)}px`);
  target.style.setProperty('--mouse-y', `${y.toFixed(1)}px`);
}

/**
 * Aplica un desplazamiento magnético sutil y coordenadas de brillo en botones principales.
 * Ignora botones deshabilitados y dispositivos táctiles.
 */
export function handleMagneticMove(
  e: React.PointerEvent<HTMLButtonElement>,
  strength = 3.5,
): void {
  const btn = e.currentTarget;
  if (btn.disabled || e.pointerType === 'touch' || !isMotionAllowed()) return;

  const rect = btn.getBoundingClientRect();
  const relX = e.clientX - rect.left;
  const relY = e.clientY - rect.top;
  const normX = (relX / rect.width - 0.5) * 2;
  const normY = (relY / rect.height - 0.5) * 2;

  btn.style.setProperty('--mouse-x', `${relX.toFixed(1)}px`);
  btn.style.setProperty('--mouse-y', `${relY.toFixed(1)}px`);
  btn.style.setProperty('--mag-x', `${(normX * strength).toFixed(2)}px`);
  btn.style.setProperty('--mag-y', `${(normY * strength).toFixed(2)}px`);
}

export function handleMagneticLeave(e: React.PointerEvent<HTMLButtonElement>): void {
  const btn = e.currentTarget;
  btn.style.setProperty('--mag-x', '0px');
  btn.style.setProperty('--mag-y', '0px');
}
