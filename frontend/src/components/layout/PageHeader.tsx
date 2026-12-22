import type { ReactNode } from 'react';

export function PageHeader({ title }: { title: ReactNode }) {
  return <h1 className="sr-only">{title}</h1>;
}

export function PageToolbar({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {actions && <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
