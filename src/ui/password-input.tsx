"use client";

import { useId, useState, type ComponentPropsWithoutRef } from "react";

export function PasswordInput({ label, ...input }: {
  label: string;
} & Omit<ComponentPropsWithoutRef<"input">, "id" | "type">) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-control">
      <input {...input} id={id} type={visible ? "text" : "password"} spellCheck={false} autoCapitalize="none" />
      <button type="button" aria-controls={id} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
        onClick={() => setVisible(value => !value)}>{visible ? "Hide" : "Show"}</button>
    </div>
  </div>;
}
