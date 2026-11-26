import { describe, expect, it, vi } from "vitest";
import { createMediaActorScope } from "@/lib/store/media-actor-scope";
import type { AuthBootState } from "@/lib/auth-boot";
vi.mock("@/lib/auth-boot", () => ({authBoot:{getState:()=>{throw new Error("fixture state required");}}}));

type State = Pick<AuthBootState,"authConfirmed"|"actorRevision"|"user"|"session">;
function state(actor:string,rev:number,token:string):State {
  return {authConfirmed:true,actorRevision:rev,user:{id:actor},session:{user:{id:actor},access_token:token}} as State;
}
describe("Spec038 Deen/Gallery actor lifecycle", () => {
  it("invalidates old tickets during A-B-A transitions, even before React remounts", async () => {
    let current = state("a",1,"fixture-a");
    const scope = createMediaActorScope("a",1,()=>current);
    scope.activate();
    const ticket=scope.capture();
    let finish!: (v:string)=>void;
    const delayed=scope.call(()=>new Promise<string>(resolve=>{finish=resolve;}));
    current=state("b",2,"fixture-b");
    current=state("a",3,"fixture-a-new");
    expect(scope.isCurrent(ticket)).toBe(false);
    finish("obsolete private feed");
    await expect(delayed).rejects.toThrow(/no longer belongs/);
    expect(()=>scope.capture()).toThrow();
  });
  it("invalidates delayed work on unmount and rejects tickets from a previous lifetime", () => {
    const current=state("a",1,"fixture-a");
    const scope=createMediaActorScope("a",1,()=>current);
    scope.activate();const ticket=scope.capture();scope.dispose();scope.activate();
    expect(scope.isCurrent(ticket)).toBe(false);
    expect(scope.isCurrent()).toBe(true);
  });
  it("permits a confirmed same-actor token refresh and refuses mismatched auth session", () => {
    let current=state("a",1,"fixture-old");
    const scope=createMediaActorScope("a",1,()=>current);
    scope.activate();const ticket=scope.capture();
    current=state("a",1,"fixture-new");
    expect(scope.accessToken(ticket)).toBe("fixture-new");
    current={...current,session:{...current.session!,user:{id:"b"}}} as State;
    expect(scope.isCurrent(ticket)).toBe(false);
  });
});
