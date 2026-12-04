import { useVoiceCopy } from "../voice/copy";
import { FinanceLinks } from "../finance/Reports";
import { useFinanceCopy } from "../finance/copy";
import { entryKinds } from "../finance/model";
import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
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
  const { pathname } = useLocation();
  const { locale, changeLocale, t } = useLocale();
  const { activeBusiness } = useBusiness();
  const [actionsOpen, setActionsOpen] = useState(false);
  const financialActions =
    finance &&
    (["/", "/parties", "/bills"].includes(pathname) ||
      (voice && pathname === "/items"));
  const canPost =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  return (
    <>
      <header
        className={pathname === "/" ? "site-header home-header" : "site-header"}
      >
        <Link className="active-shop" to="/businesses">
          <strong>{activeBusiness?.name}</strong>
          <Icon name="chevron" />
        </Link>
        <Button onClick={() => changeLocale(locale === "en" ? "ta" : "en")}>
          {t.switchLanguage}
        </Button>
      </header>
      <main>
        <Outlet />
      </main>
      {(!finance || (financialActions && canPost)) && (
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
          <NavLink key={key} to={path} end>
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
            <div className="finance-quick">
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
                    to={`/transactions/new/${kind}`}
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
  if (section.key === "more") {
    return (
      <>
        <h1>{t.more}</h1>
        {(settings || voice) && (
          <Card className="workspace-menu">
            <h2>{locale === "ta" ? "அமைப்புகள்" : "Settings"}</h2>
            {settings && (
              <>
                <Link to="/settings/shop">
                  {locale === "ta" ? "கடை அமைப்புகள்" : "Shop settings"}
                </Link>
                <Link to="/account">
                  {locale === "ta" ? "கணக்கு" : "Account"}
                </Link>
                <Link to="/help">{locale === "ta" ? "உதவி" : "Help"}</Link>
              </>
            )}
            {voice && (
              <Link to="/voice/settings">{voiceLabel("settings")}</Link>
            )}
          </Card>
        )}
        {finance && (
          <>
            <Card className="workspace-menu">
              <Link to="/finance/reports">{label("reports")}</Link>
            </Card>
            <FinanceLinks />
          </>
        )}
        <Card className="workspace-menu">
          <h2>
            {locale === "ta" ? "வியாபாரம் மற்றும் மொழி" : "Business and language"}
          </h2>
          <Link to="/businesses">{t.selectBusiness}</Link>
          <Link to="/onboarding">{t.createBusiness}</Link>
          <Link to="/language">{t.language}</Link>
          <Link to="/logout">{t.logout}</Link>
        </Card>
      </>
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
