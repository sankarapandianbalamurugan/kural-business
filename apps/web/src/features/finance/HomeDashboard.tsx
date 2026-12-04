import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import type { Activity, EntryKind } from "./model";
import { FinanceLinks } from "./Reports";
import type { BillCursor, FinanceService } from "./service";
import { Money } from "./shared";

const periods = ["today", "week", "month"] as const;
const actions: {
  kind: EntryKind;
  icon: "sale" | "incoming" | "cart" | "outgoing" | "wallet";
  en: string;
  ta: string;
}[] = [
  { kind: "sale", icon: "sale", en: "Add sale", ta: "விற்பனை சேர்க்க" },
  {
    kind: "collection",
    icon: "incoming",
    en: "Receive payment",
    ta: "பணம் பெறுக",
  },
  { kind: "purchase", icon: "cart", en: "Add purchase", ta: "கொள்முதல் சேர்க்க" },
  {
    kind: "payment",
    icon: "outgoing",
    en: "Pay supplier",
    ta: "சப்ளையருக்கு செலுத்துக",
  },
  { kind: "expense", icon: "wallet", en: "Add expense", ta: "செலவு சேர்க்க" },
];

function ActivityCard({ row }: { row: Activity }) {
  const { label, locale } = useFinanceCopy();
  const [feedback, setFeedback] = useState("");
  const trade = row.kind === "sale" || row.kind === "purchase";
  const paid = row.original_paid_paise;
  const path = `/bills/${row.id}`;
  const title =
    row.party_name ??
    (row.kind === "sale" ? label("walkInLabel") : label(row.kind));
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);

  async function shareLink() {
    const url = new URL(path, window.location.origin).href;
    try {
      if (typeof navigator.share === "function") await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setFeedback(l("Link copied", "இணைப்பு நகலெடுக்கப்பட்டது"));
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setFeedback(l("Unable to share this link", "இணைப்பைப் பகிர முடியவில்லை"));
    }
  }

  return (
    <Card className="home-activity-card">
      <div className="home-activity-top">
        <div>
          <Link className="home-activity-title" to={path}>
            {title}
          </Link>
          <div className="home-activity-meta">
            <span className="home-kind">{label(row.kind)}</span>
            <span>KB-{row.posting_number}</span>
          </div>
        </div>
        <div className="home-activity-controls">
          <Button
            aria-label={l("Share bill link", "பில் இணைப்பைப் பகிர்க")}
            onClick={() => void shareLink()}
          >
            <Icon name="share" />
          </Button>
          <Link className="button" aria-label={label("billDetails")} to={path}>
            <Icon name="more" />
          </Link>
        </div>
      </div>
      <p className="home-activity-date">
        <time dateTime={row.business_date}>{row.business_date}</time>
        {row.status === "reversed" && <> · {label("reversed")}</>}
      </p>
      <dl className={`home-activity-amounts ${trade ? "home-trade" : ""}`}>
        <div>
          <dt>{trade ? label("total") : l("Amount", "தொகை")}</dt>
          <dd>
            <Money value={row.total_paise} />
          </dd>
        </div>
        {trade ? (
          <>
            <div>
              <dt>{label("paidAmount")}</dt>
              <dd>{paid == null ? "—" : <Money value={paid} />}</dd>
            </div>
            <div>
              <dt>{l("Balance at entry", "பதிவின்போதைய நிலுவை")}</dt>
              <dd>
                {paid == null ? (
                  "—"
                ) : (
                  <Money
                    value={(BigInt(row.total_paise) - BigInt(paid)).toString()}
                  />
                )}
              </dd>
            </div>
          </>
        ) : (
          <div>
            <dt>{l("Method", "முறை")}</dt>
            <dd>
              {row.payment_method === "upi"
                ? "UPI"
                : row.payment_method
                  ? label(
                      row.payment_method as "cash" | "bank" | "card" | "other",
                    )
                  : "—"}
            </dd>
          </div>
        )}
      </dl>
      {feedback && <p role="status">{feedback}</p>}
    </Card>
  );
}

export function HomeDashboard({ service }: { service: FinanceService }) {
  const { label, locale } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const shop = activeBusiness?.id ?? "";
  const writable =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);
  const [period, setPeriod] = useState<(typeof periods)[number] | "custom">(
    "today",
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const invalid = period === "custom" && (!from || !to || from > to);
  const start = period === "custom" && !invalid ? from : "";
  const end = period === "custom" && !invalid ? to : "";
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        const [dashboard, recent, alerts] = await Promise.all([
          service.dashboard(shop, start, end, signal),
          service.bills(shop, { from: "", to: "", kind: "" }, signal),
          service.alertCount(shop, signal),
        ]);
        return [{ dashboard, recent: recent.slice(0, 5), alerts }];
      },
      [service, shop, start, end],
    ),
  );
  const data = records.rows[0];
  const totals = invalid ? undefined : data?.dashboard.periods[period];
  const entry = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        if (!totals || totals.reversals) return [];
        let before: BillCursor | undefined;
        let total = 0n;
        let paid = 0n;
        // The report total is authoritative. Bound the optional entry breakdown.
        for (let page = 0; page < 20; page++) {
          const rows = await service.bills(
            shop,
            { kind: "sale", from: totals.starts, to: totals.ends, before },
            signal,
          );
          for (const row of rows.slice(0, 50)) {
            if (row.original_paid_paise == null) return [];
            total += BigInt(row.total_paise);
            paid += BigInt(row.original_paid_paise);
          }
          if (rows.length <= 50) {
            return total.toString() === totals.sales
              ? [{ paid: paid.toString(), pending: (total - paid).toString() }]
              : [];
          }
          before = rows[49];
        }
        return [];
      },
      [service, shop, totals],
    ),
  );
  const split = entry.rows[0];
  return (
    <section className="home-dashboard">
      {import.meta.env.VITE_ENABLE_DEV_EMAIL_LOGIN === "true" && (
        <p className="home-demo">
          {l(
            "Local demo only · Do not enter real financial data.",
            "உள்ளூர் மாதிரி மட்டும் · உண்மையான நிதித் தரவை உள்ளிட வேண்டாம்.",
          )}
        </p>
      )}
      <h1>{l("Sales overview", "விற்பனை நிலவரம்")}</h1>
      <div className="home-period" role="group" aria-label={label("period")}>
        {periods.map((value) => (
          <Button
            key={value}
            aria-pressed={period === value}
            onClick={() => setPeriod(value)}
          >
            {label(value)}
          </Button>
        ))}
      </div>
      <RecordsState status={records.status} retry={records.reload} />
      <Card className="home-sales">
        <p>{l("Total sales", "மொத்த விற்பனை")}</p>
        <strong className="home-sales-total">
          {totals ? <Money value={totals.sales} /> : "—"}
        </strong>
        <dl className="home-sales-split">
          <div>
            <dt>{l("Received at sale", "விற்பனையின்போது பெறப்பட்டது")}</dt>
            <dd>{split ? <Money value={split.paid} /> : "—"}</dd>
          </div>
          <div>
            <dt>{l("Pending at sale", "விற்பனையின்போது நிலுவை")}</dt>
            <dd>{split ? <Money value={split.pending} /> : "—"}</dd>
          </div>
        </dl>
        <p>
          {l(
            "Amounts at sale entry; later collections tracked separately.",
            "விற்பனை பதிவுத் தொகைகள்; பிந்தைய வசூல்கள் தனியாகக் கணக்கிடப்படுகின்றன.",
          )}
        </p>
        {entry.status === "error" && (
          <RecordsState status="error" retry={entry.reload} />
        )}
        {totals && entry.status === "ready" && !split && (
          <p>
            {l(
              "Entry split unavailable for this period.",
              "இந்தக் காலத்திற்கு பதிவுப் பிரிவு கிடைக்கவில்லை.",
            )}
          </p>
        )}
      </Card>
      <div className="home-balances">
        <Link to="/finance/ledger" className="home-balance">
          <span className="home-icon">
            <Icon name="incoming" />
          </span>
          {l("Money to receive", "வரவேண்டிய தொகை")}
          <strong>
            {data ? <Money value={data.dashboard.receivable} /> : "—"}
          </strong>
        </Link>
        <Link to="/finance/ledger?side=supplier" className="home-balance">
          <span className="home-icon">
            <Icon name="outgoing" />
          </span>
          {l("Money to pay", "செலுத்த வேண்டிய தொகை")}
          <strong>
            {data ? <Money value={data.dashboard.payable} /> : "—"}
          </strong>
        </Link>
      </div>
      {writable && (
        <section>
          <h2>{l("Quick actions", "விரைவுச் செயல்கள்")}</h2>
          <Card className="home-actions">
            {actions.map(({ kind, icon, en, ta }) => (
              <Link key={kind} to={`/transactions/new/${kind}`}>
                <span className="home-icon">
                  <Icon name={icon} />
                </span>
                {l(en, ta)}
              </Link>
            ))}
          </Card>
        </section>
      )}
      <section>
        <div className="home-recent-heading">
          <h2>{l("Recent activity", "சமீபத்திய பதிவுகள்")}</h2>
          <Link to="/bills">{l("View all", "அனைத்தையும் காண்க")}</Link>
        </div>
        {data &&
          (data.recent.length ? (
            data.recent.map((row) => <ActivityCard key={row.id} row={row} />)
          ) : (
            <Card>
              <p>{label("noBills")}</p>
            </Card>
          ))}
      </section>
      <details className="home-reports">
        <summary>{label("reports")}</summary>
        <div className="access-links">
          <Link to="/finance/reports">{label("reports")}</Link>
          <Link to="/finance/report-details?report=alerts">
            {label("stockAlerts")}
            {data ? ` (${data.alerts})` : ""}
          </Link>
        </div>
        <Button
          aria-pressed={period === "custom"}
          onClick={() => setPeriod("custom")}
        >
          {label("custom")}
        </Button>
        {period === "custom" && (
          <div className="finance-grid">
            <Field
              type="date"
              label={label("from")}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Field
              type="date"
              label={label("to")}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            {invalid && <p role="alert">{label("badRange")}</p>}
          </div>
        )}
        <FinanceLinks />
      </details>
    </section>
  );
}
