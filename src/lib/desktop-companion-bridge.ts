declare global {
  interface Window {
    __unimateDesktop?: boolean;
    unimateDesktopAttach?: (base64: string) => Promise<boolean>;
  }
}

const MAX_BYTES = 20 * 1024 * 1024;

export function decodeDesktopScreenshot(base64: unknown): File {
  if (
    typeof base64 !== "string" ||
    !base64.length ||
    base64.length > Math.ceil(MAX_BYTES / 3) * 4
  ) {
    throw new Error("Capture a smaller area before adding it to chat.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    throw new Error("That screenshot could not be opened.");
  }
  const binary = atob(base64);
  if (binary.length > MAX_BYTES || !binary.startsWith("\x89PNG\r\n\x1a\n")) {
    throw new Error("Choose a PNG screenshot.");
  }
  return new File(
    [Uint8Array.from(binary, (character) => character.charCodeAt(0))],
    "capture.png",
    {
      type: "image/png",
    },
  );
}

// Installed only while the authenticated Pro chat is mounted. This accepts an
// attachment, never a question submission or a request to spend AI usage.
export function installDesktopAttachmentReceiver(
  target: Pick<Window, "unimateDesktopAttach">,
  attach: (file: File) => Promise<boolean>,
) {
  let active = true;
  const receive = async (base64: string) => {
    if (!active) return false;
    try {
      return await attach(decodeDesktopScreenshot(base64));
    } catch {
      return false;
    }
  };
  target.unimateDesktopAttach = receive;
  return () => {
    active = false;
    if (target.unimateDesktopAttach === receive) delete target.unimateDesktopAttach;
  };
}
