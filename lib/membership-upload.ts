// Rules for the signed membership form upload, shared by the /join form (browser) and its API route.

/** The blank form people download, fill in and sign. */
export const MEMBERSHIP_FORM_PDF = "/forms/eko-club-louisiana-membership-application.pdf";

export const MAX_FILES = 3;
/** All files together. Vercel accepts request bodies up to 4.5 MB; this leaves room for the other fields. */
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

/** What the file picker offers: PDF, Word, and photos or scans of the pages. */
export const ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*";

const EXTENSIONS = /\.(pdf|docx?|jpe?g|png|webp|heic|heif)$/i;

/** Quick browser-side check by name or type; the server checks the file's actual contents. */
export const looksAccepted = (file: { name: string; type: string }) =>
  EXTENSIONS.test(file.name) || file.type === "application/pdf" || file.type.startsWith("image/");

export const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export interface FileKind {
  ext: string;
  type: string;
}

/**
 * Identifies a file by its first bytes, so only real documents and photos are emailed on, whatever
 * the file is called. Returns null for anything else.
 */
export function sniffFile(bytes: Uint8Array): FileKind | null {
  const at = (offset: number, ...values: number[]) => values.every((v, i) => bytes[offset + i] === v);
  const ascii = (offset: number, text: string) => at(offset, ...Array.from(text, (c) => c.charCodeAt(0)));
  if (ascii(0, "%PDF-")) return { ext: "pdf", type: "application/pdf" };
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", type: "image/jpeg" };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: "png", type: "image/png" };
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return { ext: "webp", type: "image/webp" };
  if (ascii(4, "ftyp") && ["heic", "heix", "heim", "heis", "mif1", "msf1"].some((brand) => ascii(8, brand))) {
    return { ext: "heic", type: "image/heic" };
  }
  // Word: .docx is a zip with a word/ folder (named in the zip's directory at the end of the file);
  // .doc is the older compound file format.
  const latin1 = (part: Uint8Array) => new TextDecoder("latin1").decode(part);
  if (at(0, 0x50, 0x4b, 0x03, 0x04) && (latin1(bytes.subarray(0, 65536)) + latin1(bytes.subarray(-65536))).includes("word/")) {
    return { ext: "docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  }
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return { ext: "doc", type: "application/msword" };
  return null;
}
