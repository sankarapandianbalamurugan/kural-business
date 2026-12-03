import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import {
  AuthFlow,
  LanguageSelection,
  LegalPage,
  LogoutRoute,
  MobileLogin,
  OtpVerification,
  Splash,
} from "../features/auth/routes";
import { Startup } from "../features/auth/layout";
import { SessionProvider } from "../features/auth/SessionProvider";
import { useSession } from "../features/auth/session";
import { BusinessProvider } from "../features/businesses/BusinessProvider";
import {
  BusinessOnboarding,
  BusinessSelection,
  RequireBusiness,
} from "../features/businesses/routes";
import { WorkspacePage, WorkspaceShell } from "../features/workspace/routes";
import { sections } from "../features/workspace/sections";
import { useLocale } from "../i18n/locale";
import type { BusinessService, Services } from "../lib/services";

function ProtectedSession({ businesses }: { businesses?: BusinessService }) {
  const { state } = useSession();
  const { hasChosen, t } = useLocale();
  const location = useLocation();
  if (state.status === "loading") return <Startup message={t.loading} />;
  if (!hasChosen) return <Navigate to="/language" replace />;
  if (state.status !== "authenticated" || !businesses) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return (
    <BusinessProvider
      key={state.userId}
      userId={state.userId}
      service={businesses}
    >
      <Outlet />
    </BusinessProvider>
  );
}

export function App({ services = null }: { services?: Services | null }) {
  const { t } = useLocale();
  return (
    <SessionProvider service={services?.auth ?? null}>
      <Routes>
        <Route path="/splash" element={<Splash />} />
        <Route path="/language" element={<LanguageSelection />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route element={<AuthFlow />}>
          <Route path="/login" element={<MobileLogin />} />
          <Route path="/verify" element={<OtpVerification />} />
        </Route>
        <Route element={<ProtectedSession businesses={services?.businesses} />}>
          <Route path="/onboarding" element={<BusinessOnboarding />} />
          <Route path="/businesses" element={<BusinessSelection />} />
          <Route path="/logout" element={<LogoutRoute />} />
          <Route element={<RequireBusiness />}>
            <Route element={<WorkspaceShell />}>
              {sections.map((section) => (
                <Route
                  key={section.key}
                  path={section.path}
                  element={<WorkspacePage section={section} />}
                />
              ))}
            </Route>
          </Route>
        </Route>
        <Route
          path="*"
          element={
            <main>
              <h1>{t.missing}</h1>
              <Link to="/">{t.back}</Link>
            </main>
          }
        />
      </Routes>
    </SessionProvider>
  );
}
