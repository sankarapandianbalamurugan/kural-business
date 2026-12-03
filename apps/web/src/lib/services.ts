export type Role = "owner" | "manager" | "staff" | "viewer";
export type Business = { id: string; name: string; role: Role };
export type AuthState =
  | { status: "unavailable" | "loading" | "anonymous" }
  | { status: "authenticated"; userId: string };

export interface AuthService {
  requestOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

export interface BusinessService {
  list(): Promise<readonly Business[]>;
  create(name: string): Promise<Business>;
}

export interface TransactionService {
  post(
    draft: import("../domain/transactions").TransactionDraft,
    idempotencyKey: string,
  ): Promise<{ transactionId: string }>;
}
