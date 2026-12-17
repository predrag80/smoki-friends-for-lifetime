import styles from "./legal-footer.module.css";

/** Names of the legal texts under every screen. Plain text until the client delivers the texts; then links. */
export function LegalFooter({ items }: { items: string[] }) {
  return <footer className={styles.footer}>{items.join(" | ")}</footer>;
}
