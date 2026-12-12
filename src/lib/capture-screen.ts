// One user-selected still image. Never requests audio or sends a network request.
// Call directly from the click handler to preserve browser user activation.
export async function captureScreen(signal: AbortSignal): Promise<File> {
  signal.throwIfAborted();
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error(
      "This browser can’t capture a screen here. Paste or attach a screenshot instead.",
    );
  }
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new AbortController();
  const options = { once: true, signal: listeners.signal };
  const tracks = stream.getTracks();
  let released = false;
  function release() {
    if (released) return;
    released = true;
    tracks.forEach((track) => track.stop());
    video.pause();
    video.srcObject = null;
  }
  try {
    // A chooser can resolve after the account, chat or page has changed.
    signal.throwIfAborted();
    video.srcObject = stream;
    const stopped = new Promise<never>((_, reject) => {
      const onAbort = () => {
        release();
        reject(new DOMException("Capture canceled", "AbortError"));
      };
      const onEnded = () =>
        reject(new Error("Screen sharing stopped before the image was ready. Try again."));
      signal.addEventListener("abort", onAbort, options);
      tracks.forEach((track) => track.addEventListener("ended", onEnded, options));
      window.addEventListener("pagehide", onAbort, options);
      if (!stream.getVideoTracks().some((track) => track.readyState === "live")) onEnded();
      timer = setTimeout(
        () =>
          reject(new Error("The screen image didn’t arrive. Try again, or attach a screenshot.")),
        8000,
      );
    });
    const readFrame = async () => {
      const ready = new Promise<void>((resolve, reject) => {
        video.addEventListener("loadeddata", () => resolve(), options);
        video.addEventListener(
          "error",
          () => reject(new Error("This browser couldn’t read the selected screen.")),
          options,
        );
        if (video.readyState >= 2) resolve();
      });
      await Promise.all([video.play(), ready]);
      signal.throwIfAborted();
      if (!video.videoWidth || !video.videoHeight)
        throw new Error("The selected screen has no image yet. Try again.");
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser couldn’t prepare the screen image.");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      release();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      signal.throwIfAborted();
      if (!blob) throw new Error("The screen image couldn’t be prepared. Try again.");
      return new File([blob], "screen-capture.png", { type: "image/png" });
    };
    return await Promise.race([readFrame(), stopped]);
  } finally {
    clearTimeout(timer);
    listeners.abort();
    release();
  }
}
