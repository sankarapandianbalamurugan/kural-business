import { z } from "zod";
import { calculateLineTotal, calculateTradeTotals } from "./pricing";

export const defaultBusinessTimezone = "Asia/Kolkata";

const positive = z.bigint().positive();
const date = z.iso.date();
const reference = z.uuid();
const method = z.enum(["cash", "upi", "bank", "card", "other"]);
const line = z
  .object({
    itemId: reference.optional(),
    description: z.string().trim().min(1).max(120),
    unit: z.string().trim().min(1).max(30),
    quantityThousandths: positive,
    unitPaise: positive,
  })
  .strict();
const base = z.object({
  businessId: reference,
  date,
  note: z.string().trim().max(500).optional(),
});
const trade = base.extend({
  paidPaise: z.bigint().nonnegative(),
  method: method.optional(),
});
const cash = base.extend({ amountPaise: positive, method });
const schema = z.discriminatedUnion("kind", [
  trade
    .extend({
      kind: z.literal("sale"),
      partyId: reference.optional(),
      pricing: z.discriminatedUnion("mode", [
        z
          .object({
            mode: z.literal("lines"),
            lines: z.array(line).min(1).max(100),
          })
          .strict(),
        z.object({ mode: z.literal("amount"), amountPaise: positive }).strict(),
      ]),
    })
    .strict(),
  trade
    .extend({
      kind: z.literal("purchase"),
      partyId: reference,
      lines: z.array(line).min(1).max(100),
    })
    .strict(),
  cash.extend({ kind: z.literal("collection"), partyId: reference }).strict(),
  cash.extend({ kind: z.literal("payment"), partyId: reference }).strict(),
  cash.extend({ kind: z.literal("expense") }).strict(),
]);

export const transactionDraftSchema = schema.superRefine((draft, context) => {
  if (draft.kind !== "sale" && draft.kind !== "purchase") return;
  const totals =
    draft.kind === "sale" && draft.pricing.mode === "amount"
      ? [draft.pricing.amountPaise]
      : (draft.kind === "purchase"
          ? draft.lines
          : draft.pricing.mode === "lines"
            ? draft.pricing.lines
            : []
        ).map(
          (value) =>
            calculateLineTotal(value.quantityThousandths, value.unitPaise) ??
            0n,
        );
  const summary = calculateTradeTotals(totals, draft.paidPaise);
  if (
    !summary ||
    (draft.paidPaise > 0n && !draft.method) ||
    (!draft.partyId && summary.outstandingPaise > 0n)
  ) {
    context.addIssue({
      code: "custom",
      message: "Review trade totals, payment method and party.",
    });
  }
});
export type TransactionDraft = z.infer<typeof transactionDraftSchema>;
