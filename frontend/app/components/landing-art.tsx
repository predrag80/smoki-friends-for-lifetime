import styles from "./landing-art.module.css";

/**
 * Artwork of the landing page. Positions are the design's own pixels on its 390 px wide frame (center of the piece
 * from the top left corner of the stage); the stylesheet multiplies them by `--u`, so the whole picture scales.
 */
type Place = { x: number; y: number; w: number; h: number; rotate?: number };

const place = ({ x, y, w, h, rotate = 0 }: Place) =>
  ({ "--x": x, "--y": y, "--w": w, "--h": h, "--r": `${rotate}deg` }) as React.CSSProperties;

type PieceProps = Place & { src: string };

function Piece({ src, ...position }: PieceProps) {
  // eslint-disable-next-line @next/next/no-img-element -- static design artwork
  return <img className={styles.piece} style={place(position)} src={`/landing/${src}`} alt="" />;
}

type PolaroidProps = { x: number; y: number; rotate?: number; src: string; year?: string; small?: boolean };

function Polaroid({ x, y, rotate, src, year, small }: PolaroidProps) {
  const size = small ? { w: 50.853, h: 56.683 } : { w: 128.546, h: 143.284 };
  return (
    <span className={small ? `${styles.polaroid} ${styles.polaroidSmall}` : styles.polaroid} style={place({ x, y, rotate, ...size })}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static design artwork */}
      <img src={`/landing/${src}`} alt="" />
      {year ? <span className={styles.year}>{year}</span> : null}
    </span>
  );
}

function Digit({ x, children }: { x: number; children: string }) {
  return (
    <span className={styles.digit} style={{ "--x": x } as React.CSSProperties}>
      {children}
    </span>
  );
}

/** The same person as a child, today and in the future: three instant photos with Smoki flying around them. */
export function PolaroidsArt({ label }: { label: string }) {
  return (
    <div className={styles.polaroids} role="img" aria-label={label}>
      <Polaroid x={108.63} y={133.84} rotate={-15} src="portrait-past.webp" year="1993" />
      <Polaroid x={291.63} y={133.84} rotate={15} src="portrait-future.webp" year="2071" />
      <Polaroid x={192.27} y={95.64} src="portrait-today.webp" year="2027" />
      <Piece x={64.13} y={199.68} w={76.538} h={90.723} rotate={-34.12} src="smoki.webp" />
      <Piece x={303.14} y={36.61} w={66.188} h={78.455} rotate={-84.65} src="smoki.webp" />
      <Piece x={336} y={206} w={80} h={80} src="calendar-2069.webp" />
      <Piece x={88.5} y={54.5} w={83} h={83} src="calendar-1987.webp" />
    </div>
  );
}

const steps = [
  <>
    <Digit x={90.5}>1</Digit>
    <Piece x={294.45} y={156.41} w={70.65} h={83.743} rotate={-116.81} src="smoki.webp" />
    <Polaroid x={218.41} y={112.64} src="portrait-today.webp" year="2027" />
    <Piece x={138.44} y={85.41} w={70.65} h={83.743} rotate={1.55} src="smoki.webp" />
  </>,
  <>
    <Polaroid x={220.4} y={49.71} rotate={26.49} src="portrait-future.webp" small />
    <Digit x={293.5}>2</Digit>
    <Piece x={185.3} y={109.41} w={70.65} h={83.743} rotate={-116.81} src="smoki.webp" />
    <Polaroid x={108.69} y={159.79} rotate={-14.44} src="portrait-past.webp" small />
    <Piece x={128.5} y={76.5} w={131} h={131} src="calendar-1987.webp" />
    <Piece x={84.44} y={86.41} w={70.65} h={83.743} rotate={1.55} src="smoki.webp" />
    <Piece x={207} y={140} w={118} h={118} src="calendar-2069.webp" />
  </>,
  <>
    <Digit x={90.5}>3</Digit>
    <span className={styles.still} style={place({ x: 217, y: 115.5, w: 176, h: 99 })} />
    <Piece x={212} y={116} w={52} h={52} src="play.svg" />
    <Piece x={280} y={157} w={82} h={82} rotate={15.87} src="clapperboard.webp" />
    <Piece x={294.45} y={60.81} w={70.65} h={83.743} rotate={-19.24} src="smoki.webp" />
  </>
];

/** Picture of one "how it works" step (0–2): the big number on sun rays with photos, calendars and Smoki. */
export function StepArt({ step }: { step: number }) {
  return (
    <div className={styles.step} aria-hidden="true">
      {steps[step]}
    </div>
  );
}
