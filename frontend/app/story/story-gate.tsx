"use client";

import type { StoryResponse } from "@sffl/shared";
import Link from "next/link";

import { useMessages } from "../components/messages-provider";
import screen from "../components/screen.module.css";
import { errorCode } from "../lib/api";
import { errorMessage } from "../lib/messages";
import { isUnauthenticated, useStory } from "../lib/story";

type StoryGateProps = {
  children: (data: StoryResponse) => React.ReactNode;
  /** Screens that create photos also need a ready account and AI access. */
  requireCreate?: boolean;
};

/** Loads the story and shows loading, error and "account not ready" states before the screen itself. */
export function StoryGate({ children, requireCreate = true }: StoryGateProps) {
  const { messages } = useMessages();
  const s = messages.story;
  const story = useStory();

  if (story.isPending || isUnauthenticated(story.error)) {
    return (
      <p className={screen.mini} role="status">
        {s.loading}
      </p>
    );
  }
  // A failed background refresh (phone waking up offline, one 502) keeps the screen with the data it has.
  if (story.isError && !story.data) {
    return (
      <div className={screen.stack}>
        <p className={screen.error} role="alert">
          {errorMessage(messages, errorCode(story.error))}
        </p>
        <button type="button" className={screen.secondary} onClick={() => void story.refetch()}>
          {s.retry}
        </button>
      </div>
    );
  }
  if (!story.data) return null;
  if (requireCreate && !story.data.canCreate) {
    return (
      <div className={screen.stack}>
        <p className={screen.note}>{s.notReady}</p>
        <Link className={screen.primary} href="/account">
          {s.notReadyCta}
        </Link>
      </div>
    );
  }
  if (requireCreate && !story.data.aiAllowed) {
    return <p className={screen.note}>{s.aiNotAllowed}</p>;
  }
  return <>{children(story.data)}</>;
}

/** Progress bars of the creation flow (photo, moment, plan). */
export function StepBars({ step }: { step: 1 | 2 | 3 }) {
  const { messages } = useMessages();
  return (
    <div className={screen.steps} role="img" aria-label={messages.story.steps.replace("{step}", String(step))}>
      {[1, 2, 3].map((item) => (
        <span key={item} className={item <= step ? screen.stepActive : undefined} />
      ))}
    </div>
  );
}
