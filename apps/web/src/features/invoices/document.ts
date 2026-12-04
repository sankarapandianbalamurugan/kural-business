import { exactDecimal } from "../finance/reportCsv";

export type Paper = "A4" | "A5" | "58mm" | "80mm";
export type Invoice = {
  number: string;
  issuedAt: string;
  reversed: boolean;
  paid: string;
  outstanding: string | null;
  snapshot: {
    shop: string;
    address: string | null;
    email: string | null;
    phone: string | null;
    gstin: string | null;
    customer: string | null;
    customerPhone: string | null;
    date: string;
    paper: Paper;
    footer: string;
    logo: string | null;
    total: string;
    paid: string;
    outstanding: string;
    lines: {
      name: string;
      unit: string;
      quantity: string;
      price: string;
      discount: string;
      tax: string;
      taxRate: string;
      total: string;
    }[];
  };
};
export const rupees = (paise: string) => "₹" + exactDecimal(paise, 2);
export function invoiceText(doc: Invoice, tamil = false) {
  const s = doc.snapshot;
  const text = (en: string, ta: string) => (tamil ? ta : en);
  const lines = [
    doc.reversed
      ? text("VOID — SALE REVERSED", "ரத்து — விற்பனை திருப்பப்பட்டது")
      : text("Sales invoice", "விற்பனை ரசீது"),
    text("Ordinary sales document", "சாதாரண விற்பனை ஆவணம்"),
    s.shop,
    ...[
      s.address,
      s.phone,
      s.email,
      s.gstin ? `GSTIN: ${s.gstin}` : null,
    ].filter((row): row is string => !!row),
    `${text("Invoice", "ரசீது")} ${doc.number} · ${s.date}`,
    `${text("Issued", "வழங்கியது")}: ${doc.issuedAt.slice(0, 10)}`,
    `${text("Customer", "வாடிக்கையாளர்")}: ${s.customer ?? text("Walk-in", "நேரடி வாடிக்கையாளர்")}`,
    ...(s.customerPhone ? [s.customerPhone] : []),
    ...s.lines.flatMap((line) => [
      `${line.name} · ${exactDecimal(line.quantity, 3)} ${line.unit} × ${rupees(line.price)} = ${rupees(line.total)}`,
      `${text("Discount", "தள்ளுபடி")}: ${rupees(line.discount)} · ${text("Recorded tax", "பதிவு செய்த வரி")} (${exactDecimal(line.taxRate, 2)}%): ${rupees(line.tax)}`,
    ]),
    ...(!s.lines.length ? [text("Amount-only sale", "தொகை மட்டும் விற்பனை")] : []),
    `${text("Total", "மொத்தம்")}: ${rupees(s.total)}`,
    `${text("Paid at issuance", "வழங்கிய போது செலுத்தியது")}: ${rupees(s.paid)}`,
    `${text("Outstanding at issuance", "வழங்கிய போது நிலுவை")}: ${rupees(s.outstanding)}`,
    ...(!doc.reversed && doc.outstanding != null
      ? [
          `${text("Currently paid", "தற்போது செலுத்தியது")}: ${rupees(doc.paid)}`,
          `${text("Current outstanding", "தற்போதைய நிலுவை")}: ${rupees(doc.outstanding)}`,
        ]
      : []),
    ...(s.footer ? [s.footer] : []),
  ];
  return lines;
}
export function reminder(doc: Invoice, tamil: boolean): string | null {
  if (doc.reversed || doc.outstanding === null || BigInt(doc.outstanding) <= 0n)
    return null;
  const { shop, customer, date } = doc.snapshot;
  return tamil
    ? `வணக்கம்${customer ? " " + customer : ""}. ${shop} ரசீது ${doc.number} (${date}) நிலுவை ${rupees(doc.outstanding)}. நன்றி.`
    : `Hello${customer ? " " + customer : ""}. ${rupees(doc.outstanding)} is outstanding on ${shop} invoice ${doc.number} dated ${date}. Thank you.`;
}

export function shareSummary(doc: Invoice, tamil: boolean) {
  if (doc.reversed) return null;
  const { shop, date, total } = doc.snapshot;
  const line = `${shop} · ${doc.number} · ${date} · ${rupees(total)}`;
  return doc.outstanding === null
    ? line
    : `${line}\n${tamil ? "தற்போதைய நிலுவை" : "Current outstanding"}: ${rupees(doc.outstanding)}`;
}
