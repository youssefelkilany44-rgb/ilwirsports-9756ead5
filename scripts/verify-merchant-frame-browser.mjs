import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
await mkdir(".qa/omnicommerce-03",{recursive:true});
const entry=".qa/omnicommerce-03/frame-entry.ts";
const output=".qa/omnicommerce-03/frame-bundle.js";
await writeFile(entry,'import { captureVideoFrame } from "../../src/lib/store/capture-video-frame"; globalThis.captureVideoFrame = captureVideoFrame;');
execFileSync(process.platform === "win32" ? "bun.exe" : "bun",["build",entry,"--target","browser","--format","iife","--outfile",output],{stdio:"inherit"});
const code=await readFile(output,"utf8");
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage({viewport:{width:375,height:812}});
  await page.setContent('<canvas width="160" height="90"></canvas><main><h1>Merchant frame QA fixture</h1></main>');
  await page.addScriptTag({content:code});
  const result = await page.evaluate(async () => {
    const canvas=document.querySelector("canvas");
    const ctx=canvas.getContext("2d");
    const paint=(color)=>{ctx.fillStyle=color;ctx.fillRect(0,0,160,90);};
    paint("red");
    const stream=canvas.captureStream(15);
    const recorder=new MediaRecorder(stream,{mimeType:"video/webm;codecs=vp8"});
    const chunks=[];
    const ended=new Promise(resolve=>{recorder.onstop=resolve;});
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.start();
    const start=performance.now();
    while(performance.now()-start<2100){
      paint(performance.now()-start<1000?"red":"blue");
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    recorder.stop();await ended;stream.getTracks().forEach(track=>track.stop());
    const clip=new File(chunks,"fixture.webm",{type:"video/webm"});
    // Chromium MediaRecorder WebM may lack a duration index; seek to end once
    // through a separate video to make the container duration available.
    const frame=await globalThis.captureVideoFrame(clip,1.5);
    const bitmap=await createImageBitmap(frame);
    ctx.drawImage(bitmap,0,0);
    const pixel=Array.from(ctx.getImageData(80,45,1,1).data);
    const bytes=Array.from(new Uint8Array(await frame.arrayBuffer()));
    let rejected=false;
    try{await globalThis.captureVideoFrame(clip,-1);}catch{rejected=true;}
    return {width:bitmap.width,height:bitmap.height,pixel,mime:frame.type,bytes,rejected};
  });
  assert.equal(result.width,160);
  assert.equal(result.height,90);
  assert.equal(result.mime,"image/jpeg");
  assert.ok(result.pixel[2]>200 && result.pixel[0]<50,JSON.stringify(result.pixel));
  assert.ok(result.rejected);
  await mkdir(".qa/omnicommerce-03",{recursive:true});
  await writeFile(".qa/omnicommerce-03/captured-fixture-frame.jpg",Buffer.from(result.bytes));
  await page.screenshot({path:".qa/omnicommerce-03/browser-frame-fixture.png"});
  console.log(JSON.stringify({width:result.width,height:result.height,pixel:result.pixel,mime:result.mime,invalidTimestampRejected:result.rejected}));
} finally {await browser.close();}
