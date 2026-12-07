import { markFormSaved } from "../../app/FormNavigationGuard";
import { RecordEmpty } from "../../components/EmptyState";
import { parseQuantity } from "../../domain/amounts";
import { Icon } from "../../components/Icon";
import { SectionHeader } from "../../components/SectionHeader";
import type { SettingsService } from "../settings/service";
import { useSession } from "../auth/session";
import { voiceHandoff, voiceTarget } from "../voice/handoff";
import type { FinanceService } from "../finance/service";
import {
  useLocation,
  Link,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useFinanceCopy } from "../finance/copy";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { useCatalogCopy } from "./copy";
import { downloadCsv, itemColumns, itemCsvRow, inspectItemCsv } from "./csv";
import {
  finalPrice,
  formatMoney,
  matches,
  readItem,
  sides,
  units,
  type Item,
  type ItemInput,
  type Side,
} from "./model";
import type { CatalogService } from "./service";
import { RecordsState, Search } from "./shared";
import { useRecords } from "./useRecords";

export function PriceFields({
  side,
  item,
  voicePrice,
  taxDefault,
}: {
  side: Side;
  item?: Item;
  voicePrice?: string | null;
  taxDefault?: "inclusive" | "exclusive";
}) {
  const { label } = useCatalogCopy();
  return (
    <div className="catalog-pricing">
      <h2>{label(side)}</h2>
      <Field
        label={label(side)}
        name={side + "Price"}
        inputMode="decimal"
        required
        maxLength={24}
        defaultValue={item ? item[`${side}_paise`] / 100 : (voicePrice ?? "")}
      />
      <label className="field">
        {label("taxMode")}
        <select
          name={side + "TaxMode"}
          defaultValue={item?.[`${side}_tax_mode`] ?? taxDefault ?? "inclusive"}
        >
          <option value="inclusive">{label("inclusive")}</option>
          <option value="exclusive">{label("exclusive")}</option>
        </select>
      </label>
      <Field
        label={label("taxRate")}
        name={side + "Tax"}
        inputMode="decimal"
        maxLength={6}
        defaultValue={(item?.[`${side}_tax_basis_points`] ?? 0) / 100}
      />
      <label className="field">
        {label("discountMode")}
        <select
          name={side + "DiscountMode"}
          defaultValue={item?.[`${side}_discount_mode`] ?? "fixed"}
        >
          <option value="fixed">{label("fixed")}</option>
          <option value="percent">{label("percent")}</option>
        </select>
      </label>
      <Field
        label={label("discount")}
        name={side + "Discount"}
        inputMode="decimal"
        maxLength={24}
        defaultValue={(item?.[`${side}_discount`] ?? 0) / 100}
      />
    </div>
  );
}

export function ItemsPage({
  service,
  finance,
  settings,
}: {
  service: CatalogService;
  finance?: FinanceService;
  settings?: SettingsService;
}) {
  const { t, label, locale } = useCatalogCopy();
  const { activeBusiness } = useBusiness();
  const businessId = activeBusiness?.id ?? "";
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useSession().state;
  const voice = voiceHandoff(
    location.state,
    businessId,
    auth.status === "authenticated" ? auth.userId : "",
  );
  const draft =
    voice && voiceTarget(voice.draft) === location.pathname
      ? voice.draft
      : null;
  const { label: financeLabel } = useFinanceCopy();
  const loadStock = useCallback(
    (signal: AbortSignal) =>
      finance ? finance.stock(businessId, signal) : Promise.resolve([]),
    [finance, businessId],
  );
  const prefs = useRecords(
    useCallback(
      async (signal: AbortSignal) =>
        settings ? [await settings.defaults(businessId, signal)] : [],
      [businessId, settings],
    ),
  );
  const stock = useRecords(loadStock);
  const writable =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  const load = useCallback(
    (signal: AbortSignal) => service.listItems(businessId, signal),
    [service, businessId],
  );
  const records = useRecords(load);
  const [query, setQuery] = useState("");
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(params.get("item"));
  const [form, setForm] = useState<"new" | "edit" | "import" | null>(
    draft ? "new" : null,
  );
  const [openingInvalid, setOpeningInvalid] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [importRows, setImportRows] = useState<ItemInput[]>([]);
  const [importIssues, setImportIssues] = useState<
    ReturnType<typeof inspectItemCsv>["issues"]
  >([]);
  const importRevision = useRef(0);
  const item = records.rows.find((row) => row.id === selected);
  const visible = records.rows.filter((row) => matches(row, query));
  const error = invalid
    ? form === "import"
      ? "importInvalid"
      : "invalidItem"
    : records.error;

  function reset() {
    importRevision.current++;
    setForm(null);
    setImportRows([]);
    setImportIssues([]);
    setInvalid(false);
    setOpeningInvalid(false);
    records.clearError();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!writable || (form === "edit" && !item)) return;
    const itemForm = event.currentTarget;
    const fields = new FormData(itemForm);
    const input = readItem(fields);
    const opening =
      form === "new" && finance
        ? String(fields.get("openingQuantity") ?? "").trim()
        : "";
    const quantity = opening ? parseQuantity(opening) : 0n;
    const invalidOpening = quantity === null || quantity > 1_000_000_000n;
    setInvalid(input === null);
    setOpeningInvalid(invalidOpening);
    if (!input || invalidOpening) return;
    let created = "";
    void records.save(
      async () => {
        if (form === "edit" && item)
          await service.updateItem(businessId, item.id, input);
        else if (quantity > 0n)
          created = await service.createItem(businessId, input);
        else await service.createItems(businessId, [input]);
      },
      () => {
        markFormSaved(itemForm);
        reset();
        if (created) {
          navigate(`/transactions/new/opening_stock?item=${created}`, {
            state: {
              openingQuantity: opening,
              openingCost: String(input.purchase_paise / 100),
              businessId,
              userId: auth.status === "authenticated" ? auth.userId : "",
            },
          });
        } else if (form === "new") {
          navigate("/items", {
            replace: true,
            state: { itemSaved: input.name },
          });
        }
      },
    );
  }

  async function readFile(file?: File) {
    const revision = ++importRevision.current;
    setImportRows([]);
    setImportIssues([]);
    setInvalid(false);
    setOpeningInvalid(false);
    records.clearError();
    if (!file) return;
    try {
      if (file.size > 512_000) throw new Error("File too large");
      const content = await file.text();
      if (revision === importRevision.current) {
        const preview = inspectItemCsv(
          content,
          records.rows.map((row) => row.name),
        );
        setImportRows(preview.items);
        setImportIssues(preview.issues);
      }
    } catch {
      if (revision === importRevision.current) setInvalid(true);
    }
  }

  if (form === "new" && settings && prefs.status !== "ready")
    return <RecordsState status={prefs.status} retry={prefs.reload} />;
  if (form === "new" || form === "edit")
    return (
      <>
        <SectionHeader
          title={
            form === "edit" ? label("edit") + " · " + t.items : label("addItem")
          }
          back={{
            label: label("back"),
            onClick: () => {
              if (
                !records.pending &&
                window.confirm(
                  locale === "ta"
                    ? "சேமிக்காத மாற்றங்களை கைவிடவா?"
                    : "Leave this form and discard unsaved changes?",
                )
              )
                reset();
            },
          }}
        />
        <Card>
          <form onSubmit={submit}>
            <fieldset disabled={records.pending}>
              <Field
                label={label("itemName")}
                name="name"
                required
                maxLength={120}
                defaultValue={item?.name ?? draft?.name ?? ""}
              />
              <Field
                label={label("unit")}
                name="unit"
                list="catalog-units"
                required
                maxLength={30}
                defaultValue={item?.unit ?? draft?.unit ?? ""}
                disabled={item?.has_stock_movements}
                aria-describedby={
                  item?.has_stock_movements ? "catalog-unit-lock" : undefined
                }
              />
              {item?.has_stock_movements && (
                <>
                  <input type="hidden" name="unit" value={item.unit} />
                  <p id="catalog-unit-lock" className="catalog-subtle">
                    {label("unitLocked")}
                  </p>
                </>
              )}
              {finance && (
                <Field
                  name="lowStock"
                  label={financeLabel("lowStockThreshold")}
                  inputMode="decimal"
                  defaultValue={
                    item?.low_stock_thousandths == null
                      ? ""
                      : String(item.low_stock_thousandths / 1000)
                  }
                />
              )}
              {form === "new" && finance && (
                <>
                  <Field
                    name="openingQuantity"
                    inputMode="decimal"
                    maxLength={14}
                    label={
                      locale === "ta"
                        ? "தொடக்க இருப்பு (விருப்பம்)"
                        : "Opening stock (optional)"
                    }
                  />
                  <p className="catalog-subtle">
                    {locale === "ta"
                      ? "பொருளைச் சேமித்த பிறகு தொடக்க இருப்பைச் சரிபார்த்து உறுதிப்படுத்தவும்."
                      : "After saving the item, review and confirm its opening stock."}
                  </p>
                  {openingInvalid && (
                    <p role="alert" className="access-error">
                      {financeLabel("invalid")}
                    </p>
                  )}
                </>
              )}
              <datalist id="catalog-units">
                {[
                  ...new Set([
                    ...units,
                    ...records.rows.map((row) => row.unit),
                  ]),
                ].map((unit) => (
                  <option key={unit} value={unit} />
                ))}
              </datalist>
              {sides.map((side) => (
                <PriceFields
                  key={side}
                  side={side}
                  item={item}
                  taxDefault={
                    prefs.rows[0]?.inclusive === false
                      ? "exclusive"
                      : "inclusive"
                  }
                  voicePrice={
                    side === "sale" ? draft?.sellPrice : draft?.buyPrice
                  }
                />
              ))}
              {!finance && (
                <p className="catalog-subtle">{label("stockPending")}</p>
              )}
              {error && (
                <p className="access-error" role="alert">
                  {label(error)}
                </p>
              )}
              <div className="access-links">
                <Button primary type="submit">
                  {records.pending ? t.working : label("save")}
                </Button>
                <Button onClick={reset}>{label("cancel")}</Button>
              </div>
            </fieldset>
          </form>
        </Card>
      </>
    );

  if (form === "import")
    return (
      <>
        <SectionHeader
          title={label("import")}
          back={{
            label: label("back"),
            onClick: () => {
              if (!records.pending) reset();
            },
          }}
        />
        <Card>
          <p>{label("importHelp")}</p>
          <Button
            onClick={() => downloadCsv("items-template.csv", [itemColumns])}
            disabled={records.pending}
          >
            {label("template")}
          </Button>
          <Field
            label={label("chooseFile")}
            type="file"
            accept=".csv,text/csv"
            disabled={records.pending}
            onChange={(event) => void readFile(event.target.files?.[0])}
          />
          {error && (
            <p className="access-error" role="alert">
              {label(error)}
            </p>
          )}
          {importIssues.length > 0 && (
            <ul role="alert" className="catalog-import-list">
              {importIssues.map((issue) => (
                <li key={issue.row}>
                  {locale === "ta" ? "பதிவு" : "Row"} {issue.row}:{" "}
                  {locale === "ta"
                    ? (
                        {
                          columns: "பத்திகள் பொருந்தவில்லை",
                          fields: "தவறான மதிப்பு",
                          duplicate: "நகல் பெயர்",
                        } as const
                      )[issue.reason]
                    : (
                        {
                          columns: "Wrong column count",
                          fields: "Invalid name, unit, price or tax",
                          duplicate: "Duplicate name",
                        } as const
                      )[issue.reason]}
                </li>
              ))}
            </ul>
          )}
          {importRows.length > 0 && (
            <>
              <p role="status">
                {label("importCount")}: {importRows.length}
              </p>
              <ul className="catalog-import-list">
                {importRows.map((row) => (
                  <li key={row.name}>
                    {row.name} · {row.unit}
                  </li>
                ))}
              </ul>
            </>
          )}
          {finance && writable && (
            <Link className="button" to="/items/opening-stock-import">
              {locale === "ta"
                ? "தொடக்க இருப்பை இறக்குமதி செய்க"
                : "Import opening stock"}
            </Link>
          )}
          <div className="access-links">
            <Button
              primary
              disabled={
                !writable ||
                !importRows.length ||
                importIssues.length > 0 ||
                records.pending
              }
              onClick={() =>
                void records.save(
                  () =>
                    importIssues.length
                      ? Promise.reject(new Error("Fix import rows"))
                      : service.createItems(businessId, importRows),
                  reset,
                )
              }
            >
              {records.pending ? t.working : label("import")}
            </Button>
            <Button onClick={reset} disabled={records.pending}>
              {label("cancel")}
            </Button>
          </div>
        </Card>
      </>
    );

  if (item && records.status === "ready")
    return (
      <>
        <SectionHeader
          title={label("itemDetails")}
          back={{
            label: label("back"),
            onClick: () => {
              setSelected(null);
              reset();
            },
          }}
        />
        <Card className="item-details">
          <h2>{item.name}</h2>
          <p>
            {label("unit")}: {item.unit}
          </p>
          {sides.map((side) => (
            <div key={side} className="catalog-pricing">
              <h2>
                {label(side)} · {formatMoney(item[`${side}_paise`], locale)}
              </h2>
              <p>
                {label(item[`${side}_tax_mode`])} ·{" "}
                {item[`${side}_tax_basis_points`] / 100}%
              </p>
              <p>
                {label("discount")}:{" "}
                {item[`${side}_discount_mode`] === "percent"
                  ? `${item[`${side}_discount`] / 100}%`
                  : formatMoney(item[`${side}_discount`], locale)}
              </p>
              <p>
                {label("finalPrice")}:{" "}
                <strong>{formatMoney(finalPrice(item, side), locale)}</strong>
              </p>
            </div>
          ))}
          <h2>{label("stock")}</h2>
          {finance ? (
            <>
              <RecordsState status={stock.status} retry={stock.reload} />
              {stock.status === "ready" && (
                <p>
                  {(stock.rows.find((row) => row.item_id === item.id)
                    ?.quantity_thousandths ?? 0) / 1000}{" "}
                  {item.unit}
                </p>
              )}
              {writable && !item.has_stock_movements && (
                <p>
                  <Link to={`/transactions/new/opening_stock?item=${item.id}`}>
                    {financeLabel("opening_stock")}
                  </Link>
                </p>
              )}
              <Link to={`/finance/inventory?item=${item.id}`}>
                {financeLabel("stockHistory")}
              </Link>
            </>
          ) : (
            <p className="catalog-subtle">{label("stockPending")}</p>
          )}
          <div className="access-links">
            <Button onClick={() => setSelected(null)}>{label("back")}</Button>
            {writable && (
              <Button
                primary
                onClick={() => {
                  reset();
                  setForm("edit");
                }}
              >
                {label("edit")}
              </Button>
            )}
          </div>
        </Card>
      </>
    );

  return (
    <section className="catalog-page items-page">
      <SectionHeader
        title={t.items}
        actions={
          <>
            {writable && (
              <Button
                aria-label={label("import")}
                title={label("import")}
                onClick={() => {
                  reset();
                  setSelected(null);
                  setForm("import");
                }}
              >
                <Icon name="import" />
              </Button>
            )}
            <Button
              aria-label={label("export")}
              title={label("export")}
              disabled={!visible.length}
              onClick={() =>
                downloadCsv("items.csv", [
                  itemColumns,
                  ...visible.map(itemCsvRow),
                ])
              }
            >
              <Icon name="export" />
            </Button>
          </>
        }
      />
      <Search
        value={query}
        change={setQuery}
        label={label("searchItems")}
        clear={t.close}
      />
      <RecordsState status={records.status} retry={records.reload} />
      {records.status === "ready" && (
        <>
          {visible.length ? (
            <ul className="catalog-list reference-items">
              {visible.map((row) => {
                const quantity =
                  finance && stock.status === "ready"
                    ? (stock.rows.find((balance) => balance.item_id === row.id)
                        ?.quantity_thousandths ?? 0)
                    : null;
                const level =
                  quantity === null
                    ? null
                    : quantity === 0
                      ? "out"
                      : row.low_stock_thousandths != null &&
                          quantity <= row.low_stock_thousandths
                        ? "low"
                        : "in";
                const status =
                  level === "out"
                    ? locale === "ta"
                      ? "இருப்பு இல்லை"
                      : "Out of stock"
                    : level === "low"
                      ? locale === "ta"
                        ? "குறைந்த இருப்பு"
                        : "Low stock"
                      : locale === "ta"
                        ? "இருப்பில் உள்ளது"
                        : "In stock";
                return (
                  <li key={row.id}>
                    <Card>
                      <button
                        className="catalog-row item-row"
                        onClick={() => {
                          reset();
                          setSelected(row.id);
                        }}
                      >
                        <span className="reference-item-identity">
                          <span className="reference-item-label">
                            <strong>{row.name}</strong>
                            {level && (
                              <span
                                className="reference-stock-tag"
                                data-stock={level}
                              >
                                {status}
                              </span>
                            )}
                          </span>
                          <small>
                            {finance
                              ? `${label("stock")}: ${quantity === null ? "—" : quantity / 1000} ${row.unit}`
                              : label("stockPending")}
                          </small>
                        </span>
                        <span className="reference-item-prices">
                          <span>
                            <small>{label("sale")}</small>
                            <strong>
                              {formatMoney(finalPrice(row, "sale"), locale)}
                            </strong>
                          </span>
                          <span>
                            <small>{label("purchase")}</small>
                            <strong>
                              {formatMoney(finalPrice(row, "purchase"), locale)}
                            </strong>
                          </span>
                        </span>
                      </button>
                    </Card>
                  </li>
                );
              })}
            </ul>
          ) : (
            <RecordEmpty
              kind={query.trim() ? "search" : "items"}
              action={
                query.trim() ? (
                  <Button onClick={() => setQuery("")}>
                    {locale === "ta" ? "தேடலை அழி" : "Clear search"}
                  </Button>
                ) : writable ? (
                  <Button
                    primary
                    onClick={() => {
                      reset();
                      setSelected(null);
                      setForm("new");
                    }}
                  >
                    {label("addItem")}
                  </Button>
                ) : undefined
              }
            />
          )}
        </>
      )}
      <div className="reference-catalog-action">
        {writable &&
          records.status === "ready" &&
          (visible.length > 0 || query.trim()) && (
            <Button
              primary
              onClick={() => {
                reset();
                setSelected(null);
                setForm("new");
              }}
            >
              + {label("addItem")}
            </Button>
          )}
      </div>
    </section>
  );
}
