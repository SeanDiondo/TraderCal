import { useState } from 'react';
import styles from './styles/Auth.module.css';

interface PasswordFieldProps {
  id: 'password' | 'confirmPassword';
  autoComplete: 'current-password' | 'new-password';
  value: string;
  onChange: (value: string) => void;
}

export default function PasswordField({ id, autoComplete, value, onChange }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const confirm = id === 'confirmPassword';
  const action = `${visible ? 'Hide' : 'Show'} ${confirm ? 'confirmation password' : 'password'}`;
  const hint = autoComplete === 'new-password' && !confirm;

  return (
    <div className={styles.formGroup}>
      <label htmlFor={id}>{confirm ? 'Confirm password' : 'Password'}</label>
      <div className={styles.passwordField}>
        <input
          type={visible ? 'text' : 'password'}
          id={id}
          name={id}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          placeholder={confirm ? 'Repeat your password' : hint ? 'Create a password' : 'Enter your password'}
          aria-describedby={hint ? 'password-hint' : undefined}
          value={value}
          onChange={event => onChange(event.target.value)}
          required
          className={styles.input}
        />
        <button
          type="button"
          className={styles.reveal}
          aria-label={action}
          title={action}
          aria-controls={id}
          onMouseDown={event => event.preventDefault()}
          onClick={() => setVisible(current => !current)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {visible ? (
              <path d="M3 3l18 18M10 5.2A11 11 0 0 1 22 12a17 17 0 0 1-3 4M6 6.5A16 16 0 0 0 2 12q4 7 10 7a11 11 0 0 0 5-1.2M10 10a3 3 0 0 0 4 4" />
            ) : (
              <>
                <path d="M2 12Q6 5 12 5t10 7q-4 7-10 7T2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
      {hint && <small id="password-hint" className={styles.hint}>Use at least 8 characters.</small>}
    </div>
  );
}
