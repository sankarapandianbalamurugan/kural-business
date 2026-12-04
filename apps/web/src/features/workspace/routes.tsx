import { LogoutDialog } from "../auth/routes";
import { useVoiceCopy } from "../voice/copy";
import { FinanceLinks } from "../finance/Reports";
import { useFinanceCopy } from "../finance/copy";
import { entryKinds } from "../finance/model";
import { useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useBeforeUnload,
} from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Card, Dialog } from "../../components/ui";
import { useLocale } from "../../i18n/locale";

import { useBusiness } from "../businesses/context";
import { sections } from "./sections";

export function WorkspaceShell({
  finance = false,
  voice = false,
}: {
  finance?: boolean;
  voice?: boolean;
}) {
  const { label: voiceLabel } = useVoiceCopy();
  const { label } = useFinanceCopy();
  const { pathname, search, key } = useLocation();
  const dirty = useRef<string | null>(null);
  const { locale, t } = useLocale();
  const leaveMessage =
    locale === "ta"
      ? "சேமிக்காத மாற்றங்கள் இழக்கப்படலாம். வெளியேறவா?"
      : "Leave this form? Unsaved changes may be lost.";
  useBeforeUnload((event) => {
    if (dirty.current === key && document.querySelector("main form")) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  function allowLeave() {
    return (
      dirty.current !== key ||
      !document.querySelector("main form") ||
      window.confirm(leaveMessage)
    );
  }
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
    (["/", "/parties", "/bills"].includes(pathname) ||
      pathname === "/items" ||
      /^\/bills\/[^/]+$/.test(pathname));
  const canPost =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  return (
    <>
      <header
        className={
          pathname === "/"
            ? "site-header home-header"
            : "site-header reference-header"
        }
      >
        {secondary && (
          <Button
            title={t.back}
            aria-label={t.back}
            onClick={() => {
              if (!allowLeave()) return;
              if (window.history.state?.idx > 0) navigate(-1);
              else
                navigate(
                  pathname.startsWith("/bills/") ||
                    pathname.startsWith("/transactions/")
                    ? "/bills"
                    : "/more",
                );
            }}
          >
            <Icon name="back" />
          </Button>
        )}
        <Link
          className="active-shop"
          to="/businesses"
          onClick={(event) => {
            if (!allowLeave()) event.preventDefault();
          }}
        >
          <strong>{activeBusiness?.name}</strong>
          <Icon name="chevron" />
        </Link>
      </header>
      <main
        className={pathname === "/" ? undefined : "reference-workspace"}
        onChangeCapture={(event) => {
          if (
            event.target instanceof HTMLElement &&
            event.target.closest("form")
          )
            dirty.current = key;
        }}
      >
        <Outlet />
      </main>
      {!activeForm && (!finance || (financialActions && canPost)) && (
        <Button
          primary
          className="floating-action"
          aria-label={t.moreActions}
          aria-haspopup="dialog"
          aria-expanded={actionsOpen}
          onClick={() => setActionsOpen(true)}
        >
          <Icon name="plus" />
          <span>{finance ? label("sale") : t.moreActions}</span>
        </Button>
      )}
      <nav className="dock" aria-label={t.navigation}>
        {sections.map(({ key, path }) => (
          <NavLink
            key={key}
            to={path}
            end
            onClick={(event) => {
              if (!allowLeave()) event.preventDefault();
            }}
          >
            <Icon name={key} />
            <span>{t[key]}</span>
          </NavLink>
        ))}
      </nav>
      {actionsOpen && (
        <Dialog
          title={t.moreActions}
          closeLabel={t.close}
          sheet
          onClose={() => setActionsOpen(false)}
        >
          {financialActions && canPost ? (
            <div
              className={
                pathname === "/"
                  ? "finance-quick"
                  : "finance-quick reference-quick"
              }
            >
              {voice && (
                <Link
                  className="button primary quick-voice"
                  to="/voice"
                  onClick={() => setActionsOpen(false)}
                >
                  <Icon name="mic" />
                  {voiceLabel("entry")}
                </Link>
              )}
              {entryKinds
                .filter((kind) => kind !== "reversal")
                .map((kind) => (
                  <Link
                    className={kind === "sale" ? "button primary" : "button"}
                    key={kind}
                    to={`/transactions/new/${kind}${kind === "sale" && party ? "?party=" + encodeURIComponent(party) : ""}`}
                    onClick={() => setActionsOpen(false)}
                  >
                    {label(kind)}
                  </Link>
                ))}
            </div>
          ) : (
            <p>{t.billingPending}</p>
          )}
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
  const { activeBusiness } = useBusiness();
  const [logout, setLogout] = useState(false);
  if (section.key === "more") {
    return (
      <section className="reference-more">
        <h1>{t.more}</h1>
        {settings && (
          <Link className="reference-shop-card" to="/settings/shop">
            <span className="catalog-avatar" aria-hidden="true">
              {Array.from(activeBusiness?.name ?? "")[0]?.toUpperCase()}
            </span>
            <span>
              <strong>{activeBusiness?.name}</strong>
              <small>
                {locale === "ta" ? "கடை அமைப்புகள்" : "Shop settings"}
              </small>
            </span>
            <Icon name="chevron" />
          </Link>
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
      <h1>{t[section.key]}</h1>
      <Card tone={section.key === "home" ? "primary" : "surface"}>
        <h2>{t.foundation}</h2>
        <p>{t[section.description]}</p>
      </Card>
      {finance && section.key === "home" && <FinanceLinks />}
    </>
  );
}
