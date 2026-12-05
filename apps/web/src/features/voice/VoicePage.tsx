import { SectionHeader } from "../../components/SectionHeader";
import { Icon } from "../../components/Icon";
import { useSession } from "../auth/session";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import type { CatalogService } from "../catalog/service";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { isIsoDate, type VoiceDraft } from "./contract";
import { useVoiceCopy } from "./copy";
import {
  exactName,
  matchingUnits,
  candidates,
  storeVoiceHandoff,
  voiceTarget,
} from "./handoff";
import { useRecording } from "./recording";
import type { VoiceService } from "./service";

function errorStatus(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "context" in error &&
    error.context instanceof Response
  )
    return error.context.status;
  return 0;
}
function partyType(draft: VoiceDraft) {
  return draft.intent === "CREATE_OPENING_BALANCE"
    ? draft.partyKind
    : ["CREATE_PURCHASE", "PAY_SUPPLIER"].includes(draft.intent)
      ? "supplier"
      : "customer";
}
function missingFields(draft: VoiceDraft) {
  const missing = new Set<
    | "fieldDate"
    | "fieldName"
    | "fieldQuantity"
    | "fieldPrice"
    | "fieldUnit"
    | "fieldAmount"
    | "fieldPaid"
    | "fieldMethod"
    | "fieldCategory"
  >();
  const catalog = [
    "CREATE_CUSTOMER",
    "CREATE_SUPPLIER",
    "CREATE_ITEM",
  ].includes(draft.intent);
  const trade =
    draft.intent === "CREATE_SALE" || draft.intent === "CREATE_PURCHASE";
  if (catalog && !draft.name) missing.add("fieldName");
  if (draft.intent === "CREATE_ITEM") {
    if (!draft.unit) missing.add("fieldUnit");
    if (!draft.sellPrice || !draft.buyPrice) missing.add("fieldPrice");
  }
  if (!catalog && !draft.businessDate) missing.add("fieldDate");
  if (trade && draft.paid === null) missing.add("fieldPaid");
  if (trade && draft.paid !== null && Number(draft.paid) > 0 && !draft.method)
    missing.add("fieldMethod");
  if (
    ["CREATE_EXPENSE", "RECEIVE_CUSTOMER_PAYMENT", "PAY_SUPPLIER"].includes(
      draft.intent,
    ) &&
    !draft.method
  )
    missing.add("fieldMethod");
  if (
    [
      "CREATE_EXPENSE",
      "CREATE_OPENING_BALANCE",
      "RECEIVE_CUSTOMER_PAYMENT",
      "PAY_SUPPLIER",
    ].includes(draft.intent) ||
    (draft.intent === "CREATE_SALE" && !draft.lines.length)
  ) {
    if (!draft.amount) missing.add("fieldAmount");
  }
  if (draft.intent === "CREATE_EXPENSE" && !draft.category)
    missing.add("fieldCategory");
  if (
    draft.lines.some((line) => !line.quantity) ||
    (["CREATE_PURCHASE", "CREATE_OPENING_STOCK"].includes(draft.intent) &&
      !draft.lines.length)
  )
    missing.add("fieldQuantity");
  if (draft.lines.some((line) => !line.price)) missing.add("fieldPrice");
  return [...missing];
}
export function VoicePage({
  service,
  catalog,
}: {
  service: VoiceService;
  catalog: CatalogService;
}) {
  const { label, t } = useVoiceCopy();
  const business = useBusiness().activeBusiness;
  const auth = useSession().state;
  const user = auth.status === "authenticated" ? auth.userId : "";
  const shop = business?.id ?? "";
  const navigate = useNavigate();
  const microphone = useRecording();
  const [typed, setTyped] = useState("");
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [partyId, setParty] = useState("");
  const [itemIds, setItems] = useState<string[]>([]);
  const [walkIn, setWalkIn] = useState(false);
  const [status, setStatus] = useState<
    "failure" | "unavailable" | "quota" | null
  >(null);
  const [processing, setProcessing] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        const settings = await service.settings(shop, signal);
        if (!settings.enabled) return [{ settings, parties: [], items: [] }];
        const [parties, items] = await Promise.all([
          catalog.listParties(shop, signal),
          catalog.listItems(shop, signal),
        ]);
        return [
          { settings, parties: parties.filter((p) => !p.archived), items },
        ];
      },
      [service, catalog, shop],
    ),
  );
  const data = records.rows[0];
  const canWrite = business?.role === "owner" || business?.role === "manager";
  async function process(input: Blob | string) {
    if (request.current || !data?.settings.enabled) return;
    const control = new AbortController();
    request.current = control;
    setProcessing(true);
    setStatus(null);
    try {
      const result = await service.process(
        shop,
        input,
        control.signal,
        draft ?? undefined,
      );
      if (control.signal.aborted) return;
      const parsed = result.draft;
      if (draft && parsed.intent === "UNKNOWN") {
        setStatus("failure");
        return;
      }
      if (
        parsed.businessDate &&
        (!isIsoDate(parsed.businessDate) || parsed.businessDate > result.today)
      )
        parsed.businessDate = null;
      setDraft(parsed);
      setWalkIn(false);
      const hits = candidates(
        data.parties.filter((p) => p.kind === partyType(parsed)),
        parsed.party,
      );
      setParty(
        (data.settings.ask && parsed.intent === "CREATE_SALE") ||
          hits.length !== 1 ||
          !exactName(hits[0].name, parsed.party)
          ? ""
          : hits[0].id,
      );
      setItems(
        parsed.lines.map((line) => {
          if (!data.settings.match) return "";
          const hits = candidates(data.items, line.name).filter(
            (item) => !line.unit || matchingUnits(item.unit, line.unit),
          );
          return hits.length === 1 && exactName(hits[0].name, line.name)
            ? hits[0].id
            : "";
        }),
      );
    } catch (error) {
      if (!control.signal.aborted) {
        const status = errorStatus(error);
        setStatus(
          status === 503 ? "unavailable" : status === 429 ? "quota" : "failure",
        );
      }
    } finally {
      if (request.current === control) {
        request.current = null;
        setProcessing(false);
      }
    }
  }
  const target = draft && voiceTarget(draft);
  const missing = draft && target ? missingFields(draft) : [];
  const partyRequired =
    draft &&
    [
      "CREATE_SALE",
      "CREATE_PURCHASE",
      "RECEIVE_CUSTOMER_PAYMENT",
      "PAY_SUPPLIER",
      "CREATE_OPENING_BALANCE",
    ].includes(draft.intent);
  const suggestedOrder = <T extends { id: string; name: string }>(
    rows: T[],
    name: string | null,
  ) => {
    const first = candidates(rows, name);
    const ids = new Set(first.map((row) => row.id));
    return [...first, ...rows.filter((row) => !ids.has(row.id))];
  };
  const duplicates =
    draft?.intent === "CREATE_ITEM"
      ? candidates(data?.items ?? [], draft.name)
      : draft?.intent === "CREATE_CUSTOMER" ||
          draft?.intent === "CREATE_SUPPLIER"
        ? candidates(
            (data?.parties ?? []).filter(
              (p) =>
                p.kind ===
                (draft.intent === "CREATE_CUSTOMER" ? "customer" : "supplier"),
            ),
            draft.name,
          )
        : [];
  return (
    <section className="finance-page voice-page">
      <SectionHeader title={label("entry")} />
      <Link to="/">{label("manual")}</Link>
      {canWrite && (
        <RecordsState status={records.status} retry={records.reload} />
      )}
      {!canWrite || data?.settings.enabled === false ? (
        <Card>
          <p>{label("off")}</p>
          <Link to="/voice/settings">{label("settings")}</Link>
        </Card>
      ) : null}
      {canWrite && data?.settings.enabled && (
        <Card className="voice-capture">
          <div
            className="voice-indicator"
            data-recording={microphone.state === "recording"}
            aria-hidden="true"
          >
            <Icon name="mic" />
          </div>
          <p>{label("privacy")}</p>
          <div className="access-links">
            {microphone.state === "idle" && (
              <Button
                primary
                disabled={processing}
                onClick={() => void microphone.start()}
              >
                {label("start")}
              </Button>
            )}
            {microphone.state === "recording" && (
              <Button primary onClick={microphone.stop}>
                {label("stop")} · {microphone.seconds}s
              </Button>
            )}
            {(microphone.state !== "idle" || microphone.audio) && (
              <Button disabled={processing} onClick={microphone.cancel}>
                {label("cancel")}
              </Button>
            )}
            {microphone.audio && (
              <Button
                disabled={processing}
                onClick={() =>
                  microphone.audio && void process(microphone.audio)
                }
              >
                {label("process")}
              </Button>
            )}
          </div>
          {microphone.state === "requesting" && (
            <p role="status">{label("micPending")}</p>
          )}
          {microphone.error && <p role="alert">{label(microphone.error)}</p>}
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              void process(typed);
            }}
          >
            <label className="field">
              {label("typed")}
              <textarea
                maxLength={4000}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </label>
            <Button
              type="submit"
              disabled={
                !typed.trim() || processing || microphone.state !== "idle"
              }
            >
              {label("process")}
            </Button>
          </form>
          {processing && (
            <p role="status">
              {label("pending")}{" "}
              <Button
                onClick={() => {
                  request.current?.abort();
                  request.current = null;
                  setProcessing(false);
                }}
              >
                {t.close}
              </Button>
            </p>
          )}
          {status && (
            <p className="voice-status" role="alert">
              {label(status)}
            </p>
          )}
        </Card>
      )}
      {canWrite && draft && (
        <Card>
          {!target ? (
            <p role="alert">{label("unknown")}</p>
          ) : (
            <>
              <p>{label("warning")}</p>
              {missing.length > 0 && (
                <p role="status">
                  {label("missing")} {missing.map(label).join(", ")}.
                </p>
              )}
              {duplicates.length > 0 && (
                <p role="alert">{label("duplicate")}</p>
              )}
              {draft.intent === "CREATE_OPENING_BALANCE" &&
                !draft.partyKind && (
                  <label className="field">
                    {label("party")}
                    <select
                      value=""
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          partyKind: e.target.value as "customer" | "supplier",
                        })
                      }
                    >
                      <option value="">{label("blank")}</option>
                      <option value="customer">{label("customer")}</option>
                      <option value="supplier">{label("supplier")}</option>
                    </select>
                  </label>
                )}
              {partyRequired && (
                <label className="field">
                  {label("party")} {draft.party}
                  <select
                    value={partyId}
                    onChange={(e) => {
                      setParty(e.target.value);
                      setWalkIn(false);
                    }}
                  >
                    <option value="">{label("blank")}</option>
                    {suggestedOrder(
                      data?.parties.filter(
                        (p) => p.kind === partyType(draft),
                      ) ?? [],
                      draft.party,
                    ).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {draft.intent === "CREATE_SALE" && !partyId && (
                <label className="finance-check">
                  <input
                    type="checkbox"
                    checked={walkIn}
                    onChange={(e) => setWalkIn(e.target.checked)}
                  />
                  {label("walk")}
                </label>
              )}
              {draft.lines.map((line, index) => (
                <label className="field" key={index}>
                  {label("item")} · {line.name} {line.unit}
                  <select
                    value={itemIds[index] ?? ""}
                    onChange={(e) =>
                      setItems((previous) =>
                        draft.lines.map((_, i) =>
                          i === index ? e.target.value : (previous[i] ?? ""),
                        ),
                      )
                    }
                  >
                    <option value="">{label("blank")}</option>
                    {(data?.settings.match
                      ? suggestedOrder(data.items, line.name)
                      : (data?.items ?? [])
                    ).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.unit}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {((partyRequired && !partyId && !walkIn) ||
                draft.lines.some((_, index) => !itemIds[index])) && (
                <p>
                  {label("useExisting")}{" "}
                  <Link to="/parties" target="_blank" rel="noreferrer">
                    {t.parties}
                  </Link>{" "}
                  ·{" "}
                  <Link to="/items" target="_blank" rel="noreferrer">
                    {t.items}
                  </Link>
                </p>
              )}
              <Button
                primary
                disabled={
                  processing ||
                  (draft.intent === "CREATE_SALE" && !partyId && !walkIn) ||
                  (draft.intent === "CREATE_OPENING_BALANCE" &&
                    !draft.partyKind)
                }
                onClick={() =>
                  navigate(target, {
                    state: storeVoiceHandoff({
                      shop,
                      user,
                      draft,
                      partyId,
                      itemIds,
                      walkIn,
                    }),
                  })
                }
              >
                {label("review")}
              </Button>
            </>
          )}
        </Card>
      )}
    </section>
  );
}
