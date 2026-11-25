# D20 consumer boundary audit

The resumed audit used the actual formatted Windows worktree at base 0d5aa369ac6d15e5bafba8e19860ccc7e4846f90. It inventoried all 4,541 src TypeScript and TSX paths with rg, then parsed the 44 files containing automation-jobs or store-admin.functions module references. This is a source discovery pass, not a TypeScript compile or a runtime test.

consumer-audit-resume.json retains the exact commands, outputs, imported names and local aliases, reexports, calls containing a literal module reference, source hashes and timestamp. Named-reference discovery found 96 positive controls and imported-alias traversal found 95 occurrences. The separate old-summary-property search returned exit 1 with no matches for summary.queued, summary.running, summary.retrying or summary.succeeded. Positive controls prevent interpreting a failed or empty scan as proof.

The existing automation route imports getAutomationJobs and AutomationJob/AutomationJobState. Its fetchJobs alias calls that reader; jobs, summary and state-label consumers are updated together. No production import alias, namespace/default import or reexport creates a second reader consumer. The two dynamic automation-jobs imports are the owned observation block in getStoreHealth and getAutomationJobs itself. Remaining mapper imports are the five focused test files.

The additional production dynamic import of store-admin.functions in src/lib/mcp/tools/store-collection-drafts.ts:65 was read directly. It destructures only listCollections and upsertCollection; neither uses the changed projection. Test mock calls were preserved in the raw audit instead of mislabeled as production imports.

Scope: literal module declarations/calls, imported local aliases and named/property references in src TypeScript/TSX. This does not claim an external consumer inventory or replace final integrated TypeScript, independent review, browser acceptance or provider evidence. The changed projection must ship with both owned server regions and the automation route. Writer, SQL, MCP registry, workflow/journey panels and unrelated store-health checks remain outside this patch.
