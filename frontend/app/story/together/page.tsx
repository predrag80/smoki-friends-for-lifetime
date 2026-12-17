import { AppShell } from "../../components/app-shell";
import { parseMomentParam } from "../../lib/moment-param";
import { planHref } from "../../lib/story-links";
import { TogetherStep } from "./together-step";

type PageProps = { searchParams: Promise<{ with?: string; moment?: string }> };

/** A film with friends: who is in it and which Smoki moment (client document of 2026-12-09). */
export default async function TogetherPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const chosen = (params.with ?? "").split(",").filter(Boolean);
  // Coming from the proposal the moment is already chosen. "Back" returns to the proposal without friends: the one
  // with friends leads back here, so the two would go round in circles.
  const moment = parseMomentParam(params.moment);
  return (
    <AppShell back={moment ? planHref(moment) : "/people"}>
      <TogetherStep chosen={chosen} initialMoment={moment} />
    </AppShell>
  );
}
