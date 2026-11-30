import { notFound } from "next/navigation";

import { AppShell } from "../../../components/app-shell";
import { FrameView } from "./frame-view";

type PageProps = { params: Promise<{ period: string }> };

const periods = { yesterday: "YESTERDAY", today: "TODAY", someday: "SOMEDAY" } as const;

export default async function FramePage({ params }: PageProps) {
  const { period } = await params;
  if (!(period in periods)) notFound();
  return (
    <AppShell back="/story/result">
      <FrameView period={periods[period as keyof typeof periods]} />
    </AppShell>
  );
}
