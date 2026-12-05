# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-11-30 · The ICE-alternative page's secondary CTA points at /#how-it-compares (home comparison section), not /photo-stitching-software/ — that guide page is post-launch per the PRD and must not be linked until it ships. — why: The frozen copy's original href /photo-stitching-software/ targets a page that does not exist yet; QA's page-links check blocks any internal link that 404s. Retargeted 2026-11-30 with label and words untouched; later runs must not restore the dead href. (from run_848a5e81-22e)
- 2026-11-29 · Maker chose build: A visitor who drops 2+ overlapping photos on the tool page can complete the route end-to-end in a real browser: stitching completes, the blended panorama render — why: Layer: build. The approved plan already specifies the download everywhere it matters (PRD f5: preview in page, then visitor downloads JPEG/PNG, no watermark, no size penalty; PRD T1 must_match: 拼接→预览→下载 end-to-end; design-direction P4: 预览长卷 (from run_b8a22b95-5df-infra-qa)
- 2026-11-29 · StitchPano 定稿为「暗房长卷」：深石板蓝 #131A22 底＋琥珀 #E4A93C 地平线/接缝色，签名元素是 2px 羽化接缝线；排名网页工具全是白底表单＋广告，暗底长卷是本站区分位。 — why: ev_053/ev_054：PhotoJoiner/IMGonline 只做并排且流程内挂第三方广告，Hugin 是桌面软件；暗底全景第一视觉是无人占据的位置。 (from run_bbd51860-be0-design)

## Open issues
- 2026-11-29 · Closed: the contact route now self-creates its table (ensureContactSchema in worker.mjs, mirroring migrations 0001/0002 incl. the index) before the rate COUNT and INSERT, so a valid submit stores on a fresh unmigrated st — why: This was the open issue from run_b8a22b95 (fresh local stack answered 500 store_unavailable); verified this run with wrangler dev + curl: {"ok":true} and the row present in local D1. (from run_214b1999-660)
- 2026-11-29 · The contact route still depends on migrations 0001/0002 being applied to whatever D1 it answers against: on a fresh local stack a valid submit answers 500 store_unavailable (the events route self-creates its table, conta — why: The QA tester recorded this exact 500 as a local artifact and judged checks/verify-live.mjs sound; the same ensureEventsSchema pattern in worker.mjs would close it if a later round wants the contact form robust on unmigrated stacks too. (from run_b8a22b95-5df)

## Lessons
- 2026-12-05 · QA's reading-rhythm line "Npx above div.container 'Your photos…'" measures to a y inside the tool card, not its border top: reported y=442 (pre-fix 477) equals the zone-hint's top, exactly container_top+135. The real gap — why: Verified this run with a Playwright probe of the deployed dev Worker (.cache/devprobe.mjs): deployed layout matches local exactly, no platform element occupies the space; run_qa_checks still names the line at the same +135px offset in both rounds. (from run_f32e7783-678)
- 2026-12-04 · A one-shot run_qa_checks jtbd-e2e failure for stitch-photos ("capability_action_failed: observed error state") on the dev Worker is flaky, not a stitcher defect: before touching the tool, re-run `node checks/verify-live. (from run_f4611f2c-0a0)
- 2026-12-04 · Home must keep rendered sections with ids #good-inputs and #screenshots (the content-section-anchor contract checks frozen section ids); their depth text lives on /stitch-photos-together/#shooting-tips and #vertical-stit — why: The page-length fix (6.1 screens → target ~5) first removed both sections and the build check failed on missing anchors; restored as ~2-sentence pointer sections with links to the guide, landing at 5032px / 5.59 screens with every decision block kept. (from run_f4611f2c-0a0)
- 2026-12-03 · Contact rows in shipsite_contact_messages must be stored in the platform shape the owner's Studio inbox reads — id "msg_"+16hex, path, payload JSON (name/email/message), created_at — never only the bare 0001 columns (UUI — why: Post-launch QA finding: a form submit landed a 0001-shape row that the inbox reader (SELECT id, path, payload, created_at) read as nothing — message saved but undelivered. Do not simplify the INSERT back to bare columns. (from run_fb5dbcc9-beb)
- 2026-11-29 · StitchPano's primary button must never be disabled or aria-disabled before input, and every press must land in a visible terminal state: QA's tool press runs on arrival with no photos, so the empty-press error is shown i — why: run_b8a22b95 rounds: a disabled-until-ready button made QA's press read as idle forever (tool_primary_action_no_terminal_state, eyes same 1|4); aria-disabled also blocks Playwright actionability, and a left-panel-only error was advisory A6. (from run_214b1999-660)
- 2026-11-29 · The tool page's result state must end in a real, visible download action (anchor with a blob/object URL of the stitched canvas, full-size JPEG/PNG) beside a "no watermark, ever" line: rendering the stitched strips alone  — why: run_b8a22b95-5df-infra-qa blocked: stitching visibly completed (panorama-strip-1/2.jpg, 940 × 1253) but no download control existed anywhere on the page, so the visitor could not leave with the result — the site's whole payoff (PRD f5 / T1 / diff-2) stopped be (from run_b8a22b95-5df-infra-qa)
- 2026-11-29 · QA/platform check stacks run the Worker against a fresh local D1 with no tables: every table a site route writes must also be self-created on first write (CREATE TABLE IF NOT EXISTS mirroring its migration SQL) or every  — why: The events entrance POST hit "D1_ERROR: no such table: shipsite_events" on the check's stack although migration 0003 was applied to both remote databases; the route now self-creates the table in worker.mjs (ensureEventsSchema) and tool-smoke passes. (from run_b8a22b95-5df)
