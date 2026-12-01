# Supabase Free plan limits

KyoNoKyoto runs on the Supabase **Free plan**. Plan all work to stay within these limits, with
headroom. The grace period was used up in 2026, so going over now blocks the whole project at once,
until the next billing cycle (the 30th of each month since the 2026-11-30 downgrade from Pro).

| Resource                              | Free limit                              | Scope       |
| ------------------------------------- | --------------------------------------- | ----------- |
| Database size                         | 500 MB                                  | per project |
| File storage                          | 1 GB                                    | per org     |
| Max upload size                       | 50 MB                                   | per file    |
| Egress (uncached: API, database)      | 5 GB / month                            | per org     |
| Cached egress (Storage files via CDN) | 5 GB / month                            | per org     |
| Monthly active users                  | 50,000                                  | per org     |
| Edge Function invocations             | 500,000 / month                         | per org     |
| Realtime                              | 2M messages, 200 concurrent connections | per org     |
| Storage image transformations         | not available                           |             |
| Log ingestion                         | 1 GB / month                            | per org     |

Source: [supabase.com/pricing](https://supabase.com/pricing), checked 2026-11-08.
Usage: [dashboard](https://supabase.com/dashboard/org/hfntokzgkcidqjjifrzk/usage) (organization level,
not in the project sidebar).

Baseline, cycle 2026-10-30 to 2026-11-29 after card images moved off the bucket: egress about
20-60 MB/day (~1.2 GB/month), cached egress under 50 MB/day, database 132 MB, storage about 300 MB.
No automatic backups on Free.

## Before changing anything that touches Supabase

- Estimate the monthly egress, storage and database growth of the change, and keep the total
  well under the limits.
- Every Netlify Image CDN fetch of a Supabase-hosted file counts as cached egress, and so does
  every cache miss, format variant and warm request.
