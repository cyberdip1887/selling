import { useEffect, useRef } from 'react';

const WATER_IMAGE_URL = '/assets/aistudio/WhatsApp_Image_2026-12-27_at_4.58.48_PM_3f42539b.jpeg';

export function WaterBackdrop() {
  const layerOneRef = useRef<HTMLDivElement | null>(null);
  const layerTwoRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) return;

    let rafId = 0;
    let lastScrollY = window.scrollY || 0;
    let smoothScrollY = lastScrollY;
    let rippleVelocity = 0;
    let phase = 0;

    const handleScroll = () => {
      const currentY = window.scrollY || 0;
      const delta = currentY - lastScrollY;
      lastScrollY = currentY;
      rippleVelocity = Math.min(36, rippleVelocity + Math.abs(delta) * 0.45);
    };

    const tick = () => {
      phase += 0.011;
      const targetY = window.scrollY || 0;
      smoothScrollY += (targetY - smoothScrollY) * 0.1;
      rippleVelocity *= 0.9;

      const waveX = Math.sin(phase + smoothScrollY * 0.004) * 20;
      const waveY = Math.cos(phase * 0.8 + smoothScrollY * 0.003) * 14;
      const parallaxY = -((smoothScrollY * 0.09) % 85);
      const tilt = Math.sin(phase * 0.65 + smoothScrollY * 0.003) * 1.4 + rippleVelocity * 0.05;
      const scalePrimary = 1.08 + Math.min(0.06, rippleVelocity * 0.0014);

      if (layerOneRef.current) {
        layerOneRef.current.style.transform = `translate3d(${waveX.toFixed(2)}px, ${(parallaxY + waveY).toFixed(2)}px, 0) scale(${scalePrimary.toFixed(4)}) skewX(${tilt.toFixed(2)}deg)`;
      }

      if (layerTwoRef.current) {
        const invX = -waveX * 1.2;
        const invY = Math.sin(phase * 0.72 + smoothScrollY * 0.005) * 18 + ((smoothScrollY * 0.06) % 80) - 40;
        const skewInv = -tilt * 1.1;
        layerTwoRef.current.style.transform = `translate3d(${invX.toFixed(2)}px, ${invY.toFixed(2)}px, 0) scaleX(-1.12) scaleY(1.12) skewX(${skewInv.toFixed(2)}deg)`;
      }

      if (sheenRef.current) {
        const sheenShift = ((smoothScrollY * 0.16) + phase * 14) % 100;
        sheenRef.current.style.transform = `translate3d(${(Math.sin(phase) * 18).toFixed(1)}px, ${(sheenShift - 50).toFixed(1)}px, 0)`;
        const sheenOpacity = Math.min(0.32, 0.1 + rippleVelocity * 0.007);
        sheenRef.current.style.opacity = sheenOpacity.toFixed(3);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-bg-main"
    >
      {/* Primary GPU-composited water wave layer */}
      <div
        ref={layerOneRef}
        className="water-backdrop-layer water-backdrop-primary"
        style={{ backgroundImage: `url('${WATER_IMAGE_URL}')` }}
      />

      {/* Counter-scrolling mirrored water wave interference layer */}
      <div
        ref={layerTwoRef}
        className="water-backdrop-layer water-backdrop-secondary"
        style={{ backgroundImage: `url('${WATER_IMAGE_URL}')` }}
      />

      {/* Scroll-reactive surface caustic shimmer */}
      <div ref={sheenRef} className="water-backdrop-sheen" />

      {/* Deep midnight readability scrim so cards and text stay crisp over bright cyan water */}
      <div className="water-backdrop-scrim" />
    </div>
  );
}
