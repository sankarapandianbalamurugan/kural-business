import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Button, Card } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { useSession } from "../auth/session";
import type { CatalogService } from "../catalog/service";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import { EntryFields, type Options } from "./EntryFields";
import {
  draftFromWire,
  entryKinds,
  newDraft,
  wireDraft,
  type Attempt,
  type EntryKind,
  type Posted,
  type Quote,
  type WirePayload,
} from "./model";
import type { FinanceService } from "./service";
import { BillsLink, FinancialLines, Money, Summary } from "./shared";

type Review = { payload: WirePayload; quote: Quote };
type Recovery = { kind: EntryKind; attempt: Attempt };

function resume(key: string): Recovery | null {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(key) ?? "null",
    ) as Recovery | null;
    if (
      saved &&
      entryKinds.includes(saved.kind) &&
      /^[0-9a-f-]{36}$/i.test(saved.attempt.request) &&
      /^[0-9a-f]{64}$/.test(saved.attempt.confirmation) &&
      saved.attempt.payload &&
      !Array.isArray(saved.attempt.payload)
    )
      return saved;
  } catch {
    /* A malformed browser entry cannot be submitted. */
  }
  return null;
}
function retain(key: string, value: Recovery) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* The mounted screen retains the attempt in memory. */
  }
}
function forget(key: string, id: string) {
  try {
    if (resume(key)?.attempt.request === id) sessionStorage.removeItem(key);
  } catch {
    /* Storage is optional. */
  }
}
function code(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? error.code
    : "";
}
function quoteError(error: unknown) {
  return error &&
    typeof error === "object" &&
    "message" in error &&
    error.message === "Invalid historical stock balance"
    ? "insufficient"
    : "quoteError";
}

function ReviewCard({
  quote,
  options,
}: {
  quote: Quote;
  options: Options | undefined;
}) {
  const { label } = useFinanceCopy();
  return (
    <>
      <p>
        <strong>{quote.party_name ?? label("noParty")}</strong> ·{" "}
        {quote.business_date}
      </p>
      <FinancialLines lines={quote.lines} />
      <Summary
        rows={[
          [label("total"), <Money value={quote.total_paise} />],
          [label("paidAmount"), <Money value={quote.paid_paise} />],
          [label("pending"), <Money value={quote.pending_paise} />],
          [label("netCash"), <Money value={quote.cash_delta_paise} />],
          ...(quote.party_balances
            ? ([
                [
                  label("balanceAfter"),
                  <Money value={quote.party_balances.due_after_paise} />,
                ],
              ] as [string, React.ReactNode][])
            : []),
        ]}
      />
      {quote.advance_amount_paise !== "0" && (
        <p>
          <strong>
            {label("excess")}: <Money value={quote.advance_amount_paise} />
          </strong>
        </p>
      )}
      {quote.advance_delta_paise.startsWith("-") && (
        <p>
          {label("advanceUsed")}:{" "}
          <Money value={quote.advance_delta_paise.slice(1)} /> ·{" "}
          {label("noNewCash")}
        </p>
      )}
      {!!quote.allocations.length && (
        <>
          <h2>{label("allocation")}</h2>
          <ul className="finance-allocations">
            {quote.allocations.map((a) => (
              <li key={a.bill_id}>
                <span>{a.reference}</span>
                <Money value={a.amount_paise} />
              </li>
            ))}
          </ul>
        </>
      )}
      {!!quote.stock.length && (
        <>
          <h2>{label("stockOnDate")}</h2>
          <ul className="finance-allocations">
            {quote.stock.map((stock) => {
              const item =
                options?.items.find((i) => i.id === stock.item_id) ??
                quote.lines.find((i) => i.item_id === stock.item_id);
              const name =
                item && ("name" in item ? item.name : item.item_name);
              return (
                <li key={stock.item_id}>
                  <span>
                    {name} · {item?.unit}
                  </span>
                  <span>
                    {Number(stock.before_thousandths) / 1000} →{" "}
                    {Number(stock.after_on_date_thousandths) / 1000}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

function Editor({
  initialKind,
  business,
  user,
  service,
  catalog,
}: {
  initialKind: EntryKind;
  business: string;
  user: string;
  service: FinanceService;
  catalog: CatalogService;
}) {
  const { label, t } = useFinanceCopy();
  const storageKey = `kural:pending-finance:${user}:${business}`;
  const [initial] = useState(() => resume(storageKey));
  const kind = initial?.kind ?? initialKind;
  const [draft, setDraft] = useState(() =>
    initial ? draftFromWire(initial.attempt.payload) : newDraft(),
  );
  const [review, setReview] = useState<Review | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(initial);
  const [result, setResult] = useState<Posted | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<
    | "invalid"
    | "insufficient"
    | "quoteError"
    | "stale"
    | "staleFailed"
    | "unknown"
    | null
  >(null);
  const busy = useRef(false);

  const load = useCallback(
    async (signal: AbortSignal): Promise<Options[]> => {
      const trade = kind === "sale" || kind === "purchase";
      const allocation =
        kind === "payment" || kind === "collection" || kind === "apply_advance";
      const [parties, items, balances, stock, bills, advances] =
        await Promise.all([
          catalog.listParties(business, signal),
          trade ? catalog.listItems(business, signal) : Promise.resolve([]),
          service.balances(business, signal),
          trade ? service.stock(business, signal) : Promise.resolve([]),
          allocation
            ? service.openBills(business, signal)
            : Promise.resolve([]),
          kind === "apply_advance"
            ? service.advances(business, signal)
            : Promise.resolve([]),
        ]);
      return [{ parties, items, balances, stock, bills, advances }];
    },
    [business, catalog, kind, service],
  );
  const options = useRecords(load);
  const rows = options.rows[0];

  async function getReview(payload: WirePayload) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setReview(null);
    setNotice(null);
    try {
      setReview({ payload, quote: await service.preview(business, payload) });
    } catch (error) {
      setNotice(quoteError(error));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    try {
      void getReview(wireDraft(kind, draft));
    } catch {
      setNotice("invalid");
    }
  }
  async function post() {
    if (
      busy.current ||
      (!recovery && (!review || review.quote.requires_advance_confirmation))
    )
      return;
    const envelope =
      recovery ??
      (review
        ? {
            kind,
            attempt: {
              request: crypto.randomUUID(),
              payload: review.payload,
              confirmation: review.quote.confirmation,
            },
          }
        : null);
    if (!envelope) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    retain(storageKey, envelope);
    try {
      const posted = await service.post(business, envelope.attempt);
      forget(storageKey, envelope.attempt.request);
      setRecovery(null);
      setResult(posted);
    } catch (error) {
      if (code(error) === "PT409") {
        forget(storageKey, envelope.attempt.request);
        setRecovery(null);
        setReview(null);
        try {
          setReview({
            payload: envelope.attempt.payload,
            quote: await service.preview(business, envelope.attempt.payload),
          });
          setNotice("stale");
        } catch {
          setNotice("staleFailed");
          options.reload();
        }
      } else {
        setRecovery(envelope);
        setNotice("unknown");
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  if (result)
    return (
      <section className="finance-page">
        <h1>{label("success")}</h1>
        <Card tone="sage">
          <p role="status">
            <strong>{result.reference}</strong> ·{" "}
            <Money value={result.total_paise} />
          </p>
          <Link className="button primary" to={`/bills/${result.id}`}>
            {label("viewBill")}
          </Link>
        </Card>
      </section>
    );
  if (recovery)
    return (
      <section className="finance-page">
        <h1>{label("recovery")}</h1>
        <Card>
          <p role="alert">{label("unknown")}</p>
          <Button primary disabled={pending} onClick={() => void post()}>
            {pending ? t.working : label("retryPost")}
          </Button>
        </Card>
      </section>
    );
  if (review)
    return (
      <section className="finance-page">
        <h1>{label("review")}</h1>
        <Card>
          {notice && <p role="alert">{label(notice)}</p>}
          <ReviewCard quote={review.quote} options={rows} />
          <div className="access-links">
            {review.quote.requires_advance_confirmation ? (
              <Button
                primary
                disabled={pending}
                onClick={() =>
                  void getReview({ ...review.payload, allow_advance: true })
                }
              >
                {label("advanceApproval")}
              </Button>
            ) : (
              <Button primary disabled={pending} onClick={() => void post()}>
                {pending ? t.working : label("confirm")}
              </Button>
            )}
            <Button
              disabled={pending}
              onClick={() => {
                setReview(null);
                setNotice(null);
              }}
            >
              {label("edit")}
            </Button>
          </div>
        </Card>
      </section>
    );

  return (
    <section className="finance-page">
      <h1>{label(kind)}</h1>
      <RecordsState status={options.status} retry={options.reload} />
      {options.status === "ready" && rows && (
        <Card>
          <form onSubmit={submit}>
            <fieldset disabled={pending}>
              <EntryFields
                kind={kind}
                draft={draft}
                options={rows}
                change={setDraft}
              />
              {notice && (
                <p role="alert" className="access-error">
                  {label(notice)}
                </p>
              )}
              <Button primary type="submit" className="access-submit">
                {pending ? t.working : label("review")}
              </Button>
            </fieldset>
          </form>
        </Card>
      )}
    </section>
  );
}

export function TransactionPage({
  service,
  catalog,
}: {
  service: FinanceService;
  catalog: CatalogService;
}) {
  const { label } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const { state } = useSession();
  const kind = useParams().kind as EntryKind;
  if (!entryKinds.includes(kind)) return <Navigate to="/bills" replace />;
  if (!activeBusiness || state.status !== "authenticated")
    return <Navigate to="/" replace />;
  if (!["owner", "manager"].includes(activeBusiness.role))
    return (
      <Card>
        <p role="alert">{label("readOnly")}</p>
        <BillsLink />
      </Card>
    );
  return (
    <Editor
      key={`${activeBusiness.id}:${kind}`}
      initialKind={kind}
      business={activeBusiness.id}
      user={state.userId}
      service={service}
      catalog={catalog}
    />
  );
}
