import { Link } from "react-router-dom";
import { Card } from "../../components/ui";
import { useFinanceCopy } from "./copy";
import type { Activity } from "./model";
import { BillActions } from "./BillActions";
import { Money } from "./shared";

export function TransactionTypeTag({ kind }: { kind: Activity["kind"] }) {
  const { transactionType } = useFinanceCopy();
  return <span className="home-kind">{transactionType(kind)}</span>;
}

export function ActivityCard({
  row,
  invoices = false,
}: {
  row: Activity;
  invoices?: boolean;
}) {
  const { label, transactionType } = useFinanceCopy();
  const title =
    row.party_name ??
    (row.kind === "sale" ? label("walkInLabel") : transactionType(row.kind));

  return (
    <Card className="home-activity-card">
      <div className="home-activity-meta">
        <span>KB-{row.posting_number}</span>
        <time dateTime={row.business_date}>{row.business_date}</time>
      </div>
      <div className="home-activity-top">
        <div className="activity-identity">
          <Link className="home-activity-title" to={`/bills/${row.id}`}>
            {title}
          </Link>
          <TransactionTypeTag kind={row.kind} />
        </div>
        <BillActions row={row} invoice={invoices} />
      </div>
      <dl className="home-activity-amounts">
        <div>
          <dt>{label("total")}</dt>
          <dd>
            <Money value={row.total_paise} />
          </dd>
        </div>
        {row.outstanding_paise != null && (
          <div>
            <dt>{label("pending")}</dt>
            <dd>
              <Money value={row.outstanding_paise} />
            </dd>
          </div>
        )}
        {(row.status === "reversed" || row.status === "paid") && (
          <div className="activity-state">
            <dt>{label(row.status)}</dt>
          </div>
        )}
      </dl>
    </Card>
  );
}
