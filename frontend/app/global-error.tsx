"use client";

import { getMessages } from "./lib/messages";

/**
 * The root layout itself failed: this page brings its own document and no app styles, so it stays simple. The
 * locale is unknown here; Serbian is the default.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const t = getMessages("sr").pageErrors;
  return (
    <html lang="sr-Latn">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "48px 24px", textAlign: "center" }}>
        <title>{t.errorTitle}</title>
        <h1 style={{ color: "#d91120", fontSize: 24 }}>{t.errorTitle}</h1>
        <p style={{ color: "#333", maxWidth: 420, margin: "12px auto 24px" }}>{t.errorText}</p>
        <button
          type="button"
          onClick={() => retry()}
          style={{
            background: "#d91120",
            color: "#fff",
            border: 0,
            borderRadius: 999,
            padding: "12px 24px",
            fontSize: 16
          }}
        >
          {t.retry}
        </button>
        <p>
          <a href="/" style={{ color: "#d91120" }}>
            {t.home}
          </a>
        </p>
      </body>
    </html>
  );
}
