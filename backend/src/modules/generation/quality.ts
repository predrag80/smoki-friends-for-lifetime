import { needsAnotherCandidate } from "./likeness.js";
import type { QualityReport } from "./providers/types.js";

/** Reasons a generated photo fails the quality check (client's visual direction QA checklist). */
export type QualityProblem = "LIKENESS" | "AGE" | "HANDS" | "DUPLICATE_PACKAGE" | "PACKAGE_MISSING" | "PACKAGE_DESIGN";

/** Outcome of checking one candidate; `likeness` breaks ties between two failed candidates. */
export type Verdict = { pass: boolean; problems: QualityProblem[]; likeness: number | null };

/** Turns the quality report into a verdict. A packshot was sent when `productExpected` is true. */
export function qualityVerdict(report: QualityReport, options: { productExpected: boolean }): Verdict {
  const problems: QualityProblem[] = [];
  if (needsAnotherCandidate(report.likeness)) problems.push("LIKENESS");
  if (!report.ageMatches) problems.push("AGE");
  if (!report.handsOk) problems.push("HANDS");
  if (report.packageCount > 1) problems.push("DUPLICATE_PACKAGE");
  if (options.productExpected && report.packageCount === 0) problems.push("PACKAGE_MISSING");
  if (options.productExpected && report.packageCount > 0 && report.packageMatches === false) problems.push("PACKAGE_DESIGN");
  return { pass: problems.length === 0, problems, likeness: report.likeness };
}

/** Verdict from the likeness score alone (Juče without the quality check, as before step 2b). */
export function likenessVerdict(score: number | null): Verdict | null {
  if (score === null) return null;
  const pass = !needsAnotherCandidate(score);
  return { pass, problems: pass ? [] : ["LIKENESS"], likeness: score };
}

/**
 * True when the second candidate should replace the first: fewer problems wins, then the higher likeness.
 * An unknown verdict (the check failed) never replaces a known one.
 */
export function isBetterCandidate(next: Verdict | null, current: Verdict | null): boolean {
  if (!next) return false;
  if (!current) return true;
  if (next.problems.length !== current.problems.length) return next.problems.length < current.problems.length;
  return (next.likeness ?? 0) > (current.likeness ?? 0);
}
