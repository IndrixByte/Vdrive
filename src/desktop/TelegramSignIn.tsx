import { VaultArtwork } from "../components/VaultArtwork";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Eye, EyeOff, ExternalLink, ShieldCheck } from "lucide-react";
import { localCountry, normalizePhone, PhoneField } from "./PhoneField";

const screens = {
  resume: ["Unlock Vdrive", "Your encrypted Telegram session is saved locally. Enter your Vdrive vault passphrase to continue.", "Unlock vault", "resume"],
  login: ["Connect Telegram", "Enter your API credentials and Telegram phone number.", "Send code", "connect"],
  code: ["Verify your number", "Enter the sign-in code Telegram sent you.", "Verify code", "verify"],
  two: ["Two-step verification", "Enter your Telegram two-step verification password.", "Sign in", "verify"],
  check: ["Check Saved Messages", "Look for your existing encrypted vault before creating a new one.", "Check again", "check"],
  create: ["Create your vault", "Keep your passphrase and the VdriveVaultV1 message. You’ll need both to recover your files.", "Create vault", "unlock"],
  unlock: ["Vault locked", "Your encrypted file list and vault key were cleared from memory. Enter your Vdrive passphrase to unlock this session.", "Unlock vault", "unlock"],
} as const;

export type SignInPhase = keyof typeof screens;

const fields = {
  resume: [["passphrase", "Vault passphrase", "password"]],
  login: [["id", "API ID", "text"], ["hash", "API hash", "password"]],
  code: [["code", "Sign-in code", "text"]],
  two: [["two", "Telegram password", "password"]],
  check: [],
  unlock: [["passphrase", "Vault passphrase", "password"]],
  create: [["passphrase", "Vault passphrase", "password"], ["confirm", "Confirm passphrase", "password"]],
} as const;

function Field({ field: [key, label, type] }: { field: readonly [string, string, string] }) {
  const [show, setShow] = useState(false);
  return (
    <div className="vd-field">
      <label htmlFor={`vd-signin-${key}`}>{label}</label>
      <span className={`vd-field-entry${type === "password" ? " vd-field-secret" : ""}`}>
        <input className="vd-input" id={`vd-signin-${key}`} name={key} type={show ? "text" : type} required
          autoComplete={key === "code" ? "one-time-code" : "off"}
          spellCheck={false} autoCapitalize="none"
          inputMode={key === "id" || key === "code" ? "numeric" : undefined}
          minLength={key === "passphrase" ? 12 : undefined} />
        {type === "password" && (
          <button className="vd-icon" type="button" aria-label={`${show ? "Hide" : "Show"} ${label}`}
            onClick={() => setShow(!show)}>
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </span>
    </div>
  );
}

function ApiGuide({ onClose }: { onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="vd-auth-card vd-guide" aria-labelledby="vd-guide-title">
      <button className="vd-text-button" onClick={onClose}><ArrowLeft size={16} /> Back to sign-in</button>
      <h1 id="vd-guide-title" ref={heading} tabIndex={-1}>Get your Telegram API keys</h1>
      <ol>
        <li><strong>Sign in at my.telegram.org</strong><span>Use your Telegram phone number and the code Telegram sends you.</span></li>
        <li><strong>Open API development tools</strong><span>If you need to register an app, enter a title and short name, select Desktop, and create the application.</span></li>
        <li><strong>Copy the API ID and API hash</strong><span>Find both values in App configuration, then come back and paste them into Vdrive.</span></li>
      </ol>
      <a className="vd-button vd-primary" href="https://my.telegram.org/" target="_blank" rel="noopener noreferrer">
        Open my.telegram.org <ExternalLink size={16} />
      </a>
      <p className="vd-guide-note"><ShieldCheck size={16} aria-hidden="true" /> Keep your API hash private.</p>
    </section>
  );
}

export function TelegramSignIn({ phase, busy, status, run }: {
  phase: SignInPhase;
  busy: boolean;
  status: ReactNode;
  run: (op: string, args?: Record<string, string>) => void;
}) {
  const [guide, setGuide] = useState(false);
  const [region, setRegion] = useState(localCountry);
  const [phone, setPhone] = useState("");
  const [invalid, setInvalid] = useState(false);
  const guideButton = useRef<HTMLButtonElement>(null);
  const [title, description, action, operation] = screens[phase];
  const canShowGuide = phase === "login" || phase === "code" || phase === "two";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const args = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (phase === "login") {
      const number = normalizePhone(phone, region);
      if (!number) {
        setInvalid(true);
        document.getElementById("vd-phone")?.focus();
        return;
      }
      args.phone = number;
    } else {
      form.reset();
    }
    run(operation, args);
  }

  return (
    <main className="vd-auth-page">
      <div className="vd-auth-shell">
        <aside className="vd-auth-feature">
          <VaultArtwork />
          <div>
            <h2>Your private drive</h2>
            <p>Encrypted on this Mac.<br />Stored in your Telegram Saved Messages.</p>
          </div>
        </aside>
        <section className="vd-auth-card" hidden={guide && canShowGuide}>
          <h1>{title}</h1>
          <p>{description}</p>
          <form key={phase} onSubmit={submit} autoComplete="off">
            {fields[phase].map((field) => <Field key={field[0]} field={field} />)}
            {phase === "login" && (
              <PhoneField region={region} value={phone} invalid={invalid}
                onRegion={(country) => { setRegion(country); setInvalid(false); }}
                onValue={(value) => { setPhone(value); setInvalid(false); }} />
            )}
            <button disabled={busy} type="submit" className="vd-button vd-primary">
              {action} <ArrowRight size={17} />
            </button>
          </form>
          {canShowGuide && (
            <button className="vd-text-button" type="button" ref={guideButton} onClick={() => setGuide(true)}>
              <BookOpen size={16} /> How to get your API ID and hash
            </button>
          )}
          <div className="vd-auth-status" role="status">{status}</div>
        </section>
        {guide && canShowGuide && (
          <ApiGuide onClose={() => {
            setGuide(false);
            requestAnimationFrame(() => guideButton.current?.focus());
          }} />
        )}
      </div>
    </main>
  );
}
