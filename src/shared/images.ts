// Pictures and GIFs in scripts. The Rust side keeps each one as a file (see images.rs);
// this loads them as blob URLs, once per window, and builds the blocks the script shows them in.

import { invoke } from "@tauri-apps/api/core";
import type { ScriptImage } from "./types";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const EXT_FOR_TYPE: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

/** A file the picture button, paste or drop can add. */
export const isPicture = (f: File) => f.type in EXT_FOR_TYPE || /\.(png|jpe?g|gif|webp)$/i.test(f.name);
export const PICTURE_ACCEPT = ".png,.jpg,.jpeg,.gif,.webp";

/** Saves the picture into the app's images folder and returns its file name. */
export async function savePicture(f: File): Promise<string> {
  const ext = EXT_FOR_TYPE[f.type] ?? f.name.split(".").pop()?.toLowerCase() ?? "";
  const bytes = new Uint8Array(await f.arrayBuffer());
  return invoke<string>("image_save", bytes, { headers: { "x-ext": ext } });
}

const urls = new Map<string, Promise<string>>();
export function pictureUrl(file: string): Promise<string> {
  let url = urls.get(file);
  if (!url) {
    const type = MIME[file.split(".").pop() ?? ""] ?? "";
    url = invoke<ArrayBuffer>("image_read", { file }).then((buf) => URL.createObjectURL(new Blob([buf], { type })));
    url.catch(() => urls.delete(file));
    urls.set(file, url);
  }
  return url;
}

/** Size, place and transparency, as CSS variables on the block (see .img-block in the CSS). */
export function stylePicture(block: HTMLElement, img: ScriptImage) {
  block.dataset.align = img.align;
  block.style.setProperty("--img-w", `${img.width}%`);
  block.style.setProperty("--img-o", String(img.opacity / 100));
}

/** Fills a picture block from `renderScript`. Returns the frame the picture sits in. */
export function fillPicture(block: HTMLElement, img: ScriptImage | undefined): HTMLElement | null {
  if (!img) {
    block.classList.add("missing");
    block.textContent = "Picture not found";
    return null;
  }
  stylePicture(block, img);
  const frame = document.createElement("span");
  frame.className = "img-frame";
  const pic = document.createElement("img");
  pic.alt = "";
  pic.draggable = false;
  frame.appendChild(pic);
  block.appendChild(frame);
  pictureUrl(img.file)
    .then((u) => (pic.src = u))
    .catch(() => {
      block.classList.add("missing");
      block.textContent = "Picture not found";
    });
  return frame;
}
