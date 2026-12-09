#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function printHelp() {
  console.log(`Usage: node scripts/export-generations.mjs [options]

Read-only query and export tool for Flownana user generation tasks.

Options:
  --env=<file>        Env file to load DATABASE_URL from (default: .env.local if exists, else .env)
  --days=<N>          Look back N days from now (ignored if --since is set)
  --since=<ISO>       Start timestamp (inclusive), e.g. 2026-11-21T00:00:00Z
  --until=<ISO>       End timestamp (exclusive)
  --status=<status>   Filter by status: success|failed|generating|pending|deleted
  --type=<type>       Filter by type: image|video|music
  --email=<substr>    Case-insensitive substring match on user email
  --limit=<N>         Max rows to return (default: 100, max: 5000)
  --format=<fmt>      Output format: table|json|csv (default: table)
  --out=<path>        Write output to file instead of stdout
  --help, -h          Show this help message
`);
}

function loadEnvFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function parseArgs(argv) {
  const opts = {
    env: null,
    days: null,
    since: null,
    until: null,
    status: null,
    type: null,
    email: null,
    limit: 100,
    format: "table",
    out: null,
    help: false,
  };
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      continue;
    }
    const eq = arg.indexOf("=");
    if (!arg.startsWith("--") || eq === -1) {
      throw new Error(`Unsupported argument: ${arg}. Use --help for usage.`);
    }
    const key = arg.slice(2, eq);
    const val = arg.slice(eq + 1);
    switch (key) {
      case "env":
        opts.env = val;
        break;
      case "days": {
        const n = Number(val);
        if (!Number.isFinite(n) || n <= 0) throw new Error("--days must be a positive number.");
        opts.days = n;
        break;
      }
      case "since":
        opts.since = new Date(val);
        if (Number.isNaN(opts.since.getTime())) throw new Error(`Invalid --since date: ${val}`);
        break;
      case "until":
        opts.until = new Date(val);
        if (Number.isNaN(opts.until.getTime())) throw new Error(`Invalid --until date: ${val}`);
        break;
      case "status":
        opts.status = val;
        break;
      case "type":
        opts.type = val;
        break;
      case "email":
        opts.email = val;
        break;
      case "limit": {
        const n = Number(val);
        if (!Number.isInteger(n) || n <= 0 || n > 5000) throw new Error("--limit must be 1..5000.");
        opts.limit = n;
        break;
      }
      case "format":
        if (!["table", "json", "csv"].includes(val)) throw new Error("--format must be table, json, or csv.");
        opts.format = val;
        break;
      case "out":
        opts.out = val;
        break;
      default:
        throw new Error(`Unknown option: --${key}`);
    }
  }
  return opts;
}

function resolveDatabaseUrl(envOpt) {
  const cwd = process.cwd();
  const candidates = envOpt
    ? [path.resolve(cwd, envOpt)]
    : [path.join(cwd, ".env.local"), path.join(cwd, ".env")];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const parsed = loadEnvFile(file);
      if (parsed.DATABASE_URL) return parsed.DATABASE_URL;
    } else if (envOpt) {
      throw new Error(`Env file not found: ${envOpt}`);
    }
  }
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  throw new Error("DATABASE_URL not found in selected env file or environment.");
}

function csvEscape(value) {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function truncate(value, max = 60) {
  if (!value) return "";
  const single = String(value).replace(/\s+/g, " ").trim();
  return single.length > max ? `${single.slice(0, max - 3)}...` : single;
}

function formatRecords(rows, format) {
  if (format === "json") {
    return JSON.stringify(rows, null, 2);
  }
  const headers = [
    "createdAt",
    "userEmail",
    "campaignId",
    "type",
    "modelOptionId",
    "status",
    "creditsCost",
    "prompt",
    "inputUrls",
    "urls",
    "error",
    "errorCode",
    "providerHttpStatus",
    "providerErrorCode",
    "rawError",
    "taskId",
  ];
  if (format === "csv") {
    const lines = [headers.join(",")];
    for (const r of rows) {
      lines.push(
        headers
          .map((h) => {
            const v = r[h];
            return csvEscape(Array.isArray(v) ? v.join(" | ") : v);
          })
          .join(",")
      );
    }
    return lines.join("\n");
  }
  if (rows.length === 0) return "No matching generation records found.";
  return rows
    .map((r, i) =>
      [
        `#${i + 1} [${r.createdAt}] ${r.status.toUpperCase()} (${r.type} | ${r.modelOptionId || "-"} | credits=${r.creditsCost ?? "-"})`,
        `  User: ${r.userEmail || "-"} | Campaign: ${r.campaignId || "-"} | TaskId: ${r.taskId || "-"}`,
        `  Prompt: ${truncate(r.prompt, 160)}`,
        ...(r.inputUrls.length ? [`  Inputs (${r.inputUrls.length}): ${r.inputUrls.join(", ")}`] : []),
        ...(r.urls.length ? [`  Outputs (${r.urls.length}): ${r.urls.join(", ")}`] : []),
        ...(r.error || r.errorCode || r.rawError
          ? [
              `  Error: code=${r.errorCode || "-"} http=${r.providerHttpStatus ?? "-"} providerCode=${r.providerErrorCode || "-"} | msg=${truncate(r.error, 140)}`,
              ...(r.rawError ? [`  Raw: ${truncate(r.rawError, 240)}`] : []),
            ]
          : []),
      ].join("\n")
    )
    .join("\n\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const databaseUrl = resolveDatabaseUrl(opts.env);
  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });

  try {
    const since =
      opts.since ?? (opts.days ? new Date(Date.now() - opts.days * 24 * 3600 * 1000) : null);
    const where = {
      ...(since || opts.until
        ? {
            createdAt: {
              ...(since ? { gte: since } : {}),
              ...(opts.until ? { lt: opts.until } : {}),
            },
          }
        : {}),
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.type ? { type: opts.type } : {}),
      ...(opts.email ? { user: { email: { contains: opts.email, mode: "insensitive" } } } : {}),
    };

    const baseSelect = {
      id: true,
      createdAt: true,
      type: true,
      modelOptionId: true,
      status: true,
      creditsCost: true,
      prompt: true,
      inputUrls: true,
      urls: true,
      error: true,
      taskId: true,
      user: {
        select: {
          email: true,
          name: true,
          signupCampaign: { select: { campaignId: true } },
        },
      },
    };

    let generations;
    try {
      generations = await prisma.generation.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: opts.limit,
        select: {
          ...baseSelect,
          errorCode: true,
          providerErrorCode: true,
          providerHttpStatus: true,
          rawError: true,
        },
      });
    } catch (err) {
      if (err?.code === "P2022") {
        console.error(
          "Warning: diagnostic columns not yet migrated on target DB; falling back to base columns."
        );
        generations = await prisma.generation.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: opts.limit,
          select: baseSelect,
        });
      } else {
        throw err;
      }
    }

    const rows = generations.map((g) => ({
      id: g.id,
      createdAt: g.createdAt.toISOString(),
      userEmail: g.user?.email ?? null,
      campaignId: g.user?.signupCampaign?.campaignId ?? null,
      type: g.type,
      modelOptionId: g.modelOptionId,
      status: g.status,
      creditsCost: g.creditsCost,
      prompt: g.prompt,
      inputUrls: g.inputUrls ?? [],
      urls: g.urls ?? [],
      error: g.error,
      errorCode: g.errorCode ?? null,
      providerHttpStatus: g.providerHttpStatus ?? null,
      providerErrorCode: g.providerErrorCode ?? null,
      rawError: g.rawError ?? null,
      taskId: g.taskId,
    }));

    const output = formatRecords(rows, opts.format);
    if (opts.out) {
      fs.writeFileSync(path.resolve(process.cwd(), opts.out), output, "utf8");
      console.log(`Exported ${rows.length} generation records to ${opts.out}`);
    } else {
      console.log(output);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
