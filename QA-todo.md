# Source QA Todo

Update this file whenever source JSON changes or test crawls run.

## Operations

2026-12-22 Osaka `takeo-exhibitions`: www.takeo.co.jp/exhibition/ now 301-redirects to takeopaper.com/finder/exhibition/, which every Osaka crawl since Dec 16 blocked as outside `allowed_domains`. Moved start URLs (JA `takeopaper.com/finder/exhibition/`, EN `takeopaper.com/en/finder/exhibition/`), added `takeopaper.com` to `allowed_domains` and Netlify `remote_images`, set detail pattern `/finder/exhibition/`, added selectors `description: .exhibition-txt` and `images: .exhibition-img img` (generic picked the search icon and boilerplate og description). Checked with `selectors:inspect --from=live` only: 13 detail URLs found, 3 sampled, 0 invalid fields, real key visuals. Takes effect at next scheduled Osaka crawl after reaching main. Stays beta.

- Needs check: EN listing shows Japanese text and links to JA detail pages, so both locales crawl the same Japanese pages. Listing mixes non-Osaka shows (Tokyo MIHONCHO, Sendai, Nagoya, Kanazawa paper show); needs a venue filter or skip pattern after first crawl. `&times;` left undecoded in one description in the inspect output; confirm on saved record.

2026-12-21 temple venue names: EN pages show temple and shrine names from `data/temple-venue-names.json` (hand-written, since machine translation gets temple readings wrong). Added Sanjusangen-do and 13 more (65 names). The crawler (`apps/crawler/src/temple-sources.mjs`) now logs `[temple-sources] … no English name for venue "…"` for any venue missing from the file; check crawl logs for these.

- Needs check: English readings for 10 temples still missing from the file (readings unsure): 信行寺, 善福寺, 大頂寺, 宝林寺, 宝蔵寺, 正法寺, 法常寺, 浄国寺, 神蔵寺, 護聖寺. Confirm each reading on the temple's own site or signage, then add it as "X-ji Temple".
- Verify the 13 added on 2026-12-21: To-ji, Chion-in, Iwashimizu Hachimangu Shrine, Shoren-in, Shinnyo-do, Koun-ji, Reizei Family Residence, Omotesenke Kitayama Kaikan, Shokado Garden and Art Museum, Kameyama Castle Ruins, Rinsho-in, Kyusho-in, Zenporitsu-ji.

2026-11-10 venue Instagram handles: Added `"instagram"` to 130 of 182 sources in `data/sources/*-sources.json`, found by `scripts/find-instagram-handles.mjs` (scans each venue's homepage and first start URL for instagram.com links; run from the repo root on the Mac, report in `data/instagram-handles-report.json`). Used as `@handle` in Instagram post captions. Picked by hand where the site linked several accounts: art-collaboration-kyoto, gallery-yamahon, sibasi, wa-gallery-osaka, pola-museum-annex, koki-arts, hkdi-gallery, hong-kong-arts-centre.

- Verify: `scai-piramide` and `scai-park` share @scaithebathhouse; `taka-ishii-gallery` and `taka-ishii-gallery-tokyo` share @takaishiigallery. Global brand accounts: `david-zwirner` @davidzwirner, `white-cube-hong-kong` @whitecube, `karimoku-commons-kyoto` @karimoku_official, `parco-hall-shinsaibashi` @parco_art. `oi-art-space` got @apohere.hk.
- Left empty, needs a pick: `kyoto-art-month` (site only shows @lightseeing_kyoto_south), `leica-gallery-kyoto` (only global @leica_camera), `gallery-unfold` (@chuang_ho, @uchihsiao: artists), `what-museum` (@what_terrada?).
- No handle found (48; JS-heavy sites, blocked scans or no link on the scanned page). Fill by hand or search other pages:
  - Kyoto: `museum-of-kyoto`, `hosomi-museum`, `ko-gei-kyoto`, `curation-fair-kyoto`, `koen-kyoto`, `chushin-bijutsu`, `dnp-foundation-for-cultural-promotion-gallery-ddd`, `hakusasonso`, `artro`, `kankakari`, `miho-museum`, `art-gallery-kitano`, `galerie16`, `issey-miyake-kyoto-kura`.
  - Osaka: `abeno-harukas-art-museum`, `yoshimi-arts`, `national-museum-of-art-osaka`, `nakanoshima-kosetsu-museum`, `hyogo-prefectural-museum-of-art`, `ichion-contemporary`, `itsuo-art-museum`, `osaka-geidai-whatsnew`, `issey-miyake-semba-creation-space`, `takeo-exhibitions`, `osaka-nihon-mingeikan`, `yoshiaki-inoue-gallery`.
  - Tokyo: `atelier-muji-ginza`, `ginza-graphic-gallery`, `mori-art-museum`, `national-museum-of-modern-art-tokyo`, `tokyo-metropolitan-art-museum`, `setagaya-art-museum`, `perrotin-tokyo`, `nanzuka`, `kenji-taki-gallery`, `taro-nasu-gallery`, `issey-miyake-ginza-cube`, `issey-miyake-shinjuku-shikaku`, `curation-fair-tokyo`, `18-murata`, `4649`, `kayokoyuki`, `parcel-tokyo`.
  - Hong Kong: `m-plus`, `asia-society-hong-kong`, `asia-art-archive`, `gagosian-hong-kong`, `villepin`.

2026-11-10 venue page intros: Added `data/venue-descriptions.json` with EN/JA intros (HK EN only) for all 182 venues that get a venue page (Kyoto 59, Osaka 32, Tokyo 56, Hong Kong 35). About two thirds are based on the venue's own homepage, the rest on source config only (site blocked or empty). `test/venue-descriptions.test.mjs` fails if a venue page has no intro, so every new venue source needs one.

- Needs rewrite: ~15 intros end on a similar filler line ("Exhibitions change regularly…"); vary or drop it.
- Thin (no address found): `nanzuka`, `maho-kubota-gallery`, `lurf-museum`, `ota-fine-arts`, `wa-gallery-osaka`. Add `address_text` to the source and expand the intro.
- JA length: some JA intros (60–80 characters) are shorter than their EN counterpart; bring to parity.
- Verify facts not from the venue's own site: MOT in Kiba; Oi! in the former Royal Hong Kong Yacht Club building.
- Venue names and categories still show in English on JA pages where sources have no `names.ja`.

2026-11-09 ACK Art Fair galleries: Added 20 beta gallery sources from the ACK 2026 exhibitor list (already-present galleries skipped). Osaka `yoshiaki-inoue-gallery`; Kyoto `mori-yu-gallery`, `shibunkaku`; Tokyo `18-murata`, `4649`, `anomaly-tokyo`, `con-tokyo`, `hagiwara-projects`, `kayokoyuki`, `koki-arts`, `kotaro-nukaga`, `misako-and-rosen`, `mizuma-art-gallery`, `parcel-tokyo`, `sho-plus-1`, `shugoarts`, `taka-ishii-gallery-tokyo`, `takuro-someya-contemporary-art`, `tokyo-gallery-btap`, `tomio-koyama-gallery`. Added 17 new image hosts to Netlify `remote_images`. Kyoto `taka-ishii-gallery` JA listing moved to `/jp/exhibitions/kyoto-yada-cho/` (old URL redirected to EN home), detail patterns now `/jp/archives/` and `/en/archives/`; its extractor now parses JA `会期` and EN same-month ranges. Validated with `selectors:inspect --from=live` only (fetch, no Supabase writes); sources sync and crawl at the next scheduled timer run after they reach main (no manual crawls). All stay beta pending first crawl and QA.

- Needs tuning: `parcel-tokyo` dates fail on every page (`2026 11.04 Wed 2026 12.12 Sat.`), needs source-specific extractor. `shibunkaku` end date equals start (no separator between dates) and listing mixes Ginza shows/fairs (venue only in detail `<h2>`: 思文閣 vs 思文閣銀座). `shugoarts` full archive only; date selector dropped, end dates unreliable, JA start-only. `4649` listing mixes fair/off-site pages, many without image/description.
- Looks close: `anomaly-tokyo` description sometimes picks the hours paragraph; `sho-plus-1` weak titles and stray CSS in descriptions; `tomio-koyama-gallery` title is artist name only, Kyobashi/Tennoz shows share listing; `tokyo-gallery-btap` includes Beijing (BTAP) shows; `kotaro-nukaga` Roppongi shows use Tennoz address; `hagiwara-projects` Wix, only current show found; `misako-and-rosen` current show had no image yet.
- Verify coordinates: `kotaro-nukaga` hand-set (Terrada II); `yoshiaki-inoue-gallery`, `mori-yu-gallery`, `con-tokyo`, `koki-arts` neighbourhood-approximate.
- Skipped: KANEGAE (information list stopped 2025-04, no current exhibition listing); Satoko Oe Contemporary (listing shows exhibitions inline, no detail links; retry with `crawl_hints.listing_is_detail`); Mitochu Koeki (Wix list mostly art-fair entries, no usable structure).

2026-11-05 date-label QA: Sōken-in's November 4–5 closure made its split schedule upcoming; mapper displayed raw Japanese date/closure/hour notes instead of a localized label. Card now formats active/next verified period (`6 – 20 Nov 2026` on November 5), including EN/JA regression checks and Google calendar closure exclusion. Open-ended behavior retained. 86 web tests, formatting and production build pass. Display-only fix; no source changes, recrawl or database write. All temple sources remain beta. EN/JA preview dates verified; calendar exclusion verified in regression tests. Preview: https://deploy-preview-64--kyonokyoto.netlify.app/kyoto/en/.

2026-11-05 coverage improvement: User authorized improved skipped-event coverage and recrawls, with all four sources kept beta. Fixed Tourism's mixed venue/address `場所` field and malformed JSON-LD descriptions; explicit published closure dates now split schedule segments. Added lazy official venue-directory enrichment: city categories 7/8/11/14, then bounded Prefecture keyword lookup for unique exact venue names/published aliases. Each detail must reconfirm venue; no fuzzy, parent-temple or nearby-place matches. Verified addresses/photos retain evidence URLs in private source facts; raw pages remain crawl evidence. Kobunka can use verified venue photos for openings. Tourism now uses static HTML because fixtures/live pages contain required facts; known missing facts no longer trigger browser startup. Live read-only probes recovered valid addresses/photos for 上賀茂神社, 浦嶋神社, 松尾寺 and Tourism 大将軍八神社, with no warnings. 316 crawler JavaScript tests, six Python tests, 84 web tests and production build pass; All four reruns completed with review-only partial success, zero fatal errors and zero archives. Saved records: Kobunka 0→11, Tourism 2→44, Prefecture 1→4, Shunju 4→4 (7→63 total); 17 past records stay hidden, leaving 46 current/upcoming cards versus 7 before. Tourism missing-location skips fell 71→33; Kobunka still skips 21 missing-media/unresolved matches, Tourism 20 unverifiable dates and 4 missing images, Prefecture 76 unverifiable dates, Shunju one title and one date. Four review pairs remain separate, including day/night programmes; no uncertain merge. [Run IDs and detailed QA](docs/temples-gardens.md#coverage-rerun-2026-11-05). [Latest QA preview](https://deploy-preview-63--kyonokyoto.netlify.app/kyoto/en/). No source promotion.

2026-11-05 rollout: User authorized live migration, four-source sync, targeted crawls and deployment while keeping all sources beta. Applied only `20261105104744_temple_event_sources` to project `xbnmaaeqzmgsvjmovtrr`; unrelated pending media-bucket migration excluded. Verified new provenance tables/RPCs and synced exactly four sources with `beta: true`. Security advisors report only informational RLS-with-no-policy findings for intentional private crawler tables. Deploy previews opt into beta visibility at build time; production cannot enable beta through the QA flag. Preview beta cards verified at https://deploy-preview-62--kyonokyoto.netlify.app/kyoto/en/; public route excludes collection and new beta IDs. Live media check found Shunju's nested `/sL7hryut/wp-content/uploads/` path missing from CDN allowlist; added exact optional prefix and verified CDN 200. Tourism event photos return CDN 403 but publisher 200; exact HTTPS publisher event-image path now uses direct delivery across cards/share/landing, with focused regression coverage. All four targeted crawls completed: Kobunka 0/32 saved, Shunju 4/6, Tourism 2/101, Prefecture 1/80. Seven saved events have valid dates, actual venue/address and complete EN/JA; three have publisher map coordinates. All runs are review-only partial successes, with zero fatal errors, zero archives and no pending duplicate pairs. See [live crawl details](docs/temples-gardens.md#first-live-beta-crawl-2026-11-05) for run IDs, skip reasons and QA targets. Keep all four beta; no content promotion authorized. Production/VPS deployment follows passing checks.

2026-11-05: Added beta Temples & Gardens collection and four aggregator sources (`kyoto-kobunka`, `kyoto-shunju`, `kyoto-tourism-openings`, `kyoto-prefecture-openings`). User approved implementation and these four sources; all four must remain beta pending content/map/calendar/media QA and explicit promotion. Event locations and categories are extracted per event; no publisher coordinates or temple source objects required. Strong cross-source identities share canonical event/provenance, uncertain venue/season matches remain separate with a private duplicate-review queue. Complete scans deactivate only publisher evidence; missing listings never archive canonical aggregator events. Migration must precede source sync/deployment. Public-page fixture checks only; no production crawl or database changes.

- Needs tuning: Kobunka fixture has 32 openings but no per-entry photos or postal addresses, so all fail required event gate pending verified enrichment. Prefecture sampled opening lacks explicit year/photo; year is accepted only from its own detail/title or matching listing card, never runtime guess. Restricted weekday/holiday opening rules stay in review when exact dates cannot be established. Short-hour exceptions remain verbatim in date text and calendar entries stay all-day.
- Looks close: Kyoto Shunju sample extracts temple address, split periods, closure dates and photos. Kyoto Tourism sample extracts actual venue/address, dates, map coordinates and photos. Relevant listing-card filters reduce broad Prefecture fixture from 24 to 5 candidates and Tourism fixture from 20 to 7. Pagination follows observed links with bounded limits and incomplete-discovery protection. Tourism previously returned intermittent 403; renderer reliability requires targeted beta crawl.
- QA: inspect `node scripts/temples-qa.mjs` pending duplicate candidates after migration/crawls. Current samples describe extraction fixtures, not full-source completeness. Verify Kyoto Prefecture scope, two publishers/one card, separate day/night programmes, excluded dates, venue map positions, EN/JA, minimum image dimensions, and absence of beta rows/filter from production view.
- Local verification: 305 crawler JavaScript tests, 6 crawler Python tests, 82 web tests, production build, source validation and formatting pass. Isolated PostgreSQL tests pass under service-role permissions: merge/provenance, trusted-source priority, stable IDs, editorial status, private-table permissions, rollback, source disappearance and revision-guarded atomic translation publication. Static sources disable renderer retries for known missing facts; all four measure image dimensions. No remote migration, sync, deploy or production crawl performed.

2026-10-24: Promoted Osaka i GALLERY OSAKA, ICHION CONTEMPORARY, ARTCOURT Gallery, and Osaka Nihon Mingeikan by setting `beta: false` after explicit approval; hitoto was already public. Image hosts (official domains plus `static.wixstatic.com` and `images.microcms-assets.io`) are already in the Netlify `remote_images` allowlist. Mingeikan still crawls from the homepage with a broad `/` page pattern, so watch for news/event leaks.

2026-10-24: Promoted KO+GEI and ARTS&SCIENCE Kyoto by setting `beta: false` after explicit approval. Image hosts `kogeigene.com`, `www.kogeigene.com`, and `arts-science.com` are already in the Netlify `remote_images` allowlist.

2026-10-01: Pinned Kyoto Art Month to its single official `ogp.jpg`. Removed Kyoto Modern Architecture Festival's generic OGP cover, leaving four programme photos. Crawler and both frontends now treat configured source/festival media as authoritative, so stale persisted images cannot leak into cards or festival detail pages. Needs targeted crawls to persist both media changes and visual approval after deploy.

2026-10-01: Promoted Art Rhizome and KYOTO EXPERIMENT by setting `beta: false` after explicit approval. Removed Kyoto/Kyōto/京都 from all seven festival source display names while preserving official edition titles, slugs, and external URLs.

2026-10-01: Promoted CURATION⇄FAIR Kyoto, Kyoto Modern Architecture Festival, and Art Collaboration Kyoto by setting `beta: false` after explicit approval. Added deterministic official media for Art Rhizome KYOTO (one cover plus three editorial images) and KYOTO EXPERIMENT (one cover plus four programme images); frontend config fallback makes existing image-less parent rows render media before database backfill. Needs visual approval after deploy and targeted crawls to persist media.

2026-10-01: Removed Kyoto Art Month from beta by explicit approval. Added deterministic official media for Kyoto Modern Architecture Festival, KO+GEI Kyoto, Art Collaboration Kyoto, and CURATION⇄FAIR Kyoto; both frontends now use configured festival media when existing parent rows have no persisted images, while crawler will persist same media on next targeted run. Festival cards now append ` — FESTIVAL` after date in both frontends. Needs visual approval after deploy and targeted crawl to backfill database media.

2026-10-01: Kyoto's seven 2026 festival sources now persist one festival-edition row each instead of programme child rows. Crawler chooses one cover from configured hero image/official-page `og:image`, then up to four distinct listing thumbnails in DOM order; shared image validation filters unsafe, undersized, duplicate, SVG, mixed-content, unresolved-template, and site-chrome candidates. Empty image extraction omits media columns so PostgREST merge preserves prior valid media. Successful edition-only crawls archive stale published child rows by changing status to `archived`; no records are deleted. Live read-only media audit tuned Art Rhizome, Kyoto Modern Architecture Festival, and KO+GEI selectors after detecting Kyoto City chrome, a wrong document-relative base, theme-media rejection, an unresolved template URL, and a missing cover. Final candidate counts: Art Rhizome 4, KYOTO EXPERIMENT 5, Kyōto YouMe Triennale 5, Kyoto Modern Architecture Festival 5, KO+GEI 1, Art Collaboration Kyoto 4, CURATION⇄FAIR 1. CURATION⇄FAIR's static exhibitor page exposes no programme thumbnails. All crawler and frontend tests/builds pass. Keep all seven beta pending targeted production crawls, final image review, and approval.

2026-10-01: Kyoto Modern Architecture Festival tuning restricts programme ingestion to cards labeled `ガイドツアー` (Guide Tour) or `特別イベント` (Special Event), excludes passport openings/benefits/collaboration items, parses cards inline from static HTML, and raises the bounded inline-programme capacity to 200 so requested categories are not truncated at 50. Live read-only extraction audit found 120 Guide Tours and 11 Special Events (131 total), with no missing titles/dates or duplicate source URLs; dates span August 5-November 8. Needs targeted production crawl, stale-row archival verification, visual approval, and beta promotion before public release.

2026-10-01: Kyōto YouMe Triennale tuning adds eight dated YouMe Journey workshops from the official Journey page, uses booking URLs to resolve the page's inconsistent Water/Wagashi date as October 14, removes duplicate responsive exhibition entries and non-event section headings, and drops visible “Festival-wide dates” labels from both frontends. Needs targeted production crawl, row-count/content audit, visual approval, and beta promotion before public release.

2026-10-01: Festival programme cleanup reached production after the deploy SSH endpoint was corrected from stale `54.238.166.26` to `35.73.200.86` and live host fingerprints replaced the stale `VPS_KNOWN_HOSTS` secret. The v2 deployment waited about 46 minutes behind the scheduled VPS crawl lock, then targeted crawls returned `source_ok` for KO+GEI (2 saved), CURATION⇄FAIR (2), Art Collaboration Kyoto (28), Kyōto YouMe Triennale (14), KYOTO EXPERIMENT (41), and Art Rhizome (14), with no new archives in that pass. Kyoto Modern Architecture Festival failed before extraction when Crawl4AI timed out after 75 seconds and its static fallback fetch also failed. Final database audit: published rows are 2 KO+GEI, 2 CURATION⇄FAIR, 28 ACK, 14 YouMe, 41 KEX, 14 Art Rhizome, and 51 KMAF; 15 stale KEX `404 Page Not Found` rows and one stale generic KMAF `イベント詳細` programme are archived and recoverable; no published oversized Art Rhizome title remains. Keep all seven beta. Needs tuning: KEX programme dates still collapse to one `2026-10-25` start date; KMAF remains capped at 50 details and its renderer/fallback reliability needs repair. Visual review and explicit approval remain pending.

2026-10-01: Production festival rollout synced all 56 Kyoto sources without pruning. Targeted crawls saved 2 KO+GEI rows (parent + one programme), 2 CURATION⇄FAIR rows (parent + one programme), and 28 Art Collaboration Kyoto rows (parent + 27 programmes), all with `source_ok`; no rows archived. Kyōto YouMe Triennale stopped at inline programme index 9 because refetched/rendered HTML differed from the listing snapshot. Fix prepared to reuse the discovery snapshot. KYOTO EXPERIMENT, Art Rhizome, and Kyoto Modern Architecture Festival were not reached. Keep all seven beta pending rerun, content review, festival-page inspection, and explicit approval.

2026-09-30: Added beta festival-edition and programme-event support plus seven Kyoto 2026 QA sources. Production database migration `20260930022443_festival_program_events.sql` applied; no live crawl, database programme write, deploy, or visual approval performed yet. Looks close from official programme structure and fixtures: KYOTO EXPERIMENT, Kyōto YouMe Triennale, and Art Collaboration Kyoto. Needs targeted crawl/JSON tuning: Art Rhizome artist/venue splitting; Kyoto Modern Architecture Festival rendered programme discovery; CURATION⇄FAIR venue-group splitting; KO+GEI programme granularity. Keep all seven beta until targeted crawls, fallback/feed inspection, festival-page inspection, and explicit approval.

2026-08-19: Approved production containment archived 17 exact false-positive events without deleting rows: 3 SAMAC listing/permanent rows, 2 NMOA source-name rows, 1 hitoto placeholder, 5 MOT template-title rows, 4 Whitestone listing/news rows, and 2 HKAC programme-index rows. All 17 statuses re-queried as `archived`. Cache-bypassed Astro runtime checks for Kyoto, Osaka, Tokyo, and Hong Kong returned none of the contained titles. Rows remain recoverable; source tuning and render-contract work are still pending.

2026-08-19: Authorized targeted production recrawls after deploy `da71bc9`. Clean: NAKKA `d6f7b5ba-43f1-4968-97f1-dcbb54efdb4e` saved 1; White Cube `21a85e99-89c1-49fb-b702-ad8f5ed14165` saved 3; SAMAC `a468f4c7-3b07-43dd-a045-b8b5e81b01ea` saved 5 but exposed listing/permanent pages as plausible events; NMOA `609e33db-09ca-4f67-8d77-8944710a0c18` saved 2 but its broad `h1` selector still chose the site heading. Review-only: hitoto `4a6df52b-8aa1-4efb-b3e9-24ec5f535684` saved 1 and skipped 3 missing-image rows; Whitestone `faeaca24-cebb-4ec2-8316-ffaa470a1ba1` found no current detail; MOT `2f13507d-9fe0-4eb5-a9f8-3d21da552914` and HKAC `62623909-b1ce-4869-b143-0c5418139d54` could not render locally because configured Python 3.9 is below Crawl4AI's Python 3.10 minimum. Live Astro still showed plausible-but-wrong SAMAC, NMOA, Whitestone, and HKAC cards. Further source tuning and a production render-contract/quarantine plan are required.

2026-08-19: Local health repair only; no crawl, database write, deploy, or source approval. Astro restored as Netlify production target. Date preflight now rejects impossible canonical schedules, crawl metrics separate created rows from updates/archives, and focused source config prevents known title/listing leaks for MOT, NAKKA, NMOA, hitoto, SAMAC, White Cube, Whitestone, and HKAC. Targeted production recrawls remain required before card approval; existing malformed rows remain unchanged until those crawls run.

2026-07-23: Verified autonomous VPS crawl after deploy: scheduled Kyoto cycle covered all 51 sources, finished with 23 success, 28 review-only partial success, and 0 failures; every run recorded `trigger_type: scheduled`. Economical landing backfill skipped 10 sources whose published images already had dimensions, then retried only 7 incomplete sources through static HTML (`CRAWL4AI_RENDER_MODE=never`), using no renderer or LLM extraction. Final landing payload QA contains all 5 requested Kyoto, 8 Tokyo, and 4 Osaka sources. Taka Ishii run `29515808-a1af-4677-9805-b9faf35ed783` cleanly reported no current events after skipping 12 past Kyoto exhibitions. Sokyo run `793d3792-f9cb-4149-8f4c-ff0d59175c95` saved its current bilingual event with measured media; one retry-created duplicate was archived and remains recoverable. Hyogo run `f1efd20f-0945-4039-a0b7-20dfbcef4c37` saved 6 Kobe events with measured media and skipped 3 missing-image events. Translation audit passes for all 434 published events.

2026-07-23: Restored the VPS deploy gate by fixing the Netlify locals type declaration, source formatting, and stale Hong Kong visibility expectations. Scheduled services and fallback cron now record `trigger_type: scheduled`; manual commands remain `manual`. Review-only partial source outcomes stay degraded and alert without failing systemd, while actual `source_failed` outcomes remain non-zero. Deploy script now includes full SHA and timer-state output. Formatting, 190 crawler JavaScript tests, 3 crawler Python tests, 98 web tests, all source configs, source-sync safety, shell syntax, and the Astro production build pass.

2026-07-23: GitHub deploy runs `29978018212` and `29978077033` both passed on `df8e148`; second run confirmed an up-to-date VPS checkout. Forced SSH deploy output still showed only the short SHA, so remote full-SHA and timer-table observability remains unverified. Targeted production retries used the static crawler path without a renderer. Kyoto Art Center run `04f8a8f2-4db4-4c65-b303-ddb2b62735eb` completed `source_no_current_events` and archived 3 stale rows. Taka Ishii Gallery run `a8a00274-cbe3-4e10-9fa3-c7cb03e8b258` completed review-only `partial_success`: 12 Kyoto details found, 9 old events skipped, 3 missing-image events skipped, 0 events archived, and no hard source failure.

## Hong Kong Sources

2026-07-23: Aligned the public-source contract with commit `7ba1f6b`: `hong-kong-art-school-gallery` remains beta and `whitestone-gallery-hong-kong` remains public. Removed one whitespace-only formatting defect in the Hong Kong source JSON. Full repository validation passes; no crawl or database write.

2026-07-20: Landing eligibility moved from a duplicated web city allowlist into source-owned `landing_slider: true` flags for the existing Kyoto, Osaka, Tokyo, and Hong Kong selections. Landing candidates are now viewport-filtered before the one-per-source six-slide cap; source eligibility stops growing at 1920×1080 and image transforms stop at 2560×1440 so 4K/5K monitors retain the slider. Local Tokyo SSR includes WHAT Museum and MOMAT candidates that the former pre-viewport cap missed. All 98 web tests, 3 crawler Python tests, focused landing crawler coverage, and the production build pass. Full crawler JavaScript run passes 181/182; unrelated existing `hong-kong-art-school-gallery` beta/test drift remains. Tokyo's eight selected sources still need targeted production recrawls to backfill deterministic image dimensions; no crawl, deploy, or database write performed yet.

2026-07-17: Explicit approval promoted `m-plus` to public. Discovery now keeps only official On Now and Upcoming cards, excluding Online and Past; detail extraction uses the English title and authoritative M+ date block, including open-ended `Ongoing` exhibitions. Live static listing/detail probes and focused crawler coverage pass; production sync/recrawl remains pending.

2026-07-17: Hong Kong ready for renewed QA after deploy `82cb959`. Full 36-source VPS cycle completed with 0 failed sources and a 397/397 translation audit; five sources remain review-level (`villepin`, `hanart-tz-gallery`, `galerie-du-monde`, `ora-ora`, and `grotto-fine-art`). Targeted Oi! crawl `597c3bc8-64e7-43aa-bf6c-1e2422f11458` saved 3 dated/open-ended programmes, skipped 3 undated permanent projects, stored exactly 1 image per published event, and finished with 400/400 translations. Production migration `20260717015643_allow_open_ended_event_schedules` aligned the event schedule constraint with shared code. Stale `Lightbox Prompt` and `Web Content Display` rows were archived explicitly because review-level crawls do not auto-archive. Final database audit: Hong Kong Palace Museum has 9 published events with 0 duplicate/OG/logo/Iogo/map media; David Zwirner has 2 with 0 duplicate/known black-divider media; Oi! has 3 with exactly 1 image each. Ready for renewed card/media QA.

2026-07-17: Hong Kong media QA tightened three sources. Hong Kong Palace Museum now skips the site-wide OG image while retaining existing `logo`/`Iogo` sponsor and map-thumbnail rejection. Oi! now starts from the current `/here_projects_and_programmes.html` listing and keeps only the first configured desktop image per event. Shared image finalization rejects David Zwirner's explicit `Black background, no image` separator media. Targeted production recrawls pending.

2026-07-17: Full 36-source Hong Kong VPS cycle on `0466c92` finished with 0 failed sources and a clean 397-event translation audit, but returned degraded because five sources remain review-level (`villepin`, `hanart-tz-gallery`, `galerie-du-monde`, `ora-ora`, and `grotto-fine-art`). Hong Kong Palace Museum saved 9 events with 0 OG/logo/map media; David Zwirner saved 2 events with 0 known black-divider media. Oi! discovered six official programme details but saved none because Crawl4AI omitted its banner heading and day-first dotted dates were unsupported. Follow-up uses the document title, parses `From D.M.YYYY`, `D.M.YYYY onward`, and dotted ranges, preserves open-ended schedules, and still stores only the first desktop image. Targeted Oi! VPS recrawl pending.

2026-07-16: Sin Sin Fine Art now maps each detail URL back to its poster on the already-fetched exhibitions listing and stores that poster as the event's only image. Current `FORM` poster is 1080x1350 and passes the 540px card-media minimum; source dimension measurement is enabled for future posters. Live-HTML replay returned that single poster; 175 JavaScript crawler tests, 3 Python crawler tests, and 92 web tests pass. Targeted production recrawl required.

2026-07-16: Event-card media now requires 540px measured source height, matching the 20rem desktop active row at the app's 18px maximum root size and LandingSlider's 1.5x minimum density. Existing 100px page-dimension and logo/icon URL rules remain because they reject different failure modes; unknown image dimensions remain visible until source measurement is enabled or backfilled. Crawler tests passed 174 JavaScript and 3 Python checks; web tests passed 92 checks and the production build completed. Source dimension backfills remain pending.

2026-07-16: Galerie du Monde now always removes the first extracted image. The previous alternate-only guard retained an unusable poster when it was the event's sole image; focused coverage now checks both multi-image and poster-only pages. Targeted production recrawl pending.

2026-07-16: Hong Kong Palace Museum extraction now drops the publisher's `HKJC_YOTH_Iogo-*` sponsor image; its filename misspells `logo` with a capital `I`, bypassing the shared logo filter. Focused coverage includes both `logo` and `Iogo` sponsor filenames plus the existing map-thumbnail exclusion. Targeted production recrawl pending.

2026-07-16: Hong Kong Palace Museum title extraction now removes the source's fixed `Hong Kong Palace Museum | ` heading prefix before persistence, leaving the exhibition title unchanged otherwise. Deploy `0692a97` passed all checks; a durable targeted VPS recrawl waited behind the scheduled Kyoto cycle, then returned cleanly and saved all 9 events. Database verification found 0 prefixed canonical titles and 0 prefixed EN/JA translations; local Hong Kong HTML also contains 0 prefixed event titles. Post-crawl translation audit passed 396 published events with 0 missing EN/JA translations. Ready for renewed title QA.

2026-07-16: White Cube Hong Kong now starts from the official city-scoped exhibitions page and follows only `/gallery-exhibitions/` detail links. This prevents London, New York, Paris, Offsite, and the Hong Kong listing page from becoming false event rows. Deploy `2fbb767` passed all checks; targeted VPS sync/recrawl returned `source_ok`, saved the single Shigeo Otake detail, and archived all 5 leaked listing/city rows. Database verification found exactly 1 published event with 5 decoded image URLs; all returned JPEG `200`/`206`, and local Hong Kong HTML contains no leaked city titles or encoded White Cube image query strings. Post-crawl translation audit passed 396 published events with 0 missing EN/JA translations. Ready for renewed card/media QA.

2026-07-16: Post-QA VPS recrawl of `hong-kong-palace-museum` on `eac63bb` returned `source_ok` and saved all 9 published events. Database verification found 9 events with images and 0 remaining `HKPM-MapThumbnail` URLs; the existing source-scoped extractor rule is sufficient, so no global `map` filename filter was added. Post-crawl translation audit passed 401 published events with 0 missing EN/JA translations. Ready for renewed card/media QA.

2026-07-16: Landing slider hardening now measures every configured landing-source image during crawls and persists dimensions for viewport-specific quality gating. Fullscreen slides require at least 1.5 source pixels per rendered CSS pixel, target up to 2x density, and use exact-size Netlify Image CDN cover transforms. Images can qualify on mobile while being rejected on desktop; undersized/unknown candidates fall back to the solid landing. Production migration `20260716074226_add_event_image_metadata` applied and public queries verified. Targeted VPS backfill completed for all nine landing sources: KCUA 1 event/3 probes (`source_ok`), Artro 0/0 (`source_empty`), NMAO 2/10 (`source_ok`), Abeno Harukas 4/8 (`source_needs_review`), Mori 6/12 (`source_ok`), Tokyo Photographic Art Museum 4/16 (`source_needs_review`), David Zwirner 2/7 (`source_ok`), Kiang Malingue 1/5 (`source_ok`), and Gallery EXIT 1/5 (`source_ok`); every probe succeeded. Stored-dimension audit found desktop-eligible images at KCUA (1), TOP Museum (3), David Zwirner (7), and Kiang Malingue (5); NMAO adds 2 mobile-only images. Artro has no current event, while current Abeno, Mori, and Gallery EXIT images are correctly rejected as undersized. TOP Museum still discovers news rows and needs source cleanup; final visual landing QA remains pending. Post-backfill translation audit passed 401 published events with 0 missing EN/JA translations.

2026-07-16: Targeted media tuning for six Hong Kong sources. White Cube now decodes HTML-escaped signed image query strings before persistence; Palace Museum removes its shared map thumbnail regardless of image order; David Zwirner skips duplicate OG media; Asia Society rejects the `/exhibitions/upcoming` pseudo-event (`Plan Your Visit`); Whitestone uses HTTPS hero/artwork media instead of its HTTP OG image; Galerie du Monde drops its first poster when alternate media exists. Focused tests added and read-only replay checks run; clean recrawls and card/media QA pending.

2026-07-16: Added beta `kiang-malingue-hong-kong` from the official present/future exhibition listings. Discovery keeps only cards whose venue is `10 Sik On Street, Wanchai, Hong Kong`, excluding New York rows; detail extraction handles the publisher's two-digit dotted date ranges. VPS deploy `4f6598d` synced all 36 Hong Kong rows without pruning. Targeted crawl `ae24bb71-64a5-4efc-8567-38bb9031a66d` returned `source_ok`: one Hong Kong detail found, `Dwelling in Mirrors` saved for 2026-06-26 through 2026-08-22, zero skips/errors, and complete English/Japanese translations. Post-crawl global audit passed 401 events with 0 missing translations. Card/media QA remains pending. `tai-kwun` remains excluded because its current `robots.txt` declares `User-agent: *` and `Disallow: /`, including `/en/programme`.

2026-07-16: Full 35-source Hong Kong VPS cycle completed on `346b672`: 9 sources succeeded, 26 degraded/review/blocked, 0 failed, followed by a clean translation audit of 399 events with 0 missing translations. Exit 2 reflected degraded source outcomes, not a cycle crash. Use individual crawl notes below for remaining beta-source QA and tuning.

2026-07-16: First targeted VPS pass began after deploy `c37ee0f`. Source sync upserted all 35 rows without pruning. `hong-kong-palace-museum` followed 14 navigation pages and saved 0; `oi-art-space` followed broad site links and saved invalid `Web Content Display` / `Lightbox Prompt` rows; `para-site` found real exhibition pages but hit its detail cap and included ended shows. Tuned Palace Museum discovery to its official inline `eventData` current/upcoming records, scoped Oi! to programme cards with exact title/date/copy/media selectors, and scoped Para Site to exhibition cards with ended-show rejection. Targeted recrawls pending. Manual VPS loop stopped when scheduled Kyoto cycle acquired shared production lock.

2026-07-16: Static individual probes covered the remaining 16 new sources while the VPS lock was occupied. Added narrow, site-backed discovery for Videotage, 1a space, PMQ, Gallery EXIT, Sin Sin, 13A, JPS Hong Kong, Villepin, Grotto, and Kwai Fung Hin; forced rendered capture for HKAC and PMQ; rejected Galerie du Monde Taipei rows. `10-chancery-lane-gallery`, `hanart-tz-gallery`, `ora-ora`, and `soluna-fine-art` already returned plausible or old-only rows and remain unchanged. All 19 stay beta. Targeted VPS reruns and final card/media QA still required; 1a space may need a dedicated multi-event year-page extractor after rendered verification.

2026-07-16: First tuned individual VPS loop attempted all 19 sources on deploy `752f41e`. Clean: Gallery EXIT saved 1 real current show and archived 9 numeric-title rows; Kwai Fung Hin saved 3 Hong Kong shows and skipped 1 old; Soluna had no current event. Plausible but partial: PMQ saved 1, Videotage 1, Hong Kong Palace Museum 1, Sin Sin 7, Hanart 4, Galerie du Monde 3, Ora-Ora 3, and Villepin 3. Still tuning-needed: Para Site and JPS returned no details; Oi!, 1a space, HKAC, and 13A saved none; 10 Chancery followed old archive rows; Grotto selected section headings as titles. Follow-up narrows Palace dates, Para cards, Villepin current section, 10 Chancery current grid, Grotto headings, and ended Sin Sin rows. All remain beta pending card/media QA.

2026-07-16: Repair reruns on `60dcb92`: 10 Chancery saved its one current show cleanly and archived one stale row; Sin Sin kept only current `FORM` and rejected seven ended shows; Para Site found 12 real exhibition details and rejected all as past; Grotto now uses exhibition heading/date text but still needs title cleanup and current-only filtering. JPS remained fetch-blocked. Villepin reached only its current detail but needed its date paragraph. Palace Museum found nine official details but required `data-start`/`data-end` extraction instead of visible schedule labels. Final focused extractor/date patch added; full Hong Kong cycle pending.

2026-07-16: Synced all 35 configured Hong Kong sources after source-batch and date-parser commits reached `main`. Upserted 35 rows. Sync identified five obsolete prune candidates (`tai-kwun`, `de-sarthe-gallery`, `jockey-club-creative-arts-centre`, `perrotin-hong-kong`, and `pace-gallery-hong-kong`) but removed nothing because `--prune` was not requested. New 19-source crawl and card/media QA remain pending.

2026-07-16: Fixed shared English date parsing for same-month shorthand such as Hong Kong Art School's live `8 - 29 August 2026`; it now resolves to `2026-08-08` through `2026-08-29` instead of collapsing to one date. Focused regression added; database row still needs targeted recrawl.

2026-07-16: Added 19 beta Hong Kong sources from `docs/hong-kong-art-design.md`: Hong Kong Palace Museum, Para Site, Oi!, Videotage, 1a space, Hong Kong Arts Centre, PMQ, Gallery EXIT, Sin Sin Fine Art, 13A New Street Art Gallery, JPS Gallery, Villepin, 10 Chancery Lane Gallery, Hanart TZ Gallery, Galerie du Monde, Ora-Ora, Grotto Fine Art, Soluna Fine Art, and Kwai Fung Hin. Rows use official English programme pages, verified venue addresses/map coordinates, grouped taxonomy, and machine translation for Japanese. Robots policies allow configured public routes. Config validation, 164 crawler tests, 3 Python tests, and 87 web tests pass. No sync, live crawl, database write, or card/media approval yet.

- First-crawl risks: Wix/Squarespace rendering for `one-a-space`, `13a-new-street-art-gallery`, `villepin`, `grotto-fine-art`, and `soluna-fine-art`; mixed venue/city feeds for `jps-gallery-hong-kong`, `galerie-du-monde`, and `kwai-fung-hin`; broad programme types at `oi-art-space`, `videotage`, `hong-kong-arts-centre`, and `pmq`.
- Approval note: keep all 19 additions `beta: true` until targeted crawl and visual/card QA pass.

2026-07-14: Explicit approval promoted `hong-kong-art-school-gallery`, `david-zwirner-hong-kong`, and `white-cube-hong-kong` to public (`beta: false`) after their clean first live run. Focused config coverage locks this exact allowlist and keeps nearby Hong Kong rows beta. Production deploy passed. Targeted Art School crawl `e645a7f4-aa89-496a-b7a3-f40ab757d815` saved 2 events with 0 skips and complete English/Japanese translations; all three sources appeared in repeated live-route checks. Follow-up found its shorthand English date range was misparsed; shared parser fixed 2026-07-16, targeted recrawl pending.

2026-07-13: Added 21 beta Hong Kong sources from the Google My Maps purple art layer. All rows use official English exhibition/programme pages, grouped taxonomy, map coordinates, `Asia/Hong_Kong`, and machine translation for Japanese. Config validation, 164 crawler tests, 86 web tests, Python tests, formatting, and the Astro build pass. No Supabase sync or live crawl run yet; no source is approved for public display.

2026-07-13: First live Hong Kong cycle synced 21 sources and completed all attempts: 3 clean, 14 degraded/review, and 4 robots-blocked. Translation audit passed 326/326 events. Exit 2 correctly marked the cycle degraded while preserving successful rows. All sources remain beta.

- Removed from scheduled config: `tai-kwun` and `jockey-club-creative-arts-centre` explicitly disallow this crawler; `de-sarthe-gallery` has no reachable robots policy; `pace-gallery-hong-kong` ignores its Hong Kong filter and returned global shows; `perrotin-hong-kong` has no current Hong Kong programme. Re-add only with an official allowed city-scoped feed.
- Tuned after first crawl: `blue-lotus-gallery` skips Squarespace `format=ical` links; `hkdi-gallery` uses the canonical trailing-slash index and scoped exhibition cards; `whitestone-gallery-hong-kong` uses its official current Hong Kong feed and HK detail pattern.
- Needs extractor/config tuning: `gagosian-hong-kong` detail pages exposed related global exhibitions as primary titles/dates; `chat-the-mills`, `m-plus`, `asia-society-hong-kong`, `rossi-and-rossi`, `asia-art-archive`, and archive-only `contemporary-by-angela-li` need stored-result review. `blindspot-gallery` was blocked during fetch. Keep all beta.
- Clean first-run sources: `hong-kong-art-school-gallery`, `david-zwirner-hong-kong`, and `white-cube-hong-kong`; approved for public display on 2026-07-14.
- Marker decisions: obsolete `M+ Pavilion` became `m-plus`; closed `AfricArt Gallery Hong Kong` was omitted. H Queen's and Pedder Building are tenant containers. Graffiti Wall of Fame and ArtLane are places without recurring official event feeds. Curator Cafe, Blue Bottle, RealDeal, and Omotesando Koffee are not crawler sources.
- Approval note: keep remaining Hong Kong rows `beta: true` until targeted VPS crawls and card/media QA pass.

2026-07-12: Fixed shared identity collapse for inline exhibitions. `art-gallery-kitano`, `gallery-take-two`, `chushin-bijutsu`, and `hyogo-prefectural-museum-of-art` now persist their stable inline fragment as `external_id`, and URL identity keys include that explicit ID while still discarding arbitrary fragments. A data migration is prepared to preserve each existing legacy row under its current fragment before corrected crawls insert the other events. Focused and full crawler tests pass; no migration or database crawl run yet.

2026-07-12: Added structural description resolution. Extraction now ranks configured/source-specific copy, Crawl4AI cleaned/pruned body prose, raw-page prose, JSON-LD, then metadata; title/date/location/hours/caption/boilerplate candidates are rejected. Crawl QA records description provenance, recoveries, rejections, and misses. Read-only comparison against 24 suspect published rows recovered real Pola Museum prose and correctly removed multiple date/label-only descriptions. Added live-HTML description selectors for Yamatane Museum of Art, the National Museum of Modern Art Tokyo, and KOUICHI FINE ARTS. Crawl4AI pin updated to 0.8.9 and VPS deploy now syncs Python requirements. Focused tests added; no crawl run.

2026-07-12: Added structural title quality guardrails. Generic extraction now prefers configured selectors, JSON-LD Event names, and scoped headings before OG/document titles; generic labels, source-name titles, and date/location-only titles are skipped. Title provenance and render retries now appear in crawl QA. Tuned +Y Gallery, ARTCOURT Gallery, Tokyo Metropolitan Art Museum, and Tokyo Opera City Art Gallery title/discovery config from current official HTML. Focused tests added; no crawl run.

2026-07-12: Shared date hardening now skips every event without a machine-verifiable start/occurrence date, records raw/normalized date provenance and parser IDs in crawl diagnostics, and stores all-day exhibitions as date-only instead of invented timestamps. Frontend hides legacy unknown-date rows, removes date reparsing, formats ISO ranges for English/Japanese, and renders semantic `<time datetime>` endpoints. Static and Crawl4AI requests now respect cached robots rules. Schema blocks future invalid published writes without deleting existing rows. Focused tests added; no crawl or live schema deployment run.

2026-07-12: Generic date extraction now normalizes full-width Japanese text, Japanese/English weekdays, era years, and common range separators; parses validated Japanese, English, and numeric ranges through one shared path; and prefers JSON-LD or semantic event-date blocks over publication dates and whole-page text. Existing source-specific parsers remain as fallbacks. Focused regression coverage added; no crawl run.

2026-07-12: Complete sequential VPS crawl on `main` commit `900398c` synced and attempted all 119 sources: Kyoto 49/50, Osaka 29/29, Tokyo 40/40. Outcomes were 100 `source_ok`, 11 `source_no_current_events`, 4 `source_needs_review`, 3 `source_empty`, and 1 `source_failed`. `taka-ishii-gallery` failed because its listing returned no Kyoto detail URLs. Empty sources were `imura-art`, `yod-gallery`, and `congres-square-grand-green-osaka`. Review sources were `hill-top-gallery`, `atelier-muji-ginza`, `ota-fine-arts`, and `play-museum`. Translation audit checked 320 events and found 9 existing gaps: 7 English rows on `purple-purple`, 1 English row on `sokyo-kyoto`, and 1 Japanese row on `kuramonzen`. Crawls ran one source at a time under one VPS lock with five-minute city cooldowns; peak observed swap stayed below 500 MiB. One final Netlify rebuild returned 200 and the crawl lock was released. Enabled city timers are queued to reactivate before the next 36-hour cycle instead of immediately repeating this crawl.

## Kyoto Sources

2026-10-14: Updated existing `the-terminal-kyoto` source to the requested `https://kyoto.theterminal.jp/events/` feed, replacing the exhibition-type listing and incorrect detail patterns. Scoped selectors keep event titles and `.info_bottom` media; source-specific extraction matches listing-card descriptions by detail URL and reads only the detail table's `期間` row. Live no-write extraction looks close: `HOME 家庭 BLÅ HÅND` resolves to October 10–23 with description and one image; `Flow ながれ ―染・漆・書―` resolves to November 13–29 with description and one image. Both pass required-field checks. No further JSON tuning identified for these two pages; HOME's official image is only 254×361, so visual/media review remains needed. 220 crawler JavaScript tests, 3 Python tests, and Astro production build pass. Existing source visibility preserved; no sync, database crawl, deploy, or new visual approval performed.

2026-07-23: Taka Ishii Gallery live QA confirmed the English exhibition index links directly to the `Kyoto (Yada-cho)` filter and that the filtered listing also contains past exhibitions. Existing source scope already uses that Kyoto-only URL. Added a source-specific timing gate so ended Kyoto exhibitions are skipped before media QA; an archive entry with no image can no longer turn a healthy `source_no_current_events` crawl into review-only status. No production crawl or database write.

2026-07-23: Live no-write static crawler QA found Kyoto Art Center's healthy listing returns zero details and Taka Ishii Gallery's English Kyoto listing returns 12 location-filtered archive details. Kyoto Art Center empty discovery now records `source_no_current_events` instead of throwing. Taka Ishii now uses the English Kyoto location listing because the Japanese page currently exposes only other locations. Focused and full repository validation pass; no database write.

2026-07-23: Added Leica Gallery Kyoto, Sokyo Kyoto, Gallery Yamahon, hakari contemporary, and ZENBI to the source-owned landing slider allowlist. Their next crawls automatically measure selected event images for viewport eligibility. Two focused crawler tests, all 51 Kyoto source configs, all 98 web tests, and the Astro production build pass. No crawl or database write; targeted production recrawls remain needed to backfill deterministic image dimensions.

2026-07-21: Added beta `arts-science-kyoto` from the official ARTS&SCIENCE events feed. Discovery keeps only current/upcoming records whose event-detail data contains `KYOTO`; detail extraction reads date and venue from the Kyoto row so mixed Tokyo/Kyoto pages cannot publish Tokyo dates. Official hero title, lead, image, native JA/EN pages, and five Kyoto store locations are configured. Live no-write JA/EN replay found current `KITAWORKS Exhibition vol.4` at HIN Nijodori Kyoto through July 27. Focused coverage and 3 crawler Python tests pass; full crawler JavaScript run passes 182/183 with only unrelated existing `hong-kong-art-school-gallery` beta/test drift. No crawl or database write.

2026-07-19: Gallery Unfold now measures selected image candidates before persistence. Live `Low Polygon Utopia` media inspection found the 1200x900 exhibition visual plus a 40x40 artist external-link icon at `/img/link.png`; the existing 540px media guard rejects that icon once dimensions are known. Focused Gallery Unfold and city-config checks pass. No crawl run; targeted production recrawl/backfill remains pending.

2026-07-12: Post-audit VPS cycle on merged `main` commit `2e7ee9c` attempted all 50 Kyoto sources. Run totals: 22 success, 27 partial success, 1 failed; outcomes were 20 `source_ok`, 23 `source_needs_review`, 2 `source_blocked`, 2 `source_no_current_events`, 1 `source_empty`, 1 `source_degraded`, and 1 failed before an outcome. The crawler fetched 288 pages, saved 123 event results, skipped 66, inserted 1 event, updated 112 existing events, and archived 0. Translation writes inserted 1 and updated 212; the cycle-end audit found 13 gaps: 8 English on `purple-purple`, 4 Japanese on `kuramonzen`, and 1 English on `sokyo-kyoto`.

- Needs JSON/extractor tuning: `taka-ishii-gallery` failed discovery; `kyoto-art-center` was degraded by unhealthy fetches; `artro` was empty; `curation-fair-kyoto` and `imura-art` returned rendered shells; `galerie16` could not verify all 3 dates; `gallery-morning-kyoto` saved 0/6 after a rendered shell; `nonaka-hill` saved 0/6; `art-gallery-kitano` and `gallery-take-two` still reused one event ID across multiple inline events; `the-terminal-kyoto` saved 1/6 with missing images.
- Looks close; visual approval needed: `dnp-foundation-for-cultural-promotion-gallery-ddd`, `gallery-baiken`, `gallery-unfold`, `hakusasonso`, `hosomi-museum`, `huko`, `kcua`, `kojin`, `kyoto-art-month`, `kyoto-national-museum`, `kyotoba`, `miho-museum`, `museum-of-kyoto`, `oscaar-mouligne`, `oyamazaki-villa-museum`, `purple-purple`, `samac`, and `sokyo-kyoto` saved plausible events but emitted review diagnostics.

2026-07-12: Kusakabe Gallery now reads homepage event info before the slideshow, extracts its dates/hours, uses the original Wix feature asset instead of the `blur_2` LQIP, and takes description paragraphs after the slideshow. Focused test added; no crawl run.

2026-07-12: CURATION⇄FAIR Kyoto/Tokyo now use their city NEWS indexes instead of annual landing pages. Discovery accepts only current-year titles containing `Announcement of CURATION⇄FAIR` plus the matching city. Kyoto uses the detailed 2026 release and extracts November 6–8; Tokyo currently yields no event because no qualifying announcement exists. Focused tests added; no crawl run.

2026-07-12: Chushin Art Museum date parser now normalizes full-width Japanese dates before parsing. This gives the frontend standard `YYYY.MM.DD - YYYY.MM.DD` output and lets the next crawl archive the stale 2024 Ceramic Sight event. Focused extractor test added; no crawl run.

2026-07-12: QA tuning: SAMAC now keeps only the first event image. Hakari Contemporary now extracts exhibition prose separately from event/related-event information and skips its first two poster variants so media begins with installation/artwork imagery. Focused extractor tests added; no crawl run.

2026-07-12: Full Kyoto VPS cycle on `main` commit `b15c2f6` synced 50 sources and completed 49/50 crawls; `taka-ishii-gallery` failed because no Kyoto detail URLs were found. Translation check found 9 gaps: 7 English on `purple-purple`, 1 English on `sokyo-kyoto`, and 1 Japanese on `kuramonzen`. Art Collaboration Kyoto skipped its event for a missing image; Imura Art returned anti-bot shells. Hash-fragment inline sources (`art-gallery-kitano`, `gallery-take-two`, `chushin-bijutsu`) returned repeated event IDs and need identity/upsert QA. Netlify rebuild hook returned 200.
2026-07-12: Updated `art-collaboration-kyoto` extraction to explicitly keep its 1200×630 homepage OG image. This bypasses the generic WordPress-theme asset rejection only for ACK. Focused regression coverage added; no database crawl run.
2026-07-12: Updated Kyoto source taxonomy, added `cafe` to venue categories, and removed `craft` from display categories. Removed stale `craft` tokens from permanent highlights and Osaka/Tokyo sources without guessing replacements; aligned category fixtures and CURATION FAIR expectations. No crawl run for these taxonomy changes.
2026-07-12: Promoted `issey-miyake-kyoto-kura` from beta and added full event-extraction coverage for its ON VIEW date window and KURA images. Database crawl `232885b1-5346-4385-a634-9c4b02924ee2` saved current event `「WALL WHITE HEM」`; 1 detail URL, 1 saved, 0 skipped, 0 missing images/translations.
2026-07-12: Updated `leica-gallery-kyoto` taxonomy to gallery / photography / exhibition. Replaced stale fancy-slider image selector with event-page `<picture>` images so exhibition media wins over Leica metadata images, including every image inside sliders. Live extraction found all 5 images on Kisshomaru Shimamura. Database crawl `20ddc506-ce05-404c-a18a-909c89c924d7` saved Kisshomaru Shimamura and Teresa Freitas; 2 detail URLs, 2 saved, 0 skipped, 0 missing images/translations.
2026-07-12: Added `art-gallery-kitano`, `galerie16`, and `gallery-take-two`; updated `sokyo-kyoto` and `issey-miyake-kyoto-kura`; added Kahitsukan to Also Visit. Live no-write probes found 4 Kitano inline exhibitions, 5 Take Two exhibitions after dropping `coming soon` placeholders, 1 Issey `ON VIEW` detail, 1 current Sokyo detail with Past excluded, and 1 current galerie16 detail. Source configs and focused extractor/web tests pass; no database crawl run.
2026-07-12: Migrated all 119 crawler sources and 9 permanent highlights from flat source types/categories to grouped `taxonomy`: `venue_category`, `display_category`, and `event_category`. Filter tokens are namespaced; multiple selections use OR within a dimension and AND across dimensions. Broad legacy `art` values were dropped instead of guessing `painting`; no crawl run.
2026-07-12: Updated public category registry: removed `mingei` and `product`, renamed `illustration` to `graphic`, and renamed `university` to `campus`. Existing Osaka/Tokyo source rows now use only registered values; no crawl run.
2026-07-12: Added beta `curation-fair-kyoto` and `curation-fair-tokyo` sources. English pages use `/en/<city>2026`; Japanese pages remove `/en/`. `url_year: "current"` advances both locale URLs to the runtime year. Public category and fair source type use `fair`. Pages require rendering and may validly remain announcement-only until fair details are published; no crawl run yet.
2026-07-12: Added `leica-gallery-kyoto` from Leica's Japan-filtered events page. Discovery follows only `/event/leica-gallery-kyoto/` links, uses native EN/JA detail pages, and normalizes Leica's English and Japanese date-range separators. Live crawl saved current Teresa Freitas and upcoming Kisshomaru Shimamura exhibitions; 2 detail URLs, 2 saved, 0 skipped, 0 missing images/translations.
2026-07-12: Renamed source to `kcua` / `KCUA`. Database source row migrated in place to preserve event IDs. Tuned discovery to follow every linked Current or Upcoming exhibition card that contains an image; image-less upcoming placeholders are ignored. Local extractor test added. Post-rename live crawl saved one current and one upcoming event with EN/JA translations; 2 detail URLs, 2 saved, 0 skipped, 0 missing images.
2026-07-07: Added `museum-of-kyoto` from Bunpaku special exhibition listings. English listing is `https://www.bunpaku.or.jp/en/exhi_special/`; Japanese listing is `https://www.bunpaku.or.jp/exhi_special/`. Config follows only special exhibition cards and reads title/date/copy/first poster image from `#single_main`. Source test added; no full crawl run yet.
2026-07-07: Added `hosomi-museum` from Hosomi current exhibition pages. English current exhibition page is `https://www.emuseum.or.jp/eng/exhibition_eng/index.html`; Japanese current exhibition page is `https://www.emuseum.or.jp/exhibition/index.html`. The current page is also the detail page. Source test added; no full crawl run yet.
2026-06-27: Added reusable `qa` metadata to selected QA-heavy Kyoto/Osaka/Tokyo source rows for listing URLs, language URL behavior, field locations, date formats, and image rules. Metadata-only change; no crawl run.
2026-06-27: Removed `is_active` and `map_visibility` from city source JSON. Sources that were `is_active: false` are now `beta: true`; no crawl run.

### `hosomi-museum`

- Added from Hosomi Museum current exhibition pages.
- Live English page on 2026-07-07 showed current `Water Sceneries： An Invitation to Cool Serenity`, 2026-06-13 to 2026-08-02.
- Local source test covers detail-url fallback to the current page, configured title/date fields, English date parsing, and main banner image selection.
- Full crawl not run yet.

### `museum-of-kyoto`

- Added from Bunpaku special exhibition pages.
- Live English listing on 2026-07-07 showed current `Marimekko: Art of Printmaking-Beauty,Dream,Love`, 2026-07-04 to 2026-09-06.
- Local source test covers listing selector, configured detail fields, dotted date parsing, and first poster image selection.
- Full crawl not run yet.

### `hakari-contemporary`

- Added from issue #11.
- Source page has empty current/upcoming sections as of 2026-06-06; latest visible exhibition ended 2026-05-17.
- Local static crawl fallback found 6 detail URLs: `ateleology`, `poc`, `re-materiality`, `waterforest`, `sec`, `floating-island`.
- Parsed all 6 with dates/images and all 6 are past as of 2026-06-06, so expected real crawl result is `events_saved: 0`, `skips.past: 6`.
- Full `npm run crawl:once -- --city=kyoto --source=hakari-contemporary --render=never --limit=1` could not run in this workspace because `apps/crawler/.env` is missing.

## Osaka Sources

2026-07-23: Added Yoshimi Arts and Hyogo Prefectural Museum of Art to the source-owned landing slider allowlist, completing requested Osaka set with existing Tezukayama Gallery and ABENO HARUKAS opt-ins. Two focused crawler tests, all 31 Osaka source configs, 19 landing web tests, and the Astro production build pass. No crawl or database write.

2026-07-20: Tezukayama Gallery is approved as an Osaka landing source, now keeps image-dimension measurement enabled, and its image host is allowed through Netlify Image CDN. Current production rows already contain measured 1280px-wide gallery images; no crawl run or database write.

2026-07-20: Added ART AND SPACE GALLERY and ICHION CONTEMPORARY, and retuned existing i GALLERY OSAKA. Live no-write QA used official static HTML. ART AND SPACE resolves newest-first archive cards and its current `FIX` detail to title, `2026-06-26`–`2026-07-24`, opening copy, and hero image. i GALLERY now discovers the current homepage-slider detail plus four 2026 archive details while excluding year and utility routes; current `Remnants` resolves to `2026-07-04`–`2026-08-03`, and same-month abbreviated old ranges also parse. ICHION resolves seven concrete listing links; listing-card title/date metadata supplies the date omitted by detail body markup, while detail pages supply copy and artwork. Current `Landscape 水の記憶 交差する視線` resolves to `2026-06-29`–`2026-07-31`. All three remain beta pending targeted crawls and visual approval; no crawl or database write.

2026-07-20: ARTCOURT Gallery now starts from the official English exhibitions index and follows only articles in the exact `Current Exhibitions` section, excluding the Japanese index and full past archive that share the same URL pattern. Live static QA found two current details. Detail `14290` exposes stable title, day-level date, about copy, and artwork selectors; shared dotted-date normalization now parses its spaced `2026. 7. 11 - 8.29` range. Detail `14008` publishes only month precision (`2025. 11 - 2027. 4`) and remains intentionally unpublishable rather than inventing days. No crawl or database write; source remains beta pending targeted crawl and visual approval.

2026-07-13: Generic-title source leaks were tightened without a crawl or database write. NEW PURE+ now follows titled detail anchors only inside live `#current-section` and `#upcoming-section` containers, rejects exhibition category indexes, and reads `h1.post-title`. JITSUZAISEI now follows only concrete `/post/` links, rejects `/blog/categories/` and `/news-topics`, and reads Wix `h1[data-hook="post-title"]`. Nakanoshima Kosetsu reads the event title from Japanese `.single__info__txtwrap--ttl` or English `.info__content--ttl`, avoiding the later `みどころ` heading. Clean recrawl and stale-row cleanup remain pending.

2026-07-13: Abeno Harukas titles now come from `p.name[itemprop="name"]`, removing the museum-name document-title suffix; media comes only from `.exhibition .figure img`, excluding ticket-sale banners and other images inside `#ticket`. Live structure was checked across all six event pages; focused extractor coverage added, no crawl or database write run.

2026-07-13: Explicit approval promoted `suchsize`, `tezukayama-gallery`, `hitoto`, `new-pure-plus`, and `hyogo-prefectural-museum-of-art` to public (`beta: false`). Focused config coverage locks this exact allowlist and guards nearby beta sources. No crawl or database write run.

2026-07-12: Post-audit VPS cycle on merged `main` commit `2e7ee9c` attempted all 29 Osaka sources. Run totals: 5 success and 24 partial success; outcomes were 5 `source_ok`, 22 `source_needs_review`, 1 `source_blocked`, and 1 `source_empty`. The crawler fetched 126 pages, saved 44 event results, skipped 48, inserted 4 events, updated 39 existing events, and archived 7. All archival came from healthy complete discovery: `hyogo-prefectural-museum-of-art` saved 9 and archived 5; `tezukayama-gallery` saved 2 and archived 2. Translation writes inserted 8 and updated 64; the cycle-end global audit still reported the same 13 Kyoto gaps.

- Needs JSON/extractor tuning: `yod-gallery` was blocked; `congres-square-grand-green-osaka` was empty; `abeno-harukas-art-museum` hit rendered shells and missed 2 dates; `artcourt-gallery` saved 0/3; `hill-top-gallery` saved 0/1; `i-gallery-osaka` saved 0/2 with invalid titles/rendered shells; `itsuo-art-museum` saved 0/6 with missing dates; `koji-kinutani-tenku-art-museum` saved 0/1; `masaki-art-museum` saved 0/4; `osaka-nihon-mingeikan` saved 1/6 with image/title/date skips; `osaka-ukiyoe-museum` saved 0/2; `takeo-exhibitions` and `wa-gallery-osaka` each saved 0/1.
- Looks close; visual approval needed: `jitsuzaisei`, `kouichi-fine-arts`, `nakanoshima-kosetsu-museum`, `national-museum-of-art-osaka`, `plus-y-gallery`, and `yoshimi-arts` saved plausible events but emitted review diagnostics. `gallery-nomart` and `issey-miyake-semba-creation-space` returned only old events.

2026-07-12: Tezukayama Gallery now discovers detail pages only from current/future status listings. Detail extraction reads title, date, description, then full-resolution gallery hrefs in page order. Japanese and English status pages are native. Focused test added; no crawl run.

2026-07-12: Hitoto now discovers only current/upcoming posts from `/next-exhibition/`. Detail extraction follows its actual order: featured image, title/date, then lower description content. Focused config/extractor test added; no crawl run.

2026-07-12: Hyogo Prefectural Museum of Art now treats each Japanese annual-schedule card as an inline event, infers omitted years from the schedule heading, and excludes passed cards by parsed end date. Current official schedule resolves to 2 ongoing and 7 upcoming exhibitions; English is machine-translated because its schedule omits an announced date. Focused test added; no crawl run.

2026-07-12: Yoshimi Arts dates now parse from the event block after the featured image; shared English date detection strips parenthesized weekday abbreviations such as `(sat)` and `(sun)`. Focused test added; no crawl run.

2026-07-12: NAKKA now keeps only the first event image. Focused extractor test added; no crawl run.

2026-07-12: Osaka University of Arts now keeps only the first event image and is public (`beta: false`). Focused extractor/config test updated; no crawl run.

### Active source tuning

- `parco-hall-shinsaibashi`: 2026-06-26 approved clean PARCO event pages and keeps only the first extracted image per event.
- `artarea-b1`: 2026-06-26 removed from Osaka source JSON by request; no crawl run.
- `kaze-art-planning`: 2026-06-26 removed from Osaka source JSON by request; no crawl run.

These sources need more JSON tuning before approval. Keep `beta: true` until fixed and re-crawled cleanly unless an explicit approval note below says otherwise.

### `i-gallery-osaka`

- JSON tuned 2026-07-20: static `main` links now cover the current homepage slide and concrete current-year archive details; archive/year and utility routes are skipped.
- Detail extraction tuned: first two title blocks, first parseable date range, substantive copy, and main-page images. Same-month abbreviated Japanese ranges are supported.
- Pending: clean targeted crawl and visual approval. Keep beta until both pass.

### `itsuo-art-museum`

- Problem: saved year index pages with generic title.
- Crawl leak examples: `/exhibition/2026/`, `/exhibition/2025/`.
- Likely fix: add detail selector for real exhibition entries inside year pages, or source-specific detail URL extraction.

### `new-pure-plus`

- Approval note: promoted to public on 2026-07-13 by explicit request.
- JSON tuned: current/upcoming event-detail anchors only; current/upcoming/past category pages skipped.
- Pending: clean recrawl and removal of stale generic-title rows.

### `jitsuzaisei`

- Listing approved 2026-07-20: exhibitions-page slider; each slide links to an exhibition detail page.
- Archived stale published `NEWS&TOPICS` row on 2026-07-20. `/news-topics` was already excluded; removed the 4-page source cap because the live slider exposes 5 valid detail links and truncated runs could not safely archive stale rows.
- JSON tuned: concrete `/post/` exhibition pages only; blog-category and news indexes skipped.
- Pending: detail-field visual approval.

### `plus-y-gallery`

- Problem: saved utility/index pages.
- Crawl leak examples: `Mail News`, `schedule`, `Top/coming soon`.
- Likely fix: skip mail/news/schedule/archive pages; use listing selector for real exhibition pages.

### `masaki-art-museum`

- Problem: mojibake title from older page; current page also mixed with old news.
- Crawl leak examples: garbled title from `event/news/202110.html`.
- Likely fix: encoding handling or skip old news pages; target current exhibition page only.

### `osaka-nihon-mingeikan`

- Problem: mixed exhibition/news/event pages.
- Crawl leak examples: `みんげい市`, news posts, event index.
- Likely fix: focus on `/exhibition/special/`; skip news posts unless intentionally included.

### `osaka-ukiyoe-museum`

- Problem: saved language/shop pages as events.
- Crawl leak examples: `/en/language.html`, `/museumshop/museumshop.html`.
- Likely fix: change start URL/patterns to actual exhibition page; skip language/shop routes.

## Osaka Sources That Look Close

Review manually, then remove `beta` when approved:

- `osaka-geidai-whatsnew`: tag filter worked; 6 tagged items saved.
- `kouichi-fine-arts`: one clean exhibition saved.
- `artcourt-gallery`: current-section discovery and day-level date parsing pass live static QA; targeted crawl and visual approval remain.
- `art-and-space-gallery`: current listing/detail pass live static QA; targeted crawl and visual approval remain.
- `i-gallery-osaka`: current plus 2026 archive discovery and detail parsing pass live static QA; targeted crawl and visual approval remain.
- `ichion-contemporary`: listing-card title/date plus detail copy/images pass live static QA; targeted crawl and visual approval remain.
- `takeo-exhibitions`: one saved event; title generic, inspect before approval.

## Tokyo Sources

2026-07-23: Added SCAI The Bathhouse to the source-owned landing slider allowlist, completing requested Tokyo set with existing Yayoi Kusama Museum, Sumida Hokusai Museum, Tokyo University of the Arts, WHAT MUSEUM, Mori Art Museum, Yutaka Kikutake Gallery, and Setagaya Art Museum opt-ins. Two focused crawler tests, all 40 Tokyo source configs, 19 landing web tests, and the Astro production build pass. No crawl or database write.

2026-07-13: Tokyo Metropolitan Art Museum now extracts only `.exhibition-poster` and skips its duplicate Open Graph poster. Web cards cap existing stored rows to one image immediately. Focused crawler and web tests added; no crawl or database write run.

2026-07-13: Explicit approval promoted `sumida-hokusai-museum`, `yayoi-kusama-museum`, `what-museum`, `university-art-museum-tokyo-geidai`, `yamatane-museum-of-art`, `national-museum-of-modern-art-tokyo`, `tokyo-node`, `tokyo-metropolitan-art-museum`, `take-ninagawa`, and `perrotin-tokyo` to public (`beta: false`). Focused config coverage locks this exact allowlist and guards nearby beta sources. No crawl or database write run.

2026-07-13: Museum of Contemporary Art Tokyo now extracts media only from `.l-exhibitions-entry-main__image`; National Art Center Tokyo now extracts only `.main_v` hero and `.mt-image-none` editorial art. Both skip Open Graph defaults and probe final image dimensions. Representative regression fixtures exclude MOCA chevrons/X icons/default OG and NACT shared red-arrow SVG. MOCA still needs separate discovery tuning; no crawl run.

2026-07-13: Yutaka Kikutake Gallery publisher upload URLs return 403 when third-party display omits the publisher Referer. Web display now rewrites only exact HTTPS `www.yutakakikutakegallery.com/ykgg/wp-content/uploads/` raster URLs through a bounded, cached server proxy that sends the required root Referer; other hosts, paths, protocols, redirects, non-images, and oversized responses are rejected. Existing event rows are fixed at display time after deploy; crawler storage remains unchanged. No crawl or database write run; source remains beta pending visual approval.

2026-07-12: Post-audit VPS cycle on merged `main` commit `2e7ee9c` attempted all 40 Tokyo sources. Run totals: 4 success and 36 partial success; outcomes were 4 `source_ok`, 32 `source_needs_review`, 2 `source_empty`, 1 `source_blocked`, and 1 `source_degraded`. The crawler fetched 271 pages, saved 105 event results, skipped 71, inserted 3 events, updated 102 existing events, and archived 0. Translation writes inserted 6 and updated 204; the cycle-end global audit still reported the same 13 Kyoto gaps. A post-cycle backfill wrote all 13 missing translations with 0 skips; verification then passed all 274 published events with 0 gaps.

- Needs JSON/extractor tuning: `curation-fair-tokyo` was blocked by a JavaScript shell; `museum-of-contemporary-art-tokyo` and `tokyo-opera-city-art-gallery` returned empty discovery; `21-21-design-sight` saved 4 but had degraded fetch health; `artizon-museum` saved 0/4 and `atelier-muji-ginza` saved 0/1 because dates were missing; `nanzuka` saved 0/1 after rendered shells and a missing date; `ota-fine-arts` saved 0/6 because all titles were invalid; `perrotin-tokyo` saved 0/1 for a missing date; `play-museum` saved 0/1 for a missing image; `kenji-taki-gallery` saved 1/3 with two missing images; `setagaya-art-museum` saved 6/7 with one missing image; `sumida-hokusai-museum` saved 3/7 with three missing dates and one missing image; `tokyo-photographic-art-museum` saved 7/10 with three missing images. `pola-museum-annex` still followed news/staff URLs. `national-museum-of-modern-art-tokyo`, `taro-nasu-gallery`, and `university-art-museum-tokyo-geidai` emitted missing/rejected-description diagnostics.
- No current rows survived the review window: `issey-miyake-ginza-cube`, `issey-miyake-shinjuku-shikaku`, `japan-folk-crafts-museum`, and `maho-kubota-gallery` returned only old events.
- Healthy complete discovery: `ginza-graphic-gallery`, `scai-piramide`, and `snow-contemporary` each saved 1; `standing-pine-tokyo` saved 7 and skipped 1 old row. All four returned `source_ok` and archived 0.
- Looks close; visual approval needed: `lurf-museum` saved 4, `mori-art-museum` 6, `national-art-center-tokyo` 2, and `yutaka-kikutake-gallery` 2 with no skips. `scai-park` and `scai-the-bathhouse` each saved 1 but lacked descriptions. Other plausible rows with old-only skips came from `gyre-gallery`, `pola-museum-annex`, and `taro-okamoto-memorial-museum`.

2026-07-12: Corrected `pola-museum-annex` from the unrelated Hakone Pola Museum domain to the official Ginza current-exhibition page. Discovery now treats that page as the single detail, reads only the exhibition block, removes commented-out title text, and spans both published phases of split exhibitions. Focused test added; no database crawl run yet.

2026-07-12: Security pass upgraded `pola-museum-annex` and `taro-nasu-gallery` source URLs to verified HTTPS endpoints; no crawl run. `snow-contemporary` remains HTTP because its HTTPS certificate does not match the hostname. Kyoto `hakusasonso` also remains HTTP because its server offers obsolete TLS parameters; both need source-owner fixes or replacement endpoints before HTTPS-only crawling is possible.

### Active source tuning

- `artizon-museum`: 2026-06-26 source config now reads `img.objectFit--contain` so event cards use artwork-list images instead of the flyer/hero image. Local crawl saved 4 events, skipped 0, and reported 0 missing images.
- `ginza-graphic-gallery`: 2026-06-26 source config now uses Tokyo GGG schedule CGI pages (`t=1`, English `l=2`, Japanese `l=1`) instead of old `/gallery/ggg_e/` landing page. Reuses DNP schedule extractor and stores only the first image. Local crawl saved 2 Tokyo GGG events, skipped 0, and reported 0 missing translations.
- `mori-art-museum`: 2026-06-26 source config now uses `/en/exhibitions/index.html` and `/jp/exhibitions/index.html`, reads copy from `div.content-main`, and reads artwork from `div.content-img img, figure.content-img img` so flyer/banner images are skipped. Local crawl saved 6 events, skipped 0, and reported 0 missing images/translations.
- `snow-contemporary`: 2026-06-26 source config now treats `current.html` as the single detail page, extracts the quoted title from the top `<strong>`, reads the `session` line for date/time, and uses only `#resizeimage img`. Local crawl saved 1 current event, archived 2 stale rows, skipped 0, and reported 0 missing images/translations.
- `setagaya-art-museum`: 2026-06-26 source config now reads `#EXHB-WORKS-LIST img, ul.more img` so event cards use Works on Display images and skip flyer/Pickup thumbnails. Local crawl saved 7 events, skipped 1 missing-image row, and reported 0 missing translations.
- `standing-pine-tokyo`: 2026-06-26 source config now uses English `/en/exhibitions`, follows `.split-block__item-link`, reads left-column title/date rows, reads right-column copy, and trims artist names after `|`. No-write live extraction of `/en/exhibitions/402` returned `Dear Summer`, `2026-07-04` to `2026-07-25`, and a cover image.
- `tokyo-node`: 2026-06-26 source config now reads `.e-gallery_fv_thumbnail_mobile img.image-square`, which is the second event visual, and skips desktop hero plus related-event square thumbnails. Local crawl saved 3 events, skipped 0, and reported 0 missing images/translations.
- `yutaka-kikutake-gallery`: 2026-06-26 source config now follows only `ul.ex-current a, ul.ex-upcoming a`, reads date/copy from `.ex-spec`/`.ex-description`, and reads ordered artwork from `div.artwork img[src*="/wp-content/uploads/"]`. Local crawl saved 2 current events, archived 6 older rows, skipped 0, and reported 0 missing images/translations. 2026-07-13 web delivery added bounded Referer proxy for exact publisher upload URLs; no recrawl needed for existing rows.

New Tokyo sources are `beta: true` and pending first Tokyo crawl QA.

2026-06-26 local beta crawl QA after `node scripts/sync-sources.mjs --city=tokyo`.

### 21_21 DESIGN SIGHT

- 2026-06-26: app had no events because source JSON skipped `/en/program/`, omitted Gallery 3, and generic detail extraction followed archive/tour links.
- Added Gallery 1 & 2 program listings plus Gallery 3 listings:
  - English: `/en/program/`, `/en/gallery3/`.
  - Japanese: `/program/`, `/gallery3/` (no `/en/` prefix).
- Live linked events found:
  - Gallery 1 & 2 current: `Soup as Life`, March 27-August 9, 2026.
  - Gallery 1 & 2 upcoming: `Learning from 'Hojoki': Tiny Architecture Reweaves Life`, August 28, 2026-January 11, 2027.
  - Gallery 3 current: `Gaudi: Windows on the Future`, May 16-July 12, 2026.
- Image selector reads only `img[src*="topweb"]`; this skips the first widescreen museum/header image and stores the second exhibition photo only.
- Upcoming `Theme: "Time"` is listed without a detail link; leave uncrawled until the site publishes a link.
- Synced Tokyo source table and reran `21-21-design-sight` crawl: success, 3 detail URLs, 3 saved events, 0 skips, 0 missing translations.

### SCAI split locations

- 2026-06-26: split `scai-the-bathhouse`, `scai-piramide`, and `scai-park`.
- Live homepage dropdown current/upcoming links found:
  - `scai-the-bathhouse`: current `Natsuyuki Nakanishi "A Study of the Glaringly Bright"`; upcoming `Lee Ufan: Work on Paper / Sculpture`.
  - `scai-piramide`: current `Daniel Buren "Situated Works 1966-2013"`; no upcoming link, only disabled Upcoming label.
  - `scai-park`: current `#46 Daniel Buren, Yuji Takeoka, Reijiro Wada`; no upcoming link, only disabled Upcoming label.
- Added source-specific dropdown extractor to avoid past archives and cross-location leakage.
- `scai-park` current detail page publishes `Thu. 9 April -` without an end date; extractor uses a one-year review horizon so it stays visible until a future crawl sees the dropdown change.
- Image handling now keeps only the first extracted image for all three SCAI sources; later images are often duplicate sizes, artist thumbnails, or posters. Live extractor probe confirms one image each. Reran crawls after source sync: Bathhouse 2 saved, Piramide 1 saved, Park 1 saved; all 0 missing images/translations.

### Needs JSON tuning

- `play-museum`: crawl saved 0; one detail URL skipped for missing image.
- `pola-museum-annex`: crawl saved 2, but one visible row is a staff/job news item; tighten detail URL extraction or skip latest-news routes.
- `kenji-taki-gallery`: crawl saved 1, but title/content includes Nagoya gallery copy; confirm Tokyo source scope before approval.

### Looks close

- `tokyo-photographic-art-museum`: saved 7; skipped 3 missing-image rows. Review movie/news rows before approval.
- `ginza-graphic-gallery`: saved 2; first-image-only DNP schedule extraction.
- `setagaya-art-museum`: saved 7; skipped 1 missing-image row; Works on Display image selector tuned.
- `gyre-gallery`: saved 2; skipped 4 old rows.
- `mitsubishi-ichigokan-museum`: saved 3; skipped 2 missing-image rows.
- `taro-nasu-gallery`: saved 1; skipped 5 old rows.

### No Current Events

- `issey-miyake-ginza-cube`: saved 0; 8 old rows skipped.
- `issey-miyake-shinjuku-shikaku`: saved 0; 8 old rows skipped.

After future crawl, add each source under one of:

- Needs JSON tuning
- Looks close
- Approved
