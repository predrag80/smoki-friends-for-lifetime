import { AppShell } from "../../components/app-shell";
import { parseMomentParam } from "../../lib/moment-param";
import { PlanStep } from "./plan-step";

type PageProps = { searchParams: Promise<{ moment?: string }> };

export default async function PlanPage({ searchParams }: PageProps) {
  const moment = parseMomentParam((await searchParams).moment);
  return (
    <AppShell back="/story">
      <PlanStep moment={moment} />
    </AppShell>
  );
}
