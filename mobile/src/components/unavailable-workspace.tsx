import { Card, Content, Feedback } from "@/components/native-ui";

export function UnavailableWorkspace({ title, text }: { title: string; text: string }) {
  return <Content><Card title={title}><Feedback text={text} /></Card></Content>;
}
