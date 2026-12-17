import { router, Tabs, usePathname } from "expo-router";
import { useState } from "react";

import { SuccessBanner } from "@/components/native-ui";
import { WorkspaceShell, type Workspace } from "@/components/workspace-shell";
import { useFinance } from "@/finance/finance-context";
import { useAppearance } from "@/theme/appearance";

const paths = {
  Dashboard: "/dashboard", Transactions: "/transactions", Categories: "/categories",
  Planned: "/planned", Settings: "/settings", Insights: "/insights",
} as const;

export const unstable_settings = { initialRouteName: "dashboard" };

export default function WorkspacesLayout() {
  const { palette } = useAppearance();
  const { account, scope } = useFinance();
  const pathname = usePathname();
  const destination = (Object.keys(paths) as Workspace[]).find((workspace) => paths[workspace] === pathname);
  const [lastWorkspace, setLastWorkspace] = useState<Workspace>(destination ?? "Dashboard");
  if (destination && destination !== lastWorkspace) setLastWorkspace(destination);
  // Stack overlays have their own pathname while the underlying tabs stay mounted.
  const current = destination ?? lastWorkspace;
  return <WorkspaceShell current={current} covered={pathname === "/add-expense"} localDate={scope.ready ? account.localDate : undefined}
    pinHeader={!scope.ready} feedback={<SuccessBanner workspace={current} />} go={(workspace) => router.navigate(paths[workspace])}
    add={() => router.push({ pathname: "/add-expense", params: { origin: current } })}>
    <Tabs backBehavior="history" tabBar={() => null}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: palette.background } }}>
      {Object.values(paths).map((path) => <Tabs.Screen key={path} name={path.slice(1)} />)}
    </Tabs>
  </WorkspaceShell>;
}
