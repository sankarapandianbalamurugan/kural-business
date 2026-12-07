import { OpeningStockImport } from "../features/catalog/OpeningStockImport";
import {
  ShopSettingsPage,
  AccountPage,
  HelpPage,
} from "../features/settings/SettingsPages";
import { InvoicePage } from "../features/invoices/InvoicePage";
import { VoicePage } from "../features/voice/VoicePage";
import { VoiceSettingsPage } from "../features/voice/VoiceSettings";
import { CostingPage } from "../features/finance/CostingPage";
import { DetailedReports } from "../features/finance/DetailedReports";
import { AnalyticsPage } from "../features/finance/Analytics";
import {
  FinanceSummary,
  Inventory,
  PartyLedger,
} from "../features/finance/Reports";
import { BillsPage, BillDetails } from "../features/finance/Bills";
import { TransactionPage } from "../features/finance/Transaction";
import { PartiesPage } from "../features/catalog/Parties";
import { ItemsPage } from "../features/catalog/Items";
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
import { EmailLogin } from "../features/auth/EmailLogin";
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

function ProtectedSession({
  businesses,
  emailLogin,
}: {
  businesses?: BusinessService;
  emailLogin: boolean;
}) {
  const { state } = useSession();
  const { hasChosen, t } = useLocale();
  const location = useLocation();
  if (state.status === "loading") return <Startup message={t.loading} />;
  if (!hasChosen) return <Navigate to="/language" replace />;
  if (state.status !== "authenticated" || !businesses) {
    return (
      <Navigate
        to={emailLogin ? "/login/email" : "/login"}
        state={{ from: location.pathname }}
        replace
      />
    );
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

export function App({
  services = null,
  emailLogin = false,
}: {
  services?: Services | null;
  emailLogin?: boolean;
}) {
  const { t } = useLocale();
  return (
    <SessionProvider service={services?.auth ?? null}>
      <Routes>
        <Route path="/splash" element={<Splash />} />
        <Route path="/language" element={<LanguageSelection />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route element={<AuthFlow />}>
          <Route
            path="/login"
            element={<MobileLogin emailLogin={emailLogin} />}
          />
          {emailLogin && <Route path="/login/email" element={<EmailLogin />} />}
          <Route path="/verify" element={<OtpVerification />} />
        </Route>
        <Route
          element={
            <ProtectedSession
              businesses={services?.businesses}
              emailLogin={emailLogin}
            />
          }
        >
          <Route path="/onboarding" element={<BusinessOnboarding />} />
          <Route path="/businesses" element={<BusinessSelection />} />
          {services?.settings && (
            <Route
              path="/account"
              element={<AccountPage service={services.settings} />}
            />
          )}
          <Route path="/logout" element={<LogoutRoute />} />
          <Route element={<RequireBusiness />}>
            <Route
              element={
                <WorkspaceShell
                  voice={Boolean(services?.voice)}
                  finance={Boolean(services?.finance && services.catalog)}
                />
              }
            >
              {services?.catalog && (
                <Route
                  path="/recycle-bin"
                  element={
                    <PartiesPage
                      service={services.catalog}
                      finance={services.finance}
                      recycle
                    />
                  }
                />
              )}
              {sections.map((section) => (
                <Route
                  key={section.key}
                  path={section.path}
                  element={
                    services?.finance && section.key === "home" ? (
                      <AnalyticsPage
                        service={services.finance}
                        invoices={Boolean(services.invoices)}
                      />
                    ) : services?.finance && section.key === "bills" ? (
                      <BillsPage
                        service={services.finance}
                        invoices={Boolean(services.invoices)}
                      />
                    ) : services?.catalog && section.key === "parties" ? (
                      <PartiesPage
                        service={services.catalog}
                        finance={services.finance}
                        invoices={Boolean(services.invoices)}
                      />
                    ) : services?.catalog && section.key === "items" ? (
                      <ItemsPage
                        service={services.catalog}
                        settings={services.settings}
                        finance={services.finance}
                      />
                    ) : (
                      <WorkspacePage
                        section={section}
                        settings={Boolean(services?.settings)}
                        voice={Boolean(services?.voice)}
                        finance={Boolean(services?.finance)}
                      />
                    )
                  }
                />
              ))}
              {services?.finance && (
                <Route
                  path="/finance/reports"
                  element={<AnalyticsPage service={services.finance} report />}
                />
              )}
              {services?.finance && (
                <Route
                  path="/bills/:id"
                  element={
                    <BillDetails
                      service={services.finance}
                      invoices={Boolean(services.invoices)}
                    />
                  }
                />
              )}
              {services?.settings && (
                <Route
                  path="/settings/shop"
                  element={<ShopSettingsPage service={services.settings} />}
                />
              )}
              <Route
                path="/help"
                element={
                  <HelpPage accountAvailable={Boolean(services?.settings)} />
                }
              />
              {services?.voice && services.catalog && (
                <>
                  <Route
                    path="/voice"
                    element={
                      <VoicePage
                        service={services.voice}
                        catalog={services.catalog}
                      />
                    }
                  />
                  <Route
                    path="/voice/settings"
                    element={<VoiceSettingsPage service={services.voice} />}
                  />
                </>
              )}
              {services?.invoices && services.finance && (
                <Route
                  path="/bills/:id/invoice"
                  element={
                    <InvoicePage
                      settings={services.settings}
                      service={services.invoices}
                      finance={services.finance}
                    />
                  }
                />
              )}
              {services?.finance && services.catalog && (
                <Route
                  path="/items/opening-stock-import"
                  element={<OpeningStockImport service={services.catalog} />}
                />
              )}
              {services?.finance && services.catalog && (
                <>
                  <Route
                    path="/finance/report-details"
                    element={
                      <DetailedReports
                        service={services.finance}
                        catalog={services.catalog}
                      />
                    }
                  />
                  <Route
                    path="/finance/costing"
                    element={<CostingPage service={services.finance} />}
                  />

                  <Route
                    path="/finance/summary"
                    element={<FinanceSummary service={services.finance} />}
                  />
                  <Route
                    path="/finance/inventory"
                    element={
                      <Inventory
                        service={services.finance}
                        catalog={services.catalog}
                      />
                    }
                  />
                  <Route
                    path="/finance/ledger"
                    element={
                      <PartyLedger
                        invoices={Boolean(services.invoices)}
                        service={services.finance}
                        catalog={services.catalog}
                      />
                    }
                  />
                </>
              )}
              {services?.finance && services.catalog && (
                <Route
                  path="/transactions/new/:kind"
                  element={
                    <TransactionPage
                      voiceEnabled={Boolean(services.voice)}
                      settings={services.settings}
                      service={services.finance}
                      catalog={services.catalog}
                    />
                  }
                />
              )}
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
