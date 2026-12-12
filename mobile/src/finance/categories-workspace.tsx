import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl } from "react-native";
import type { Subcategory, TransactionType } from "@/auth/account-api";
import { Action, Card, Content, DetailFrame, Feedback, MoneyRow, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { useFinance } from "./finance-context";
import { PendingMutationNotice } from "./pending-mutation-notice";
import { FinancialSessionMessage } from "./read-states";

const types = ["All", "Income", "Expense"] as const;
const statuses = ["Active", "Archived"] as const;
const groups = [{ label: "Expense", code: "EXPENSE" }, { label: "Income", code: "INCOME" }] as const;

function subcategoryPreview(subcategories: Subcategory[]) {
  const first = subcategories.slice(0, 2).map(({ name }) => name).join(" / ");
  const more = subcategories.length - 2;
  return first ? first + (more > 0 ? ` / +${more} more` : "") : "No subcategories";
}

export function CategoriesWorkspace({ contextual = false, initialType }: { contextual?: boolean; initialType?: TransactionType }) {
  const { scope, palette } = useFinance();
  const scroll = useWorkspaceScroll("Categories");
  const [type, setType] = useState<typeof types[number]>(initialType === "INCOME" ? "Income" : initialType === "EXPENSE" ? "Expense" : "All");
  const [status, setStatus] = useState<typeof statuses[number]>("Active");
  const query = useQuery({
    queryKey: ["finance", "categories", "management"],
    queryFn: ({ signal }) => scope.categories(undefined, signal),
    staleTime: 30_000, enabled: scope.ready,
  });
  const typeValue = type === "Income" ? "INCOME" : type === "Expense" ? "EXPENSE" : undefined;
  const visible = (query.data ?? []).filter((item) =>
    (!typeValue || item.type === typeValue) && item.isArchived === (status === "Archived"))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const content = !scope.ready ? <FinancialSessionMessage /> : <>
    <PendingMutationNotice />
    <Action label="Add category" kind="primary" onPress={() => router.push({
      pathname: "/category-editor", params: { type: typeValue ?? "EXPENSE" },
    })} />
    <Segments options={types} value={type} choose={setType} label="Category type" />
    <Segments options={statuses} value={status} choose={setStatus} label="Category status" />
    {query.isPending && <Feedback text="Loading categories…" busy />}
    {query.isError && <Feedback text="Couldn’t load categories." retry={() => void query.refetch()} />}
    {query.data && !visible.length && <Card><Feedback text={`No ${status.toLowerCase()} categories match.`} /></Card>}
    {groups.map(({ label, code }) => {
      const entries = visible.filter((item) => item.type === code);
      return entries.length > 0 && <Card key={code} title={label}>
        {entries.map((item) => <MoneyRow key={item.id} title={item.name} icon={item.isArchived ? "archive" : "folder"}
          subtitle={subcategoryPreview(item.subcategories)}
          onPress={() => router.push({ pathname: "/category-editor", params: { id: item.id } })} />)}
      </Card>;
    })}
  </>;
  if (contextual) return <DetailFrame title="Manage categories" close={() => {
    if (router.canGoBack()) router.back(); else router.replace("/categories");
  }}>{content}</DetailFrame>;
  return <Content {...scroll} refreshControl={<RefreshControl refreshing={query.isRefetching}
    onRefresh={() => void query.refetch()} tintColor={palette.primary} colors={[palette.primary]} />}>{content}</Content>;
}
