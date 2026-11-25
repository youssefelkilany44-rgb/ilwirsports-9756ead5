// @vitest-environment node
import { describe, expect, it } from "vitest";
import mcp from "@/lib/mcp/index";
import { omniRegisteredSnapshot, getVisibleOmniTools } from "@/lib/mcp/domains/registry";
import { agent2CommerceModule } from "@/lib/mcp/domains/agent2-commerce";

describe("Integrated Agent02 MCP registration", () => {
  const names=agent2CommerceModule.tools.map(x=>x.tool.name);
  it("registers each exact handler once with its explicit confirmation and risk contract",()=>{
    const catalog=omniRegisteredSnapshot();
    for(const contract of agent2CommerceModule.tools){
      expect(mcp.tools.filter(x=>x.name===contract.tool.name)).toHaveLength(1);
      expect(catalog.filter(x=>x.name===contract.tool.name)).toHaveLength(1);
      expect(catalog.find(x=>x.name===contract.tool.name)).toMatchObject({risk:contract.risk,confirmation:contract.confirmation,idempotency:contract.idempotency,audience:contract.audience});
    }
  });
  it("restricts inventory, tax and order tools to store roles and payment configuration to administrators",()=>{
    const catalog=omniRegisteredSnapshot();
    for(const role of [null,"moderator","tournament_manager"]){
      const visible=getVisibleOmniTools(catalog,{authenticated:true,staffRole:role,isHost:true});
      expect(visible.filter(t=>names.includes(t.name))).toEqual([]);
    }
    const paymentOnly=["store_get_payment_settings","store_manage_payment_configuration","store_get_payment_settings_history"];
    const managerExpected=names.filter(name=>!paymentOnly.includes(name)).sort();
    const manager=getVisibleOmniTools(catalog,{authenticated:true,staffRole:"store_manager"});
    expect(manager.filter(t=>names.includes(t.name)).map(t=>t.name).sort()).toEqual(managerExpected);
    expect(manager.filter(t=>paymentOnly.includes(t.name))).toEqual([]);
    for(const role of ["admin","super_admin"]){
      const visible=getVisibleOmniTools(catalog,{authenticated:true,staffRole:role});
      expect(visible.filter(t=>names.includes(t.name)).map(t=>t.name).sort()).toEqual([...names].sort());
    }
    expect(getVisibleOmniTools(catalog,{authenticated:false,staffRole:null}).filter(t=>names.includes(t.name))).toEqual([]);
  });
});
