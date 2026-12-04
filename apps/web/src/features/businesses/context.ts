import { createContext, useContext } from "react";
import type { Business, BusinessService } from "../../lib/services";

export const BusinessContext = createContext<{
  status: "loading" | "ready" | "error";
  businesses: readonly Business[];
  activeBusiness: Business | null;
  service: BusinessService;
  select(id: string): void;
  refresh(preferId?: string, background?: boolean): void;
  forget(): void;
} | null>(null);

export function useBusiness() {
  const value = useContext(BusinessContext);
  if (!value) throw new Error("Business provider missing");
  return value;
}
