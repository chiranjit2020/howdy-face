import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "glass" | "ghost";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  round?: boolean;
}

/** The single button component. Styles live in globals.css (.btn-*, .glass). */
export function Button({ variant = "secondary", round = false, className = "", type = "button", ...rest }: Props) {
  const classes = ["btn", `btn-${variant}`, variant === "glass" ? "glass" : "", round ? "btn-round" : "", className]
    .filter(Boolean)
    .join(" ");
  return <button type={type} className={classes} {...rest} />;
}
