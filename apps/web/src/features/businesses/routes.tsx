import { markFormSaved } from "../../app/FormNavigationGuard";
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useNavigate } from "react-router-dom";
import { Button, Field } from "../../components/ui";
import { useLocale } from "../../i18n/locale";
import { categories, type Category } from "../../lib/services";
import { AccessScreen, Startup } from "../auth/layout";
import { useSession } from "../auth/session";
import { normalizeIndianMobile } from "../auth/phone";
import { useBusiness } from "./context";
import {
  forgetOnboardingRequest,
  onboardingRequest,
} from "./onboardingRequest";

export function RequireBusiness() {
  const { t } = useLocale();
  const { status, activeBusiness, businesses, refresh } = useBusiness();
  if (status === "loading") return <Startup message={t.businessLoading} />;
  if (status === "error")
    return (
      <AccessScreen title={t.selectBusiness}>
        <p role="alert">{t.businessLoadError}</p>
        <Button onClick={() => refresh()}>{t.retry}</Button>
        <p>
          <Link to="/logout">{t.logout}</Link>
        </p>
      </AccessScreen>
    );
  if (businesses.length === 0) return <Navigate to="/onboarding" replace />;
  if (!activeBusiness) return <Navigate to="/businesses" replace />;
  return <Outlet key={activeBusiness.id} />;
}

export function BusinessOnboarding() {
  const { t, locale } = useLocale();
  const { service, refresh, status, businesses } = useBusiness();
  const { state } = useSession();
  const navigate = useNavigate();
  const busy = useRef(false);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<
    "onboardingInvalid" | "onboardingError" | null
  >(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedForm = event.currentTarget;
    if (busy.current || status !== "ready") return;
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "").trim();
    const shopName = read("shopName");
    const ownerName = read("ownerName");
    const category = categories.find((value) => value === read("category")) as
      Category | undefined;
    const phone = read("phone")
      ? normalizeIndianMobile(read("phone"))
      : undefined;
    const gstin = read("gstin").toUpperCase();
    if (
      !shopName ||
      !ownerName ||
      !category ||
      phone === null ||
      (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin))
    ) {
      setError("onboardingInvalid");
      return;
    }
    const input = {
      shopName,
      ownerName,
      category,
      phone,
      gstin,
      address: read("address"),
      email: read("email"),
      language: locale,
    };

    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const fingerprint = JSON.stringify([
        shopName,
        ownerName,
        category,
        phone ?? "",
        gstin,
        input.address,
        input.email,
      ]);
      const userId = state.status === "authenticated" ? state.userId : "";
      const storageKey = `kural-production:onboarding:${userId}`;
      const persisted = userId
        ? await onboardingRequest(storageKey, fingerprint)
        : null;
      if (request.current?.fingerprint !== fingerprint)
        request.current = { fingerprint, id: persisted ?? crypto.randomUUID() };
      const id = await service.create(input, request.current.id);
      forgetOnboardingRequest(storageKey, request.current.id);
      markFormSaved(submittedForm);
      refresh(id);
      navigate("/", { replace: true });
    } catch {
      setError("onboardingError");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  if (status === "loading") return <Startup message={t.businessLoading} />;
  if (status === "error")
    return (
      <AccessScreen title={t.onboarding}>
        <p role="alert">{t.businessLoadError}</p>
        <Button onClick={() => refresh()}>{t.retry}</Button>
        <p>
          <Link to="/logout">{t.logout}</Link>
        </p>
      </AccessScreen>
    );
  return (
    <AccessScreen title={t.onboarding}>
      <form onSubmit={submit}>
        <fieldset disabled={pending}>
          <Field
            label={t.shopName}
            name="shopName"
            required
            maxLength={120}
            autoComplete="organization"
          />
          <Field
            label={t.ownerName}
            name="ownerName"
            required
            maxLength={100}
            autoComplete="name"
          />
          <label className="field">
            {t.category}
            <select
              aria-label={t.category}
              name="category"
              required
              defaultValue=""
            >
              <option value="" disabled>
                {t.chooseCategory}
              </option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {t[`category_${category}`]}
                </option>
              ))}
            </select>
          </label>
          <Field
            label={t.shopPhone}
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={22}
          />
          <Field
            label={t.shopAddress}
            name="address"
            autoComplete="street-address"
            maxLength={300}
          />
          <Field
            label={t.shopEmail}
            name="email"
            autoComplete="email"
            type="email"
            maxLength={254}
          />
          <Field
            label={t.gstin}
            name="gstin"
            maxLength={15}
            autoCapitalize="characters"
          />
          {error && (
            <p className="access-error" role="alert">
              {t[error]}
            </p>
          )}
          <Button type="submit" primary className="access-submit">
            {pending ? t.working : t.createBusiness}
          </Button>
        </fieldset>
      </form>
      <div className="access-links">
        {businesses.length > 0 && (
          <Link to="/businesses">{t.selectBusiness}</Link>
        )}
        <Link to="/logout">{t.logout}</Link>
      </div>
    </AccessScreen>
  );
}

export function BusinessSelection() {
  const { t } = useLocale();
  const { businesses, activeBusiness, status, select, refresh } = useBusiness();
  const navigate = useNavigate();
  if (status === "loading") return <Startup message={t.businessLoading} />;
  if (status === "ready" && !businesses.length)
    return <Navigate to="/onboarding" replace />;
  return (
    <AccessScreen title={t.selectBusiness}>
      {status === "error" ? (
        <>
          <p role="alert">{t.businessLoadError}</p>
          <Button onClick={() => refresh()}>{t.retry}</Button>
        </>
      ) : (
        <ul className="business-list">
          {businesses.map((business) => (
            <li key={business.id}>
              <Button
                primary={business.id === activeBusiness?.id}
                onClick={() => {
                  select(business.id);
                  navigate("/", { replace: true });
                }}
              >
                {business.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="access-links">
        {status === "ready" && <Link to="/onboarding">{t.createBusiness}</Link>}
        <Link to="/logout">{t.logout}</Link>
      </div>
    </AccessScreen>
  );
}
