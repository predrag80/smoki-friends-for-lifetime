import type { Metadata } from "next";

import { AdminView } from "./admin-view";

export const metadata: Metadata = {
  title: "Statistika · Smoki Friend for a Lifetime",
  robots: { index: false, follow: false }
};

/** Internal statistics for our team (phase 8); the API answers only for ADMIN_EMAILS. */
export default function AdminPage() {
  return <AdminView />;
}
