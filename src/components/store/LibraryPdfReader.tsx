import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { authBoot } from "@/lib/auth-boot";
import { fetchLibraryPdf } from "@/lib/store/library-reader";
import { BookOpen, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";

const CONTROL="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg border border-border px-3 text-sm font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold disabled:opacity-40";

export function LibraryPdfReader({entitlementId,title,actor,revision,onClose}:{
  entitlementId:string; title:string;actor:string;revision:number;onClose:()=>void;
}) {
  const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null);
  const [loadError,setLoadError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [page,setPage]=useState(1);
  const [zoom,setZoom]=useState(1);
  const [textMode,setTextMode]=useState(false);
  const [text,setText]=useState("");
  const [rendering,setRendering]=useState(true);
  const [pageError,setPageError]=useState(false);
  const [width,setWidth]=useState(320);
  const area=useRef<HTMLDivElement>(null);
  const canvasHost=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const abort=new AbortController();
    let task:PDFDocumentLoadingTask|undefined;
    setPdf(null);setLoadError(false);setPage(1);setText("");setRendering(true);
    void (async()=>{
      try{
        const bytes=await fetchLibraryPdf({entitlementId,actor,revision,signal:abort.signal,current:()=>authBoot.getState()});
        const [engine,worker]=await Promise.all([import("pdfjs-dist"),import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
        if(abort.signal.aborted)return;
        // Use the locally bundled worker. No external viewer, scripting manager,
        // annotation links, embedded forms, or active HTML from the document.
        engine.GlobalWorkerOptions.workerSrc=worker.default;
        task=engine.getDocument({data:bytes,enableXfa:false,maxImageSize:12_000_000,disableAutoFetch:true,useWasm:false});
        const loaded=await task.promise;
        if(!abort.signal.aborted)setPdf(loaded);
      }catch{
        if(!abort.signal.aborted){setLoadError(true);setRendering(false);}
      }
    })();
    return()=>{abort.abort();if(task)void task.destroy().catch(()=>undefined);};
  },[entitlementId,actor,revision,retry]);

  useEffect(()=>{
    const element=area.current;if(!element)return;
    const update=()=>setWidth(Math.max(160,Math.floor(element.clientWidth-24)));
    update();
    if(typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(update);observer.observe(element);
    return()=>observer.disconnect();
  },[pdf,loadError]);

  useEffect(()=>{
    if(!pdf)return;
    let active=true;
    let task:RenderTask|undefined;
    const host=canvasHost.current;
    host?.replaceChildren();
    setRendering(true);setPageError(false);setText("");
    void(async()=>{
      try{
        const entry=await pdf.getPage(page);
        if(!active)return;
        if(textMode){
          const content=await entry.getTextContent();
          if(active)setText(content.items.map(item=>"str" in item?item.str+(item.hasEOL?"\n":" "):"").join("").trim());
        }else{
          const base=entry.getViewport({scale:1});
          if(!Number.isFinite(base.width)||!Number.isFinite(base.height)||base.width<=0||base.height<=0)throw new Error("page_unavailable");
          // Fit the current viewport, cap both zoom and rendered pixel area.
          const scale=Math.min(width*zoom/base.width,3,Math.sqrt(5_000_000/(base.width*base.height)),3200/Math.max(base.width,base.height));
          const viewport=entry.getViewport({scale});
          const canvas=document.createElement("canvas");
          canvas.width=Math.max(1,Math.floor(viewport.width));
          canvas.height=Math.max(1,Math.floor(viewport.height));
          canvas.setAttribute("role","img");canvas.setAttribute("aria-label","Page "+page+" of "+pdf.numPages);
          canvas.className="mx-auto block max-w-none bg-white shadow";
          task=entry.render({canvas,viewport,annotationMode:0}); // AnnotationMode.DISABLE
          await task.promise;
          if(active)host?.replaceChildren(canvas);
        }
        if(active)setRendering(false);
      }catch{if(active){setPageError(true);setRendering(false);}}
    })();
    return()=>{active=false;task?.cancel();host?.replaceChildren();};
  },[pdf,page,width,zoom,textMode]);

  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogContent className="flex h-[min(94dvh,850px)] w-[calc(100%-1rem)] max-w-4xl flex-col gap-3 overflow-hidden p-3 sm:p-5 [&>button:last-child]:min-h-11 [&>button:last-child]:min-w-11 [&>button:last-child]:grid [&>button:last-child]:place-items-center">
      <div className="min-w-0 pr-8">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold"><BookOpen className="h-4 w-4"/> ILWIR reader</p>
        <DialogTitle className="mt-1 truncate font-display text-lg">{title}</DialogTitle>
        <DialogDescription className="mt-1 text-xs">Read privately in your library without using a download allowance.</DialogDescription>
      </div>
      {pdf&&<div className="flex flex-wrap items-center justify-between gap-2 border-y border-border py-2">
        <div className="flex items-center gap-1">
          <button className={CONTROL} type="button" aria-label="Previous page" disabled={page<=1} onClick={()=>setPage(n=>Math.max(1,n-1))}><ChevronLeft className="h-4 w-4"/></button>
          <span role="status" className="px-1 text-xs tabular-nums">Page {page} / {pdf.numPages}</span>
          <button className={CONTROL} type="button" aria-label="Next page" disabled={page>=pdf.numPages} onClick={()=>setPage(n=>Math.min(pdf.numPages,n+1))}><ChevronRight className="h-4 w-4"/></button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {!textMode&&<>
            <button className={CONTROL} type="button" aria-label="Zoom out" disabled={zoom<=0.75} onClick={()=>setZoom(z=>Math.max(.75,z-.25))}><Minus className="h-4 w-4"/></button>
            <button className={CONTROL} type="button" onClick={()=>setZoom(1)} aria-label="Fit width">{Math.round(zoom*100)}%</button>
            <button className={CONTROL} type="button" aria-label="Zoom in" disabled={zoom>=2} onClick={()=>setZoom(z=>Math.min(2,z+.25))}><Plus className="h-4 w-4"/></button>
          </>}
          <button className={CONTROL} type="button" aria-pressed={textMode} onClick={()=>setTextMode(v=>!v)}>{textMode?"Page view":"Text view"}</button>
        </div>
      </div>}
      <div ref={area} className="relative min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-muted/20 p-3">
        {loadError?<div role="alert" className="p-5 text-center">
          <p>We couldn't open this PDF. Your download allowance has not changed.</p>
          <button type="button" className={CONTROL+" mt-3"} onClick={()=>setRetry(n=>n+1)}>Try again</button>
        </div>:<>
          {rendering&&<p role="status" className="p-3 text-center text-sm text-muted-foreground">Preparing your page…</p>}
          {pageError&&<p role="alert" className="p-3 text-sm">This page could not be displayed. Try text view or another page.</p>}
          {textMode&&!rendering&&!pageError?<div dir="auto" className="mx-auto max-w-2xl whitespace-pre-wrap break-words text-base leading-relaxed text-foreground">{text||"No selectable text on this page. Switch to page view."}</div>:null}
          <div ref={canvasHost} className={textMode?"hidden":"min-w-0"} />
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}
