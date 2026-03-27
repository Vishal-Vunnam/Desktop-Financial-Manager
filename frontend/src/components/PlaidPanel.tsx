import { useEffect, useMemo, useState } from 'react';
import { usePlaidLink } from 'react-plaid-link';
import {
  Link2,
  FlaskConical,
  RefreshCw,
  Building2,
  Unplug,
} from 'lucide-react';

import type { PlaidItemSummary } from '../types';

interface PlaidPanelProps {
  isSandbox: boolean;
  linkToken: string | null;
  loadingLinkToken: boolean;
  plaidError: string | null;
  plaidItems: PlaidItemSummary[];
  onCreateLinkToken: () => Promise<void>;
  onExchangePublicToken: (publicToken: string) => Promise<void>;
  onCreateSandboxItem: () => Promise<void>;
  onRefreshSandboxItem: (itemId: string) => Promise<void>;
}

interface PlaidLinkLauncherProps {
  linkToken: string;
  onExchangePublicToken: (publicToken: string) => Promise<void>;
  onExitMessage: (message: string | null) => void;
}

function PlaidLinkLauncher(props: PlaidLinkLauncherProps) {
  const linkConfig = useMemo(
    () => ({
      token: props.linkToken,
      onSuccess: (publicToken: string) => {
        props.onExitMessage(null);
        void props.onExchangePublicToken(publicToken);
      },
      onExit: (error: { display_message?: string; error_message?: string } | null) => {
        if (error) {
          props.onExitMessage(
            error.display_message ?? error.error_message ?? 'Plaid Link exited',
          );
        }
      },
    }),
    [props.linkToken, props.onExchangePublicToken, props.onExitMessage],
  );

  const { open, ready } = usePlaidLink(linkConfig);

  useEffect(() => {
    if (ready) {
      open();
    }
  }, [open, ready]);

  return null;
}

export function PlaidPanel(props: PlaidPanelProps) {
  const [linkExitMessage, setLinkExitMessage] = useState<string | null>(null);

  return (
    <section className="plaid-panel">
      {props.linkToken ? (
        <PlaidLinkLauncher
          linkToken={props.linkToken}
          onExchangePublicToken={props.onExchangePublicToken}
          onExitMessage={setLinkExitMessage}
        />
      ) : null}

      <div className="timestamp">
        <FlaskConical size={13} strokeWidth={1.8} className="icon-inline" />
        {props.isSandbox ? 'Sandbox mode' : 'Production environment'}
      </div>

      <div className="plaid-actions">
        <button
          className="primary-button"
          type="button"
          disabled={props.loadingLinkToken}
          onClick={() => void props.onCreateLinkToken()}
        >
          <Link2 size={15} strokeWidth={2} />
          {props.loadingLinkToken ? 'Preparing Link...' : 'Connect With Plaid'}
        </button>

        {props.isSandbox ? (
          <button
            className="ghost-button"
            type="button"
            onClick={() => void props.onCreateSandboxItem()}
          >
            <FlaskConical size={14} strokeWidth={2} />
            Quick Sandbox Seed
          </button>
        ) : null}
      </div>

      {props.plaidError ? <div className="banner banner--error">{props.plaidError}</div> : null}
      {linkExitMessage ? <div className="banner">{linkExitMessage}</div> : null}

      {props.plaidItems.length === 0 ? (
        <div className="empty-state">
          <Unplug size={20} strokeWidth={1.5} className="icon-empty" />
          No institutions connected yet. Use Plaid Link or seed a sandbox bank to get started.
        </div>
      ) : (
        <div className="stack-list">
          {props.plaidItems.map((item) => (
            <article className="list-card" key={item.id}>
              <div className="list-card-left">
                <span className="list-icon">
                  <Building2 size={18} strokeWidth={1.6} />
                </span>
                <div>
                  <h3>{item.institutionName}</h3>
                  <p>
                    {item.status}
                    {item.lastSyncedAt
                      ? ` · Last sync ${new Date(item.lastSyncedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="topbar-actions">
                {props.isSandbox ? (
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => void props.onRefreshSandboxItem(item.id)}
                  >
                    <RefreshCw size={14} strokeWidth={2} />
                    Refresh
                  </button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
