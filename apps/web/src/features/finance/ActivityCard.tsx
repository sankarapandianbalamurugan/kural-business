import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Card } from "../../components/ui";
import { useFinanceCopy } from "./copy";
import type { Activity } from "./model";
import { Money } from "./shared";

export function ActivityCard({ row }: { row: Activity }) {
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

