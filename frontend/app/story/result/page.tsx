import { AppShell } from "../../components/app-shell";
import { ResultView } from "./result-view";

type PageProps = { searchParams: Promise<{ story?: string }> };

export default async function ResultPage({ searchParams }: PageProps) {
  const { story } = await searchParams;
  return (
    <AppShell back="/story">
      <ResultView storyId={story ?? null} />
    </AppShell>
  );
}
