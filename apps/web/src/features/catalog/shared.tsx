import { Button, Card } from "../../components/ui";
import { useCatalogCopy } from "./copy";

export function Search({
  value,
  change,
  label,
  clear,
}: {
  value: string;
  change(value: string): void;
  label: string;
  clear: string;
}) {
  return (
    <div className="catalog-search">
      <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </svg>
      <input
        aria-label={label}
        placeholder={label}
        type="search"
        value={value}
        onChange={(event) => change(event.target.value)}
      />
      {value && (
        <Button aria-label={clear} onClick={() => change("")}>
          ×
        </Button>
      )}
    </div>
  );
}

export function RecordsState({
  status,
  retry,
}: {
  status: "loading" | "ready" | "error";
  retry(): void;
}) {
  const { label, t } = useCatalogCopy();
  if (status === "ready") return null;
  return (
    <Card>
      {status === "loading" ? (
        <p role="status">{label("loading")}</p>
      ) : (
        <>
          <p role="alert">{label("loadError")}</p>
          <Button onClick={retry}>{t.retry}</Button>
        </>
      )}
    </Card>
  );
}
