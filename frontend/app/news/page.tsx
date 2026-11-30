import { AppShell } from "../components/app-shell";
import { NewsView } from "./news-view";

export default function NewsPage() {
  return (
    <AppShell back="/story">
      <NewsView />
    </AppShell>
  );
}
