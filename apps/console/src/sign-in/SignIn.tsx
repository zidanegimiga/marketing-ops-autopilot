import { type FormEvent, useState } from "react";
import styles from "./SignIn.module.css";

export interface SignInProps {
  readonly onSignIn: (token: string) => void;
  // Shown when an earlier token was refused.
  readonly refused: boolean;
}

export function SignIn({ onSignIn, refused }: SignInProps) {
  const [token, setToken] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = token.trim();
    if (trimmed !== "") {
      onSignIn(trimmed);
    }
  }

  return (
    <main className={styles.page}>
      <form className={styles.form} onSubmit={submit}>
        <h1 className={styles.title}>Halden Roofing operations</h1>
        <p className={styles.help}>
          Paste the console token, <code>CONSOLE_API_TOKEN</code> in the service's <code>.env</code>
          . It is kept until this tab closes.
        </p>
        {refused && (
          <p className={styles.refused} role="alert">
            That token was refused. Check it matches the service.
          </p>
        )}
        <label className={styles.label}>
          Console token
          <input
            className={styles.input}
            type="password"
            autoComplete="off"
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
        </label>
        <button className={styles.button} type="submit" disabled={token.trim() === ""}>
          Sign in
        </button>
      </form>
    </main>
  );
}
