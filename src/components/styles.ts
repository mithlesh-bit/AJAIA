// Plain class-name helpers. Kept out of the "use client" ui.tsx so server components can call them too.

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON: Record<ButtonVariant, string> = {
  primary: "bg-brand text-white shadow-sm shadow-brand/30 hover:bg-brand-600",
  secondary: "bg-surface text-ink ring-1 ring-inset ring-line-strong hover:bg-surface-2 hover:ring-faint",
  ghost: "text-ink-2 hover:bg-black/[0.04] hover:text-ink",
  danger: "bg-red-600 text-white hover:bg-red-700",
};

export function buttonClass(variant: ButtonVariant = "primary", size: "sm" | "md" | "lg" = "md") {
  const sizes = { sm: "h-8 px-3 text-[13px] gap-1.5", md: "h-10 px-4 text-sm gap-2", lg: "h-12 px-5 text-[15px] gap-2" };
  return `inline-flex items-center justify-center rounded-xl font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] ${sizes[size]} ${BUTTON[variant]}`;
}
