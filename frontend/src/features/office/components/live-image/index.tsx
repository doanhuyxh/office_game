import { useEffect, useState } from 'react';

export function LiveImage({ src, alt }: { src: string; alt: string }) {
  const [shown, setShown] = useState(src);
  useEffect(() => {
    if (src === shown) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => { if (!cancelled) setShown(src); };
    img.src = src;
    return () => { cancelled = true; };
  }, [src, shown]);
  return <img src={shown} alt={alt} data-testid="office-screen-live-img" />;
}
