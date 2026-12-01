import { notFound } from "next/navigation";

import { AppShell } from "../../../components/app-shell";
import { storyHref } from "../../../lib/story-links";
import { FrameView } from "./frame-view";

type PageProps = { params: Promise<{ period: string }>; searchParams: Promise<{ story?: string }> };

const periods = { yesterday: "YESTERDAY", today: "TODAY", someday: "SOMEDAY" } as const;

export default async function FramePage({ params, searchParams }: PageProps) {
  const [{ period }, { story }] = await Promise.all([params, searchParams]);
  if (!(period in periods)) notFound();
  return (
    <AppShell back={story ? storyHref(story) : "/story/result"}>
      <FrameView period={periods[period as keyof typeof periods]} storyId={story ?? null} />
    </AppShell>
  );
}
