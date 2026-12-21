"use client";

import Image from "next/image";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/client";

/**
 * Brand emblem (the robot head), cut from public/logo.png. Its black outline
 * sits on a white tile in dark mode so it stays visible.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/brand/dep-mark.png"
      alt=""
      width={64}
      height={64}
      className={cn("object-contain dark:rounded-md dark:bg-white dark:p-0.5", className)}
      aria-hidden="true"
      priority
    />
  );
}

/** Emblem + two-colour wordmark, as in the logo: "DEP" red, "Pakistan" black. */
export function Logo({ className }: { className?: string }) {
  const t = useT();
  return (
    <Link href="/" className={cn("flex shrink-0 items-center gap-1.5 text-fg sm:gap-2", className)} aria-label={t("nav.logoHome", { name: siteConfig.name })}>
      <LogoMark className="size-8 sm:size-9" />
      <span className="text-lg leading-none font-extrabold tracking-tight sm:text-[22px]">
        <span className="text-primary">{siteConfig.shortName}</span>{" "}
        <span className="text-fg">{siteConfig.wordmarkAccent}</span>
      </span>
    </Link>
  );
}
