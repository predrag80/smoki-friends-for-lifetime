import styles from "./smoki-loader.module.css";

const DOTS = [0, 1, 2, 3, 4, 5];

/** The orange dots of the client's design running in a circle; decoration, the text next to it says what is made. */
export function SmokiLoader({ className }: { className?: string }) {
  return (
    <svg className={className ? `${styles.loader} ${className}` : styles.loader} viewBox="0 0 48 48" aria-hidden="true">
      {DOTS.map((dot) => (
        <circle key={dot} cx="24" cy="4.5" r="3.75" transform={`rotate(${30 + dot * 30} 24 24)`} />
      ))}
    </svg>
  );
}
