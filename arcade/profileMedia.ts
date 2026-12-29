export type MediaSlot = "wallpaper" | "song";

// Keep binary files out of localStorage. IndexedDB clones File, including its name and MIME type.
async function mediaRequest(slot: MediaSlot, update?: File | null): Promise<File | null> {
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("ngg.profile", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("media");
      open.onerror = () => reject(open.error);
      open.onblocked = () => {
        open.onsuccess = () => open.result.close();
        reject(new Error("Blocked"));
      };
      open.onsuccess = () => resolve(open.result);
    });
    try {
      return await new Promise<File | null>((resolve, reject) => {
        const tx = db.transaction("media", update === undefined ? "readonly" : "readwrite");
        const files = tx.objectStore("media");
        const read = update === undefined ? files.get(slot) : undefined;
        if (update === null) files.delete(slot);
        else if (update !== undefined) files.put(update, slot);
        // A successful put may still be rolled back by a quota failure.
        tx.oncomplete = () => resolve(read?.result ?? null);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new Error("Storage is full. Try a smaller file.");
    }
    throw new Error("Profile media storage is unavailable in this browser.");
  }
}

export async function loadMedia(slot: MediaSlot): Promise<File | null> {
  return mediaRequest(slot);
}

/** Commit a validated selection, or remove the file when reverting to a preset. */
export async function saveMedia(slot: MediaSlot, file: File | null): Promise<void> {
  await mediaRequest(slot, file);
}

export async function validateMedia(slot: MediaSlot, file: File): Promise<void> {
  const wallpaper = slot === "wallpaper";
  const limit = wallpaper ? 8 : 20;
  if (!file.size) throw new Error("Choose a file that isn’t empty.");
  if (file.size > limit * 1024 * 1024) throw new Error(`Choose a file of ${limit} MB or less.`);

  // Check the header as well as the name. Some browsers report an empty MIME type.
  const bytes = await file
    .slice(0, 12)
    .arrayBuffer()
    .catch(() => null);
  if (!bytes) throw new Error("Couldn’t read this file. Please choose it again.");
  const header = String.fromCharCode(...new Uint8Array(bytes));
  if (wallpaper) {
    if (
      !/\.(jpe?g|png|webp)$/i.test(file.name) ||
      !/^(\xff\xd8\xff|\x89PNG\r\n\x1a\n|RIFF.{4}WEBP)/s.test(header)
    )
      throw new Error("Choose a JPG, PNG or WebP image.");
  } else if (
    !/\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name) ||
    !/^(ID3|\xff[\xe0-\xff]|RIFF.{4}WAVE|OggS|.{4}ftyp)/s.test(header)
  )
    throw new Error("Choose an MP3, WAV, OGG, M4A or AAC song.");

  const media = wallpaper ? new Image() : new Audio();
  const url = URL.createObjectURL(file);
  let timer: number | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error("Loading took too long. Try another file.")), 10000);
      if (media instanceof HTMLImageElement) {
        const invalid = () => reject(new Error("This browser can’t display that image."));
        media.onerror = invalid;
        media.onload = () => {
          if (media.naturalWidth * media.naturalHeight > 25_000_000) {
            reject(new Error("Choose an image up to 25 megapixels."));
          } else media.decode().then(resolve, invalid);
        };
      } else {
        media.preload = "auto";
        media.onerror = () => reject(new Error("This browser can’t play that song."));
        media.oncanplay = () => resolve();
      }
      media.src = url;
    });
  } finally {
    window.clearTimeout(timer);
    media.onerror = media.onload = null;
    media.removeAttribute("src");
    if (media instanceof HTMLAudioElement) {
      media.oncanplay = null;
      media.load();
    }
    URL.revokeObjectURL(url);
  }
}
