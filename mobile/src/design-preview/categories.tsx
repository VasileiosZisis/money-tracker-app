import { useState } from "react";
import { View } from "react-native";

import { Action, Card, Content, Copy, Feedback, Field, MoneyRow, Segments } from "@/components/native-ui";
import { useWorkspaceScroll } from "@/components/workspace-shell";
import { usePreview } from "./context";
import type { Classification, Kind } from "./fixtures";
import { blocksPendingClassification, normalizeFixtureClassification, saveClassification } from "./preview-model";
import { confirm, hasPreviewData, PreviewDetail, ScreenState } from "./preview-ui";

const kinds = ["All", "Income", "Expense"] as const;
const statuses = ["Active", "Archived"] as const;

export function Categories({ contextual }: { contextual?: boolean }) {
  const { data, scene, open } = usePreview();
  const scroll = useWorkspaceScroll("Categories");
  const [type, setType] = useState<typeof kinds[number]>("All");
  const [status, setStatus] = useState<typeof statuses[number]>("Active");
  const visible = scene === "Empty" ? [] : data.classifications.filter((item) =>
    (type === "All" || type === item.type) && Boolean(item.archived) === (status === "Archived"))
    .sort((a, b) => a.name.localeCompare(b.name));
  const content = <>
    <Action label="Add category" kind="primary" onPress={() => open({ kind: "category" })} />
    <Segments options={kinds} value={type} choose={setType} label="Category type" />
    <Segments options={statuses} value={status} choose={setStatus} label="Category status" />
    <ScreenState />
    {hasPreviewData(scene) && (!visible.length ? <Card><Feedback text={`No ${status.toLowerCase()} fictional categories match.`} /></Card> :
      (["Expense", "Income"] as const).map((group) => visible.some((item) => item.type === group) && <Card key={group} title={group}>
        {visible.filter((item) => item.type === group).map((item) => <MoneyRow key={item.id} title={item.name}
          icon={item.archived ? "archive" : "folder"}
          subtitle={subcategoryPreview(item.children)} onPress={() => open({ kind: "category", id: item.id })} />)}
      </Card>))}
  </>;
  return contextual ? content : <Content {...scroll}>{content}</Content>;
}

function subcategoryPreview(children: Classification["children"]) {
  const remaining = children.length - 2;
  return children.slice(0, 2).map(({ name }) => name).join(" / ") +
    (remaining > 0 ? ` / +${remaining} more` : "") || "No subcategories";
}

type ChildDraft = { id: string; name: string; removed?: boolean };

export function CategoryEditor({ id, active }: { id?: string; active: boolean }) {
  const { data, setData, close, nextId } = usePreview();
  const original = data.classifications.find((item) => item.id === id);
  const [name, setName] = useState(original?.name ?? "");
  const [type, setType] = useState<Kind>(original?.type ?? "Expense");
  const [children, setChildren] = useState<ChildDraft[]>(original?.children ?? []);
  const [error, setError] = useState("");
  const dirty = name !== (original?.name ?? "") || type !== (original?.type ?? "Expense") ||
    JSON.stringify(children) !== JSON.stringify(original?.children ?? []);

  function save() {
    const title = normalizeFixtureClassification(name);
    const kept = children.filter((item) => !item.removed).map((item) => ({ id: item.id, name: normalizeFixtureClassification(item.name) }));
    if (!title || kept.some((item) => !item.name)) { setError("Enter a name for the category and each retained subcategory."); return; }
    if (new Set(kept.map((item) => item.name.toLowerCase())).size !== kept.length ||
      data.classifications.some((item) => item.id !== id && item.type === type && item.name.toLowerCase() === title.toLowerCase())) {
      setError("Choose unique names within this type or parent category."); return;
    }
    const entry: Classification = { id: original?.id ?? nextId(), archived: original?.archived, name: title, type, children: kept };
    if (blocksPendingClassification(data, entry)) {
      setError("Resolve the interrupted transaction before removing its subcategory.");
      return;
    }
    const persist = () => { setData((state) => saveClassification(state, entry)); close(); };
    if (children.some((item) => item.removed && original?.children.some((child) => child.id === item.id))) {
      confirm("Remove subcategory assignments?", "Existing transactions and planned items keep their category and lose the removed subcategory assignment. All staged changes save together.", "Save changes", persist, true);
    } else persist();
  }

  return <PreviewDetail title={original ? "Edit category" : "Add category"} active={active} edit dirty={dirty}
    onSave={{ label: original ? "Save changes" : "Save category", run: save }}>
    {!!error && <Copy tone="destructive" accessibilityLiveRegion="polite">{error}</Copy>}
    <Card title="Category">
      <Field label="Name" value={name} onChangeText={setName} maxLength={70} />
      {original ? <Copy tone="mutedForeground">Type · {type}</Copy> : <Segments options={["Expense", "Income"] as const}
        value={type} choose={setType} label="Financial type" />}
    </Card>
    <Card title="Subcategories">
      {children.map((child, index) => <View key={child.id} style={{ gap: 6 }}>
        {child.removed ? <Copy>{child.name || `Subcategory ${index + 1}`} · Removal staged</Copy>
          : <Field label={`Subcategory ${index + 1}`} value={child.name} maxLength={70}
            onChangeText={(text) => setChildren((rows) => rows.map((row) => row.id === child.id ? { ...row, name: text } : row))} />}
        <Action label={child.removed ? "Undo removal" : "Stage removal"}
          accessibilityLabel={`${child.removed ? "Undo removal of" : "Stage removal of"} ${child.name || `subcategory ${index + 1}`}`}
          kind="text" onPress={() => setChildren((rows) => rows.map((row) =>
            row.id !== child.id ? row : { id: row.id, name: row.name, ...(row.removed ? {} : { removed: true }) }))} />
      </View>)}
      <Action kind="text" icon="add" label="Add subcategory" onPress={() => { const id = nextId(); setChildren((rows) => [...rows, { id, name: "" }]); }} />
    </Card>
    {original && <Card title={original.archived ? "Restore category" : "Archive category"}>
      <Copy>{original.archived ? "Restoring makes this category available for new entry." : "Archiving hides this category from new entry and preserves historical classification."}</Copy>
      {dirty && <Copy variant="small" tone="mutedForeground">Save or discard your edits before changing this category’s status.</Copy>}
      <Action label={original.archived ? "Restore category" : "Archive category"} disabled={dirty} kind={original.archived ? "secondary" : "danger"} onPress={() => {
        const label = original.archived ? "Restore category" : "Archive category";
        confirm(label + "?", original.archived ? "The category will be available for new entry." : "Historical category assignments stay in place.",
          label, () => { setData((state) => saveClassification(state, { ...original, archived: !original.archived })); close(); }, true);
      }} />
    </Card>}
  </PreviewDetail>;
}
