import { useQuery } from "@tanstack/react-query";
import { useFinance } from "./finance-context";

export function useBalanceAdjustments() {
  const { scope } = useFinance();
  return useQuery({
    // The session owns this cache and the adjustment list is independent of month.
    queryKey: ["finance", "adjustments"],
    queryFn: ({ signal }) => scope.adjustments(signal),
    staleTime: 30_000,
    enabled: scope.ready,
  });
}
