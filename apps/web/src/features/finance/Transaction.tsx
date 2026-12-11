import { SectionHeader } from "../../components/SectionHeader";
import { markFormSaved } from "../../app/FormNavigationGuard";
import { correctionKey, readCorrection, writeCorrection } from "./correction";
import { CreateItemDialog } from "../catalog/CreateItemDialog";
import type { SettingsService } from "../settings/service";
import { importDraft } from "../catalog/OpeningStockImport";
import { parsePaise } from "../../domain/amounts";
import { useVoiceCopy } from "../voice/copy";
import { financeVoiceDraft, voiceHandoff, voiceTarget } from "../voice/handoff";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { StickyActionFooter, Button, Card } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { useSession } from "../auth/session";
import type { CatalogService } from "../catalog/service";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import { EntryFields, type Options } from "./EntryFields";
import {
  draftFromWire,
  blankLine,
  catalogueLine,
  entryKinds,
  newDraft,
  wireDraft,
  type Activity,
  type Attempt,
  type EntryKind,
  type Submission,
  type Quote,
  type WirePayload,
} from "./model";
import type { FinanceService } from "./service";
import { BillsLink, FinancialLines, Money, Summary } from "./shared";

type Review = { payload: WirePayload; quote: Quote };
function entryKind(
  payload: WirePayload,
  parties: Options["parties"],
): EntryKind {
  if (payload.kind === "opening_balance")
    return parties.find((row) => row.id === payload.party_id)?.kind ===
      "supplier"
      ? "opening-supplier"
      : "opening-customer";
  return payload.kind as EntryKind;
}

function quoteError(error: unknown) {
  return error &&
    typeof error === "object" &&
    "message" in error &&
    error.message === "Invalid historical stock balance"
    ? "insufficient"
    : "quoteError";
}

function stockShortfall(error: unknown) {
  if (
    quoteError(error) !== "insufficient" ||
    !error ||
    typeof error !== "object" ||
    !("details" in error) ||
    typeof error.details !== "string"
  )
    return null;
  try {
    const value = JSON.parse(error.details);
    if (
      typeof value.item_id === "string" &&
      typeof value.on_date_thousandths === "string" &&
      typeof value.safe_thousandths === "string" &&
      /^\d{1,16}$/.test(value.on_date_thousandths) &&
      /^\d{1,16}$/.test(value.safe_thousandths)
    ) {
      return {
        item: value.item_id as string,
        onDate: Number(value.on_date_thousandths),
        safe: Number(value.safe_thousandths),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function ReviewCard({
  quote,
  options,
  payload,
}: {
  payload: WirePayload;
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
      {typeof payload.payment_method === "string" && (
        <p>
          {label("method")}: {payload.payment_method.toUpperCase()}
        </p>
      )}
      {payload.kind === "reversal" && (
        <>
          {options?.originalReference && (
            <p>
              {label("reference")}: KB-{options.originalReference}
            </p>
          )}
          <p>{label("reversalHint")}</p>
        </>
      )}
      {typeof payload.note === "string" && (
        <p>
          {label("note")}: {payload.note}
        </p>
      )}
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
          <h2>{label("availableStock")}</h2>
          <ul className="finance-allocations finance-stock-review">
            {quote.stock.map((stock) => {
              const item =
                options?.items.find((i) => i.id === stock.item_id) ??
                quote.lines.find((i) => i.item_id === stock.item_id);
              const name =
                item && ("name" in item ? item.name : item.item_name);
              return (
                <li key={stock.item_id}>
                  <strong>
                    {name} · {item?.unit}
                  </strong>
                  <div>
                    <div>
                      {label("transactionDateStock")}:{" "}
                      {Number(stock.before_on_date_thousandths) / 1000} →{" "}
                      {Number(stock.after_on_date_thousandths) / 1000}
                    </div>
                    <div>
                      {label("currentStock")}:{" "}
                      {Number(stock.before_thousandths) / 1000} →{" "}
                      {Number(stock.after_thousandths) / 1000}
                    </div>
                  </div>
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
  initialDraft,
  spokenTotal,
  returnTo,
  voiceEnabled,
  business,
  original,
  service,
  catalog,
  settings,
  correction,
}: {
  initialKind: EntryKind;
  initialDraft?: ReturnType<typeof newDraft>;
  spokenTotal?: string | null;
  returnTo: string;
  voiceEnabled?: boolean;
  business: string;
  original: string;
  service: FinanceService;
  catalog: CatalogService;
  settings?: SettingsService;
  correction?: {
    key: string;
    id: string;
    step: "prepare" | "reverse" | "replace";
    reference: string;
    nextKind: EntryKind;
    originalRow: Activity;
  };
}) {
  const { label, t, locale } = useFinanceCopy();
  const navigate = useNavigate();
  const { label: voiceLabel } = useVoiceCopy();
  const [acceptedTotal, setAcceptedTotal] = useState<string | null>(null);
  const expected = spokenTotal ? parsePaise(spokenTotal) : null;
  const [kind, setKind] = useState(initialKind);
  const [draft, setDraft] = useState(
    () => initialDraft ?? { ...newDraft(), original },
  );
  const [creation, setCreation] = useState<{
    index: number;
    name: string;
  } | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const loadSubmission = useCallback(
    async (signal: AbortSignal) => [await service.submission(business, signal)],
    [business, service],
  );
  const initial = useRecords(loadSubmission);
  const recovery = submission ?? initial.rows[0];
  const [completed, setCompleted] = useState<{
    id: string;
    reference: string;
    destination?: string;
  }>();
  useEffect(() => {
    if (completed)
      navigate(completed.destination ?? returnTo, {
        replace: true,
        state: {
          transactionSaved: completed.reference,
          transactionSavedId: completed.id,
        },
      });
  }, [completed, navigate, returnTo]);
  const [pending, setPending] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);
  useEffect(() => {
    if (correction?.step !== "replace" || recovery?.state !== "posted") return;
    const saved = readCorrection(correction.key);
    if (saved?.request !== recovery.request) return;
    try {
      writeCorrection(correction.key, {
        payload: null,
        replacement: recovery.result.id,
      });
    } catch {
      // The server receipt remains available even when local storage is unavailable.
    }
  }, [correction, recovery]);
  const [notice, setNotice] = useState<
    | "invalid"
    | "insufficient"
    | "quoteError"
    | "stale"
    | "staleFailed"
    | "unknown"
    | null
  >(null);
  const [shortfall, setShortfall] =
    useState<ReturnType<typeof stockShortfall>>(null);
  const busy = useRef(false);

  const load = useCallback(
    async (signal: AbortSignal): Promise<Options[]> => {
      const trade =
        kind === "sale" || kind === "purchase" || kind === "opening_stock";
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
      const target =
        initialKind === "reversal" && original
          ? await service.detail(business, original, signal)
          : null;
      return [
        {
          parties,
          items,
          balances,
          stock,
          bills,
          advances,
          originalReference: target?.transaction.posting_number,
        },
      ];
    },
    [business, catalog, initialKind, kind, original, service],
  );
  const options = useRecords(load);
  const rows = options.rows[0];

  const estimate = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        if (
          !rows ||
          pending ||
          review ||
          recovery?.state !== "none" ||
          (kind !== "sale" && kind !== "purchase")
        )
          return [];
        let payload: WirePayload;
        try {
          payload = wireDraft(kind, draft);
        } catch {
          return [];
        }
        await new Promise((resolve) => setTimeout(resolve, 380));
        signal.throwIfAborted();
        return [await service.preview(business, payload, signal)];
      },
      [business, draft, kind, pending, recovery?.state, review, rows, service],
    ),
  );
  const shortageItem = rows?.items.find((item) => item.id === shortfall?.item);
  const shortageMessage =
    shortfall && shortageItem
      ? locale === "ta"
        ? `${shortageItem.name}: தேர்ந்தெடுத்த தேதியில் ${shortfall.onDate / 1000} ${shortageItem.unit} இருந்தது. பின்னர் பதிவான நகர்வுகளைக் கணக்கில் கொண்டால் ${shortfall.safe / 1000} ${shortageItem.unit} வரை விற்கலாம். அளவைக் குறைக்கவும் அல்லது தேதியைச் சரிபார்க்கவும்.`
        : `${shortageItem.name}: ${shortfall.onDate / 1000} ${shortageItem.unit} were available on the selected date. After later recorded movements, you can sell up to ${shortfall.safe / 1000} ${shortageItem.unit}. Reduce the quantity or check the date.`
      : null;
  const estimateQuote = estimate.rows[0];
  async function getReview(payload: WirePayload) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setReview(null);
    setNotice(null);
    setShortfall(null);
    try {
      setReview({ payload, quote: await service.preview(business, payload) });
    } catch (error) {
      setNotice(quoteError(error));
      setShortfall(stockShortfall(error));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    try {
      const payload = wireDraft(kind, draft);
      if (correction?.step === "prepare") {
        try {
          writeCorrection(correction.key, { payload });
        } catch {
          setStorageError(true);
          return;
        }
        markFormSaved(event.currentTarget);
        navigate(
          `/transactions/new/reversal?original=${correction.id}&correction=${correction.id}`,
        );
        return;
      }
      void getReview(payload);
    } catch {
      setNotice("invalid");
    }
  }
  async function resolve(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setUncertain(false);
    try {
      await action();
    } catch {
      setUncertain(true);
    } finally {
      setPending(false);
      busy.current = false;
    }
  }
  async function acceptResult(outcome: Submission, payload?: WirePayload) {
    setSubmission(outcome);
    if (outcome.state !== "posted" || correction) return;
    await service.acknowledge(business, outcome.request);
    setAttempt(null);
    setReview(null);
    const lines = payload?.lines;
    const item = Array.isArray(lines) ? lines[0]?.item_id : undefined;
    setCompleted({
      ...outcome.result,
      destination:
        outcome.result.kind === "opening_stock" &&
        item &&
        returnTo !== "/items/opening-stock-import"
          ? `/items?item=${encodeURIComponent(item)}`
          : undefined,
    });
  }
  function send() {
    void resolve(async () => {
      const envelope =
        attempt ??
        (review
          ? {
              request:
                (correction?.step === "replace"
                  ? readCorrection(correction.key)?.request
                  : undefined) ?? crypto.randomUUID(),
              payload: review.payload,
              confirmation: review.quote.confirmation,
            }
          : null);
      if (!envelope || recovery?.state !== "none") return;
      if (correction?.step === "replace") {
        const saved = readCorrection(correction.key);
        if (!saved?.payload) {
          setStorageError(true);
          return;
        }
        try {
          writeCorrection(correction.key, {
            ...saved,
            payload: envelope.payload,
            request: envelope.request,
          });
        } catch {
          setStorageError(true);
          return;
        }
      }
      setAttempt(envelope);
      const staged = await service.stage(
        business,
        envelope,
        recovery.generation,
      );
      if (staged.state === "posted" && staged.request !== envelope.request)
        setSubmission(staged);
      else await acceptResult(staged, envelope.payload);
      if (staged.state === "none") {
        setAttempt(null);
        setReview(null);
        setNotice("staleFailed");
      }
      if (staged.state === "pending" && staged.request === envelope.request)
        await acceptResult(
          await service.submit(business, staged.request),
          envelope.payload,
        );
    });
  }
  function resume(request: string) {
    void resolve(async () =>
      acceptResult(await service.submit(business, request)),
    );
  }
  function acknowledge(
    outcome: Extract<Submission, { state: "posted" | "review_required" }>,
  ) {
    void resolve(async () => {
      await service.acknowledge(business, outcome.request);
      setAttempt(null);
      setSubmission(await service.submission(business));
      setReview(null);
      if (outcome.state === "posted") {
        if (!correction) {
          setCompleted(outcome.result);
          return;
        }
        setKind(initialKind);
        setDraft(initialDraft ?? { ...newDraft(), original });
        options.reload();
        if (
          correction?.step === "reverse" &&
          outcome.result.kind === "reversal"
        ) {
          const target = await service.detail(
            business,
            correction.id,
            AbortSignal.timeout(15000),
          );
          if (target.transaction.reversed_by !== outcome.result.id) return;
          navigate(
            `/transactions/new/${correction.nextKind}?duplicate=${correction.id}&correction=${correction.id}&replace=1`,
          );
        }
        return;
      }
      if (correction?.step === "replace") {
        const saved = readCorrection(correction.key);
        if (saved?.request === outcome.request) {
          try {
            writeCorrection(correction.key, { payload: outcome.payload });
          } catch {
            setStorageError(true);
            return;
          }
        }
      }
      const draftKind = entryKind(outcome.payload, rows?.parties ?? []);
      setKind(draftKind);
      setDraft(draftFromWire(outcome.payload));
      const payload = { ...outcome.payload };
      delete payload.allow_advance;
      try {
        setReview({ payload, quote: await service.preview(business, payload) });
        setNotice("stale");
      } catch {
        setNotice("staleFailed");
      }
    });
  }
  if (!recovery)
    return (
      <section className="finance-page transaction-page">
        <SectionHeader title={label(kind)} />
        {initial.status === "error" && (
          <p role="alert">{label("recoveryLoadError")}</p>
        )}
        <RecordsState status={initial.status} retry={initial.reload} />
      </section>
    );
  if (recovery.state === "posted")
    return (
      <section className="finance-page transaction-page">
        <SectionHeader title={label("success")} />
        <Card tone="sage" className="transaction-receipt">
          <p role="status">
            <strong>{recovery.result.reference}</strong> ·{" "}
            <Money value={recovery.result.total_paise} />
          </p>
          <div className="access-links">
            <Link
              className="button primary"
              to={`/bills/${recovery.result.id}`}
            >
              {label("viewBill")}
            </Link>
            <Button disabled={pending} onClick={() => acknowledge(recovery)}>
              {label("continue")}
            </Button>
          </div>
          {uncertain && <p role="alert">{label("unknown")}</p>}
        </Card>
      </section>
    );
  if (recovery.state === "review_required")
    return (
      <section className="finance-page transaction-page">
        <SectionHeader title={label("review")} />
        <Card>
          <p role="alert">{label("stale")}</p>
          <Button
            primary
            disabled={pending || options.status !== "ready"}
            onClick={() => acknowledge(recovery)}
          >
            {label("review")}
          </Button>
          <RecordsState status={options.status} retry={options.reload} />
          {uncertain && <p role="alert">{label("unknown")}</p>}
        </Card>
      </section>
    );
  if (recovery.state === "pending" || uncertain)
    return (
      <section className="finance-page transaction-page">
        <SectionHeader title={label("recovery")} />
        <Card>
          <p role="alert">{label("unknown")}</p>
          <Button
            primary
            disabled={pending}
            onClick={() =>
              recovery.state === "pending" ? resume(recovery.request) : send()
            }
          >
            {pending ? t.working : label("retryPost")}
          </Button>
        </Card>
      </section>
    );
  const totalMismatch =
    review &&
    expected !== null &&
    expected.toString() !== review.quote.total_paise &&
    acceptedTotal !== review.quote.confirmation;
  if (review) {
    const edit = () => {
      if (pending) return;
      setReview(null);
      setNotice(null);
    };
    return (
      <section className="finance-page transaction-page" data-unsaved-review>
        <SectionHeader
          title={l("Review Transaction", "பரிவர்த்தனையைச் சரிபார்க்கவும்")}
          back={{ label: l("Back", "பின்னால்"), onClick: edit }}
          actions={
            <Button disabled={pending} onClick={edit}>
              {l("Edit", "திருத்து")}
            </Button>
          }
        />
        {storageError && (
          <p role="alert">
            {l(
              "Draft storage is unavailable. The replacement was not submitted.",
              "வரைவு சேமிப்பு கிடைக்கவில்லை. மாற்றுப் பதிவு அனுப்பப்படவில்லை.",
            )}
          </p>
        )}
        {correction?.step === "replace" && (
          <p>
            {l(
              "Review this replacement separately. The original is already reversed.",
              "அசல் பதிவு திருப்பப்பட்டது. மாற்றுப் பதிவைத் தனியாகச் சரிபார்க்கவும்.",
            )}
          </p>
        )}
        <Card className="transaction-review">
          {notice && (
            <p role="alert">
              {notice === "insufficient" && shortageMessage
                ? shortageMessage
                : label(notice)}
            </p>
          )}
          <ReviewCard
            quote={review.quote}
            options={rows}
            payload={review.payload}
          />
        </Card>
        <StickyActionFooter>
          {totalMismatch ? (
            <>
              <p role="alert">{voiceLabel("mismatch")}</p>
              <Button
                primary
                disabled={pending}
                onClick={() => setAcceptedTotal(review.quote.confirmation)}
              >
                {voiceLabel("useCalculated")}
              </Button>
            </>
          ) : review.quote.requires_advance_confirmation ? (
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
            <Button primary disabled={pending} onClick={send}>
              {pending
                ? t.working
                : locale === "ta"
                  ? "உறுதிசெய்து சேமி"
                  : "Confirm & Save"}
            </Button>
          )}
          <Button disabled={pending} onClick={() => navigate("/bills")}>
            {l("Cancel", "ரத்து செய்க")}
          </Button>
        </StickyActionFooter>
      </section>
    );
  }

  return (
    <section className="finance-page transaction-page">
      <SectionHeader title={label(kind)} />
      {correction && (
        <Card>
          <p>
            <Link to={`/bills/${correction.id}`}>{correction.reference}</Link>
          </p>
          <p>
            {correction.originalRow.party_name ?? label("noParty")} ·{" "}
            {correction.originalRow.business_date} ·{" "}
            <Money value={correction.originalRow.total_paise} />
          </p>
          <p>
            {correction.step === "prepare"
              ? l(
                  "Prepare the replacement first. The original remains posted until you review and confirm a separate reversal.",
                  "முதலில் மாற்றுப் பதிவைத் தயாரிக்கவும். திருப்புதலை உறுதிசெய்யும் வரை அசல் பதிவு தொடரும்.",
                )
              : correction.step === "reverse"
                ? l(
                    "The replacement draft is saved in this tab. Review and confirm the reversal before posting the replacement.",
                    "மாற்று வரைவு இந்தத் தாவலில் சேமிக்கப்பட்டுள்ளது. முதலில் திருப்புதலை உறுதிசெய்க.",
                  )
                : l(
                    "Reversal posted. Review and confirm the replacement separately.",
                    "திருப்புதல் பதிவு செய்யப்பட்டது. மாற்றுப் பதிவைத் தனியாக உறுதிசெய்க.",
                  )}
          </p>
        </Card>
      )}
      {storageError && (
        <p role="alert">
          {l(
            "Draft storage is unavailable. The correction has not advanced.",
            "வரைவு சேமிப்பு கிடைக்கவில்லை. திருத்தம் தொடரவில்லை.",
          )}
        </p>
      )}
      {creation && (
        <CreateItemDialog
          name={creation.name}
          shop={business}
          catalog={catalog}
          settings={settings}
          close={() => {
            options.reload();
            setCreation(null);
          }}
          created={(item) => {
            setDraft((current) => ({
              ...current,
              lines: current.lines.map((line, index) =>
                index === creation.index
                  ? catalogueLine(
                      item,
                      kind === "sale" ? "sale" : "purchase",
                      line.quantity,
                    )
                  : line,
              ),
            }));
            options.reload();
            setCreation(null);
          }}
        />
      )}
      <RecordsState status={options.status} retry={options.reload} />
      {options.status === "ready" && rows && (
        <Card className="transaction-form">
          {kind === "sale" && voiceEnabled && (
            <Link className="button" to="/voice">
              {voiceLabel("entry")}
            </Link>
          )}
          <form onSubmit={submit}>
            <fieldset disabled={pending}>
              <EntryFields
                kind={kind}
                draft={draft}
                options={rows}
                catalog={catalog}
                shop={business}
                createItem={(index, name) => setCreation({ index, name })}
                estimate={estimateQuote}
                change={setDraft}
              />
              {estimateQuote && (
                <Summary
                  rows={[
                    [
                      label("total"),
                      <Money value={estimateQuote.total_paise} />,
                    ],
                    [
                      label("paidAmount"),
                      <Money value={estimateQuote.paid_paise} />,
                    ],
                    [
                      label("pending"),
                      <Money value={estimateQuote.pending_paise} />,
                    ],
                  ]}
                />
              )}
              {notice && (
                <p role="alert" className="access-error">
                  {notice === "insufficient" && shortageMessage
                    ? shortageMessage
                    : label(notice)}
                </p>
              )}
              <div className="transaction-submit">
                <Button primary type="submit" className="access-submit">
                  {pending
                    ? t.working
                    : correction?.step === "prepare"
                      ? l(
                          "Save replacement draft and review reversal",
                          "மாற்று வரைவைக் காத்து திருப்புதலைச் சரிபார்",
                        )
                      : locale === "en" && kind === "sale"
                        ? "Review Sale"
                        : locale === "en" && kind === "purchase"
                          ? "Review Purchase"
                          : label("review")}
                </Button>
              </div>
            </fieldset>
          </form>
        </Card>
      )}
    </section>
  );
}

function useCorrectionSource(
  service: FinanceService,
  shop: string,
  id: string,
) {
  return useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        if (!id || !shop) return [];
        return [await service.detail(shop, id, signal)];
      },
      [id, shop, service],
    ),
  );
}

export function TransactionPage({
  service,
  catalog,
  settings,
  voiceEnabled,
}: {
  service: FinanceService;
  catalog: CatalogService;
  settings?: SettingsService;
  voiceEnabled?: boolean;
}) {
  const { label } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const { state } = useSession();
  const location = useLocation();
  const voice = voiceHandoff(
    location.state,
    activeBusiness?.id ?? "",
    state.status === "authenticated" ? state.userId : "",
  );
  const kind = useParams().kind as EntryKind;
  const stockImport =
    kind === "opening_stock" && state.status === "authenticated"
      ? importDraft(location.state, activeBusiness?.id ?? "", state.userId)
      : undefined;

  const [params] = useSearchParams();
  const openingItem = kind === "opening_stock" ? params.get("item") : null;
  const openingState = location.state;
  const scopedOpening =
    openingState?.businessId === activeBusiness?.id &&
    state.status === "authenticated" &&
    openingState?.userId === state.userId;
  const openingQuantity =
    scopedOpening && typeof openingState?.openingQuantity === "string"
      ? openingState.openingQuantity
      : "1";
  const openingDraft = openingItem ? newDraft() : undefined;
  if (openingDraft) {
    openingDraft.lines[0].item = openingItem ?? "";
    openingDraft.lines[0].quantity = openingQuantity;
    if (scopedOpening && typeof openingState.openingCost === "string")
      openingDraft.lines[0].price = openingState.openingCost;
  }
  const original = params.get("original") ?? "";
  const duplicate = params.get("duplicate");
  const duplicateShop = activeBusiness?.id ?? "";
  const copy = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        if (!duplicate || !duplicateShop) return [];
        const detail = await service.detail(duplicateShop, duplicate, signal);
        const row = detail.transaction;
        if (
          row.kind !== kind ||
          !["sale", "purchase", "expense", "collection", "payment"].includes(
            kind,
          )
        )
          throw Error("Unsupported transaction copy");
        return [
          {
            ...newDraft(),
            party: row.party_id ?? "",
            note: row.note ?? "",
            method: row.payment_method ?? "cash",
            amount: String(row.total_paise / 100),
            paid: String((row.original_paid_paise ?? 0) / 100),
            category: row.expense_category ?? "other",
            mode: detail.lines.length
              ? ("lines" as const)
              : ("amount" as const),
            lines: detail.lines.length
              ? detail.lines.map((line) => {
                  if (
                    !line.tax_mode ||
                    !line.discount_mode ||
                    line.tax_bps == null ||
                    line.discount_value == null
                  )
                    throw Error("Original item preferences unavailable");
                  return {
                    item: line.item_id,
                    quantity: String(Number(line.quantity_thousandths) / 1000),
                    price: String(Number(line.unit_paise) / 100),
                    taxMode: line.tax_mode,
                    taxRate: String(line.tax_bps / 100),
                    discountMode: line.discount_mode,
                    discount: String(Number(line.discount_value) / 100),
                  };
                })
              : [{ ...blankLine }],
          },
        ];
      },
      [duplicate, duplicateShop, kind, service],
    ),
  );
  const correctionId = params.get("correction") ?? "";
  const key = correctionKey(
    state.status === "authenticated" ? state.userId : "",
    duplicateShop,
    correctionId,
  );
  const saved = correctionId ? readCorrection(key) : null;
  const correctionRecord = useCorrectionSource(
    service,
    duplicateShop,
    correctionId,
  );
  const step =
    kind === "reversal"
      ? "reverse"
      : params.has("replace")
        ? "replace"
        : "prepare";
  const source = correctionRecord.rows[0]?.transaction;
  const loadedCorrection =
    correctionId && source
      ? ({
          key,
          id: correctionId,
          step,
          reference: `KB-${source.posting_number}`,
          nextKind: source.kind as EntryKind,
          originalRow: source,
        } as const)
      : undefined;
  let replacementDraft: ReturnType<typeof newDraft> | undefined;
  if (step !== "reverse" && saved?.payload?.kind === kind) {
    try {
      if (saved?.payload) {
        replacementDraft = draftFromWire(saved.payload);
        wireDraft(kind, replacementDraft);
      }
    } catch {
      replacementDraft = undefined;
    }
  }
  const preselected = params.get("party") ?? "";
  if (
    !entryKinds.includes(kind) ||
    (kind === "reversal" && !/^[0-9a-f-]{36}$/i.test(original))
  )
    return <Navigate to="/bills" replace />;
  if (!activeBusiness || state.status !== "authenticated")
    return <Navigate to="/" replace />;
  if (!["owner", "manager"].includes(activeBusiness.role))
    return (
      <Card>
        <p role="alert">{label("readOnly")}</p>
        <BillsLink />
      </Card>
    );
  if (correctionId && correctionRecord.status !== "ready")
    return (
      <RecordsState
        status={correctionRecord.status}
        retry={correctionRecord.reload}
      />
    );
  if (source?.reversed_by && saved?.replacement && step === "replace")
    return <Navigate to={`/bills/${saved.replacement}`} replace />;
  if (
    correctionId &&
    (!source ||
      !["sale", "purchase", "expense", "collection", "payment"].includes(
        source.kind,
      ) ||
      (step === "prepare" &&
        (duplicate !== correctionId || source.reversed_by)) ||
      (step === "reverse" && (original !== correctionId || !saved?.payload)) ||
      (step === "replace" &&
        (!source.reversed_by || !replacementDraft || source.kind !== kind)))
  )
    return (
      <Card>
        <p role="alert">{label("invalid")}</p>
        <BillsLink />
      </Card>
    );
  if (duplicate && copy.status !== "ready")
    return <RecordsState status={copy.status} retry={copy.reload} />;
  return (
    <Editor
      key={`${state.userId}:${activeBusiness.id}:${kind}:${original}:${location.key}`}
      correction={loadedCorrection}
      initialKind={kind}
      spokenTotal={
        voice && voiceTarget(voice.draft) === location.pathname
          ? voice.draft.amount
          : null
      }
      voiceEnabled={voiceEnabled}
      returnTo={
        stockImport
          ? "/items/opening-stock-import"
          : openingItem
            ? `/items?item=${encodeURIComponent(openingItem)}`
            : preselected
              ? `/parties?party=${encodeURIComponent(preselected)}`
              : "/bills"
      }
      initialDraft={
        voice && voiceTarget(voice.draft) === location.pathname
          ? financeVoiceDraft(voice)
          : (replacementDraft ??
            stockImport ??
            openingDraft ??
            copy.rows[0] ??
            (preselected ? { ...newDraft(), party: preselected } : undefined))
      }
      business={activeBusiness.id}
      original={original}
      service={service}
      catalog={catalog}
      settings={settings}
    />
  );
}
