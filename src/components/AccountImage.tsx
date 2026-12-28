import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { FreeFireAccount } from '../shared/types';
import { SmartImg } from './SmartImg';

interface AccountImageProps {
  account: FreeFireAccount;
  srcOverride?: string;
  altOverride?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function AccountImage({
  account,
  srcOverride,
  altOverride,
  className = 'w-full h-full object-cover market-card-img',
  loading = 'lazy',
}: AccountImageProps) {
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const src = srcOverride || account.imageUrl;

  if (hasError) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br ${account.fallbackGradient} flex flex-col items-center justify-center gap-2 p-6 text-center`}
      >
        <Crosshair className="w-10 h-10 text-cyan opacity-80" aria-hidden="true" />
        <span className="font-headline text-title-md text-text-primary">{account.title}</span>
        <span className="font-mono text-mono-sm text-cyan tabular-nums">
          UID #{account.uid} · {account.server}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-bg-secondary overflow-hidden">
      {!isLoaded && <div className="absolute inset-0 skeleton-shimmer" aria-hidden="true" />}
      <SmartImg
        key={src}
        src={src}
        alt={altOverride || account.imageAlt}
        loading={loading}
        referrerPolicy="no-referrer"
        onLoad={() => setIsLoaded(true)}
        onError={() => {
          setHasError(true);
          setIsLoaded(true);
        }}
        className={`${className} ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}
