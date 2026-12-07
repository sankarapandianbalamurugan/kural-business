import { RecordEmpty } from "../../components/EmptyState";
import { SectionHeader } from "../../components/SectionHeader";
import { useSession } from "../auth/session";
import { voiceHandoff, voiceTarget } from "../voice/handoff";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useFinanceCopy } from "../finance/copy";
import type { FinanceService } from "../finance/service";
import { Icon } from "../../components/Icon";
import { ActivityCard } from "../finance/ActivityCard";
import { ExportBills } from "../finance/ExportBills";
import { Money } from "../finance/shared";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import {
  Button,
  Card,
  Dialog,
  Field,
  SegmentedTabs,
} from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { useCatalogCopy } from "./copy";
import { downloadCsv } from "./csv";
import { formatMoney, matches, readParty, type PartyKind } from "./model";
import type { CatalogService } from "./service";
import { RecordsState, Search } from "./shared";
import { useRecords } from "./useRecords";

export function PartiesPage({
  service,
  finance,
  recycle = false,
  invoices = false,
}: {
  service: CatalogService;
  finance?: FinanceService;
  recycle?: boolean;
  invoices?: boolean;
}) {
  const { t, label, locale } = useCatalogCopy();
  const { activeBusiness } = useBusiness();
  const { label: financeLabel } = useFinanceCopy();
  const businessId = activeBusiness?.id ?? "";
  const location = useLocation();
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
  const writable =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  const load = useCallback(
    (signal: AbortSignal) => service.listParties(businessId, signal),
    [service, businessId],
  );
  const records = useRecords(load);
  const balances = useRecords(
    useCallback(
      (signal: AbortSignal) =>
        finance ? finance.balances(businessId, signal) : Promise.resolve([]),
      [finance, businessId],
    ),
  );
  const due = new Map(
    balances.rows.map((row) => [row.party_id, row.due_paise]),
  );
  const [kind, setKind] = useState<PartyKind>(
    draft?.intent === "CREATE_SUPPLIER" ? "supplier" : "customer",
  );
  const [queries, setQueries] = useState({ customer: "", supplier: "" });
  const [params, setParams] = useSearchParams();
  const selected = params.get("party");
  function setSelected(value: string | null) {
    setParams((old) => {
      const next = new URLSearchParams(old);
      if (value) next.set("party", value);
      else next.delete("party");
      return next;
    });
  }
  const archived = recycle;
  const [historyPage, setHistoryPage] = useState<
    {
      id: string;
      cursor: { business_date: string; posting_number: number } | undefined;
    }[]
  >([]);
  const pages = historyPage.filter((page) => page.id === selected);
  const cursor = pages.at(-1)?.cursor;
  const history = useRecords(
    useCallback(
      (signal: AbortSignal) =>
        finance && selected
          ? finance.bills(
              businessId,
              { from: "", to: "", kind: "", party: selected, before: cursor },
              signal,
            )
          : Promise.resolve([]),
      [finance, businessId, selected, cursor],
    ),
  );
  const [partyMenu, setPartyMenu] = useState(false);
  const [form, setForm] = useState<"new" | "edit" | null>(draft ? "new" : null);
  const [invalid, setInvalid] = useState(false);
  const party = records.rows.find((row) => row.id === selected);
  const balanceLabel = financeLabel(
    (party?.kind ?? kind) === "customer" ? "receivable" : "payable",
  );
  const add = label(kind === "customer" ? "addCustomer" : "addSupplier");
  const details = label(
    (party?.kind ?? kind) === "customer"
      ? "customerDetails"
      : "supplierDetails",
  );
  const visible = records.rows.filter(
    (row) =>
      row.kind === kind &&
      row.archived === archived &&
      matches(row, queries[kind]),
  );
  const error = invalid ? "invalidParty" : records.error;

  function reset() {
    setForm(null);
    setInvalid(false);
    records.clearError();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!writable || (form === "edit" && (!party || party.has_transactions)))
      return;
    const input = readParty(kind, new FormData(event.currentTarget));
    setInvalid(input === null);
    if (!input) return;
    void records.save(
      () =>
        form === "edit" && party
          ? service.updateParty(businessId, party.id, {
              name: input.name,
              phone: input.phone,
            })
          : service.createParty(businessId, input),
      reset,
    );
  }

  if (form)
    return (
      <>
        <SectionHeader
          title={form === "edit" ? label("edit") + " · " + details : add}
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
                label={label("name")}
                name="name"
                defaultValue={
                  form === "edit" ? party?.name : (draft?.name ?? "")
                }
                required
                maxLength={120}
              />
              <Field
                label={label("phone")}
                name="phone"
                type="tel"
                defaultValue={
                  form === "edit" ? (party?.phone ?? "") : (draft?.phone ?? "")
                }
              />
              <Field
                label={label("opening")}
                disabled
                aria-describedby="opening-note"
              />
              <p id="opening-note" className="catalog-subtle">
                {label("openingPending")}
              </p>
              {error && (
                <p role="alert" className="access-error">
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

  if (party && records.status === "ready")
    return (
      <>
        <SectionHeader
          title={details}
          back={{ label: label("back"), onClick: () => setSelected(null) }}
          actions={
            <>
              {finance && (
                <ExportBills
                  service={finance}
                  shop={businessId}
                  filters={{ from: "", to: "", kind: "", party: party.id }}
                />
              )}
              {writable && (
                <Button
                  aria-label={locale === "ta" ? "விருப்பங்கள்" : "Party options"}
                  aria-haspopup="dialog"
                  onClick={() => setPartyMenu(true)}
                >
                  <Icon name="options" />
                </Button>
              )}
            </>
          }
        />
        <PartyDetails
          name={party.name}
          phone={party.phone}
          balance={
            finance
              ? {
                  label: balanceLabel,
                  amount:
                    balances.status === "ready" ? (
                      <Money value={due.get(party.id) ?? 0} />
                    ) : (
                      "—"
                    ),
                }
              : undefined
          }
        >
          {party.kind === "customer" &&
            balances.status === "ready" &&
            party.phone &&
            (due.get(party.id) ?? 0) > 0 && (
              <a
                className="button"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://wa.me/${party.phone.replace(/\D/g, "")}?text=${encodeURIComponent(
                  locale === "ta"
                    ? `${party.name}, நிலுவைத் தொகை ${formatMoney(due.get(party.id) ?? 0, locale)}.`
                    : `Hello ${party.name}, your outstanding balance with ${activeBusiness?.name} is ${formatMoney(due.get(party.id) ?? 0, locale)}.`,
                )}`}
              >
                {locale === "ta" ? "நினைவூட்டல் அனுப்பு" : "Send Reminder"}
              </a>
            )}
          {!party.archived && finance && writable && (
            <div className="access-links">
              <Link
                className="button primary"
                to={`/transactions/new/${party.kind === "customer" ? "collection" : "payment"}?party=${party.id}`}
              >
                {financeLabel(
                  party.kind === "customer" ? "collection" : "payment",
                )}
              </Link>
              <Link
                className="button"
                to={`/transactions/new/${party.kind === "customer" ? "sale" : "purchase"}?party=${party.id}`}
              >
                {financeLabel(party.kind === "customer" ? "sale" : "purchase")}
              </Link>
            </div>
          )}
          {party.archived && (
            <p className="catalog-subtle">{label("archived")}</p>
          )}
          {finance ? (
            <Link to={`/finance/ledger?side=${party.kind}&party=${party.id}`}>
              {financeLabel(
                party.kind === "supplier" ? "supplierLedger" : "customerLedger",
              )}
            </Link>
          ) : (
            <p className="catalog-subtle">{label("openingPending")}</p>
          )}
          {error && (
            <p role="alert" className="access-error">
              {label(error)}
            </p>
          )}
          {partyMenu && (
            <Dialog
              title={locale === "ta" ? "விருப்பங்கள்" : "Party options"}
              closeLabel={t.close}
              onClose={() => setPartyMenu(false)}
              sheet
            >
              {party.has_transactions && <p>{label("locked")}</p>}
              <div className="access-links">
                {writable && (
                  <>
                    {!party.has_transactions && (
                      <Button
                        onClick={() => {
                          reset();
                          setPartyMenu(false);
                          setForm("edit");
                        }}
                        disabled={records.pending}
                      >
                        {label("edit")}
                      </Button>
                    )}
                    <Button
                      onClick={() => {
                        setPartyMenu(false);
                        void records.save(
                          () =>
                            service.archiveParty(
                              businessId,
                              party.id,
                              !party.archived,
                            ),
                          () => {
                            setSelected(null);
                            reset();
                          },
                        );
                      }}
                      disabled={records.pending}
                    >
                      {label(party.archived ? "restore" : "archive")}
                    </Button>
                    {!party.has_transactions && (
                      <Button
                        onClick={() => {
                          setPartyMenu(false);
                          if (window.confirm(label("confirmDelete")))
                            void records.save(
                              () => service.deleteParty(businessId, party.id),
                              () => {
                                setSelected(null);
                                reset();
                              },
                            );
                        }}
                        disabled={records.pending}
                      >
                        {label("delete")}
                      </Button>
                    )}
                  </>
                )}
              </div>{" "}
            </Dialog>
          )}
        </PartyDetails>
        {finance && (
          <>
            <h2>{financeLabel("recent")}</h2>
            <RecordsState status={history.status} retry={history.reload} />
            {history.status === "ready" && !history.rows.length && (
              <p>{financeLabel("noBills")}</p>
            )}
            {history.rows.slice(0, 50).map((row) => (
              <ActivityCard key={row.id} row={row} invoices={invoices} />
            ))}
            {pages.length > 0 && (
              <Button onClick={() => setHistoryPage(pages.slice(0, -1))}>
                {financeLabel("previousPage")}
              </Button>
            )}
            {history.rows.length > 50 && (
              <Button
                onClick={() =>
                  setHistoryPage([
                    ...pages,
                    { id: party.id, cursor: history.rows[49] },
                  ])
                }
              >
                {financeLabel("nextPage")}
              </Button>
            )}
          </>
        )}
      </>
    );

  return (
    <section className="catalog-page parties-page">
      <SectionHeader
        title={
          recycle
            ? locale === "ta"
              ? "மீட்புப் பெட்டி"
              : "Recycle Bin"
            : t.parties
        }
        actions={
          <Button
            aria-label={label("export")}
            title={label("export")}
            disabled={!visible.length}
            onClick={() =>
              downloadCsv("parties.csv", [
                ["type", "name", "mobile", "archived"],
                ...visible.map((row) => [
                  row.kind,
                  row.name,
                  row.phone,
                  row.archived ? "yes" : "no",
                ]),
              ])
            }
          >
            <Icon name="export" />
          </Button>
        }
      />
      <SegmentedTabs<PartyKind>
        label={label("partyType")}
        value={kind}
        options={(["customer", "supplier"] as const).map((value) => ({
          value,
          label: label(value === "customer" ? "customers" : "suppliers"),
          count:
            !recycle && records.status === "ready"
              ? records.rows.filter(
                  (row) => row.kind === value && !row.archived,
                ).length
              : undefined,
        }))}
        onChange={(value) => {
          setKind(value);
          setSelected(null);
        }}
      />
      <Search
        value={queries[kind]}
        change={(query) => setQueries({ ...queries, [kind]: query })}
        label={label("searchParties")}
        clear={t.close}
      />
      {recycle && (
        <small>
          {locale === "ta"
            ? "காப்பகத் தேதி பதிவு செய்யப்படவில்லை"
            : "Archive dates were not recorded."}
        </small>
      )}
      <RecordsState status={records.status} retry={records.reload} />
      {finance && (
        <RecordsState status={balances.status} retry={balances.reload} />
      )}
      {records.status === "ready" && (
        <>
          {visible.length ? (
            <Card>
              <ul className="catalog-list reference-party-list">
                {visible.map((row) => (
                  <li key={row.id}>
                    <button
                      className="catalog-row party-row"
                      onClick={() => {
                        reset();
                        setSelected(row.id);
                      }}
                    >
                      <span className="catalog-avatar" aria-hidden="true">
                        {Array.from(row.name)[0].toUpperCase()}
                      </span>
                      <span>
                        <strong>{row.name}</strong>
                        {row.phone && <small>{row.phone}</small>}
                      </span>
                      {finance && (
                        <span className="party-amount">
                          <small>{balanceLabel}</small>
                          {balances.status === "ready" ? (
                            <Money value={due.get(row.id) ?? 0} />
                          ) : (
                            "—"
                          )}
                        </span>
                      )}
                      <span aria-hidden="true">›</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <RecordEmpty
              kind={
                queries[kind].trim()
                  ? "search"
                  : recycle
                    ? "recycle"
                    : kind === "customer"
                      ? "customers"
                      : "suppliers"
              }
              action={
                queries[kind].trim() ? (
                  <Button
                    onClick={() =>
                      setQueries((old) => ({ ...old, [kind]: "" }))
                    }
                  >
                    {locale === "ta" ? "தேடலை அழி" : "Clear search"}
                  </Button>
                ) : !recycle && writable ? (
                  <Button primary onClick={() => setForm("new")}>
                    {add}
                  </Button>
                ) : undefined
              }
            />
          )}
        </>
      )}
      <div className="reference-catalog-action">
        {!recycle &&
          writable &&
          records.status === "ready" &&
          (visible.length > 0 || queries[kind].trim()) && (
            <Button
              primary
              onClick={() => {
                reset();
                setSelected(null);
                setForm("new");
              }}
            >
              + {add}
            </Button>
          )}
      </div>
    </section>
  );
}

function PartyDetails({
  name,
  phone,
  balance,
  children,
}: {
  name: string;
  phone: string | null;
  balance?: { label: string; amount: ReactNode };
  children: ReactNode;
}) {
  return (
    <Card className="party-details">
      <h2>{name}</h2>
      {phone && <p>{phone}</p>}
      {balance && (
        <dl className="party-detail-balance">
          <dt>{balance.label}</dt>
          <dd>{balance.amount}</dd>
        </dl>
      )}
      {children}
    </Card>
  );
}
