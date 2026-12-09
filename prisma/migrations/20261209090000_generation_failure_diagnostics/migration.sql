-- Additive backend-only failure diagnostics columns on Generation.
ALTER TABLE "Generation"
  ADD COLUMN IF NOT EXISTS "errorCode" TEXT,
  ADD COLUMN IF NOT EXISTS "providerErrorCode" TEXT,
  ADD COLUMN IF NOT EXISTS "providerHttpStatus" INTEGER,
  ADD COLUMN IF NOT EXISTS "rawError" TEXT;
