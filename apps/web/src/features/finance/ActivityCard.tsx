import { Link } from "react-router-dom";
import { Card } from "../../components/ui";
import { useFinanceCopy } from "./copy";
import type { Activity } from "./model";
import { BillActions } from "./BillActions";
import { Money } from "./shared";

export function ActivityCard({
  row,
  currentBalance = false,
  invoices = false,
}: {
  row: Activity;
  currentBalance?: boolean;
  invoices?: boolean;
}) {
  const { label, locale } = useFinanceCopy();
  const trade = row.kind === "sale" || row.kind === "purchase";
  const paid = currentBalance ? row.paid_paise : row.original_paid_paise;
  const path = `/bills/${row.id}`;
  const title =
    row.party_name ??
    (row.kind === "sale" ? label("walkInLabel") : label(row.kind));
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);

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
        <BillActions row={row} invoice={invoices} />
      </div>
      <p className="home-activity-date">
        <time dateTime={row.business_date}>{row.business_date}</time>
        {(currentBalance || row.status === "reversed") && (
          <> · {label(row.status)}</>
        )}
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
              <dt>
                {currentBalance
                  ? label("pending")
                  : l("Balance at entry", "பதிவின்போதைய நிலுவை")}
              </dt>
              <dd>
                {currentBalance ? (
                  row.outstanding_paise == null ? (
                    "—"
                  ) : (
                    <Money value={row.outstanding_paise} />
                  )
                ) : paid == null ? (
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
    </Card>
  );
}
