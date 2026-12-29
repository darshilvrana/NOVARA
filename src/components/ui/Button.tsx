"use client";

import { ButtonHTMLAttributes, forwardRef, useRef } from "react";
import { cn } from "@/lib/utils";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost" | "glass" | "outline" | "danger";
  size?: "sm" | "md" | "lg";
  magnetic?: boolean;
}

const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-[image:var(--grad-arcane)] text-white shadow-[var(--shadow-glow-arcane)] hover:brightness-110 active:brightness-95 border border-white/10",
  ghost:
    "bg-transparent text-text-secondary hover:text-text-primary hover:bg-surface-2 border border-transparent",
  glass:
    "glass text-text-primary hover:border-arcane-soft/60 hover:bg-surface-2/80",
  outline:
    "bg-transparent border border-border-glass-strong text-text-primary hover:bg-surface-2 hover:border-cyan/50",
  danger:
    "bg-danger/12 text-danger border border-danger/30 hover:bg-danger/20",
};

const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "text-xs px-3.5 py-2 rounded-lg gap-1.5",
  md: "text-sm px-5 py-2.5 rounded-xl gap-2",
  lg: "text-sm sm:text-[15px] px-6 py-3.5 rounded-xl gap-2",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      magnetic = false,
      children,
      onMouseMove,
      onMouseLeave,
      ...props
    },
    ref
  ) => {
    const innerRef = useRef<HTMLButtonElement | null>(null);

    function handleMove(e: React.MouseEvent<HTMLButtonElement>) {
      if (magnetic && innerRef.current) {
        const rect = innerRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left - rect.width / 2;
        const y = e.clientY - rect.top - rect.height / 2;
        innerRef.current.style.transform = `translate(${x * 0.14}px, ${y * 0.2}px)`;
      }
      onMouseMove?.(e);
    }

    function handleLeave(e: React.MouseEvent<HTMLButtonElement>) {
      if (innerRef.current) innerRef.current.style.transform = "translate(0,0)";
      onMouseLeave?.(e);
    }

    return (
      <button
        ref={(node) => {
          innerRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        className={cn(
          "magnetic-btn font-medium inline-flex items-center justify-center cursor-pointer select-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
