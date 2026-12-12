import { useLocalSearchParams } from "expo-router";
import { CategoriesWorkspace } from "@/finance/categories-workspace";

export default function ContextualCategoriesScreen() {
  const { type } = useLocalSearchParams<{ type?: string }>();
  return <CategoriesWorkspace contextual initialType={type === "INCOME" || type === "EXPENSE" ? type : undefined} />;
}
