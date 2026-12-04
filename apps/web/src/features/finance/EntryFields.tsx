import { useState } from "react";
import { Button, Field } from "../../components/ui";
import { matches, type Item, type Party } from "../catalog/model";
import { Search } from "../catalog/shared";
import { useFinanceCopy } from "./copy";
import {
  blankLine,
  catalogueLine,
  categories,
  indiaDate,
  methods,
  type Advance,
  type Balance,
  type Draft,
  type EntryKind,
  type EntryLine,
  type LedgerBill,
  type Stock,
} from "./model";
import { Money, Summary } from "./shared";

export type Options = {
  parties: Party[];
  items: Item[];
  balances: Balance[];
  stock: Stock[];
  bills: LedgerBill[];
  advances: Advance[];
  originalReference?: number;
};

function LineFields({
  line,
  index,
  items,
  stock,
  side,
  change,
  remove,
}: {
  line: EntryLine;
  index: number;
  items: Item[];
  stock: Stock[];
  side: "sale" | "purchase";
  change(value: EntryLine): void;
  remove?: () => void;
}) {
  const { label } = useFinanceCopy();
  const item = items.find((row) => row.id === line.item);
  const quantity =
    stock.find((row) => row.item_id === line.item)?.quantity_thousandths ?? 0;
  function select(id: string) {
    const selected = items.find((row) => row.id === id);
    change(
      selected
        ? catalogueLine(selected, side, line.quantity)
        : { ...blankLine },
    );
  }
  return (
    <fieldset className="finance-line">
      <legend>
        {label("itemLine")} {index + 1}
      </legend>
      <label className="field">
        {label("item")}
        <select
          aria-label={label("item")}
          required
          value={line.item}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{label("choose")}</option>
          {items.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name} · {row.unit}
            </option>
          ))}
        </select>
      </label>
      {item && (
        <p className="catalog-subtle">
          {label("availableStock")} ({label("today")}): {quantity / 1000}{" "}
          {item.unit}
        </p>
      )}
      <div className="finance-grid">
        <Field
          label={label("quantity")}
          inputMode="decimal"
          required
          value={line.quantity}
          onChange={(e) => change({ ...line, quantity: e.target.value })}
        />
        <Field
          label={label("price")}
          inputMode="decimal"
          required
          value={line.price}
          onChange={(e) => change({ ...line, price: e.target.value })}
        />
        <label className="field">
          {label("tax")}
          <select
            aria-label={label("tax")}
            value={line.taxMode}
            onChange={(e) => change({ ...line, taxMode: e.target.value })}
          >
            <option value="inclusive">{label("inclusive")}</option>
            <option value="exclusive">{label("exclusive")}</option>
          </select>
        </label>
        <Field
          label={label("taxRate")}
          inputMode="decimal"
          value={line.taxRate}
          onChange={(e) => change({ ...line, taxRate: e.target.value })}
        />
        <label className="field">
          {label("discountMode")}
          <select
            aria-label={label("discountMode")}
            value={line.discountMode}
            onChange={(e) => change({ ...line, discountMode: e.target.value })}
          >
            <option value="fixed">{label("fixed")}</option>
            <option value="percent">{label("percent")}</option>
          </select>
        </label>
        <Field
          label={label("discount")}
          inputMode="decimal"
          value={line.discount}
          onChange={(e) => change({ ...line, discount: e.target.value })}
        />
      </div>
      {remove && <Button onClick={remove}>{label("removeLine")}</Button>}
    </fieldset>
  );
}

export function EntryFields({
  kind,
  draft,
  options,
  change,
}: {
  kind: EntryKind;
  draft: Draft;
  options: Options;
  change(value: Draft): void;
}) {
  const { label, t } = useFinanceCopy();
  const [search, setSearch] = useState("");
  const sale = kind === "sale";
  const trade = sale || kind === "purchase";
  const opening = kind === "opening-customer" || kind === "opening-supplier";
  const advance = kind === "apply_advance";
  const payment = advance || kind === "collection" || kind === "payment";
  const partyKind =
    sale || kind === "collection" || kind === "opening-customer"
      ? "customer"
      : advance
        ? null
        : "supplier";
  const parties = options.parties.filter(
    (row) =>
      !row.archived &&
      (!partyKind || row.kind === partyKind) &&
      (row.id === draft.party || matches(row, search)),
  );
  const balance = options.balances.find((row) => row.party_id === draft.party);
  const bills = options.bills.filter(
    (row) =>
      row.party_id === draft.party &&
      row.outstanding_paise > 0 &&
      row.business_date <= draft.date,
  );
  const advances = options.advances.filter(
    (row) => row.party_id === draft.party && row.business_date <= draft.date,
  );
  const full = draft.full || (sale && !draft.party);
  const patch = (part: Partial<Draft>) => change({ ...draft, ...part });
  if (kind === "opening_stock" || kind === "expense" || kind === "reversal") {
    const line = draft.lines[0];
    return (
      <>
        {kind === "opening_stock" && (
          <>
            <label className="field">
              {label("item")}
              <select
                aria-label={label("item")}
                required
                value={line.item}
                onChange={(e) => {
                  const selected = options.items.find(
                    (item) => item.id === e.target.value,
                  );
                  patch({
                    lines: [
                      selected
                        ? catalogueLine(selected, "purchase", line.quantity)
                        : { ...blankLine },
                    ],
                  });
                }}
              >
                <option value="">{label("choose")}</option>
                {options.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.unit}
                  </option>
                ))}
              </select>
            </label>
            <div className="finance-grid">
              <Field
                label={label("quantity")}
                inputMode="decimal"
                required
                value={line.quantity}
                onChange={(e) =>
                  patch({ lines: [{ ...line, quantity: e.target.value }] })
                }
              />
              <Field
                label={label("price")}
                inputMode="decimal"
                required
                value={line.price}
                onChange={(e) =>
                  patch({ lines: [{ ...line, price: e.target.value }] })
                }
              />
            </div>
          </>
        )}
        {kind === "expense" && (
          <>
            <Field
              label={label("amount")}
              inputMode="decimal"
              required
              value={draft.amount}
              onChange={(e) => patch({ amount: e.target.value })}
            />
            <div className="finance-grid">
              <label className="field">
                {label("expenseCategory")}
                <select
                  aria-label={label("expenseCategory")}
                  value={draft.category}
                  onChange={(e) => patch({ category: e.target.value })}
                >
                  {!draft.category && (
                    <option value="">{label("choose")}</option>
                  )}
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {label(category)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {label("method")}
                <select
                  aria-label={label("method")}
                  value={draft.method}
                  onChange={(e) => patch({ method: e.target.value })}
                >
                  {!draft.method && <option value="">{label("choose")}</option>}
                  {methods.map((method) => (
                    <option key={method} value={method}>
                      {label(method)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
        {kind === "reversal" && (
          <>
            <p>
              {label("reference")}: KB-{options.originalReference}
            </p>
            <p>{label("reversalHint")}</p>
          </>
        )}
        <Field
          label={label("date")}
          type="date"
          max={indiaDate()}
          required
          value={draft.date}
          onChange={(e) => patch({ date: e.target.value })}
        />
        <Field
          label={label(kind === "reversal" ? "reversalReason" : "notes")}
          required={kind === "reversal"}
          maxLength={500}
          value={draft.note}
          onChange={(e) => patch({ note: e.target.value })}
        />
      </>
    );
  }
  return (
    <>
      <Search
        value={search}
        change={setSearch}
        label={label("searchParty")}
        clear={t.close}
      />
      <label className="field">
        {label(partyKind ?? "party")}
        <select
          aria-label={label(partyKind ?? "party")}
          required={!sale}
          value={draft.party}
          onChange={(e) =>
            patch({ party: e.target.value, allocations: {}, source: "" })
          }
        >
          <option value="">{label(sale ? "walkIn" : "choose")}</option>
          {parties.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
              {row.phone ? ` · ${row.phone}` : ""}
            </option>
          ))}
        </select>
      </label>
      {draft.party && (
        <Summary
          rows={[
            [label("balance"), <Money value={balance?.due_paise ?? 0} />],
            [
              label("advanceBalance"),
              <Money value={balance?.advance_paise ?? 0} />,
            ],
          ]}
        />
      )}
      {sale && (
        <div className="catalog-tabs" role="group" aria-label={label("type")}>
          <Button
            primary={draft.mode === "lines"}
            aria-pressed={draft.mode === "lines"}
            onClick={() => patch({ mode: "lines" })}
          >
            {label("itemBased")}
          </Button>
          <Button
            primary={draft.mode === "amount"}
            aria-pressed={draft.mode === "amount"}
            onClick={() => patch({ mode: "amount" })}
          >
            {label("amountOnly")}
          </Button>
        </div>
      )}
      {trade && (!sale || draft.mode === "lines") ? (
        <>
          {draft.lines.map((line, index) => (
            <LineFields
              key={index}
              line={line}
              index={index}
              items={options.items}
              stock={options.stock}
              side={sale ? "sale" : "purchase"}
              change={(value) =>
                patch({
                  lines: draft.lines.map((row, pos) =>
                    pos === index ? value : row,
                  ),
                })
              }
              remove={
                draft.lines.length > 1
                  ? () =>
                      patch({
                        lines: draft.lines.filter((_, pos) => pos !== index),
                      })
                  : undefined
              }
            />
          ))}
          <Button
            disabled={draft.lines.length >= 100}
            onClick={() => patch({ lines: [...draft.lines, { ...blankLine }] })}
          >
            + {label("addLine")}
          </Button>
        </>
      ) : (
        <Field
          label={label(opening ? "openingAmount" : "amount")}
          inputMode="decimal"
          required
          value={draft.amount}
          onChange={(e) => patch({ amount: e.target.value })}
        />
      )}
      {trade && (
        <>
          <label className="finance-check">
            <input
              type="checkbox"
              checked={full}
              disabled={sale && !draft.party}
              onChange={(e) => patch({ full: e.target.checked })}
            />
            {label("entire")}
          </label>
          {!full && (
            <Field
              label={label("paidInput")}
              inputMode="decimal"
              required
              value={draft.paid}
              onChange={(e) => patch({ paid: e.target.value })}
            />
          )}
        </>
      )}
      {(trade || (payment && !advance)) && (
        <label className="field">
          {label("method")}
          <select
            aria-label={label("method")}
            value={draft.method}
            onChange={(e) => patch({ method: e.target.value })}
          >
            {!draft.method && <option value="">{label("choose")}</option>}
            {methods.map((method) => (
              <option key={method} value={method}>
                {label(method)}
              </option>
            ))}
          </select>
        </label>
      )}
      <Field
        label={label("date")}
        type="date"
        required
        max={indiaDate()}
        value={draft.date}
        onChange={(e) =>
          patch({ date: e.target.value, allocations: {}, source: "" })
        }
      />
      {advance && (
        <>
          <p>{label("noNewCash")}</p>
          <label className="field">
            {label("source")}
            <select
              aria-label={label("source")}
              required
              value={draft.source}
              onChange={(e) => patch({ source: e.target.value })}
            >
              <option value="">{label("choose")}</option>
              {advances.map((row) => (
                <option key={row.source_id} value={row.source_id}>
                  KB-{row.posting_number} · {row.business_date} · ₹
                  {row.available_paise / 100}
                </option>
              ))}
            </select>
          </label>
          {draft.party && !advances.length && <p>{label("noAdvance")}</p>}
        </>
      )}
      {payment && draft.party && (
        <>
          <label className="field">
            {label("allocation")}
            <select
              aria-label={label("allocation")}
              value={draft.manual ? "manual" : "fifo"}
              onChange={(e) =>
                patch({ manual: e.target.value === "manual", allocations: {} })
              }
            >
              <option value="fifo">{label("fifo")}</option>
              <option value="manual">{label("manual")}</option>
            </select>
          </label>
          {!bills.length && (
            <p className="catalog-subtle">{label("noBillsOpen")}</p>
          )}
          {draft.manual &&
            bills.map((bill) => (
              <div key={bill.bill_id} className="finance-line">
                <p>
                  KB-{bill.posting_number} · {bill.business_date} ·{" "}
                  <Money value={bill.outstanding_paise} />
                </p>
                <Field
                  label={`${label("allocationAmount")} · KB-${bill.posting_number}`}
                  inputMode="decimal"
                  value={draft.allocations[bill.bill_id] ?? ""}
                  onChange={(e) =>
                    patch({
                      allocations: {
                        ...draft.allocations,
                        [bill.bill_id]: e.target.value,
                      },
                    })
                  }
                />
              </div>
            ))}
        </>
      )}
      <label className="field">
        {label("notes")}
        <textarea
          rows={2}
          maxLength={500}
          value={draft.note}
          onChange={(e) => patch({ note: e.target.value })}
        />
      </label>
    </>
  );
}
