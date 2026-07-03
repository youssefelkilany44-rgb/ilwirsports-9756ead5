import { ADMIN_OPERATIONS_REGISTRY, buildCoverageReport, resolveAdminRoute } from '/dev-server/src/lib/admin-operations-registry.ts';
import { readdirSync } from 'fs';
const files = readdirSync('src/routes').filter(f=>f.startsWith('admin')&&(f.endsWith('.tsx')||f.endsWith('.ts')));
const reachable = files.map(f=>'/'+f.replace(/\.tsx?$/,'').replace(/\./g,'/'));
const r = buildCoverageReport(reachable);
console.log(JSON.stringify({
  registryCount: r.registryCount,
  reachableCount: r.reachableCount,
  guideStatusCounts: r.guideStatusCounts,
  pccContextualEntries: r.pccContextualEntries,
  contextualSearchParamEntries: r.contextualSearchParamEntries,
  retiredHashAnchors: r.retiredHashAnchors,
  duplicateCanonical: r.duplicateCanonical,
  contextualChildrenWithoutParent: r.contextualChildrenWithoutParent,
  guideNotStarted: r.guideNotStarted.length,
  unverifiedSource: r.unverifiedSource.length,
  unverifiedActionTrace: r.unverifiedActionTrace.length,
  sidebarWithoutRegistry: r.sidebarWithoutRegistry,
  sidebarUnresolvedRoute: r.sidebarUnresolvedRoute,
  quickActionUnresolvedRoute: r.quickActionUnresolvedRoute,
}, null, 2));

// Resolver probes
const probes = [
  '/admin/users',
  '/admin/users?tab=directory',
  '/admin/users?tab=live',
  '/admin/users?tab=atlas',
  '/admin/users?tab=insights',
  '/admin/users?tab=growth-atlas',
  '/admin/users?sheet=overview',
  '/admin/users?tab=directory&userId=abc&sheet=safety',
  '/admin/features',
  '/admin/diagnostics',
  '/admin/reputation-verify',
  '/admin/ai-calls',
];
console.log('--- RESOLVER ---');
for (const p of probes) {
  const e = resolveAdminRoute(p);
  console.log(p, '=>', e ? `${e.id} [${e.guideStatus}]` : 'NULL');
}
