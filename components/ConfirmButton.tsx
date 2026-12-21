"use client";

import { useFormStatus } from "react-dom";

// A submit button that asks "Are you sure?" first, for deleting things.
export function ConfirmButton({
  children,
  message,
  className = "btn-danger",
  pending = "Deleting…",
}: {
  children: React.ReactNode;
  message: string;
  className?: string;
  pending?: string;
}) {
  const { pending: busy } = useFormStatus();
  return (
    <button
      className={className}
      disabled={busy}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {busy ? pending : children}
    </button>
  );
}
