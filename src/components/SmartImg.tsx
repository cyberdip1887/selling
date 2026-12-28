import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { getCachedMediaUrl, isFirestoreMediaRef, resolveMediaUrl } from '../lib/storeDb';

interface SmartImgProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
}

export function SmartImg({ src, onLoad, onError, ...rest }: SmartImgProps) {
  const [resolved, setResolved] = useState<string>(() => getCachedMediaUrl(src));

  useEffect(() => {
    let active = true;
    if (!src) {
      setResolved('');
      return;
    }
    if (!isFirestoreMediaRef(src)) {
      setResolved(src);
      return;
    }
    const cached = getCachedMediaUrl(src);
    if (cached) {
      setResolved(cached);
      return;
    }
    setResolved('');
    void resolveMediaUrl(src).then((url) => {
      if (active) setResolved(url);
    });
    return () => {
      active = false;
    };
  }, [src]);

  if (!resolved) {
    return null;
  }

  return <img src={resolved} onLoad={onLoad} onError={onError} {...rest} />;
}
