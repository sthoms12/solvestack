#!/usr/bin/env node
// Builds a Google Search Console disavow file from a DataForSEO
// referring-domains JSON export, automatically excluding known legitimate
// domains so they are never accidentally disavowed.
//
// Usage:
//   node scripts/build-disavow.mjs <linking-domains.json> [--out docs/seo/disavow-2026-12-04.txt]

import { readFile, writeFile } from "node:fs/promises";

const ALLOWLIST = new Set([
  "solvestack-ai.app",
  "rootcausecasebook.com",
  "kernelpanicpodcast.com",
]);

function extractRootDomain(raw) {
  const cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./, "");
  if (!cleaned || !cleaned.includes(".")) return null;
  return cleaned;
}

function collectItems(data) {
  // Handle DataForSEO v3 response shape (tasks[0].result[0].items) or flat arrays.
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.result?.[0]?.items)) return data.result[0].items;
  if (Array.isArray(data?.tasks?.[0]?.result?.[0]?.items)) {
    return data.tasks[0].result[0].items;
  }
  if (Array.isArray(data?.output?.items)) return data.output.items;
  return [];
}

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outPath = outIdx >= 0 ? args[outIdx + 1] : null;
const inputPath = args.find(
  (arg, i) => !arg.startsWith("--") && (outIdx < 0 || i !== outIdx + 1),
);

if (!inputPath) {
  console.error(
    "Usage: node scripts/build-disavow.mjs <linking-domains.json> [--out <output.txt>]",
  );
  process.exit(1);
}

const raw = JSON.parse(await readFile(inputPath, "utf8"));
const items = collectItems(raw);
if (items.length === 0) {
  console.error("No referring domain items found in input JSON.");
  process.exit(1);
}

const kept = new Set();
const excluded = new Set();

for (const item of items) {
  const candidate = extractRootDomain(
    typeof item === "string"
      ? item
      : item?.domain || item?.main_domain || item?.referring_domain || item?.target,
  );
  if (!candidate) continue;

  const isAllowed = [...ALLOWLIST].some(
    (allowed) => candidate === allowed || candidate.endsWith(`.${allowed}`),
  );
  if (isAllowed) {
    excluded.add(candidate);
  } else {
    kept.add(candidate);
  }
}

const sorted = [...kept].sort();
const lines = [
  "# Google Search Console Disavow File — solvestack-ai.app",
  `# Generated: ${new Date().toISOString().slice(0, 10)}`,
  `# Source: ${inputPath}`,
  `# Protected allowlist excluded: ${[...ALLOWLIST].join(", ")}`,
  "# Review every entry before uploading to Google Search Console.",
  "",
  ...sorted.map((domain) => `domain:${domain}`),
  "",
];
const output = lines.join("\n");

if (outPath) {
  await writeFile(outPath, output, "utf8");
  console.log(
    `Wrote ${sorted.length} domain(s) to ${outPath} (excluded ${excluded.size} allowlisted domain(s): ${[...excluded].join(", ") || "none"}).`,
  );
} else {
  process.stdout.write(output);
}
