import { useState } from 'react';
import { Lock, Mail, ArrowRight, UserPlus } from 'lucide-react';

interface AuthPanelProps {
  mode: 'login' | 'register';
  loading: boolean;
  error: string | null;
  onSubmit: (email: string, password: string) => Promise<void>;
  onToggleMode: () => void;
}

export function AuthPanel(props: AuthPanelProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <section className="auth-panel">
      <div className="eyebrow">Connected Finance</div>
      <h1>Private Ledger</h1>
      <p className="auth-copy">
        A restrained front end for the finance backend. Sign in or create a local account
        to open the live dashboard and Plaid controls.
      </p>

      <form
        className="auth-form"
        onSubmit={async (event) => {
          event.preventDefault();
          await props.onSubmit(email, password);
        }}
      >
        <label>
          <span className="input-label">
            <Mail size={14} strokeWidth={1.8} />
            Email
          </span>
          <input
            autoComplete="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />
        </label>

        <label>
          <span className="input-label">
            <Lock size={14} strokeWidth={1.8} />
            Password
          </span>
          <input
            autoComplete={props.mode === 'login' ? 'current-password' : 'new-password'}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={props.mode === 'login' ? 'Enter your password' : 'At least 12 characters'}
            required
            minLength={props.mode === 'login' ? 8 : 12}
          />
        </label>

        {props.error ? <div className="inline-error">{props.error}</div> : null}

        <button className="primary-button" type="submit" disabled={props.loading}>
          {props.loading ? (
            'Working...'
          ) : props.mode === 'login' ? (
            <>
              Sign In
              <ArrowRight size={15} strokeWidth={2} />
            </>
          ) : (
            <>
              Create Account
              <UserPlus size={15} strokeWidth={2} />
            </>
          )}
        </button>
      </form>

      <div className="auth-toggle">
        <button className="text-button" type="button" onClick={props.onToggleMode}>
          {props.mode === 'login'
            ? 'Need a local account? Register here.'
            : 'Already have an account? Sign in.'}
        </button>
      </div>
    </section>
  );
}
