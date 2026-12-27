#!/usr/bin/env node
/**
 * reels-report.js – Pull your Page's Facebook Reels and their performance
 * metrics from the Meta Graph API and print a summary report.
 *
 * Required permissions: pages_show_list, pages_read_engagement,
 * pages_manage_posts (as declared in the privacy policy).
 *
 * Usage:
 *   PAGE_ID=your_page_id ACCESS_TOKEN=your_page_access_token node reels-report.js
 *
 * Optional:
 *   METRICS=post_impressions,post_reach   comma-separated metric names
 *   LIMIT=25                              reels per request (max 100)
 *   SINCE=2026-01-01                      only reels created on/after date (YYYY-MM-DD)
 *   UNTIL=2026-12-31                      only reels created on/before date (YYYY-MM-DD)
 *
 * Get a Page access token at https://developers.facebook.com/tools/explorer
 * (select your app, Page permissions, then request the token for your Page).
 */

const API_VERSION = "v21.0";
const GRAPH_URL = `https://graph.facebook.com/${API_VERSION}`;

const REQUIRED_METRICS = [
  "post_impressions",
  "post_impressions_unique",
  "post_clicks",
  "post_engaged_users",
];

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function env(name, fallback) {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : fallback;
}

async function graphFetch(path, params) {
  const url = new URL(`${GRAPH_URL}/${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  }
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.error) {
    const detail = body?.error?.message || `HTTP ${response.status}`;
    fail(`Graph API call to /${path} failed: ${detail}`);
  }
  return body;
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

async function fetchReels(pageId, accessToken, limit) {
  const reels = [];
  let path = `${pageId}/video_reels`;
  const params = {
    access_token: accessToken,
    fields: "id,created_time,description,title,permalink_url,length",
    limit: String(limit),
  };
  while (path) {
    const body = path.startsWith("http")
      ? await fetch(path, { headers: { Accept: "application/json" } }).then((r) => r.json())
      : await graphFetch(path, params);
    if (body.error) fail(`Graph API pagination failed: ${body.error.message}`);
    for (const reel of body.data || []) reels.push(reel);
    const next = body.paging?.next;
    path = next || null;
  }
  return reels;
}

async function fetchInsights(reelId, accessToken, metrics) {
  const body = await graphFetch(`${reelId}/insights`, {
    access_token: accessToken,
    metric: metrics.join(","),
    period: "lifetime",
  });
  const insights = {};
  for (const item of body.data || []) {
    insights[item.name] = item.values?.[0]?.value ?? 0;
  }
  return insights;
}

function reportRow(reel, insights, since, until) {
  const created = reel.created_time ? new Date(reel.created_time) : null;
  if (since && created && created < new Date(`${since}T00:00:00Z`)) return null;
  if (until && created && created > new Date(`${until}T23:59:59Z`)) return null;
  return {
    id: reel.id,
    created: reel.created_time || "unknown",
    description: (reel.description || reel.title || "(no description)").slice(0, 60),
    url: reel.permalink_url || "",
    seconds: reel.length || 0,
    impressions: insights.post_impressions ?? 0,
    reach: insights.post_impressions_unique ?? 0,
    clicks: insights.post_clicks ?? 0,
    engaged: insights.post_engaged_users ?? 0,
  };
}

async function main() {
  const pageId = process.env.PAGE_ID;
  const accessToken = process.env.ACCESS_TOKEN;
  if (!pageId || !accessToken) {
    fail("Set PAGE_ID and ACCESS_TOKEN environment variables.");
  }
  const limit = Math.min(Number(env("LIMIT", "25")) || 25, 100);
  const extraMetrics = env("METRICS", "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const metrics = [...new Set([...REQUIRED_METRICS, ...extraMetrics])];
  const since = env("SINCE", "");
  const until = env("UNTIL", "");

  console.error(`Fetching reels for Page ${pageId}...`);
  const reels = await fetchReels(pageId, accessToken, limit);
  if (reels.length === 0) {
    console.log("No reels found on this Page.");
    return;
  }

  console.error(`Found ${reels.length} reels. Fetching insights...`);
  const rows = [];
  for (const reel of reels) {
    const insights = await fetchInsights(reel.id, accessToken, metrics);
    const row = reportRow(reel, insights, since, until);
    if (row) rows.push(row);
  }

  if (rows.length === 0) {
    console.log("No reels within the requested SINCE/UNTIL date range.");
    return;
  }

  const impressions = rows.map((r) => r.impressions);
  const reach = rows.map((r) => r.reach);
  const total = (values) => values.reduce((a, b) => a + b, 0);

  console.log("\n=== Reels Performance Report ===\n");
  console.log(`Reels analyzed: ${rows.length}`);
  console.log(`Total impressions: ${total(impressions)}`);
  console.log(`Total reach (unique viewers): ${total(reach)}`);
  console.log(`Median impressions: ${percentile(impressions, 50)}`);
  console.log(`Bottom-25% cutoff impressions: ${percentile(impressions, 25)}`);
  console.log(`Top-25% cutoff impressions: ${percentile(impressions, 75)}\n`);

  console.log("Per-reel breakdown (best to worst by impressions):\n");
  const sorted = [...rows].sort((a, b) => b.impressions - a.impressions);
  const median = percentile(impressions, 50);
  for (const row of sorted) {
    const flag = row.impressions < median ? "⚠ underperforming" : "";
    console.log(
      `${row.created} | ${row.impressions} impressions | ${row.reach} reach | ` +
        `${row.engaged} engaged | ${row.seconds}s | ${row.description} ${flag}`
    );
    if (row.url) console.log(`  ${row.url}`);
  }

  const underperformers = sorted.filter((r) => r.impressions < median);
  console.log(`\n${underperformers.length} of ${rows.length} reels are below the median.`);
  if (underperformers.length > 0) {
    console.log("\nSuggestions:");
    console.log("- Compare underperformers vs top reels: length, hook (first 3s), topic, posting time.");
    console.log("- Check whether underperformers were posted at off-peak hours.");
    console.log("- Re-test the format/topic of your top-25% reels; double down on what works.");
  }
}

main().catch((error) => fail(error.message));
