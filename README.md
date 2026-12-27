# Latest Updates Auto

Privacy policy site and tooling for the **Latest Updates** Facebook Page.

- `index.html` – Privacy policy page.
- `reels-report.js` – Reels performance report via the Meta Graph API.

## Reels performance report

`reels-report.js` fetches your Page's reels and their insights, ranks them by
impressions, flags underperformers (below the median), and prints improvement
suggestions.

Requirements: Node.js 18+ and a Page access token with the
`pages_show_list`, `pages_read_engagement`, and `pages_manage_posts`
permissions.

```bash
PAGE_ID=your_page_id ACCESS_TOKEN=your_page_access_token node reels-report.js
```

Optional environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `METRICS` | *(none)* | Extra comma-separated insight metrics to fetch |
| `LIMIT` | `25` | Reels per API request (max 100) |
| `SINCE` | *(none)* | Only reels created on/after this date (YYYY-MM-DD) |
| `UNTIL` | *(none)* | | Only reels created on/before this date (YYYY-MM-DD) |

Get a Page access token with the
[Graph API Explorer](https://developers.facebook.com/tools/explorer): pick your
app, request the Page permissions above, and exchange for a Page token. Never
commit tokens; pass them as environment variables only.
