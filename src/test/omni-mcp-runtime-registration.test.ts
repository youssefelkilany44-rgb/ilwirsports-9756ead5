import { describe,expect,it } from "vitest";
import mcp from "@/lib/mcp/index";
import {getVisibleOmniTools,omniRegisteredSnapshot,visibleOmniDefinition} from "@/lib/mcp/domains/registry";
import {schemaFor} from "@/lib/mcp/domains/developer-reference.server";
const principal=(role:string|null)=>({authenticated:true,staffRole:role,staffRoles:role?[role]:[],isHost:false});
describe("R53 actual runtime discovery registration",()=>{
 it("uses all and only registered handlers and classifies every actual tool",()=>{
  const snapshot=omniRegisteredSnapshot();
  expect(snapshot.map(t=>t.name).sort()).toEqual(mcp.tools.map(t=>t.name).sort());
  expect(snapshot.filter(t=>t.access==="unclassified")).toEqual([]);
 });
 it("keeps admin webhook and audit metadata out of customer and store-manager results",()=>{
  const snapshot=omniRegisteredSnapshot();
  for(const role of [null,"store_manager"]){
    const names=getVisibleOmniTools(snapshot,principal(role)).map(t=>t.name);
    expect(names).not.toContain("store_get_webhook_deliveries");
    expect(names).not.toContain("store_get_audit_log");
    expect(names).not.toContain("admin_feature_flags");
    expect(names).toContain("get_my_permissions");
    expect(names).toContain("omni_discover_capabilities");
    expect(visibleOmniDefinition("store_get_webhook_deliveries",principal(role))).toBeUndefined();
  }
  expect(getVisibleOmniTools(snapshot,principal("store_manager")).map(t=>t.name)).toContain("store_get_release_status");
  expect(getVisibleOmniTools(snapshot,principal("admin")).map(t=>t.name)).toContain("store_get_webhook_deliveries");
 });
 it("returns the real SDK input/output schemas without invoking the target",()=>{
  expect(schemaFor("store_get_webhook_deliveries",principal(null))).toBeNull();
  const schema=schemaFor("store_get_webhook_deliveries",principal("admin"));
  expect(schema).not.toBeNull();
  expect(JSON.parse(schema!.input_schema_json).properties.limit).toBeDefined();
  expect(JSON.parse(schema!.output_schema_json!).properties.deliveries).toBeDefined();
 });
});
