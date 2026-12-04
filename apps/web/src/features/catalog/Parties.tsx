import { useSession } from "../auth/session";
import { voiceHandoff, voiceTarget } from "../voice/handoff";
import { Link, useLocation } from "react-router-dom";
import { useFinanceCopy } from "../finance/copy";
import type { FinanceService } from "../finance/service";
import { Money } from "../finance/shared";
import { useCallback, useState, type FormEvent } from "react";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { useCatalogCopy } from "./copy";
import { downloadCsv } from "./csv";
import { matches, readParty, type PartyKind } from "./model";
import type { CatalogService } from "./service";
import { RecordsState, Search } from "./shared";
import { useRecords } from "./useRecords";

export function PartiesPage({
  service,
  finance,
}: {
  service: CatalogService;
  finance?: FinanceService;
}) {
  const { t, label } = useCatalogCopy();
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
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<"new" | "edit" | null>(draft ? "new" : null);
  const [invalid, setInvalid] = useState(false);
  const party = records.rows.find((row) => row.id === selected);
  const balanceLabel = financeLabel(
    kind === "customer" ? "receivable" : "payable",
  );
  const add = label(kind === "customer" ? "addCustomer" : "addSupplier");
  const plural = label(kind === "customer" ? "customers" : "suppliers");
  const details = label(
    kind === "customer" ? "customerDetails" : "supplierDetails",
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
        <h1>{form === "edit" ? label("edit") + " · " + details : add}</h1>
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
        <h1>{details}</h1>
        <Card className="party-details">
          <h2>{party.name}</h2>
          {finance && (
            <p className="party-amount">
              {balanceLabel} ·{" "}
              {balances.status === "ready" ? (
                <Money value={due.get(party.id) ?? 0} />
              ) : (
                "—"
              )}
            </p>
          )}
          {party.phone && <p>{party.phone}</p>}
          <p className="catalog-subtle">
            {label(party.archived ? "archived" : "active")}
          </p>
          {party.has_transactions && <p>{label("locked")}</p>}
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
          <div className="access-links">
            <Button
              onClick={() => {
                setSelected(null);
                reset();
              }}
              disabled={records.pending}
            >
              {label("back")}
            </Button>
            {writable && (
              <>
                {!party.has_transactions && (
                  <Button
                    onClick={() => {
                      reset();
                      setForm("edit");
                    }}
                    disabled={records.pending}
                  >
                    {label("edit")}
                  </Button>
                )}
                <Button
                  onClick={() =>
                    void records.save(
                      () =>
                        service.archiveParty(
                          businessId,
                          party.id,
                          !party.archived,
                        ),
                      reset,
                    )
                  }
                  disabled={records.pending}
                >
                  {label(party.archived ? "restore" : "archive")}
                </Button>
                {!party.has_transactions && (
                  <Button
                    onClick={() => {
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
          </div>
        </Card>
      </>
    );

  return (
    <section className="catalog-page parties-page">
      <div className="catalog-title">
        <h1>{t.parties}</h1>
      </div>
      <div
        className="catalog-tabs"
        role="group"
        aria-label={label("partyType")}
      >
        <Button
          primary={kind === "customer"}
          aria-pressed={kind === "customer"}
          onClick={() => {
            setKind("customer");
            setSelected(null);
          }}
        >
          {label("customers")}
        </Button>
        <Button
          primary={kind === "supplier"}
          aria-pressed={kind === "supplier"}
          onClick={() => {
            setKind("supplier");
            setSelected(null);
          }}
        >
          {label("suppliers")}
        </Button>
      </div>
      <Search
        value={queries[kind]}
        change={(query) => setQueries({ ...queries, [kind]: query })}
        label={label("searchParties")}
        clear={t.close}
      />
      <div className="catalog-heading">
        <h2>{plural}</h2>
        <Button
          aria-pressed={archived}
          primary={archived}
          onClick={() => setArchived(!archived)}
        >
          {label("archived")}
        </Button>
      </div>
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
            <Card>
              <p>{label(queries[kind].trim() ? "noResults" : "empty")}</p>
            </Card>
          )}
          <div className="access-links">
            <Button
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
              {label("export")}
            </Button>
          </div>
        </>
      )}
      <div className="reference-catalog-action">
        {writable && records.status === "ready" && (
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
