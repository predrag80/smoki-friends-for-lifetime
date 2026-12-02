import { needsAnotherCandidate } from "./likeness.js";
import type { GroupQualityReport, QualityReport } from "./providers/types.js";

/** Reasons a generated photo fails the quality check (client's visual direction QA checklist). */
export type QualityProblem =
  | "LIKENESS"
  | "AGE"
  | "HANDS"
  | "DUPLICATE_PACKAGE"
  | "PACKAGE_MISSING"
  | "PACKAGE_DESIGN"
  | "PEOPLE_COUNT"
  | "DUPLICATE_FACES";

function packageProblems(report: { packageCount: number; packageMatches: boolean | null }, productExpected: boolean): QualityProblem[] {
  const problems: QualityProblem[] = [];
  if (report.packageCount > 1) problems.push("DUPLICATE_PACKAGE");
  if (productExpected && report.packageCount === 0) problems.push("PACKAGE_MISSING");
  if (productExpected && report.packageCount > 0 && report.packageMatches === false) problems.push("PACKAGE_DESIGN");
  return problems;
}

/** Outcome of checking one candidate; `likeness` breaks ties between two failed candidates. */
export type Verdict = { pass: boolean; problems: QualityProblem[]; likeness: number | null };

/** Turns the quality report into a verdict. A packshot was sent when `productExpected` is true. */
export function qualityVerdict(report: QualityReport, options: { productExpected: boolean }): Verdict {
  const problems: QualityProblem[] = [];
  if (needsAnotherCandidate(report.likeness)) problems.push("LIKENESS");
  if (!report.ageMatches) problems.push("AGE");
  if (!report.handsOk) problems.push("HANDS");
  problems.push(...packageProblems(report, options.productExpected));
  return { pass: problems.length === 0, problems, likeness: report.likeness };
}

/**
 * Verdict for a shared photo: the weakest per-person likeness (rateLikeness) plus the group check (right number of
 * people, distinct faces, ages, hands, packaging).
 */
export function groupQualityVerdict(
  report: GroupQualityReport,
  options: { people: number; productExpected: boolean; likeness: number | null }
): Verdict {
  const problems: QualityProblem[] = [];
  if (options.likeness !== null && needsAnotherCandidate(options.likeness)) problems.push("LIKENESS");
  if (report.peopleCount !== options.people) problems.push("PEOPLE_COUNT");
  if (!report.distinctFaces) problems.push("DUPLICATE_FACES");
  if (!report.agesMatch) problems.push("AGE");
  if (!report.handsOk) problems.push("HANDS");
  problems.push(...packageProblems(report, options.productExpected));
  return { pass: problems.length === 0, problems, likeness: options.likeness };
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

/** Quality fields of a finished photo job (admin statistics). */
export function qaFields(verdict: Verdict | null, candidates: number) {
  return { qaPassed: verdict ? verdict.pass : null, qaProblems: verdict?.problems ?? [], candidates };
}
