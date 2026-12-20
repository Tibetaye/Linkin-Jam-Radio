"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pending,
  disabled,
  className = "btn",
  name,
  value,
}: {
  children: React.ReactNode;
  pending: string;
  disabled?: boolean;
  className?: string;
  name?: string;
  value?: string;
}) {
  const status = useFormStatus();
  return (
    <button className={className} disabled={disabled || status.pending} name={name} value={value}>
      {status.pending ? pending : children}
    </button>
  );
}
