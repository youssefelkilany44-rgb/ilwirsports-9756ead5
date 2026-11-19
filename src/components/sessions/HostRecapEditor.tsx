import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { getHostSessionRecap, saveHostSessionRecap } from "@/lib/session-recap-authoring.functions";
import { hostRecapWordCount } from "@/lib/session-recap-authoring-policy";

const messages:Record<string,string>={
  unavailable:"Recap storage could not be reached. Your previous note is unchanged.",
  not_found:"This session is no longer available.",
  not_host:"Only this session's host can publish its match recap.",
  not_public:"This editor is available for public sessions only.",
  cancelled:"Cancelled sessions cannot publish match recaps.",
  not_ended:"The session must actually finish before its recap can be published.",
  conflict:"Another tab changed your recap. Reload it before editing.",
  empty:"Add a factual account of the match.",
  too_short:"Write at least 25 words about what actually happened.",
  too_long:"The recap is too long. Keep it under 3,600 characters.",
  personal_contact:"Remove phone numbers and email addresses before sharing publicly.",
  html_markup:"Use plain text, without HTML or embedded code.",
  no_public_consent:"Confirm that this account is truthful and safe to publish publicly.",
};

export function HostRecapEditor({sessionId}:{sessionId:string}){
  const fetchRecap=useServerFn(getHostSessionRecap);
  const saveRecap=useServerFn(saveHostSessionRecap);
  const [open,setOpen]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [working,setWorking]=useState(false);
  const [note,setNote]=useState("");
  const [expected,setExpected]=useState<string|null>(null);
  const [consent,setConsent]=useState(false);
  const [feedback,setFeedback]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);

  async function openEditor(){
    if(open){setOpen(false);return}
    setOpen(true);
    if(loaded)return;
    setWorking(true);setError(null);
    try{
      const result=await fetchRecap({data:{session_id:sessionId}});
      if(!result.ok){setError(messages[result.reason]??"Could not load this recap.");return}
      setNote(result.text??"");setExpected(result.text);setLoaded(true);
    }catch{setError("Could not load this recap. Try again.");}
    finally{setWorking(false)}
  }
  async function submit(retract=false){
    if(!consent){setError(messages.no_public_consent);return}
    setWorking(true);setError(null);setFeedback(null);
    try{
      const result=await saveRecap({
        data:{session_id:sessionId,text:retract?"":note,expected_text:expected,
          public_consent:true,retract},
      });
      if(!result.ok){setError(messages[result.reason]??"The recap could not be saved.");return}
      const saved=retract?null:note.replace(/\r\n?/g,"\n").trim();
      setExpected(saved);setNote(saved??"");
      setConsent(false);
      setFeedback(result.unchanged?"No changes were needed.":
        retract?"Public recap removed.":"Host match recap saved to the public session review.");
      if(!result.auditRecorded)setFeedback("Recap saved, but its change-log acknowledgement is unavailable.");
    }catch{setError("The recap could not be confirmed. Reload before trying again.");}
    finally{setWorking(false)}
  }
  const words=hostRecapWordCount(note);
  return (
    <section aria-label="Host match recap" className="rounded-2xl border border-emerald-core/30 bg-gradient-onyx p-4">
      <button type="button" onClick={()=>void openEditor()} disabled={working}
        aria-expanded={open}
        className="w-full text-left font-display text-sm font-bold text-pearl">
        {open?"Close match recap editor":"Write a real match recap"}
      </button>
      <p className="mt-1 text-xs text-mist">
        Tell players what actually happened. Only you can author this public note;
        AI cannot invent it. A recap alone does not guarantee search indexing.
      </p>
      {open&&(
        <div className="mt-4 space-y-3">
          {working&&!loaded&&<p role="status" className="text-xs text-mist">Reading your recap…</p>}
          {loaded&&(
            <>
              <label htmlFor="host-recap-text" className="block text-xs font-semibold text-pearl">
                Your own public match report
              </label>
              <textarea id="host-recap-text" value={note} maxLength={3600} rows={7}
                onChange={e=>setNote(e.target.value)} disabled={working}
                placeholder="Describe the game you hosted, what you personally observed, and useful verified details. Do not include private player contact details or invented results."
                className="w-full resize-y rounded-xl border border-border bg-background/70 p-3 text-sm text-pearl focus:border-emerald-core focus:outline-none"/>
              <p className="text-xs text-mist">{words} words · up to 3,600 characters.
                A substantial, original host account of 150+ words can help quality,
                but additional review and photo evidence is still required.</p>
              <label className="flex items-start gap-2 text-xs leading-relaxed text-pearl">
                <input type="checkbox" checked={consent} disabled={working}
                  onChange={e=>setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0"/>
                I am the actual host. I confirm this is my truthful account, contains no
                private contact information, and may be shown publicly on this session's recap page.
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" disabled={working||!consent||words<25}
                  onClick={()=>void submit(false)}
                  className="rounded-full bg-emerald-core px-4 py-2 text-xs font-bold text-background disabled:opacity-45">
                  {working?"Saving…":"Publish host recap"}
                </button>
                {expected!==null&&(
                  <button type="button" disabled={working||!consent}
                    onClick={()=>{if(window.confirm("Remove your public recap?"))void submit(true)}}
                    className="rounded-full border border-border px-4 py-2 text-xs text-pearl disabled:opacity-45">
                    Remove public recap
                  </button>
                )}
                <Link to="/sessions/$sessionId/review" params={{sessionId}}
                  className="text-xs font-semibold text-emerald-glow underline underline-offset-2">
                  Read public recap
                </Link>
              </div>
            </>
          )}
          {error&&<p role="alert" className="text-xs text-rose-200">{error}</p>}
          {feedback&&<p role="status" className="text-xs text-emerald-glow">{feedback}</p>}
        </div>
      )}
    </section>
  );
}
