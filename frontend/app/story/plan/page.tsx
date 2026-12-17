import { AppShell } from "../../components/app-shell";
import { parseMomentParam } from "../../lib/moment-param";
import { newStoryHref, togetherHref } from "../../lib/story-links";
import { PlanStep } from "./plan-step";

type PageProps = { searchParams: Promise<{ moment?: string; with?: string }> };

export default async function PlanPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const moment = parseMomentParam(params.moment);
  // A film with friends: the friends chosen on /story/together.
  const friends = (params.with ?? "").split(",").filter(Boolean);
  return (
    <AppShell back={moment && friends.length ? togetherHref(moment, friends) : newStoryHref}>
      <PlanStep moment={moment} friends={friends} />
    </AppShell>
  );
}
