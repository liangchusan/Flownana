BEGIN;
CREATE TABLE "MarketingGoogleAdsDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "campaignName" TEXT NOT NULL,
  "impressions" INTEGER NOT NULL,
  "clicks" INTEGER NOT NULL,
  "costMicros" BIGINT NOT NULL,
  "currencyCode" TEXT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingGoogleAdsDaily_accountId_reportDate_campaignId_key" ON "MarketingGoogleAdsDaily" ("accountId", "reportDate", "campaignId");
CREATE INDEX "MarketingGoogleAdsDaily_reportDate_campaignId_idx" ON "MarketingGoogleAdsDaily" ("reportDate", "campaignId");
ALTER TABLE "MarketingGoogleAdsDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingGoogleAdsDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingGoogleAdsDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingGoogleAdsDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingGoogleAdsDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingGoogleAdsDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingGoogleAdsDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;
CREATE TABLE "MarketingGa4SessionDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "channelGroup" TEXT NOT NULL,
  "campaignKey" TEXT NOT NULL,
  "campaignName" TEXT NOT NULL,
  "sessions" INTEGER NOT NULL,
  "activeUsers" INTEGER NOT NULL,
  "coverageStatus" TEXT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingGa4SessionDaily_propertyId_reportDate_channelGroup_campaignKey_key" ON "MarketingGa4SessionDaily" ("propertyId", "reportDate", "channelGroup", "campaignKey");
CREATE INDEX "MarketingGa4SessionDaily_reportDate_campaignKey_idx" ON "MarketingGa4SessionDaily" ("reportDate", "campaignKey");
ALTER TABLE "MarketingGa4SessionDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingGa4SessionDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingGa4SessionDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingGa4SessionDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingGa4SessionDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingGa4SessionDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingGa4SessionDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;
CREATE TABLE "MarketingGa4EventDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "channelGroup" TEXT NOT NULL,
  "campaignKey" TEXT NOT NULL,
  "campaignName" TEXT NOT NULL,
  "eventName" TEXT NOT NULL,
  "eventCount" INTEGER NOT NULL,
  "activeUsers" INTEGER NOT NULL,
  "coverageStatus" TEXT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingGa4EventDaily_propertyId_reportDate_channelGroup_campaignKey_eventName_key" ON "MarketingGa4EventDaily" ("propertyId", "reportDate", "channelGroup", "campaignKey", "eventName");
CREATE INDEX "MarketingGa4EventDaily_reportDate_eventName_campaignKey_idx" ON "MarketingGa4EventDaily" ("reportDate", "eventName", "campaignKey");
ALTER TABLE "MarketingGa4EventDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingGa4EventDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingGa4EventDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingGa4EventDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingGa4EventDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingGa4EventDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingGa4EventDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;
CREATE TABLE "MarketingStripePaymentDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "campaignKey" TEXT NOT NULL,
  "excludedAccount" BOOLEAN NOT NULL DEFAULT false,
  "succeededCount" INTEGER NOT NULL,
  "succeededAmountMinor" BIGINT NOT NULL,
  "refundCount" INTEGER NOT NULL,
  "refundAmountMinor" BIGINT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingStripePaymentDaily_accountId_reportDate_currency_campaignKey_excludedAccount_key" ON "MarketingStripePaymentDaily" ("accountId", "reportDate", "currency", "campaignKey", "excludedAccount");
CREATE INDEX "MarketingStripePaymentDaily_reportDate_campaignKey_idx" ON "MarketingStripePaymentDaily" ("reportDate", "campaignKey");
ALTER TABLE "MarketingStripePaymentDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingStripePaymentDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingStripePaymentDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingStripePaymentDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingStripePaymentDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingStripePaymentDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingStripePaymentDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;
CREATE TABLE "MarketingSyncRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "source" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "windowStart" TEXT NOT NULL,
  "windowEnd" TEXT NOT NULL,
  "coveredDates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rowCount" INTEGER NOT NULL DEFAULT 0,
  "errorSummary" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3)
);
CREATE INDEX "MarketingSyncRun_source_startedAt_idx" ON "MarketingSyncRun" ("source", "startedAt" DESC);
ALTER TABLE "MarketingSyncRun" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingSyncRun" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingSyncRun" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingSyncRun" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingSyncRun" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingSyncRun" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingSyncRun" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;
COMMIT;
