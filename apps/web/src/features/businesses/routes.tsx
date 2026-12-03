import { Card } from "../../components/ui";
import { useLocale } from "../../i18n/locale";
import { useBusiness } from "./context";

export function BusinessOnboarding() {
  const { t } = useLocale();
  return (
    <main>
      <h1>{t.onboarding}</h1>
      <Card>
        <p>{t.businessUnavailable}</p>
      </Card>
    </main>
  );
}

export function BusinessSelection() {
  const { t } = useLocale();
  const { businesses } = useBusiness();
  return (
    <main>
      <h1>{t.selectBusiness}</h1>
      <Card>
        {businesses.length ? (
          <ul>
            {businesses.map((business) => (
              <li key={business.id}>{business.name}</li>
            ))}
          </ul>
        ) : (
          <p>{t.businessUnavailable}</p>
        )}
      </Card>
    </main>
  );
}
