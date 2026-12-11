import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";

import { WorkspaceShell, type Workspace } from "@/components/workspace-shell";
import { Adjustments, AdjustmentEditor } from "./adjustments";
import { Categories, CategoryEditor } from "./categories";
import { Fixtures, type Detail } from "./context";
import { Dashboard } from "./dashboard";
import { Insights } from "./insights";
import { MonthlyPlan, Planned, PlanHandling, TemplateEditor } from "./planned";
import { fixtureSaveNotice, makePreview, previewLocalDate, type Filters, type Scene } from "./preview-model";
import { PreviewDetail } from "./preview-ui";
import { ImportDetail, Settings, SignOutDetail } from "./settings";
import { Transactions, TransactionDetail, TransactionEditor } from "./transactions";

const screens = { Dashboard, Transactions, Categories, Planned, Settings, Insights };
const initial = ["Dashboard"] as Workspace[];
type Layer = { id: string; detail: Detail };

function DetailScreen({ detail, active }: { detail: Detail; active: boolean }) {
  switch (detail.kind) {
    case "add": return <TransactionEditor active={active} />;
    case "transaction-edit": return <TransactionEditor active={active} id={detail.id} />;
    case "transaction": return <TransactionDetail active={active} id={detail.id} />;
    case "category": return <CategoryEditor active={active} id={detail.id} />;
    case "categories": return <PreviewDetail title="Categories" active={active}><Categories contextual /></PreviewDetail>;
    case "monthly-plan": return <MonthlyPlan active={active} id={detail.id} month={detail.month} />;
    case "mark-plan":
    case "link-plan": return <PlanHandling active={active} id={detail.id} month={detail.month} link={detail.kind === "link-plan"} />;
    case "template": return <TemplateEditor active={active} id={detail.id} />;
    case "adjustments": return <Adjustments active={active} />;
    case "adjustment": return <AdjustmentEditor active={active} id={detail.id} />;
    case "import": return <ImportDetail active={active} />;
    case "sign-out": return <SignOutDetail active={active} />;
  }
}

export function DesignPreview() {
  const [data, setData] = useState(makePreview);
  const [scene, setScene] = useState<Scene>("Reference");
  const [roots, setRoots] = useState(initial);
  const [visited, setVisited] = useState(initial);
  const [details, setDetails] = useState<Layer[]>([]);
  const [message, notify] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [historyTarget, setHistoryTarget] = useState<{ month: string; filters?: Partial<Filters>; version: string }>();
  const [plannedTarget, setPlannedTarget] = useState<{ month: string; version: string }>();
  const historyView = useRef<{ month: string; filters: Filters }>(undefined);
  const observeHistory = useCallback((month: string, filters: Filters) => { historyView.current = { month, filters }; }, []);
  const sequence = useRef(0);
  const nextId = () => `fiction-${++sequence.current}`;
  function go(root: Workspace) {
    setVisited((items) => items.includes(root) ? items : [...items, root]);
    setRoots((items) => items.at(-1) === root ? items : [...items.filter((item) => item !== root), root]);
  }
  function goHistory(month: string, filters?: Partial<Filters>) {
    setHistoryTarget({ month, filters, version: nextId() });
    setDetails([]);
    go("Transactions");
  }
  function goPlanned(month: string) {
    setPlannedTarget({ month, version: nextId() });
    setDetails([]);
    go("Planned");
  }
  function open(detail: Detail) {
    const id = nextId();
    setDetails((layers) => [...layers, { id, detail }]);
  }
  function close() { setDetails((layers) => layers.slice(0, -1)); }
  function reset(message = "") {
    setData(makePreview());
    setScene("Reference");
    setRoots(initial);
    setVisited(initial);
    setDetails([]);
    setHistoryTarget(undefined);
    setPlannedTarget(undefined);
    setResetKey((number) => number + 1);
    notify(message);
  }

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 3800);
    return () => clearTimeout(timer);
  }, [message]);

  const nested = !!details.length;
  useEffect(() => {
    if (nested) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (roots.length <= 1) return false;
      setRoots((items) => items.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [nested, roots]);

  const root = roots[roots.length - 1];
  return <Fixtures.Provider value={{ data, setData, scene, setScene, reset, go, goHistory, goPlanned, open, close,
    historyTarget, plannedTarget, nextId, notify, observeHistory,
    transactionNotice: (row) => fixtureSaveNotice(row, root === "Transactions" ? historyView.current : undefined) }}>
    <View style={{ flex: 1 }}>
      <LayerView active={!nested}>
        <WorkspaceShell key={resetKey} preview current={root} covered={nested} localDate={previewLocalDate(data.zone)} notice={message}
          pinHeader={scene === "Loading" || scene === "Empty" || scene === "Read error"} go={go} add={() => open({ kind: "add" })}>
          {visited.map((name) => {
            const Screen = screens[name];
            const version = name === "Transactions" ? historyTarget?.version : name === "Planned" ? plannedTarget?.version : "";
            return <LayerView key={name + (version ?? "")} active={name === root && !nested}><Screen /></LayerView>;
          })}
        </WorkspaceShell>
      </LayerView>
      {details.map((layer, index) => <LayerView key={layer.id} active={index === details.length - 1}>
        <DetailScreen detail={layer.detail} active={index === details.length - 1} />
      </LayerView>)}
    </View>
  </Fixtures.Provider>;
}

function LayerView({ active, children }: React.PropsWithChildren<{ active: boolean }>) {
  return <View style={[StyleSheet.absoluteFill, !active && { opacity: 0 }]} pointerEvents={active ? "auto" : "none"}
    accessibilityElementsHidden={!active} importantForAccessibility={active ? "auto" : "no-hide-descendants"}>{children}</View>;
}
