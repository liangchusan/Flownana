"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ComponentProps } from "react";
import { publicCampaignHref } from "@/lib/analytics-policy";
import { localizePath } from "@/lib/locales";
import { useLocale } from "@/components/layout/locale-provider";

type PublicCampaignLinkProps = Omit<ComponentProps<typeof Link>, "href"> & { href: string };
function ResolvedCampaignLink({ href, ...props }: PublicCampaignLinkProps) {
  const pathname = usePathname();
  const query = useSearchParams();
  return <Link {...props} href={publicCampaignHref(href, `https://flownana.invalid${pathname}?${query}`)} />;
}
export function PublicCampaignLink(props: PublicCampaignLinkProps) {
  const locale = useLocale();
  const href = localizePath(props.href, locale);
  return <Suspense fallback={<Link {...props} href={href} />}><ResolvedCampaignLink {...props} href={href} /></Suspense>;
}
