import type { Locale } from "../i18n/locale";

export type Role = "owner" | "manager" | "staff" | "viewer";
export type Business = {
  id: string;
  name: string;
  role: Role;
  timezone?: string;
};
export const categories = [
  "hardware",
  "grocery",
  "electrical",
  "wholesale",
  "retail",
  "other",
] as const;
export type Category = (typeof categories)[number];

export type BusinessInput = {
  shopName: string;
  ownerName: string;
  category: Category;
  phone?: string;
  address: string;
  email: string;
  gstin: string;
  language: Locale;
};

export interface AuthService {
  restore(): Promise<string | null>;
  subscribe(handler: (userId: string | null) => void): () => void;
  signInWithPassword(email: string, password: string): Promise<void>;
  requestOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

export interface BusinessService {
  list(signal: AbortSignal): Promise<readonly Business[]>;
  create(input: BusinessInput, requestId: string): Promise<string>;
}

export type Services = {
  auth: AuthService;
  businesses: BusinessService;
  settings?: import("../features/settings/service").SettingsService;
  invoices?: import("../features/invoices/service").InvoiceService;
  voice?: import("../features/voice/service").VoiceService;
  finance?: import("../features/finance/service").FinanceService;
  catalog?: import("../features/catalog/service").CatalogService;
};

export interface TransactionService {
  post(
    draft: import("../domain/transactions").TransactionDraft,
    idempotencyKey: string,
  ): Promise<{ transactionId: string }>;
}
