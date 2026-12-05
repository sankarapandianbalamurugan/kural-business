import { createContext } from "react";

export const WorkspaceBack = createContext<{
  label: string;
  onClick(): void;
} | null>(null);
