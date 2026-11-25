/** Recognize merchant routes before the generated TanStack route dispatcher.
 * Noncanonical spellings fail closed rather than falling back to an unscoped route.
 * The separate buyer MCP endpoint and OAuth metadata are deliberately untouched.
 */
export type MerchantRoute = {kind:"mcp"|"list"} | {kind:"invoke";tool:string} | {kind:"reject"};
export function merchantRoute(pathname:string):MerchantRoute|null {
  if(pathname==="/mcp")return {kind:"mcp"};
  if(pathname==="/.mcp/list-tools")return {kind:"list"};
  const invoke=/^\/\.mcp\/invoke-tool\/([a-zA-Z0-9_-]+)$/.exec(pathname);
  if(invoke)return {kind:"invoke",tool:invoke[1]};
  // TanStack may normalize case, repeated separators, trailing slashes and
  // percent-encoded path segments. Never let those reach generated merchant routes.
  let decoded=pathname;
  try{decoded=decodeURIComponent(pathname);}catch{/* reject malformed merchant namespace below */}
  const normalized=decoded.replace(/\\/g,"/").replace(/\/{2,}/g,"/").replace(/\/$/,"").toLowerCase();
  if(normalized==="/mcp"||normalized.startsWith("/.mcp/")||normalized==="/.mcp")return {kind:"reject"};
  return null;
}
