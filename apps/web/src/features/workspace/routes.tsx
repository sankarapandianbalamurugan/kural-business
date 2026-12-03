import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Card, Dialog } from "../../components/ui";
import { useLocale } from "../../i18n/locale";

import { useBusiness } from "../businesses/context";
import { sections } from "./sections";

export function WorkspaceShell() {
  const { locale, changeLocale, t } = useLocale();
  const { activeBusiness } = useBusiness();
  const [actionsOpen, setActionsOpen] = useState(false);
  return (
    <>
      <header className="site-header">
        <Link className="active-shop" to="/businesses">
          <strong>{activeBusiness?.name}</strong>
        </Link>
        <Button onClick={() => changeLocale(locale === "en" ? "ta" : "en")}>
          {t.switchLanguage}
        </Button>
      </header>
      <main>
        <Outlet />
      </main>
      <Button
        primary
        className="floating-action"
        aria-label={t.moreActions}
        aria-haspopup="dialog"
        aria-expanded={actionsOpen}
        onClick={() => setActionsOpen(true)}
      >
        <Icon name="sale" />
      </Button>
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
          <p>{t.billingPending}</p>
        </Dialog>
      )}
    </>
  );
}

export function WorkspacePage({
  section,
}: {
  section: (typeof sections)[number];
}) {
  const { t } = useLocale();
  return (
    <>
      <h1>{t[section.key]}</h1>
      <Card tone={section.key === "home" ? "primary" : "surface"}>
        <h2>{t.foundation}</h2>
        <p>{t[section.description]}</p>
      </Card>
      {section.key === "more" && (
        <Card tone="sage">
          <div className="access-links">
            <Link to="/businesses">{t.selectBusiness}</Link>
            <Link to="/onboarding">{t.createBusiness}</Link>
            <Link to="/language">{t.language}</Link>
            <Link to="/logout">{t.logout}</Link>
          </div>
        </Card>
      )}
    </>
  );
}
