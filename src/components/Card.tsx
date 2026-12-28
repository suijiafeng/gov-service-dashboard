import { ReactNode } from 'react';

interface CardProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({ title, action, children, className = '' }: CardProps) {
  return (
    <div className={`card-shell relative flex min-h-0 flex-col overflow-hidden rounded-lg border border-[color:var(--gov-border)] bg-[var(--gov-bg-panel)] ${className}`}>
      <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-[color:var(--gov-border)] px-3 py-1 min-[1101px]:h-9 min-[1101px]:flex-nowrap min-[1101px]:py-0">
        <h2 className="truncate text-sm font-semibold tracking-normal text-[var(--gov-text-primary)]">{title}</h2>
        {action && <div className="ml-auto shrink-0 pl-1">{action}</div>}
      </div>
      <div className="card-body min-h-0 min-w-0 flex-1 overflow-hidden p-3">
        {children}
      </div>
    </div>
  );
}
