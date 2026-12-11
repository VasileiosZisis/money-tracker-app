import { Card, Content, Feedback } from "@/components/native-ui";
import { useWorkspaceScroll, type Workspace } from "./workspace-shell";

export function UnavailableWorkspace({ title, text, workspace }: { title: string; text: string; workspace: Workspace }) {
  const scroll = useWorkspaceScroll(workspace);
  return <Content {...scroll}><Card title={title}><Feedback text={text} /></Card></Content>;
}
