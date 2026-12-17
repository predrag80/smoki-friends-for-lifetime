import styles from "./brand-bar.module.css";
import { BrandLogo } from "./brand-logo";

/** Top bar of the sign-in and sign-up screens: only the brand in the middle. */
export function BrandBar({ tagline }: { tagline: string }) {
  return (
    <header className={styles.bar}>
      <BrandLogo href="/" tagline={tagline} />
    </header>
  );
}
