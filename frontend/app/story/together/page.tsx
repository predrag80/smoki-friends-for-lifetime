import { AppShell } from "../../components/app-shell";
import { TogetherStep } from "./together-step";

type PageProps = { searchParams: Promise<{ with?: string }> };

/** A film with friends: who is in it and which Smoki moment (client document of 2026-12-09). */
export default async function TogetherPage({ searchParams }: PageProps) {
  const chosen = ((await searchParams).with ?? "").split(",").filter(Boolean);
  return (
    <AppShell back="/people">
      <TogetherStep chosen={chosen} />
    </AppShell>
  );
}
