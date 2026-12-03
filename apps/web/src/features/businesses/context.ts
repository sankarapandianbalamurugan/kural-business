import { createContext, useContext } from "react";
import type { Business } from "../../lib/services";

type BusinessState = {
  businesses: readonly Business[];
  activeBusiness: Business | null;
};

export const BusinessContext = createContext<BusinessState>({
  businesses: [],
  activeBusiness: null,
});

export function useBusiness() {
  return useContext(BusinessContext);
}
