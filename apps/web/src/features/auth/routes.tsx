import { markFormSaved } from "../../app/FormNavigationGuard";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
} from "react-router-dom";
import { Button, Dialog, Field } from "../../components/ui";
import { useLocale, type Locale } from "../../i18n/locale";
import type { en } from "../../i18n/en";
import { useBusiness } from "../businesses/context";
import { sections } from "../workspace/sections";
import { AccessScreen, Startup } from "./layout";
import {
  authError,
  isOtp,
  normalizeIndianMobile,
  resendDelayMs,
} from "./phone";
import { useSession } from "./session";

export function Splash() {
  const { t } = useLocale();
  const { state } = useSession();
  if (state.status === "loading") return <Startup message={t.loading} />;
  return <Navigate to="/" replace />;
}

export function LanguageSelection() {
  const { t, locale, hasChosen, changeLocale } = useLocale();
  const navigate = useNavigate();
  function choose(value: Locale) {
    changeLocale(value);
    navigate("/", { replace: true });
  }
  return (
    <AccessScreen title={t.language}>
      <div className="access-options">
        <Button
          primary={locale === "en" && hasChosen}
          lang="en"
          onClick={() => choose("en")}
        >
          English
        </Button>
        <Button
          primary={locale === "ta" && hasChosen}
          lang="ta"
          onClick={() => choose("ta")}
        >
          தமிழ்
        </Button>
      </div>
      {hasChosen && <Link to="/">{t.back}</Link>}
    </AccessScreen>
  );
}

type Challenge = { phone: string; resendAt: number };
type ChallengeContext = {
  challenge: Challenge | null;
  setChallenge(value: Challenge): void;
};

export function AuthFlow() {
  const { state, retry } = useSession();
  const { hasChosen, t } = useLocale();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const location = useLocation();
  const requested: unknown = location.state?.from;
  const destination = sections.some((section) => section.path === requested)
    ? String(requested)
    : "/";
  if (state.status === "loading") return <Startup message={t.loading} />;
  if (!hasChosen) return <Navigate to="/language" replace />;
  if (state.status === "authenticated")
    return <Navigate to={destination} replace />;
  if (state.status === "error")
    return (
      <AccessScreen title={t.login}>
        <p role="alert">{t.sessionError}</p>
        <Button onClick={retry}>{t.retry}</Button>
      </AccessScreen>
    );
  return (
    <Outlet context={{ challenge, setChallenge } satisfies ChallengeContext} />
  );
}

export function MobileLogin({ emailLogin = false }: { emailLogin?: boolean }) {
  const { t } = useLocale();
  const { service } = useSession();
  const { challenge, setChallenge } = useOutletContext<ChallengeContext>();
  const navigate = useNavigate();
  const location = useLocation();
  const [phone, setPhone] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<keyof typeof en | null>(null);
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedForm = event.currentTarget;
    if (!service || busy.current) return;
    const normalized = normalizeIndianMobile(phone);
    if (!normalized) return setError("phoneInvalid");
    if (challenge?.phone === normalized && challenge.resendAt > Date.now()) {
      markFormSaved(submittedForm);
      navigate("/verify", { state: location.state });
      return;
    }
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await service.requestOtp(normalized);
      markFormSaved(submittedForm);
      setChallenge({ phone: normalized, resendAt: Date.now() + resendDelayMs });
      navigate("/verify", { state: location.state });
    } catch (failure) {
      setError(authError(failure, "send"));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <AccessScreen title={t.login}>
      {service ? (
        <p>{t.loginDescription}</p>
      ) : (
        <p role="status">{t.loginUnavailable}</p>
      )}
      <form data-no-draft onSubmit={submit}>
        <div className="phone-field">
          <span aria-hidden="true">+91</span>
          <Field
            label={t.phone}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            required
            maxLength={22}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            disabled={!service || pending}
          />
        </div>
        {error && (
          <p className="access-error" role="alert">
            {t[error]}
          </p>
        )}
        <Button
          className="access-submit"
          primary
          type="submit"
          disabled={!service || pending}
        >
          {pending ? t.working : t.getOtp}
        </Button>
      </form>
      <div className="access-links">
        {emailLogin && (
          <Link to="/login/email" state={location.state}>
            {t.emailLogin}
          </Link>
        )}
        <Link to="/terms">{t.terms}</Link>
        <Link to="/privacy">{t.privacy}</Link>
      </div>
    </AccessScreen>
  );
}

export function OtpVerification() {
  const { t } = useLocale();
  const { service } = useSession();
  const { challenge, setChallenge } = useOutletContext<ChallengeContext>();
  const location = useLocation();
  const [code, setCode] = useState("");
  const [now, setNow] = useState(Date.now);
  const [pending, setPending] = useState<"verify" | "send" | null>(null);
  const [error, setError] = useState<keyof typeof en | null>(null);
  const [resent, setResent] = useState(false);
  const busy = useRef(false);
  const deadline = challenge?.resendAt ?? 0;
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (remaining === 0) return;
    const timeout = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timeout);
  }, [remaining, now]);

  if (!challenge || !service)
    return <Navigate to="/login" state={location.state} replace />;
  const phone = challenge.phone;
  const auth = service;
  async function run(action: "verify" | "send") {
    if (busy.current || (action === "send" && Date.now() < deadline)) return;
    if (action === "verify" && !isOtp(code)) return setError("otpInvalid");
    busy.current = true;
    setPending(action);
    setError(null);
    setResent(false);
    function startCooldown() {
      const sentAt = Date.now();
      setNow(sentAt);
      setChallenge({ phone, resendAt: sentAt + resendDelayMs });
    }
    try {
      if (action === "verify") {
        await auth.verifyOtp(phone, code);
      } else {
        await auth.requestOtp(phone);
        startCooldown();
        setCode("");
        setResent(true);
      }
    } catch (failure) {
      const message = authError(failure, action);
      if (action === "send" && message === "otpRateLimit") startCooldown();
      setError(message);
    } finally {
      busy.current = false;
      setPending(null);
    }
  }
  return (
    <AccessScreen title={t.otp}>
      <p>
        {t.otpDescription} <bdi>{phone}</bdi>
      </p>
      <form
        data-no-draft
        onSubmit={(event) => {
          event.preventDefault();
          void run("verify");
        }}
      >
        <Field
          label={t.otpCode}
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          maxLength={6}
          required
          disabled={pending !== null}
          onChange={(event) =>
            setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))
          }
          onPaste={(event) => {
            event.preventDefault();
            setCode(
              event.clipboardData
                .getData("text")
                .replace(/[^0-9]/g, "")
                .slice(0, 6),
            );
          }}
        />
        {error && (
          <p className="access-error" role="alert">
            {t[error]}
          </p>
        )}
        {resent && <p role="status">{t.resendSuccess}</p>}
        <Button
          className="access-submit"
          type="submit"
          primary
          disabled={pending !== null}
        >
          {pending === "verify" ? t.working : t.verifyOtp}
        </Button>
      </form>
      <div className="access-links">
        <Button
          disabled={remaining > 0 || pending !== null}
          onClick={() => void run("send")}
        >
          {pending === "send"
            ? t.working
            : remaining > 0
              ? `${t.resendOtp} (${remaining}s)`
              : t.resendOtp}
        </Button>
        {pending === null && (
          <Link to="/login" state={location.state}>
            {t.changeMobile}
          </Link>
        )}
      </div>
    </AccessScreen>
  );
}

export function LogoutRoute() {
  const navigate = useNavigate();
  return (
    <LogoutDialog onDismiss={() => navigate("/more", { replace: true })} />
  );
}

export function LogoutDialog({ onDismiss }: { onDismiss: () => void }) {
  const { t, locale } = useLocale();
  const { service } = useSession();
  const { forget } = useBusiness();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<keyof typeof en | null>(null);
  const dismiss = () => {
    if (!pending) onDismiss();
  };
  const busy = useRef(false);
  async function logout() {
    if (!service || busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await service.signOut();
      forget();
    } catch (failure) {
      setError(authError(failure, "logout"));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <Dialog
      title={locale === "ta" ? "வெளியேறவா?" : "Log out?"}
      closeLabel={t.back}
      onClose={dismiss}
      dismissible={!pending}
    >
      <p>
        {locale === "ta"
          ? "உங்கள் கணக்கிலிருந்து வெளியேற விரும்புகிறீர்களா?"
          : "Are you sure you want to log out of your account?"}
      </p>
      {error && <p role="alert">{t[error]}</p>}
      <Button
        primary
        className="access-submit destructive"
        disabled={pending}
        onClick={() => void logout()}
      >
        {pending ? t.working : t.logout}
      </Button>
      <Button disabled={pending} onClick={dismiss}>
        {locale === "ta" ? "ரத்து செய்க" : "Cancel"}
      </Button>
    </Dialog>
  );
}

export function LegalPage({ kind }: { kind: "terms" | "privacy" }) {
  const { t } = useLocale();
  const location = useLocation();
  return (
    <AccessScreen title={t[kind]}>
      <p>{t[kind === "terms" ? "termsDraft" : "privacyDraft"]}</p>
      <Link to="/login" state={location.state}>
        {t.login}
      </Link>
    </AccessScreen>
  );
}
