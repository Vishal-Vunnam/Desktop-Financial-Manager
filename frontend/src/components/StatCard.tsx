import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string;
  tone?: 'default' | 'positive' | 'warning';
  meta?: ReactNode;
  icon?: ReactNode;
}

export function StatCard({ label, value, tone = 'default', meta, icon }: StatCardProps) {
  return (
    <article className={`stat-card stat-card--${tone}`}>
      <div className="stat-label">
        {icon ? <span className="stat-icon">{icon}</span> : null}
        {label}
      </div>
      <div className="stat-value">{value}</div>
      {meta ? <div className="stat-meta">{meta}</div> : null}
    </article>
  );
}
