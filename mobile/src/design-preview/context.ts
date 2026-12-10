import { createContext, use, type Dispatch, type SetStateAction } from "react";
import type { Workspace } from "@/components/workspace-shell";
import type { FixtureState, Filters, Scene } from "./preview-model";

export type Detail =
  | { kind: "transaction" | "transaction-edit" | "category" | "template" | "adjustment"; id?: string }
  | { kind: "monthly-plan" | "mark-plan" | "link-plan"; id: string; month: string }
  | { kind: "add" | "categories" | "adjustments" | "time-zone" | "import" | "export" | "sign-out" };

export type PreviewContext = {
  data: FixtureState; setData: Dispatch<SetStateAction<FixtureState>>;
  scene: Scene; setScene: (scene: Scene) => void; reset: (message?: string) => void;
  open: (detail: Detail) => void; close: () => void;
  go: (root: Workspace) => void; goHistory: (month: string, filters?: Partial<Filters>) => void;
  goPlanned: (month: string) => void;
  historyTarget?: { month: string; filters?: Partial<Filters> };
  plannedTarget?: { month: string };
  nextId: () => string;
  notify: (message: string) => void;
};
export const Fixtures = createContext<PreviewContext | null>(null);
export function usePreview() {
  const context = use(Fixtures);
  if (!context) throw new Error("Missing fictional preview state");
  return context;
}
