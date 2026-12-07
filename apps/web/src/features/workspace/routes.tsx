import { WorkspaceBack } from "../../components/workspaceBack";
import { SectionHeader } from "../../components/SectionHeader";
import { LogoutDialog } from "../auth/routes";
import { useVoiceCopy } from "../voice/copy";
import { FinanceLinks } from "../finance/Reports";
import { useFinanceCopy } from "../finance/copy";
import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Card, Dialog } from "../../components/ui";
import { useLocale } from "../../i18n/locale";

import { useBusiness } from "../businesses/context";
import { sections } from "./sections";

export function WorkspaceShell({
  finance = false,
}: {
  finance?: boolean;
  voice?: boolean;
}) {
  const { locale } = useFinanceCopy();
  const { pathname, search, state } = useLocation();
  const saved = (state?.transactionSaved ?? state?.itemSaved) as
    string | undefined;
  const savedBill = state?.transactionSavedId as string | undefined;
  const [dismissed, setDismissed] = useState<string>();
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setDismissed(saved), 4500);
    return () => clearTimeout(timer);
  }, [saved]);
  const { t } = useLocale();
  const navigate = useNavigate();
  const secondary = !sections.some((section) => section.path === pathname);
  const activeForm =
    pathname.startsWith("/transactions/") ||
    new URLSearchParams(search).has("form");
  const party = new URLSearchParams(search).get("party");
  const { activeBusiness } = useBusiness();
  const [actionsOpen, setActionsOpen] = useState(false);
  const financialActions =
    finance &&
    (["/", "/parties", "/bills", "/items"].includes(pathname) ||
      /^\/bills\/[^/]+$/.test(pathname));
  const showAction =
    !activeForm &&
    (financialActions || (!finance && !secondary && pathname !== "/more"));
  const back = secondary
    ? {
        label: locale === "ta" ? "பின்னால்" : "Back",
        onClick: () => {
          if (window.history.state?.idx > 0) navigate(-1);
          else
            navigate(
              pathname.startsWith("/bills/") ||
                pathname.startsWith("/transactions/")
                ? "/bills"
                : pathname.startsWith("/items/")
                  ? "/items"
                  : "/more",
            );
        },
      }
    : null;
  const actionLabel = finance
    ? locale === "ta"
      ? "புதிய விற்பனை"
      : "Add New Sale"
    : t.moreActions;
  const canPost =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  return (
    <>
      {pathname === "/" && (
        <header className="site-header home-header">
          <Link className="active-shop" to="/businesses">
            <strong>{activeBusiness?.name}</strong>
            <Icon name="chevron" />
          </Link>
        </header>
      )}
      <WorkspaceBack.Provider value={back}>
        <main
          className={
            pathname === "/"
              ? "workspace-content"
              : "workspace-content reference-workspace"
          }
          data-secondary={secondary || undefined}
        >
          <Outlet />
        </main>
      </WorkspaceBack.Provider>
      {showAction && (!finance || canPost) && (
        <Button
          primary
          className="floating-action"
          aria-label={actionLabel}
          aria-haspopup={finance ? undefined : "dialog"}
          aria-expanded={finance ? undefined : actionsOpen}
          onClick={() =>
            finance
              ? navigate(
                  `/transactions/new/sale${party ? "?party=" + encodeURIComponent(party) : ""}`,
                )
              : setActionsOpen(true)
          }
        >
          <Icon name="plus" />
          <span>{actionLabel}</span>
        </Button>
      )}
      {!secondary && (
        <nav className="dock" aria-label={t.navigation}>
          {sections.map(({ key, path }) => (
            <NavLink key={key} to={path} end>
              <Icon name={key} />
              <span>{t[key]}</span>
            </NavLink>
          ))}
        </nav>
      )}
      {saved && saved !== dismissed && (
        <p className="workspace-save-toast" role="status">
          {state?.itemSaved
            ? locale === "ta"
              ? "பொருள் சேமிக்கப்பட்டது"
              : "Item saved"
            : locale === "ta"
              ? "பரிவர்த்தனை சேமிக்கப்பட்டது"
              : "Transaction saved"}
          {" · "}
          {savedBill ? (
            <Link to={`/bills/${encodeURIComponent(savedBill)}`}>{saved}</Link>
          ) : (
            saved
          )}
        </p>
      )}
      {actionsOpen && (
        <Dialog
          title={t.moreActions}
          closeLabel={t.close}
          sheet
          onClose={() => setActionsOpen(false)}
        >
          <p>{t.billingPending}</p>
        </Dialog>
      )}
    </>
  );
}

function MenuLink({
  to,
  icon,
  children,
}: {
  to: string;
  icon: Parameters<typeof Icon>[0]["name"];
  children: string;
}) {
  return (
    <Link className="reference-menu-row" to={to}>
      <span className="reference-menu-icon">
        <Icon name={icon} />
      </span>
      <strong>{children}</strong>
      <Icon name="chevron" />
    </Link>
  );
}

export function WorkspacePage({
  section,
  finance,
  settings,
  voice,
}: {
  finance?: boolean;
  settings?: boolean;
  voice?: boolean;
  section: (typeof sections)[number];
}) {
  const { t, locale } = useLocale();
  const { label: voiceLabel } = useVoiceCopy();
  const { label } = useFinanceCopy();
  const [logout, setLogout] = useState(false);
  const { activeBusiness } = useBusiness();
  const canPost =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  if (section.key === "more") {
    return (
      <section className="reference-more">
        <SectionHeader title={t.more} />
        {settings && activeBusiness && (
          <div className="reference-shop-card">
            <span className="catalog-avatar" aria-hidden="true">
              {activeBusiness.name.trim().slice(0, 2).toLocaleUpperCase()}
            </span>
            <span>
              <strong>{activeBusiness.name}</strong>
            </span>
            <Link className="button" to="/settings/shop">
              {activeBusiness.role === "owner"
                ? locale === "ta"
                  ? "திருத்து"
                  : "Edit"
                : locale === "ta"
                  ? "கடை அமைப்புகள்"
                  : "Shop settings"}
            </Link>
          </div>
        )}
        {(settings || voice) && (
          <>
            <h2>{locale === "ta" ? "அமைப்புகள்" : "Settings"}</h2>
            <Card className="reference-menu">
              {voice && (
                <MenuLink to="/voice" icon="mic">
                  {voiceLabel("entry")}
                </MenuLink>
              )}
              {voice && (
                <MenuLink to="/voice/settings" icon="mic">
                  {voiceLabel("settings")}
                </MenuLink>
              )}
              {settings && (
                <>
                  <MenuLink to="/account" icon="parties">
                    {locale === "ta" ? "கணக்கு" : "Account"}
                  </MenuLink>
                  <MenuLink to="/help" icon="more">
                    {locale === "ta" ? "உதவி" : "Help"}
                  </MenuLink>
                </>
              )}
            </Card>
          </>
        )}
        {finance && (
          <>
            <h2>{label("reports")}</h2>
            <Card className="reference-menu">
              <MenuLink to="/finance/reports" icon="bills">
                {label("reports")}
              </MenuLink>
              <MenuLink to="/finance/report-details?report=alerts" icon="items">
                {label("stockAlerts")}
              </MenuLink>
            </Card>
            {canPost && (
              <Card className="reference-menu">
                <MenuLink
                  to="/transactions/new/opening-customer"
                  icon="incoming"
                >
                  {label("opening-customer")}
                </MenuLink>
                <MenuLink
                  to="/transactions/new/opening-supplier"
                  icon="outgoing"
                >
                  {label("opening-supplier")}
                </MenuLink>
                <MenuLink to="/transactions/new/opening_stock" icon="items">
                  {label("opening_stock")}
                </MenuLink>
                <MenuLink to="/transactions/new/apply_advance" icon="wallet">
                  {label("apply_advance")}
                </MenuLink>
              </Card>
            )}
            <FinanceLinks />
          </>
        )}
        <h2>
          {locale === "ta" ? "வியாபாரம் மற்றும் மொழி" : "Business and language"}
        </h2>
        <Card className="reference-menu">
          <MenuLink to="/businesses" icon="home">
            {t.selectBusiness}
          </MenuLink>
          <MenuLink to="/onboarding" icon="plus">
            {t.createBusiness}
          </MenuLink>
          <MenuLink to="/language" icon="more">
            {t.language}
          </MenuLink>
          {settings && (
            <MenuLink to="/terms" icon="bills">
              {locale === "ta" ? "விதிமுறைகள்" : "Terms & Conditions"}
            </MenuLink>
          )}
          {settings && (
            <MenuLink to="/privacy" icon="bills">
              {locale === "ta" ? "தனியுரிமை" : "Privacy Policy"}
            </MenuLink>
          )}
          <MenuLink to="/recycle-bin" icon="trash">
            {locale === "ta" ? "மீட்புப் பெட்டி" : "Recycle Bin"}
          </MenuLink>
          <Button
            className="reference-menu-row reference-logout"
            onClick={() => setLogout(true)}
          >
            <span className="reference-menu-icon">
              <Icon name="outgoing" />
            </span>
            <strong>{t.logout}</strong>
            <Icon name="chevron" />
          </Button>
          {logout && <LogoutDialog onDismiss={() => setLogout(false)} />}
        </Card>
      </section>
    );
  }
  return (
    <>
      <SectionHeader title={t[section.key]} />
      <Card tone={section.key === "home" ? "primary" : "surface"}>
        <h2>{t.foundation}</h2>
        <p>{t[section.description]}</p>
      </Card>
      {finance && section.key === "home" && <FinanceLinks />}
    </>
  );
}
