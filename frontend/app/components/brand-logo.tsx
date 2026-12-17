import Link from "next/link";

import styles from "./brand-logo.module.css";

/** Smoki logo with "FRIEND FOR A LIFETIME" under it, in the header of every screen. */
export function BrandLogo({ href, tagline }: { href: string; tagline: string }) {
  return (
    <Link href={href} className={styles.brand}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src="/email/smoki-logo.png" alt="Smoki" width={480} height={207} />
      <span>{tagline}</span>
    </Link>
  );
}
