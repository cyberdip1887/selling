import { useEffect, useRef } from 'react';

const CHAIN_IMAGE_URL = '/assets/aistudio/WhatsApp_Image_2026-12-27_at_5.44.16_PM_cdfbce68.jpeg';

export function WaterBackdrop() {
  const primaryChainRef = useRef<HTMLDivElement | null>(null);
  const echoChainRef = useRef<HTMLDivElement | null>(null);
  const glowSweepRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) return;

    let rafId = 0;
    let lastScrollY = window.scrollY || 0;
    let smoothScrollY = lastScrollY;
    let smoothTilt = 0;
    let targetTilt = 0;
    let smoothGlow = 0;
    let targetGlow = 0;
    let time = 0;

    const handleScroll = () => {
      const currentY = window.scrollY || 0;
      const delta = currentY - lastScrollY;
      lastScrollY = currentY;
      if (Math.abs(delta) < 0.1) return;

      // Gently nudge the floating tilt and sheen intensity based on smooth scroll flow (no shake)
      targetTilt = Math.max(-2.2, Math.min(2.2, targetTilt - delta * 0.006));
      targetGlow = Math.min(1, targetGlow + Math.abs(delta) * 0.006);
    };

    const tick = () => {
      time += 0.0085;
      const targetY = window.scrollY || 0;
      // Silky low-pass interpolation for smooth glide with scroll
      smoothScrollY += (targetY - smoothScrollY) * 0.065;

      // Calmly return tilt & glow back to gentle resting float
      targetTilt *= 0.94;
      smoothTilt += (targetTilt - smoothTilt) * 0.07;
      targetGlow *= 0.94;
      smoothGlow += (targetGlow - smoothGlow) * 0.06;

      // Smooth zero-gravity floating motion
      const floatX = Math.sin(time * 0.65) * 14;
      const floatY = Math.cos(time * 0.5) * 12;
      const floatTilt = Math.sin(time * 0.42) * 0.95;

      // Gentle vertical/horizontal scroll parallax
      const maxScroll = Math.max(
        1,
        (document.documentElement.scrollHeight || window.innerHeight) - window.innerHeight
      );
      const scrollRatio = Math.max(0, Math.min(1, smoothScrollY / maxScroll));
      const parallaxY = (scrollRatio - 0.5) * -64;
      const parallaxX = Math.sin(scrollRatio * Math.PI * 1.5) * 18;

      const totalX = parallaxX + floatX;
      const totalY = parallaxY + floatY;
      const totalAngle = floatTilt + smoothTilt;
      const scalePrimary = 1.11 + Math.sin(time * 0.38) * 0.014 + smoothGlow * 0.018;

      if (primaryChainRef.current) {
        primaryChainRef.current.style.transform = `translate3d(${totalX.toFixed(2)}px, ${totalY.toFixed(2)}px, 0) rotate(${totalAngle.toFixed(3)}deg) scale(${scalePrimary.toFixed(4)})`;
      }

      // Soft dreamy depth layer floating smoothly out of phase
      if (echoChainRef.current) {
        const echoX = -floatX * 0.7 + parallaxX * 0.45;
        const echoY = -floatY * 0.6 + parallaxY * 0.55;
        const echoAngle = -floatTilt * 0.75 + smoothTilt * 0.45;
        const echoScale = scalePrimary + 0.05;
        const echoOpacity = 0.14 + smoothGlow * 0.12;
        echoChainRef.current.style.transform = `translate3d(${echoX.toFixed(2)}px, ${echoY.toFixed(2)}px, 0) rotate(${echoAngle.toFixed(3)}deg) scale(${echoScale.toFixed(4)})`;
        echoChainRef.current.style.opacity = echoOpacity.toFixed(3);
      }

      // Calm diagonal blue light sheen gliding slowly across the chains
      if (glowSweepRef.current) {
        const sweep = ((time * 12 + scrollRatio * 110) % 160) - 80;
        glowSweepRef.current.style.transform = `translate3d(${sweep.toFixed(1)}%, 0, 0) rotate(-18deg)`;
        glowSweepRef.current.style.opacity = (0.09 + smoothGlow * 0.14).toFixed(3);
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
      {/* Primary smooth floating glowing chain layer */}
      <div
        ref={primaryChainRef}
        className="chain-backdrop-layer chain-backdrop-primary"
        style={{ backgroundImage: `url('${CHAIN_IMAGE_URL}')` }}
      />

      {/* Soft depth echo layer floating calmly behind */}
      <div
        ref={echoChainRef}
        className="chain-backdrop-layer chain-backdrop-echo"
        style={{ backgroundImage: `url('${CHAIN_IMAGE_URL}')` }}
      />

      {/* Gentle diagonal blue light sheen */}
      <div ref={glowSweepRef} className="chain-backdrop-sweep" />

      {/* Midnight readability scrim so cards and text stay crisp */}
      <div className="chain-backdrop-scrim" />
    </div>
  );
}
