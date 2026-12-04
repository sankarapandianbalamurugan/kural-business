import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button, Dialog } from "../../components/ui";
import { useSession } from "../auth/session";
import { correctionKey, readCorrection } from "./correction";
import { useBusiness } from "../businesses/context";
import { formatMoney } from "../catalog/model";
import { useFinanceCopy } from "./copy";
import type { Activity } from "./model";

export function BillActions({
  row,
  invoice = false,
}: {
  row: Activity;
  invoice?: boolean;
}) {
  const { label, locale, t } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const [opened, setOpened] = useState(false);
  const [correction, setCorrection] = useState<"edit" | "delete" | null>(null);
  const [notice, setNotice] = useState("");
  const writable =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  const reversible =
    writable &&
    !row.reversed_by &&
    !row.reverses_id &&
    row.status !== "reversed";
  const duplicable =
    writable &&
    ["sale", "purchase", "expense", "collection", "payment"].includes(row.kind);
  const { state } = useSession();
  const saved =
    writable && state.status === "authenticated" && activeBusiness
      ? readCorrection(correctionKey(state.userId, activeBusiness.id, row.id))
      : null;
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);
  const options = l("Transaction options", "பரிவர்த்தனை விருப்பங்கள்");
  const path = `/bills/${row.id}`;
  const receipt = () =>
    [
      activeBusiness?.name,
      `KB-${row.posting_number} · ${label(row.kind)}`,
      row.business_date,
      row.party_name,
      label(row.status),
      `${label("total")}: ${formatMoney(row.total_paise, locale)}`,
      `${label("paidAmount")}: ${formatMoney(row.paid_paise, locale)}`,
      row.outstanding_paise === null
        ? ""
        : `${label("pending")}: ${formatMoney(row.outstanding_paise, locale)}`,
      row.payment_method,
    ]
      .filter(Boolean)
      .join("\n");

  async function share() {
    try {
      if (typeof navigator.share === "function")
        await navigator.share({ text: receipt() });
      else {
        await navigator.clipboard.writeText(receipt());
        setNotice(l("Receipt copied", "ரசீது நகலெடுக்கப்பட்டது"));
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setNotice(l("Could not share the receipt", "ரசீதைப் பகிர முடியவில்லை"));
    }
  }
  function print() {
    const page = window.open("", "_blank");
    if (!page) {
      setNotice(
        l("Allow popups to print the receipt", "அச்சிட பாப்அப்களை அனுமதிக்கவும்"),
      );
      return;
    }
    page.opener = null;
    const content = page.document.createElement("pre");
    content.style.whiteSpace = "pre-wrap";
    content.textContent = receipt();
    page.document.body.append(content);
    page.print();
  }
  return (
    <>
      <div className="home-activity-controls">
        {invoice && row.kind === "sale" ? (
          <Link
            className="button"
            to={path + "/invoice"}
            title={label("salesInvoice")}
            aria-label={label("salesInvoice")}
          >
            <Icon name="share" />
          </Link>
        ) : (
          <Button
            title={l("Share receipt", "ரசீதைப் பகிர்க")}
            aria-label={l("Share receipt", "ரசீதைப் பகிர்க")}
            onClick={() => void share()}
          >
            <Icon name="share" />
          </Button>
        )}
        <Button
          title={options}
          aria-label={options}
          aria-haspopup="dialog"
          onClick={() => {
            setCorrection(null);
            setOpened(true);
          }}
        >
          <Icon name="more" />
        </Button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {opened && (
        <Dialog
          title={options}
          closeLabel={t.close}
          onClose={() => setOpened(false)}
          sheet
        >
          <div className="access-links">
            {invoice && row.kind === "sale" ? (
              <Link
                className="button"
                to={path + "/invoice"}
                onClick={() => setOpened(false)}
              >
                {l("Print invoice", "பில்லை அச்சிடுக")}
              </Link>
            ) : (
              <Button onClick={print}>{l("Print", "அச்சிடுக")}</Button>
            )}
            {duplicable && (
              <Link
                className="button"
                onClick={() => setOpened(false)}
                to={`/transactions/new/${row.kind}?duplicate=${row.id}`}
              >
                {l("Duplicate", "நகலெடு")}
              </Link>
            )}
            <Button
              disabled={!reversible || !duplicable}
              onClick={() => setCorrection("edit")}
            >
              {l("Edit", "திருத்து")}
            </Button>
            <Button
              disabled={!reversible}
              onClick={() => setCorrection("delete")}
            >
              {l("Delete", "நீக்கு")}
            </Button>
            {!reversible && (
              <p>
                {l(
                  "This transaction cannot be reversed from your account or is already reversed.",
                  "இந்தப் பதிவைத் திருப்ப முடியாது அல்லது ஏற்கனவே திருப்பப்பட்டுள்ளது.",
                )}
              </p>
            )}
            {saved?.replacement && (
              <Link
                className="button"
                to={`/bills/${saved.replacement}`}
                onClick={() => setOpened(false)}
              >
                {l("View posted replacement", "மாற்றுப் பதிவைக் காண்க")}
              </Link>
            )}
            {saved?.payload && (row.reversed_by || reversible) && (
              <Link
                className="button"
                onClick={() => setOpened(false)}
                to={
                  row.reversed_by
                    ? `/transactions/new/${row.kind}?duplicate=${row.id}&correction=${row.id}&replace=1`
                    : `/transactions/new/reversal?original=${row.id}&correction=${row.id}`
                }
              >
                {l("Resume correction", "திருத்தத்தைத் தொடர்க")}
              </Link>
            )}
            {correction && (
              <div className="correction-note">
                <p>
                  {correction === "edit"
                    ? l(
                        "Prepare a replacement draft first. Review and confirm the reversal and the replacement separately.",
                        "முதலில் மாற்று வரைவினைத் தயாரிக்கவும். திருப்புதலையும் மாற்றுப் பதிவையும் தனித்தனியாக உறுதிசெய்க.",
                      )
                    : l(
                        "The original stays in history. Enter a reason and review the reversal before confirming.",
                        "அசல் பதிவு வரலாற்றில் இருக்கும். காரணம் அளித்து திருப்புதலைச் சரிபார்க்கவும்.",
                      )}
                </p>
                <Link
                  className="button primary"
                  onClick={() => setOpened(false)}
                  to={
                    correction === "edit"
                      ? `/transactions/new/${row.kind}?duplicate=${row.id}&correction=${row.id}`
                      : `/transactions/new/reversal?original=${row.id}`
                  }
                >
                  {correction === "edit"
                    ? l("Prepare replacement", "மாற்று வரைவு தயாரி")
                    : label("reverse")}
                </Link>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
