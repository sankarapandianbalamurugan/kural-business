import { useCallback, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button, Card } from "../../components/ui";
import { useLocale } from "../../i18n/locale";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import type { FinanceService } from "../finance/service";
import { invoiceText, reminder, rupees } from "./document";
import type { SettingsService } from "../settings/service";
import type { InvoiceService } from "./service";
import "./print.css";

export function InvoicePage({
  service,
  finance,
  settings,
}: {
  service: InvoiceService;
  finance: FinanceService;
  settings?: SettingsService;
}) {
  const { locale, t } = useLocale();
  const tamil = locale === "ta";
  const l = (en: string, ta: string) => (tamil ? ta : en);
  const business = useBusiness().activeBusiness;
  const shop = business?.id ?? "";
  const { id = "" } = useParams();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const actionLock = useRef(false);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [invoice, detail] = await Promise.all([
        service.load(shop, id, signal),
        finance.detail(shop, id, signal),
      ]);
      return [{ invoice, sale: detail.transaction }];
    },
    [shop, id, service, finance],
  );
  const records = useRecords(load);
  const sharing = useRecords(
    useCallback(
      async (signal: AbortSignal) =>
        settings ? [await settings.defaults(shop, signal)] : [],
      [settings, shop],
    ),
  );
  const whatsappEnabled = !settings || sharing.rows[0]?.whatsapp === true;
  const data = records.rows[0];
  const doc = data?.invoice;
  const eligible = data?.sale.kind === "sale" && !data.sale.reversed_by;
  const writer = business?.role === "owner" || business?.role === "manager";
  async function run(action: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage(
          l(
            "Invoice action failed. Check the connection and try again.",
            "ரசீது செயல் தோல்வி. இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.",
          ),
        );
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }
  async function savePdf() {
    const fresh = await service.load(shop, id);
    if (!fresh) throw new Error("Invoice unavailable");
    const file = await (await import("./pdf")).invoicePdf(fresh, tamil);
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function whatsapp(payment: boolean) {
    if (
      !window.confirm(
        l(
          "Share this customer and invoice information with your chosen recipient?",
          "இந்த வாடிக்கையாளர் மற்றும் ரசீது தகவலை தேர்ந்தெடுத்த நபருடன் பகிரவா?",
        ),
      )
    )
      return;
    // Open synchronously so browsers allow the new tab. Navigate only after rechecking the live bill.
    const tab = window.open("about:blank", "_blank");
    if (!tab) throw new Error("Sharing window blocked");
    tab.opener = null;
    try {
      const fresh = await service.load(shop, id);
      const text =
        fresh && !fresh.reversed
          ? payment
            ? reminder(fresh, tamil)
            : invoiceText(fresh, tamil)
                .filter((row) => row !== fresh.snapshot.customerPhone)
                .join("\n")
          : null;
      if (!text) throw new Error("Sharing unavailable");
      tab.location.replace("https://wa.me/?text=" + encodeURIComponent(text));
    } catch (error) {
      tab.close();
      throw error;
    }
  }
  async function share() {
    if (!navigator.share) throw new Error("Native sharing unavailable");
    if (
      !doc ||
      doc.reversed ||
      !window.confirm(
        l("Share this invoice information?", "ரசீது தகவலைப் பகிரவா?"),
      )
    )
      return;
    const fresh = await service.load(shop, id);
    if (!fresh || fresh.reversed)
      throw new Error("Invoice is no longer active");
    await navigator.share({
      title: fresh.number,
      text: `${fresh.snapshot.shop} · ${fresh.number} · ${fresh.snapshot.date} · ${rupees(fresh.snapshot.total)}`,
    });
  }
  const paper = doc?.snapshot.paper;
  return (
    <section className="finance-page invoice-page">
      <h1 className="invoice-controls">{l("Sales invoice", "விற்பனை ரசீது")}</h1>
      <RecordsState status={records.status} retry={records.reload} />
      {message && <p role="alert">{message}</p>}
      {data && !doc && (
        <Card>
          {writer && eligible ? (
            <Button
              primary
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await service.issue(shop, id);
                  records.reload();
                })
              }
            >
              {l("Issue invoice", "ரசீது வழங்கு")}
            </Button>
          ) : (
            <p>
              {l(
                "There is no issued invoice for this sale.",
                "இந்த விற்பனைக்கு ரசீது வழங்கப்படவில்லை.",
              )}
            </p>
          )}
        </Card>
      )}
      {doc && (
        <>
          <style>{`@page{size:${paper === "58mm" ? "58mm 180mm" : paper === "80mm" ? "80mm 180mm" : paper === "A5" ? "A5" : "A4"};margin:5mm}`}</style>
          <Card>
            <article className="invoice-document">
              {doc.snapshot.logo && (
                <img
                  src={doc.snapshot.logo}
                  alt={doc.snapshot.shop}
                  width={88}
                />
              )}
              {invoiceText(doc, tamil).map((row, index) =>
                index === 0 ? (
                  <h2 key={index}>{row}</h2>
                ) : (
                  <p key={index}>{row}</p>
                ),
              )}
            </article>
          </Card>
          <div className="access-links invoice-controls">
            <Button disabled={busy} onClick={() => void run(savePdf)}>
              {l("Download PDF", "PDF பதிவிறக்கம்")}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const current = await service.load(shop, id);
                  if (
                    !current ||
                    current.reversed !== doc.reversed ||
                    current.outstanding !== doc.outstanding ||
                    current.paid !== doc.paid
                  ) {
                    records.reload();
                    throw new Error("Invoice changed");
                  }
                  window.print();
                })
              }
            >
              {l("Print preview", "அச்சு முன்னோட்டம்")}
            </Button>
            {!doc.reversed && typeof navigator.share === "function" && (
              <Button disabled={busy} onClick={() => void run(share)}>
                {l("Share", "பகிர்")}
              </Button>
            )}
            {!doc.reversed && whatsappEnabled && (
              <Button
                disabled={busy}
                onClick={() => void run(() => whatsapp(false))}
              >
                WhatsApp
              </Button>
            )}
            {whatsappEnabled && reminder(doc, tamil) && (
              <Button
                disabled={busy}
                onClick={() => void run(() => whatsapp(true))}
              >
                {l("Payment reminder", "பணம் செலுத்த நினைவூட்டல்")}
              </Button>
            )}
          </div>
        </>
      )}
      <Link className="invoice-controls" to={`/bills/${id}`}>
        {t.bills}
      </Link>
    </section>
  );
}
