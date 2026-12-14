BEGIN;

-- 1. Additive columns on existing marketing daily tables
ALTER TABLE "MarketingGoogleAdsDaily"
  ADD COLUMN IF NOT EXISTS "conversions" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "allConversions" DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE "MarketingGa4SessionDaily"
  ADD COLUMN IF NOT EXISTS "engagedSessions" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "sessionDurationSec" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- 2. Read-performance indexes on existing business tables
CREATE INDEX IF NOT EXISTS "User_createdAt_idx" ON "User" ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "CheckoutReservation_createdAt_idx" ON "CheckoutReservation" ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "Generation_createdAt_status_idx" ON "Generation" ("createdAt" DESC, "status");

-- 3. MarketingGoogleAdsDeviceDaily
CREATE TABLE "MarketingGoogleAdsDeviceDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "device" TEXT NOT NULL,
  "impressions" INTEGER NOT NULL,
  "clicks" INTEGER NOT NULL,
  "costMicros" BIGINT NOT NULL,
  "conversions" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "currencyCode" TEXT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingGoogleAdsDeviceDaily_accountId_reportDate_campaignId_device_key"
  ON "MarketingGoogleAdsDeviceDaily" ("accountId", "reportDate", "campaignId", "device");
CREATE INDEX "MarketingGoogleAdsDeviceDaily_reportDate_device_campaignId_idx"
  ON "MarketingGoogleAdsDeviceDaily" ("reportDate", "device", "campaignId");
ALTER TABLE "MarketingGoogleAdsDeviceDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingGoogleAdsDeviceDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingGoogleAdsDeviceDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingGoogleAdsDeviceDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingGoogleAdsDeviceDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingGoogleAdsDeviceDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingGoogleAdsDeviceDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 4. MarketingGoogleAdsSearchTermDaily
CREATE TABLE "MarketingGoogleAdsSearchTermDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "campaignName" TEXT NOT NULL,
  "searchTermHash" TEXT NOT NULL,
  "searchTerm" TEXT NOT NULL,
  "matchType" TEXT NOT NULL,
  "impressions" INTEGER NOT NULL,
  "clicks" INTEGER NOT NULL,
  "costMicros" BIGINT NOT NULL,
  "conversions" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "currencyCode" TEXT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingGoogleAdsSearchTermDaily_accountId_reportDate_campaignId_searchTermHash_matchType_key"
  ON "MarketingGoogleAdsSearchTermDaily" ("accountId", "reportDate", "campaignId", "searchTermHash", "matchType");
CREATE INDEX "MarketingGoogleAdsSearchTermDaily_reportDate_campaignId_costMicros_idx"
  ON "MarketingGoogleAdsSearchTermDaily" ("reportDate", "campaignId", "costMicros" DESC);
ALTER TABLE "MarketingGoogleAdsSearchTermDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingGoogleAdsSearchTermDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingGoogleAdsSearchTermDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingGoogleAdsSearchTermDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingGoogleAdsSearchTermDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingGoogleAdsSearchTermDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingGoogleAdsSearchTermDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 5. MarketingGa4BreakdownDaily
CREATE TABLE "MarketingGa4BreakdownDaily" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "dimensionType" TEXT NOT NULL,
  "dimensionValue" TEXT NOT NULL,
  "channelGroup" TEXT NOT NULL,
  "campaignKey" TEXT NOT NULL,
  "sessions" INTEGER NOT NULL,
  "activeUsers" INTEGER NOT NULL,
  "engagedSessions" INTEGER NOT NULL DEFAULT 0,
  "sessionDurationSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "signUpEvents" INTEGER NOT NULL DEFAULT 0,
  "pricingViewEvents" INTEGER NOT NULL DEFAULT 0,
  "beginCheckoutEvents" INTEGER NOT NULL DEFAULT 0,
  "purchaseEvents" INTEGER NOT NULL DEFAULT 0,
  "coverageStatus" TEXT NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingGa4BreakdownDaily_propertyId_reportDate_dimensionType_dimensionValue_channelGroup_campaignKey_key"
  ON "MarketingGa4BreakdownDaily" ("propertyId", "reportDate", "dimensionType", "dimensionValue", "channelGroup", "campaignKey");
CREATE INDEX "MarketingGa4BreakdownDaily_reportDate_dimensionType_campaignKey_idx"
  ON "MarketingGa4BreakdownDaily" ("reportDate", "dimensionType", "campaignKey");
ALTER TABLE "MarketingGa4BreakdownDaily" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingGa4BreakdownDaily" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingGa4BreakdownDaily" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingGa4BreakdownDaily" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingGa4BreakdownDaily" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingGa4BreakdownDaily" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingGa4BreakdownDaily" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 6. MarketingStripeTransaction
CREATE TABLE "MarketingStripeTransaction" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "stripeObjectId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "reportDate" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "currency" TEXT NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "customerId" TEXT,
  "userId" TEXT,
  "campaignKey" TEXT NOT NULL,
  "excludedAccount" BOOLEAN NOT NULL DEFAULT false,
  "planType" TEXT,
  "billingCycle" TEXT,
  "billingReason" TEXT,
  "failureCode" TEXT,
  "failureMessage" TEXT,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "MarketingStripeTransaction_accountId_stripeObjectId_kind_key"
  ON "MarketingStripeTransaction" ("accountId", "stripeObjectId", "kind");
CREATE INDEX "MarketingStripeTransaction_reportDate_kind_excludedAccount_idx"
  ON "MarketingStripeTransaction" ("reportDate", "kind", "excludedAccount");
CREATE INDEX "MarketingStripeTransaction_campaignKey_reportDate_idx"
  ON "MarketingStripeTransaction" ("campaignKey", "reportDate");
ALTER TABLE "MarketingStripeTransaction" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "MarketingStripeTransaction" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "MarketingStripeTransaction" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "MarketingStripeTransaction" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "MarketingStripeTransaction" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "MarketingStripeTransaction" TO flownana_app;
    CREATE POLICY flownana_server_all ON "MarketingStripeTransaction" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;

COMMIT;
