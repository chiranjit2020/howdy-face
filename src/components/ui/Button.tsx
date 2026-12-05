import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  round?: boolean;
}

/** The single button component. Styles live in globals.css (.btn-*). */
export function Button({ variant = "secondary", round = false, className = "", type = "button", ...rest }: Props) {
  const classes = ["btn", `btn-${variant}`, round ? "btn-control" : "", className].filter(Boolean).join(" ");
  return <button type={type} className={classes} {...rest} />;
}
