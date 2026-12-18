import React, { useEffect, useRef } from 'react';

const LERP_FACTOR = 0.14;
const SETTLE_THRESHOLD = 0.25;

export const AmbientCursorSpotlight: React.FC = () => {
  const orbRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    if (!canHover.matches || reducedMotion.matches) {
      return;
    }

    const orb = orbRef.current;
    if (!orb) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let currentX = targetX;
    let currentY = targetY;
    let rafId: number | null = null;
    let isVisible = false;

    const renderFrame = () => {
      const dx = targetX - currentX;
      const dy = targetY - currentY;

      currentX += dx * LERP_FACTOR;
      currentY += dy * LERP_FACTOR;

      orb.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) translate(-50%, -50%)`;

      if (Math.abs(dx) > SETTLE_THRESHOLD || Math.abs(dy) > SETTLE_THRESHOLD) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        currentX = targetX;
        currentY = targetY;
        orb.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) translate(-50%, -50%)`;
        rafId = null;
      }
    };

    const scheduleFrame = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        return;
      }
      targetX = e.clientX;
      targetY = e.clientY;
      if (!isVisible) {
        isVisible = true;
        currentX = targetX;
        currentY = targetY;
        orb.style.opacity = '1';
      }
      scheduleFrame();
    };

    const handlePointerLeave = () => {
      isVisible = false;
      orb.style.opacity = '0';
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div aria-hidden="true" className="mosly-ambient-spotlight-layer">
      <div ref={orbRef} className="mosly-ambient-spotlight-orb" />
    </div>
  );
};
