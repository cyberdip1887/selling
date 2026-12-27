import { useEffect, useState } from 'react';
import { Menu, ShieldCheck, Sparkles, X } from 'lucide-react';

export type ActiveRoute = 'catalog' | 'detail' | 'reviews' | 'rules' | 'sold-out' | 'admin';

interface HeaderProps {
  activeRoute: ActiveRoute;
  activeSection?: 'reviews' | 'escrow' | 'handoff' | null;
  adminAuthenticated?: boolean;
  soldOutCount?: number;
  onNavigateCatalog: () => void;
  onNavigateReviews: () => void;
  onNavigateRules: () => void;
  onNavigateSection: (section: 'reviews' | 'escrow' | 'handoff') => void;
  onNavigateSoldOut: () => void;
  onNavigateAdmin: () => void;
}

export function Header({
  activeRoute,
  activeSection,
  adminAuthenticated,
  soldOutCount = 0,
  onNavigateCatalog,
  onNavigateReviews,
  onNavigateRules,
  onNavigateSection,
  onNavigateSoldOut,
  onNavigateAdmin,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }
    if (mobileMenuOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [mobileMenuOpen]);

  const navClass = (isActive: boolean) =>
    isActive
      ? 'relative px-3.5 py-2 rounded-lg bg-card-elevated text-cyan border border-cyan/45 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer'
      : 'relative px-3.5 py-2 rounded-lg border border-transparent text-text-secondary hover:text-text-primary hover:bg-card/80 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer';

  const mobileNavClass = (isActive: boolean) =>
    isActive
      ? 'w-full text-left px-4 py-2.5 rounded-lg bg-card-elevated text-cyan border border-cyan/35 cursor-pointer flex items-center justify-between'
      : 'w-full text-left px-4 py-2.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-card cursor-pointer flex items-center justify-between';

  const handleAction = (fn: () => void) => {
    setMobileMenuOpen(false);
    fn();
  };

  return (
    <header className="sticky top-0 z-40 px-3 sm:px-4 md:px-8 pt-3 pb-1 pointer-events-none">
      <div className="pointer-events-auto max-w-[1440px] mx-auto px-3.5 sm:px-5 h-16 rounded-2xl bg-bg-secondary/85 backdrop-blur-xl border border-cyan/30 shadow-[0_14px_38px_rgba(0,0,0,0.55),0_0_24px_rgba(0,200,255,0.12)] flex items-center justify-between gap-4">
        {/* Brand */}
        <button
          type="button"
          onClick={() => handleAction(onNavigateCatalog)}
          className="flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan rounded-lg text-left cursor-pointer shrink-0"
        >
          <img
            src="/assets/aistudio/WhatsApp_Image_2026-12-27_at_3.07.49_PM_3da35dd2.jpeg"
            alt="Deep and Musu X FF Store logo"
            className="w-10 h-10 rounded-lg object-cover border border-cyan/50 transition-transform duration-150 group-hover:scale-105 shadow-[0_0_16px_rgba(0,200,255,0.35)] shrink-0"
          />
          <span className="flex flex-col">
            <span className="font-headline text-title-md text-text-primary tracking-tight leading-tight whitespace-nowrap">
              DEEP &amp; MUSU X FF
            </span>
            <span className="font-label text-label-sm text-cyan leading-tight whitespace-nowrap">
              VERIFIED MARKETPLACE
            </span>
          </span>
        </button>

        {/* Desktop Nav */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleAction(onNavigateCatalog)}
            className={navClass(activeRoute === 'catalog' && !activeSection)}
          >
            <span className="font-label text-label-lg">Browse IDs</span>
          </button>
          <button
            type="button"
            onClick={() => handleAction(onNavigateReviews)}
            className={navClass(activeRoute === 'reviews')}
          >
            <span className="font-label text-label-lg">Verified Reviews</span>
          </button>
          <button
            type="button"
            onClick={() => handleAction(onNavigateRules)}
            className={navClass(activeRoute === 'rules')}
          >
            <span className="font-label text-label-lg">Rules</span>
          </button>
          <button
            type="button"
            onClick={() => handleAction(onNavigateSoldOut)}
            className={
              activeRoute === 'sold-out'
                ? 'relative px-3.5 py-2 rounded-lg bg-danger/20 text-dark-error border border-danger/55 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5'
                : 'relative px-3.5 py-2 rounded-lg border border-transparent text-text-secondary hover:text-dark-error hover:bg-danger/10 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5'
            }
          >
            <span className="font-label text-label-lg">Sold Out</span>
            {soldOutCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-danger text-white font-mono text-[10px] leading-none font-bold tabular-nums">
                {soldOutCount}
              </span>
            )}
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-success/15 border border-success/40 text-success whitespace-nowrap shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="font-label text-label-sm">ESCROW PROTECTED</span>
          </span>

          {activeRoute === 'admin' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan to-purple text-bg-main font-label text-label-sm font-bold shadow-[0_0_16px_rgba(0,200,255,0.3)] whitespace-nowrap shrink-0">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{adminAuthenticated ? 'Admin Active' : 'Admin Portal'}</span>
            </span>
          )}

          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-cyan/30 bg-card text-text-primary hover:border-cyan transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="pointer-events-auto md:hidden max-w-[1440px] mx-auto mt-2 rounded-2xl border border-cyan/25 bg-bg-secondary/95 backdrop-blur-xl px-4 py-3 shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => handleAction(onNavigateCatalog)}
              className={mobileNavClass(activeRoute === 'catalog' && !activeSection)}
            >
              <span className="font-label text-label-lg">Browse IDs</span>
            </button>
            <button
              type="button"
              onClick={() => handleAction(onNavigateReviews)}
              className={mobileNavClass(activeRoute === 'reviews')}
            >
              <span className="font-label text-label-lg">Verified Reviews</span>
            </button>
            <button
              type="button"
              onClick={() => handleAction(onNavigateRules)}
              className={mobileNavClass(activeRoute === 'rules')}
            >
              <span className="font-label text-label-lg">Rules</span>
            </button>
            <button
              type="button"
              onClick={() => handleAction(onNavigateSoldOut)}
              className={
                activeRoute === 'sold-out'
                  ? 'w-full text-left px-4 py-2.5 rounded-lg bg-danger/20 text-dark-error border border-danger/45 cursor-pointer flex items-center justify-between'
                  : 'w-full text-left px-4 py-2.5 rounded-lg text-text-secondary hover:text-dark-error hover:bg-danger/10 cursor-pointer flex items-center justify-between'
              }
            >
              <span className="font-label text-label-lg">Sold Out</span>
              {soldOutCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-danger text-white font-mono text-[11px] font-bold tabular-nums">
                  {soldOutCount}
                </span>
              )}
            </button>

            {activeRoute === 'admin' && (
              <button
                type="button"
                onClick={() => handleAction(onNavigateAdmin)}
                className={mobileNavClass(true)}
              >
                <span className="font-label text-label-lg">Admin Portal</span>
                <Sparkles className="w-4 h-4 text-purple" aria-hidden="true" />
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
