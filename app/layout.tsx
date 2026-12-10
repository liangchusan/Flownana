import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { AnalyticsEvents } from "@/components/analytics/analytics-events";
import { measurementIdForEnvironment } from "@/lib/analytics-policy";
import { requestLocale } from "@/lib/localized-metadata";
import { LocaleProvider } from "@/components/layout/locale-provider";
import { getLocaleDictionary } from "@/lib/locale-messages";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.flownana.com"),
  title: "Flownana - AI Image & Video Generation",
  description: "Create stunning AI-generated videos, images, and voices with simple text commands. Experience the revolutionary Flownana AI model.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await requestLocale();
  const initialMessages = getLocaleDictionary(locale);
  return (
    <html lang={locale}>
      <head>
        <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="font-sans">
        <LocaleProvider initialLocale={locale} initialMessages={initialMessages}>
          <Providers>
            <Suspense fallback={null}>
              <AnalyticsEvents measurementAllowed={Boolean(measurementIdForEnvironment(process.env.VERCEL_ENV, process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID))} />
            </Suspense>
            {children}
          </Providers>
        </LocaleProvider>
      </body>
    </html>
  );
}
