"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A tall window for picking things: full height on a phone, a large centered window on a
 * computer. The header stays put, the body scrolls, and the footer (buttons) stays at the bottom.
 */
export function Sheet({ open, onOpenChange, title, description, header, footer, children, className }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Under the title, above the scrolling body (tabs, search) */
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <RadixDialog.Content
          style={{ backgroundColor: "var(--color-surface)" }}
          className={cn(
            "fixed inset-0 z-50 flex flex-col shadow-2xl",
            "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:pt-0 sm:pb-0",
            "sm:h-[min(88vh,760px)] sm:w-[min(44rem,calc(100vw-2rem))] sm:rounded-lg sm:border sm:border-(--color-border)",
            className,
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-(--color-border) px-4 pt-3 pb-3 sm:px-5 sm:pt-4">
            <div className="min-w-0">
              <RadixDialog.Title className="text-h3 text-(--color-text-primary) break-words">{title}</RadixDialog.Title>
              {description
                ? <RadixDialog.Description className="mt-0.5 text-small text-(--color-text-secondary)">{description}</RadixDialog.Description>
                : <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>}
            </div>
            <RadixDialog.Close className="h-9 w-9 shrink-0 rounded-md flex items-center justify-center text-(--color-text-secondary) hover:bg-(--color-surface-overlay) hover:text-(--color-text-primary) transition-colors">
              <X className="h-4 w-4" aria-hidden />
              <span className="sr-only">Close</span>
            </RadixDialog.Close>
          </div>
          {header && <div className="border-b border-(--color-border) px-4 py-3 sm:px-5">{header}</div>}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">{children}</div>
          {footer && <div className="flex flex-wrap items-center gap-2 border-t border-(--color-border) px-4 py-3 sm:px-5">{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
