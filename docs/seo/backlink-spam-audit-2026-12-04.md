# SolveStack Backlink Spam Audit — 2026-12-04

## Summary

A DataForSEO backlink pull on `solvestack-ai.app` (2026-12-04) found **15 referring root domains** (58 subdomain-level entries, 177 linking pages) and **0 ranked keywords**. Almost the entire referring-domain profile is an automated PBN / casino / disposable `.shop` spam blast rather than earned links.

- **Top spam anchor patterns:** PBN sales copy (*"High Quality Dofollow Backlinks DA 50 PA 40 Premium PBN Network Service… Buy Backlinks Online Cheap"*, 31 backlinks, plus a 26-backlink variant).
- **Verified spam domains documented in the teardown:**
  - `seocodeminty.site`
  - `seoninjalinkboost.site`
  - `seorankkeywordly.site`
  - Additional casino/poker doorway and disposable `.shop` domains recorded in the raw Treg export (`linking-domains-solvestack-ai_app.json`).

## Protected Allowlist — Do NOT Disavow

Keep these legitimate referrers out of any disavow upload:

- `rootcausecasebook.com` (companion publication cross-link)
- `kernelpanicpodcast.com` (legitimate external mention)

## Generating the Complete Disavow File

The raw DataForSEO JSON (`linking-domains-solvestack-ai_app.json`) is stored outside this repository. To produce the complete Google Search Console disavow file from that export while automatically protecting the allowlist:

```bash
node scripts/build-disavow.mjs \
  ~/workspace/goals/site-portfolio-seo-aeo-overhaul/hidden_files/seo-run/reverse-engineering-2026-12-04/solvestack/linking-domains-solvestack-ai_app.json \
  --out docs/seo/disavow-2026-12-04.txt
```

Review every `domain:` line in `docs/seo/disavow-2026-12-04.txt` before uploading in Google Search Console (**Disavow Links** tool for the `solvestack-ai.app` property). Keep the uploaded file in git as an audit trail.
