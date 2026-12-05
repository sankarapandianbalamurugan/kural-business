import { SectionHeader } from "../../components/SectionHeader";
import { useCallback, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, Field } from "../../components/ui";
import { parsePaise, parseQuantity } from "../../domain/amounts";
import { useLocale } from "../../i18n/locale";
import { useSession } from "../auth/session";
import { useBusiness } from "../businesses/context";
import { blankLine, indiaDate, newDraft, type Draft } from "../finance/model";
import { isIsoDate } from "../voice/contract";
import { downloadCsv, parseCsv } from "./csv";
import type { Item } from "./model";
import type { CatalogService } from "./service";
import { RecordsState } from "./shared";
import { useRecords } from "./useRecords";

const columns = ["name", "businessDate", "quantity", "unitCost"] as const;
type Row = {
  number: number;
  name: string;
  item?: Item;
  date: string;
  quantity: string;
  cost: string;
  valid: boolean;
};
let queue: { business: string; user: string; rows: Row[] } | undefined;
let handoff:
  { token: string; business: string; user: string; draft: Draft } | undefined;
export function importDraft(state: unknown, business: string, user: string) {
  return handoff &&
    handoff.business === business &&
    handoff.user === user &&
    state &&
    typeof state === "object" &&
    "stockToken" in state &&
    state.stockToken === handoff.token
    ? handoff.draft
    : undefined;
}
export function stockCsv(source: string, items: Item[]) {
  const [header, ...rows] = parseCsv(source);
  if (
    !header ||
    header.join(",") !== columns.join(",") ||
    rows.length === 0 ||
    rows.length > 100
  )
    throw new Error("Invalid format");
  const lookup = new Map(items.map((item) => [item.name.toLowerCase(), item]));
  const counts = new Map<string, number>();
  rows.forEach(([name]) => {
    const key = name.trim().toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return rows.map((values, index) => {
    const [name = "", date = "", quantity = "", cost = ""] = values.map(
      (value) => value.trim(),
    );
    const item = lookup.get(name.toLowerCase());
    const parsedQuantity = parseQuantity(quantity),
      parsedCost = parsePaise(cost);
    const valid =
      values.length === 4 &&
      Boolean(item) &&
      !item?.has_stock_movements &&
      counts.get(name.toLowerCase()) === 1 &&
      isIsoDate(date) &&
      date <= indiaDate() &&
      parsedQuantity != null &&
      parsedQuantity > 0n &&
      parsedQuantity <= 1_000_000_000n &&
      parsedCost != null &&
      parsedCost <= 1_000_000_000_000n;
    return { number: index + 2, name, item, date, quantity, cost, valid };
  });
}
function prepareStockDraft(shop: string, user: string, row: Row, item: Item) {
  const token = crypto.randomUUID();
  handoff = {
    token,
    business: shop,
    user,
    draft: {
      ...newDraft(),
      date: row.date,
      lines: [
        {
          ...blankLine,
          item: item.id,
          quantity: row.quantity,
          price: row.cost,
        },
      ],
    },
  };
  return { stockToken: token };
}
export function OpeningStockImport({ service }: { service: CatalogService }) {
  const { locale } = useLocale();
  const l = (en: string, ta: string) => (locale === "ta" ? ta : en);
  const business = useBusiness().activeBusiness;
  const auth = useSession().state;
  const shop = business?.id ?? "",
    user = auth.status === "authenticated" ? auth.userId : "";
  const writer = business?.role === "owner" || business?.role === "manager";
  const [rows, setRows] = useState(() =>
    queue?.business === shop && queue.user === user ? queue.rows : [],
  );
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const current = useRef(0);
  const navigate = useNavigate();
  const items = useRecords(
    useCallback(
      (signal: AbortSignal) => service.listItems(shop, signal),
      [shop, service],
    ),
  );
  const currentItems = new Map(items.rows.map((item) => [item.id, item]));
  async function read(file?: File) {
    const id = ++current.current;
    setError(false);
    setRows([]);
    queue = undefined;
    if (!file) return;
    setLoading(true);
    try {
      if (file.size > 100_000) throw new Error("File too large");
      const parsed = stockCsv(await file.text(), items.rows);
      if (id === current.current) {
        setRows(parsed);
        queue = { business: shop, user, rows: parsed };
      }
    } catch {
      if (id === current.current) setError(true);
    } finally {
      if (id === current.current) setLoading(false);
    }
  }
  function review(row: Row) {
    if (!writer || !row.valid || !row.item) return;
    const live = currentItems.get(row.item.id);
    if (!live || live.has_stock_movements) return;
    navigate("/transactions/new/opening_stock", {
      state: prepareStockDraft(shop, user, row, live),
    });
  }
  return (
    <section className="finance-page stock-import-page">
      <SectionHeader
        title={l("Import opening stock", "தொடக்க இருப்பை இறக்குமதி செய்க")}
      />
      <RecordsState status={items.status} retry={items.reload} />
      <Card>
        <p>
          {l(
            "Use names of existing items, ISO dates and unit costs. Review and confirm each opening entry separately.",
            "ஏற்கெனவே உள்ள பொருள் பெயர்களையும் ISO தேதியையும் அலகு விலையையும் பயன்படுத்தவும். ஒவ்வொரு பதிவையும் தனித்தனியே உறுதிப்படுத்தவும்.",
          )}
        </p>
        <Button
          onClick={() => downloadCsv("opening-stock-template.csv", [columns])}
        >
          {l("Download template", "மாதிரி பதிவிறக்கம்")}
        </Button>
        <Field
          type="file"
          label={l("Opening stock CSV", "தொடக்க இருப்பு CSV")}
          accept=".csv,text/csv"
          disabled={!writer || items.status !== "ready"}
          onChange={(e) => void read(e.target.files?.[0])}
        />
        {loading && (
          <p role="status">{l("Reading CSV…", "CSV படிக்கப்படுகிறது…")}</p>
        )}
        {error && (
          <p role="alert">
            {l(
              "Invalid file or template. Use at most 100 rows.",
              "தவறான கோப்பு அல்லது மாதிரி. அதிகபட்சம் 100 பதிவுகள்.",
            )}
          </p>
        )}
        {rows.length > 0 && (
          <ul className="catalog-import-list">
            {rows.map((row) => {
              const currentItem = row.item && currentItems.get(row.item.id);
              const posted = currentItem?.has_stock_movements;
              return (
                <li key={row.number}>
                  <p>
                    {row.number} · {row.name} · {row.date} · {row.quantity}{" "}
                    {row.item?.unit} · ₹{row.cost}
                  </p>
                  {posted ? (
                    <p>
                      {l(
                        "Stock activity already exists.",
                        "இருப்பு பதிவு ஏற்கெனவே உள்ளது.",
                      )}
                    </p>
                  ) : !row.valid ? (
                    <p>
                      {l(
                        "Check item, duplicate, date, quantity, or unit cost.",
                        "பொருள், நகல், தேதி, அளவு அல்லது விலையைச் சரிபார்க்கவும்.",
                      )}
                    </p>
                  ) : (
                    <Button
                      disabled={!writer || !currentItem}
                      onClick={() => review(row)}
                    >
                      {l("Review this row", "இந்தப் பதிவைச் சரிபார்க்கவும்")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Link to="/items">{l("Back to items", "பொருட்களுக்குத் திரும்பு")}</Link>
    </section>
  );
}
