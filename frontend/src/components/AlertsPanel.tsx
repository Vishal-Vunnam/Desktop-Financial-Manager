import {
  AlertTriangle,
  AlertOctagon,
  Info,
  ShieldCheck,
} from 'lucide-react';
import type { AlertResult } from '../types';

const severityIcons = {
  critical: AlertOctagon,
  warning: AlertTriangle,
  info: Info,
} as const;

interface AlertsPanelProps {
  alerts: AlertResult[];
}

export function AlertsPanel({ alerts }: AlertsPanelProps) {
  const activeAlerts = alerts.filter((alert) => alert.triggered && alert.message);

  if (activeAlerts.length === 0) {
    return (
      <div className="empty-state">
        <ShieldCheck size={20} strokeWidth={1.5} className="icon-empty" />
        All clear. No active alerts right now.
      </div>
    );
  }

  return (
    <div className="stack-list">
      {activeAlerts.map((alert) => {
        const Icon = severityIcons[alert.severity as keyof typeof severityIcons] ?? Info;
        return (
          <article className={`alert-card alert-card--${alert.severity}`} key={alert.alertId}>
            <div className="alert-badge">
              <Icon size={13} strokeWidth={2} />
              {alert.severity}
            </div>
            <p>{alert.message}</p>
          </article>
        );
      })}
    </div>
  );
}
