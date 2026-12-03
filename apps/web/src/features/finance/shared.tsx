import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatMoney } from "../catalog/model";
import { useFinanceCopy } from "./copy";
import type { Activity, LineSummary } from "./model";

export function Money({ value }: { value: number | string }) {
  const { locale } = useFinanceCopy();
  return <>{formatMoney(Number(value), locale)}</>;
}

export function Summary({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="finance-summary">
      {rows.map(([title, value]) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FinancialLines({ lines }: { lines: LineSummary[] }) {
  const { label } = useFinanceCopy();
  return (
    <ol className="finance-lines">
      {lines.map((line, index) => (
        <li key={index}>
          <strong>{line.item_name}</strong>
          <p>
            {Number(line.quantity_thousandths) / 1000} {line.unit} ×{" "}
            <Money value={line.unit_paise} />
          </p>
          <Summary
            rows={[
              [label("discount"), <Money value={line.discount_paise} />],
              [label("tax"), <Money value={line.tax_paise} />],
              [label("total"), <Money value={line.total_paise} />],
            ]}
          />
        </li>
      ))}
    </ol>
  );
}

export function ActivityHeading({ row }: { row: Activity }) {
  const { label } = useFinanceCopy();
  return (
    <>
      <strong>
        KB-{row.posting_number} · {label(row.kind)}
      </strong>
      <span>
        {row.business_date} ·{" "}
        {row.party_name ??
          label(row.kind === "sale" ? "walkInLabel" : "noParty")}
      </span>
    </>
  );
}

export function BillsLink() {
  const { label } = useFinanceCopy();
  return (
    <Link className="button" to="/bills">
      {label("opens")}
    </Link>
  );
}
