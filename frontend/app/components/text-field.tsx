"use client";

import { useId } from "react";

import { errorMessage } from "../lib/messages";
import { useMessages } from "./messages-provider";
import ui from "./ui.module.css";

type TextFieldProps = {
  label: string;
  type?: "email" | "password" | "text";
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  hint?: string;
  /** Key of messages.errors. */
  error?: string;
  maxLength?: number;
  /** Marks the label with the * of required fields. */
  required?: boolean;
};

/** Labelled input with hint and inline error, wired for screen readers. */
export function TextField(props: TextFieldProps) {
  const { label, type = "text", value, onChange, autoComplete, hint, error, maxLength, required } = props;
  const { messages } = useMessages();
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={id}>
        {required ? `${label} *` : label}
      </label>
      <input
        id={id}
        className={ui.input}
        type={type}
        value={value}
        autoComplete={autoComplete}
        maxLength={maxLength}
        aria-required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <p id={errorId} className={ui.fieldError}>
          {errorMessage(messages, error)}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className={ui.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
