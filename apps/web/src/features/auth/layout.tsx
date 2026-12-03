import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../components/ui";
import { useLocale } from "../../i18n/locale";

export function Startup({ message }: { message: string }) {
  const { t } = useLocale();
  return (
    <main className="startup">
      <img src="/kural-logo.png" alt="" width={88} height={88} />
      <h1>{t.app}</h1>
      <p role="status">
        <span className="startup-indicator" aria-hidden="true" />
        {message}
      </p>
    </main>
  );
}

export function AccessScreen({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <main className="access-screen">
      <header className="access-brand">
        <img src="/kural-logo.png" alt="" width={40} height={40} />
        <strong>{t.app}</strong>
        <Link to="/language">{t.language}</Link>
      </header>
      <Card>
        <h1>{title}</h1>
        {children}
      </Card>
    </main>
  );
}
