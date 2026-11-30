import { AppShell } from "../../components/app-shell";
import { parseMomentParam } from "../../lib/moment-param";
import { PhotoStep } from "./photo-step";

type PageProps = { searchParams: Promise<{ moment?: string }> };

export default async function PhotoPage({ searchParams }: PageProps) {
  const moment = parseMomentParam((await searchParams).moment);
  return (
    <AppShell back="/story">
      <PhotoStep moment={moment} />
    </AppShell>
  );
}
