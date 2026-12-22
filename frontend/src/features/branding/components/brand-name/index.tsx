import { useBranding } from '../../hooks/useBranding';

export function BrandName({ className }: { className?: string }) {
  const { name } = useBranding();
  return <span className={className} data-testid="brand-name">{name}</span>;
}
