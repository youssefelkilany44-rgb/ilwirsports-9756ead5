import { frameDimensions, frameTimestamp } from "./merchant-artwork";

/** Decode and capture a real video frame in the browser. A single bounded operation,
 * not a durable server-side transcoding job. Never fall back to a fabricated image. */
export async function captureVideoFrame(source: File | string, seconds: number): Promise<File> {
  const video = document.createElement("video");
  const ownUrl = typeof source !== "string" ? URL.createObjectURL(source) : null;
  video.crossOrigin = "anonymous";
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  const deadline = Date.now() + 20000;
  function wait(event: string, ready: () => boolean, start?: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener(event, onReady);
        video.removeEventListener("error", onError);
      };
      const onReady = () => { if (ready()) { cleanup(); resolve(); } };
      const onError = () => { cleanup(); reject(new Error("Video cannot be decoded. Use a supported MP4/WebM file or a source that permits cross-origin frame extraction.")); };
      const timer = setTimeout(() => { cleanup(); reject(new Error("Video frame extraction timed out. Try a shorter local video.")); }, Math.max(1, deadline - Date.now()));
      video.addEventListener(event, onReady);
      video.addEventListener("error", onError);
      try { start?.(); onReady(); } catch (err) { cleanup(); reject(err); }
    });
  }
  try {
    await wait("loadeddata", () => video.readyState >= 2, () => { video.src = ownUrl ?? source as string; video.load(); });
    const time = frameTimestamp(seconds, video.duration);
    if (Math.abs(video.currentTime - time) > 0.001) {
      await wait("seeked", () => !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime-time)<0.1, () => { video.currentTime = time; });
    }
    const {width,height} = frameDimensions(video.videoWidth,video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width=width; canvas.height=height;
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("Browser canvas is unavailable.");
    ctx.drawImage(video,0,0,width,height);
    const blob = await new Promise<Blob>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Frame encoding timed out.")),Math.max(1,deadline-Date.now()));
      try { canvas.toBlob(b=>{clearTimeout(timer); b?.size ? resolve(b) : reject(new Error("Frame encoding failed."));},"image/jpeg",0.9); }
      catch(e){clearTimeout(timer);reject(e);}
    });
    return new File([blob], "video-frame.jpg", {type:"image/jpeg"});
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    if(ownUrl)URL.revokeObjectURL(ownUrl);
  }
}
