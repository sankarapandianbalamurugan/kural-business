import { Link, Route, Routes } from "react-router-dom";
import {
  LanguageSelection,
  LogoutRoute,
  MobileLogin,
  OtpVerification,
  RequireSession,
  Splash,
} from "../features/auth/routes";
import {
  BusinessOnboarding,
  BusinessSelection,
} from "../features/businesses/routes";
import { WorkspacePage, WorkspaceShell } from "../features/workspace/routes";
import { sections } from "../features/workspace/sections";
import { useLocale } from "../i18n/locale";
import type { AuthState } from "../lib/services";

export function App({
  auth = { status: "unavailable" },
}: {
  auth?: AuthState;
}) {
  const { t } = useLocale();
  return (
    <Routes>
      <Route element={<WorkspaceShell />}>
        {sections.map((section) => (
          <Route
            key={section.key}
            path={section.path}
            element={<WorkspacePage section={section} />}
          />
        ))}
      </Route>
      <Route path="/splash" element={<Splash />} />
      <Route path="/language" element={<LanguageSelection />} />
      <Route path="/login" element={<MobileLogin />} />
      <Route path="/verify" element={<OtpVerification />} />
      <Route element={<RequireSession auth={auth} />}>
        <Route path="/onboarding" element={<BusinessOnboarding />} />
        <Route path="/businesses" element={<BusinessSelection />} />
        <Route path="/logout" element={<LogoutRoute />} />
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
  );
}
