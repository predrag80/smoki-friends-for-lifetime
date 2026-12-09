import { deleteObjects } from "../../lib/storage.js";
import { ProviderError } from "./providers/index.js";

/**
 * Failures that are not the user's doing (provider quota or outage, a lost worker): such a job does not use one of the
 * user's tries. A timeout still counts, since the provider may have billed the call.
 */
export const FREE_FAILURE_CODES = ["RATE_LIMITED", "PROVIDER_UNAVAILABLE", "WORKER_LOST"];

/** A run after the last allowed attempt: only reached through a crashed worker (see `requeueStaleJobs`). */
export function isOutOfAttempts(job: { attempts: number; maxAttempts: number }): boolean {
  return job.attempts > job.maxAttempts;
}

/** Thrown at the start of a run that exceeds maxAttempts, so the normal failure path of the job type runs. */
export function workerLostError(): ProviderError {
  return new ProviderError("WORKER_LOST", false, "The worker stopped during every attempt of this job");
}

/** Runs the database part of saving a new file; if it fails, the file is removed again (no orphan in storage). */
export async function saveOrRemove<T>(storageKey: string, save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    await deleteObjects([storageKey]).catch(() => undefined);
    throw error;
  }
}
