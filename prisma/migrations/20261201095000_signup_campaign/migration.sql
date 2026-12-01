BEGIN;
CREATE TABLE "SignupCampaign" (
  "touchHash" text PRIMARY KEY,
  "flowHash" text NOT NULL UNIQUE,
  "browserHash" text NOT NULL,
  environment text NOT NULL,
  "expiresAt" timestamp(3) NOT NULL,
  "userId" text UNIQUE REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "campaignId" text,
  basis text,
  "capturedAt" timestamp(3),
  "boundAt" timestamp(3),
  CHECK (("userId" IS NULL AND "campaignId" IS NULL AND basis IS NULL AND "capturedAt" IS NULL AND "boundAt" IS NULL)
      OR ("userId" IS NOT NULL AND "campaignId" IS NOT NULL AND basis IS NOT NULL AND basis IN ('regional_default','explicit') AND "capturedAt" IS NOT NULL AND "boundAt" IS NOT NULL))
);
CREATE INDEX "SignupCampaign_environment_browserHash_idx" ON "SignupCampaign"(environment,"browserHash");
CREATE INDEX "SignupCampaign_environment_campaignId_idx" ON "SignupCampaign"(environment,"campaignId");
CREATE INDEX "SignupCampaign_expiresAt_idx" ON "SignupCampaign"("expiresAt");
ALTER TABLE "SignupCampaign" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "SignupCampaign" FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "SignupCampaign" FROM anon; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "SignupCampaign" FROM authenticated; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN REVOKE ALL ON "SignupCampaign" FROM service_role; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='flownana_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON "SignupCampaign" TO flownana_app;
    CREATE POLICY flownana_server_all ON "SignupCampaign" FOR ALL TO flownana_app USING (true) WITH CHECK (true);
  END IF;
END $$;
COMMIT;
