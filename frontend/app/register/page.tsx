import { AuthShell } from "../components/auth-shell";
import { getMessages } from "../lib/messages";
import { getRequestLocale } from "../lib/request-locale";
import { RegisterForm } from "./register-form";

type PageProps = { searchParams: Promise<{ invite?: string }> };

export default async function RegisterPage({ searchParams }: PageProps) {
  const messages = getMessages(await getRequestLocale());
  const { invite } = await searchParams;

  return (
    <AuthShell title={messages.register.title} subtitle={messages.register.subtitle}>
      <RegisterForm invite={invite ?? null} />
    </AuthShell>
  );
}
