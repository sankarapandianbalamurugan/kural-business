import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Dialog, Field } from "../../components/ui";
import type { SettingsService } from "../settings/service";
import { useCatalogCopy } from "./copy";
import { PriceFields } from "./Items";
import { readItem, type Item } from "./model";
import type { CatalogService } from "./service";

export function CreateItemDialog({
  name,
  shop,
  catalog,
  settings,
  close,
  created,
}: {
  name: string;
  shop: string;
  catalog: CatalogService;
  settings?: SettingsService;
  close(): void;
  created(item: Item): void;
}) {
  const { t, locale, label } = useCatalogCopy();
  const [inclusive, setInclusive] = useState<boolean | null>(
    settings ? null : true,
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [insertedName, setInsertedName] = useState("");
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);

  useEffect(() => {
    if (!settings) return;
    const controller = new AbortController();
    void settings.defaults(shop, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setInclusive(value.inclusive);
      },
      () => {
        if (!controller.signal.aborted) setError("defaults");
      },
    );
    return () => controller.abort();
  }, [settings, shop]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || inclusive === null) return;
    const input = readItem(new FormData(event.currentTarget));
    if (!input) {
      setError("invalid");
      return;
    }
    busy.current = true;
    setPending(true);
    setError("");
    try {
      if (!insertedName) {
        await catalog.createItems(shop, [input]);
        setInsertedName(input.name);
      }
      const list = await catalog.listItems(shop, AbortSignal.timeout(15000));
      const item = list.find(
        (row) => row.name === (insertedName || input.name),
      );
      if (!item) throw new Error("Created item unavailable");
      created(item);
    } catch (failure) {
      setError(
        (failure as { code?: string })?.code === "23505"
          ? "duplicate"
          : "failed",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <Dialog
      title={label("addItem")}
      closeLabel={t.close}
      onClose={close}
      dismissible={!pending}
      sheet
    >
      <p>
        {l(
          "Save this item to your shop catalog. This does not add opening stock or post the transaction.",
          "இப்பொருளை கடையின் பட்டியலில் சேமிக்கவும். தொடக்க இருப்பு அல்லது பரிவர்த்தனை பதிவு செய்யப்படாது.",
        )}
      </p>
      {inclusive === null && !error && <p role="status">{t.working}</p>}
      {error && (
        <p role="alert">
          {error === "duplicate"
            ? label("duplicate")
            : error === "invalid"
              ? label("invalidItem")
              : insertedName
                ? l(
                    "Item saved. Retry to attach it to this draft.",
                    "பொருள் சேமிக்கப்பட்டது. வரைவில் இணைக்க மீண்டும் முயலவும்.",
                  )
                : l(
                    "Could not load settings or save this item.",
                    "அமைப்புகள் அல்லது பொருள் சேமிப்பு தோல்வியடைந்தது.",
                  )}
        </p>
      )}
      {inclusive !== null && (
        <form onSubmit={(event) => void submit(event)}>
          <fieldset disabled={pending} className="finance-page">
            <Field
              name="name"
              label={label("itemName")}
              defaultValue={name}
              maxLength={120}
              required
              readOnly={!!insertedName}
            />
            <Field name="unit" label={label("unit")} maxLength={30} required />
            <PriceFields
              side="sale"
              taxDefault={inclusive ? "inclusive" : "exclusive"}
            />
            <PriceFields
              side="purchase"
              taxDefault={inclusive ? "inclusive" : "exclusive"}
            />
            <Button type="submit" primary>
              {pending
                ? t.working
                : l("Save item and use it", "பொருளைச் சேமித்து பயன்படுத்தவும்")}
            </Button>
          </fieldset>
        </form>
      )}
    </Dialog>
  );
}
