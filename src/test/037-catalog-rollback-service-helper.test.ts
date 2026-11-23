import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server",()=>({ supabaseAdmin:{ rpc }}));
import { executeStaffCatalogRollback } from "@/lib/store/catalog-rollback.server";

const actor="55555555-5555-4555-8555-555555555555";
const version="44444444-4444-4444-8444-444444444444";
const valid={ok:true,restored:true,inventory_preserved:true,variant_set_checked:true,
  active_version_id:version};
describe("Spec037 server rollback operation is service-role-only and receipt-bound",()=>{
  beforeEach(()=>rpc.mockReset());
  it("sends only verified actor and version to the protected database function",async()=>{
    rpc.mockResolvedValue({data:valid,error:null});
    const result=await executeStaffCatalogRollback({actorUserId:actor,versionId:version});
    expect(result).toEqual(valid);
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("rollback_store_version_as_staff",{
      _actor_user_id:actor,_version_id:version,
    });
  });
  it("normalizes alphabetic uppercase UUID input before RPC and receipt comparisons",async()=>{
    const actorLetters="a5555555-5555-4555-8555-5555555555af";
    const versionLetters="b4444444-4444-4444-8444-4444444444ba";
    const upperVersion=versionLetters.toUpperCase();
    const upperActor=actorLetters.toUpperCase();
    expect(upperVersion).not.toBe(versionLetters);
    expect(upperActor).not.toBe(actorLetters);
    rpc.mockResolvedValue({data:{...valid,active_version_id:versionLetters},error:null});
    const result=await executeStaffCatalogRollback({
      actorUserId:upperActor,versionId:upperVersion,
    });
    expect(result.active_version_id).toBe(versionLetters);
    expect(rpc).toHaveBeenCalledWith("rollback_store_version_as_staff",{
      _actor_user_id:actorLetters,_version_id:versionLetters,
    });
  });
  it("never calls the privileged database with invalid IDs",async()=>{
    await expect(executeStaffCatalogRollback({actorUserId:"guest",versionId:version}))
      .rejects.toThrow("CATALOG_ROLLBACK_INVALID_ACTOR_OR_VERSION");
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([
    null,
    {ok:true},
    {...valid,inventory_preserved:false},
    {...valid,active_version_id:"66666666-6666-4666-8666-666666666666"},
    {...valid,variant_set_checked:false},
  ])("refuses incomplete/spoofed rollback receipts (%s)",async data=>{
    rpc.mockResolvedValue({data,error:null});
    await expect(executeStaffCatalogRollback({actorUserId:actor,versionId:version}))
      .rejects.toThrow("CATALOG_ROLLBACK_RECEIPT_INCOMPLETE");
  });
  it("propagates database failure instead of reporting success",async()=>{
    rpc.mockResolvedValue({data:null,error:{message:"CATALOG_ROLLBACK_STOCK_BUSY_RETRY"}});
    await expect(executeStaffCatalogRollback({actorUserId:actor,versionId:version}))
      .rejects.toThrow("CATALOG_ROLLBACK_STOCK_BUSY_RETRY");
  });
});
