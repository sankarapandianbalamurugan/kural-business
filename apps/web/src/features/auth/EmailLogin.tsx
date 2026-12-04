import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, Field } from "../../components/ui";
import type { en } from "../../i18n/en";
import { useLocale } from "../../i18n/locale";
import { AccessScreen } from "./layout";
import { authError } from "./phone";
import { useSession } from "./session";

export function EmailLogin() {
  const { t } = useLocale();
  const { service } = useSession();
  const { state } = useLocation();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<keyof typeof en | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!service || busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    if (!email || !password) return;

    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await service.signInWithPassword(email, password);
      form.reset();
    } catch (failure) {
      setError(authError(failure, "password"));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <AccessScreen title={t.emailLogin}>
      <p>{service ? t.emailLoginDescription : t.emailLoginUnavailable}</p>
      <form data-no-draft onSubmit={submit}>
        <fieldset disabled={!service || pending}>
          <Field
            label={t.emailAddress}
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
          />
          <Field
            label={t.password}
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
          {error && (
            <p className="access-error" role="alert">
              {t[error]}
            </p>
          )}
          <Button className="access-submit" primary type="submit">
            {pending ? t.working : t.signIn}
          </Button>
        </fieldset>
      </form>
      <div className="access-links">
        {pending || (
          <Link to="/login" state={state}>
            {t.login}
          </Link>
        )}
        <Link to="/terms">{t.terms}</Link>
        <Link to="/privacy">{t.privacy}</Link>
      </div>
    </AccessScreen>
  );
}
