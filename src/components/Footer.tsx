interface FooterProps {
  onNavigateCatalog: () => void;
  onNavigateDetail: () => void;
  onNavigateHandoff: () => void;
  onNavigateAdmin: () => void;
}

export function Footer({
  onNavigateCatalog,
  onNavigateDetail,
  onNavigateHandoff,
  onNavigateAdmin,
}: FooterProps) {
  return (
    <footer className="bg-bg-secondary border-t border-cyan/20 mt-auto">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
          <span className="font-headline text-label-lg text-text-primary shrink-0">
            DEEP &amp; MUSU X FF STORE
          </span>
          <span className="font-body text-body-sm text-text-secondary">
            Verified Free Fire Account Marketplace
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-5">
          <button
            type="button"
            onClick={onNavigateCatalog}
            className="text-text-secondary hover:text-cyan transition-colors cursor-pointer whitespace-nowrap font-body text-body-sm"
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={onNavigateDetail}
            className="text-text-secondary hover:text-cyan transition-colors cursor-pointer whitespace-nowrap font-body text-body-sm"
          >
            Account Detail
          </button>
          <button
            type="button"
            onClick={onNavigateHandoff}
            className="text-text-secondary hover:text-cyan transition-colors cursor-pointer whitespace-nowrap font-body text-body-sm"
          >
            WhatsApp Desk
          </button>
          <a
            href="/admin"
            onClick={(e) => {
              e.preventDefault();
              onNavigateAdmin();
            }}
            className="text-text-secondary/65 hover:text-cyan transition-colors cursor-pointer whitespace-nowrap font-body text-body-sm"
          >
            Admin
          </a>
        </div>
      </div>
    </footer>
  );
}
