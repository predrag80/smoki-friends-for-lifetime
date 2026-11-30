import Link from "next/link";

import styles from "./brand-bar.module.css";

/** Light top bar of the sign-in and sign-up screens: Smoki logo and the campaign name. */
export function BrandBar({ tagline }: { tagline: string }) {
  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link href="/" className={styles.logo}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img src="/email/smoki-logo.png" alt="Smoki" width={480} height={207} />
        </Link>
        <span className={styles.tagline}>{tagline}</span>
      </div>
    </header>
  );
}
