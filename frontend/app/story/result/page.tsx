import { AppShell } from "../../components/app-shell";
import { ResultView } from "./result-view";

export default function ResultPage() {
  return (
    <AppShell back="/story">
      <ResultView />
    </AppShell>
  );
}
