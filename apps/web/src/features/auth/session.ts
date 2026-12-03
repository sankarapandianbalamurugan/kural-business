import { createContext, useContext } from "react";
import type { AuthService } from "../../lib/services";

export type SessionState =
  | { status: "unavailable" | "loading" | "error" | "anonymous" }
  | { status: "authenticated"; userId: string };

export const SessionContext = createContext<{
  state: SessionState;
  service: AuthService | null;
  retry(): void;
} | null>(null);

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("Session provider missing");
  return context;
}
