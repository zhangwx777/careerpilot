import type { ComponentProps } from "react";
import { Link, type LinkProps } from "react-router-dom";

export function MomentActionLink({ className = "", ...props }: LinkProps) {
  return <Link {...props} className={("button moment-action " + className).trimEnd()} />;
}

export function MomentActionButton({ className = "", type = "button", ...props }: ComponentProps<"button">) {
  return <button {...props} className={("button moment-action " + className).trimEnd()} type={type} />;
}
