import { RecordEmpty } from "../../components/EmptyState";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Card } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import type { EntryKind } from "./model";
import type { BillCursor, FinanceService } from "./service";
import { ActivityCard } from "./ActivityCard";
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

export function HomeDashboard({
  service,
  invoices,
}: {
  service: FinanceService;
  invoices?: boolean;
}) {
  const { label, locale } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const shop = activeBusiness?.id ?? "";
  const writable =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);
  const [period, setPeriod] = useState<(typeof periods)[number]>("today");
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        const [dashboard, recent] = await Promise.all([
          service.dashboard(shop, "", "", signal),
          service.bills(shop, { from: "", to: "", kind: "" }, signal),
        ]);
        return [{ dashboard, recent: recent.slice(0, 5) }];
      },
      [service, shop],
    ),
  );
  const data = records.rows[0];
  const totals = data?.dashboard.periods[period];
  const entry = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        if (!totals || totals.reversals) return [];
        let before: BillCursor | undefined;
        let total = 0n;
        let paidAtSale = 0n;
        let outstanding = 0n;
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
            paidAtSale += BigInt(row.original_paid_paise);
            if (row.outstanding_paise == null && row.status !== "paid")
              return [];
            outstanding += BigInt(row.outstanding_paise ?? 0);
          }
          if (rows.length <= 50) {
            return total.toString() === totals.sales
              ? [
                  {
                    paid: paidAtSale.toString(),
                    pending: outstanding.toString(),
                  },
                ]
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
            <dt>{l("Currently outstanding", "தற்போதைய நிலுவை")}</dt>
            <dd>{split ? <Money value={split.pending} /> : "—"}</dd>
          </div>
        </dl>
        <p>
          {l(
            "Outstanding reflects payments allocated to these sales.",
            "இந்த விற்பனைகளுக்கு ஒதுக்கப்பட்ட வசூல்கள் நிலுவையில் கணக்கிடப்படுகின்றன.",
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
            data.recent.map((row) => (
              <ActivityCard key={row.id} row={row} invoices={invoices} />
            ))
          ) : (
            <RecordEmpty
              kind="bills"
              action={
                writable ? (
                  <Link className="button primary" to="/transactions/new/sale">
                    {label("sale")}
                  </Link>
                ) : undefined
              }
            />
          ))}
      </section>
    </section>
  );
}
