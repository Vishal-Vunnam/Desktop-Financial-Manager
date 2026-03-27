import { Clock, Sparkles } from 'lucide-react';
import type { InsightHistory } from '../types';
import { formatDateTime } from '../lib/format';

interface InsightPanelProps {
  insight: string | null;
  generatedAt: string | null;
  history: InsightHistory[];
}

export function InsightPanel({ insight, generatedAt, history }: InsightPanelProps) {
  return (
    <section className="insight-panel">
      {generatedAt ? (
        <div className="timestamp">
          <Clock size={13} strokeWidth={1.8} className="icon-inline" />
          {formatDateTime(generatedAt)}
        </div>
      ) : null}

      <p className="insight-copy">
        {insight ? (
          insight
        ) : (
          <span className="insight-placeholder">
            <Sparkles size={16} strokeWidth={1.5} className="icon-inline" />
            Generate or wait for the first weekly insight to see the AI summary here.
          </span>
        )}
      </p>

      {history.length > 0 ? (
        <div className="history-strip">
          {history.slice(0, 3).map((entry) => (
            <article className="history-chip" key={entry.id}>
              <strong>{entry.weekEnding}</strong>
              <span>{entry.insightText.slice(0, 96)}...</span>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
