import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { Button, Card, Field } from "../../components/ui";
import { useLocale } from "../../i18n/locale";
import type { AuthState } from "../../lib/services";

export function RequireSession({ auth }: { auth: AuthState }) {
  const location = useLocation();
  const { t } = useLocale();
  if (auth.status === "loading")
    return (
      <main>
        <p role="status">{t.loading}</p>
      </main>
    );
  if (auth.status !== "authenticated")
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return <Outlet />;
}

export function Splash() {
  const { t } = useLocale();
  return (
    <main>
      <Card tone="primary">
        <h1>{t.app}</h1>
        <Link className="button" to="/language">
          {t.continue}
        </Link>
      </Card>
    </main>
  );
}

export function LanguageSelection() {
  const { t, locale, changeLocale } = useLocale();
  return (
    <main>
      <h1>{t.language}</h1>
      <Card>
        <div className="flex flex-wrap gap-2">
          <Button
            primary={locale === "en"}
            aria-pressed={locale === "en"}
            onClick={() => changeLocale("en")}
          >
            English
          </Button>
          <Button
            primary={locale === "ta"}
            aria-pressed={locale === "ta"}
            onClick={() => changeLocale("ta")}
          >
            தமிழ்
          </Button>
        </div>
        <p>
          <Link to="/login">{t.continue}</Link>
        </p>
        <Link to="/">{t.back}</Link>
      </Card>
    </main>
  );
}

export function MobileLogin() {
  const { t } = useLocale();
  return (
    <main>
      <h1>{t.login}</h1>
      <Card>
        <p role="status">{t.loginUnavailable}</p>
        <Field label={t.phone} type="tel" autoComplete="tel" disabled />
        <Link to="/">{t.back}</Link>
      </Card>
    </main>
  );
}

export function OtpVerification() {
  const { t } = useLocale();
  return (
    <main>
      <h1>{t.otp}</h1>
      <Card>
        <p>{t.otpUnavailable}</p>
        <Link to="/login">{t.login}</Link>
      </Card>
    </main>
  );
}

export function LogoutRoute() {
  const { t } = useLocale();
  return (
    <main>
      <h1>{t.logout}</h1>
      <Card>
        <p>{t.logoutUnavailable}</p>
      </Card>
    </main>
  );
}
