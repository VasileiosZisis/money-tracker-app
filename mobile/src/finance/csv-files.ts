import type { File as LocalFile } from "expo-file-system";
import { uuid } from "expo";
import { Platform } from "react-native";

const exportCache = "cashcontour-csv-exports";
const handoffLifetimeMs = 30 * 60 * 1_000;
const active = new Set<string>();

export const csvChunkBytes = 1024 * 1_024;
export const csvFileBytes = 32 * csvChunkBytes;

export type SelectedCsv = { file: LocalFile; name: string; mimeType: string; release: () => void };

export async function uploadCsvStream(stream: ReadableStream<Uint8Array>, limit: number, signal: AbortSignal,
  send: (position: number, bytes: Uint8Array) => Promise<void>) {
  const reader = stream.getReader();
  let position = 0;
  let offset = 0;
  let total = 0;
  const buffer = new Uint8Array(csvChunkBytes);
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) throw new Error("File read cancelled");
    for (;;) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw new Error("File read cancelled");
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error("CSV bytes exceeded");
      let start = 0;
      while (start < value.length) {
        const end = Math.min(value.length, start + buffer.length - offset);
        buffer.set(value.subarray(start, end), offset);
        offset += end - start;
        start = end;
        if (offset === buffer.length) {
          await send(position++, buffer);
          offset = 0;
        }
      }
    }
    if (!total) throw new Error("Empty CSV file");
    if (offset) await send(position, buffer.subarray(0, offset));
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export async function pickCsvFile(): Promise<SelectedCsv | null> {
  const [picker, { Directory, File, Paths }] = await Promise.all([import("expo-document-picker"), import("expo-file-system")]);
  const result = await picker.getDocumentAsync({ copyToCacheDirectory: false, multiple: false });
  if (result.canceled) return null;
  const [asset] = result.assets;
  const file = new File(asset.uri);
  const inbox = file.parentDirectory;
  // UIKit imports a copy. Only remove it if the path proves it is in this app's temporary Inbox.
  const temporary = new Directory(Paths.document.parentDirectory, "tmp");
  const ownCopy = Platform.OS === "ios" && inbox.parentDirectory.uri === temporary.uri && /(?:^|-)Inbox$/.test(inbox.name);
  if (ownCopy) active.add(file.uri);
  return { file, name: asset.name, mimeType: asset.mimeType ?? "", release: () => {
    if (!ownCopy) return;
    active.delete(file.uri);
    if (file.exists) file.delete();
  } };
}

export async function sweepCsvFiles(now = Date.now()) {
  const { Directory, File, Paths } = await import("expo-file-system");
  if (Platform.OS === "ios") {
    const temporary = new Directory(Paths.document.parentDirectory, "tmp");
    for (const inbox of temporary.exists ? temporary.list() : []) {
      if (!(inbox instanceof Directory) || !/(?:^|-)Inbox$/.test(inbox.name)) continue;
      for (const file of inbox.list()) {
        if (file instanceof File && !active.has(file.uri) && now - (file.lastModified ?? 0) >= handoffLifetimeMs) file.delete();
      }
    }
  }
  const root = new Directory(Paths.cache, exportCache);
  if (!root.exists) return;
  for (const entry of root.list()) {
    if (!(entry instanceof Directory) || active.has(entry.uri)) continue;
    const match = /^(working|shared)-(\d+)-[0-9a-f-]{36}$/.exec(entry.name);
    if (match && (match[1] === "working" || now - Number(match[2]) >= handoffLifetimeMs)) entry.delete();
  }
}

export async function shareCsvExport(month: string, chunks: readonly Uint8Array[], signal: AbortSignal) {
  const [{ Directory, File, Paths }, sharing] = await Promise.all([import("expo-file-system"), import("expo-sharing")]);
  if (!(await sharing.isAvailableAsync())) throw new Error("File sharing is unavailable");
  if (signal.aborted) return;
  await sweepCsvFiles();
  const root = new Directory(Paths.cache, exportCache);
  root.create({ intermediates: true, idempotent: true });
  const id = uuid.v4();
  const working = new Directory(root, `working-${Date.now()}-${id}`);
  working.create();
  const workingUri = working.uri;
  active.add(workingUri);
  const name = `transactions-${month}.csv`;
  let handedOff = false;
  try {
    const file = new File(working, name);
    file.create();
    const writer = file.writableStream().getWriter();
    try {
      for (const chunk of chunks) {
        if (signal.aborted) break;
        await writer.write(chunk);
      }
      await writer.close();
    } finally { writer.releaseLock(); }
    if (signal.aborted) return;
    const shared = new Directory(root, `shared-${Date.now()}-${id}`);
    active.add(shared.uri);
    try {
      await working.move(shared);
      if (signal.aborted) return;
      // The chooser can return before the receiving app finishes reading its content URI.
      handedOff = true;
      await sharing.shareAsync(new File(shared, name).uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: "Export CSV" });
    } finally {
      active.delete(shared.uri);
      if (!handedOff && shared.exists) shared.delete();
      if (handedOff) setTimeout(() => { void sweepCsvFiles().catch(() => {}); }, handoffLifetimeMs);
    }
  } finally {
    active.delete(workingUri);
    if (!handedOff && working.exists) working.delete();
  }
}

export async function saveCsvExport(month: string, chunks: readonly Uint8Array[], length: number, signal: AbortSignal) {
  const { Directory } = await import("expo-file-system");
  const destination = await Directory.pickDirectoryAsync().catch((error: unknown) => {
    if (error instanceof Error && /cancel/i.test(error.message)) return null;
    throw error;
  });
  if (!destination || signal.aborted) return false;
  const prefix = `transactions-${month}`;
  const names = new Set(destination.list().map((entry) => entry.name));
  let suffix = 0;
  while (names.has(`${prefix}${suffix ? ` (${suffix})` : ""}.csv`)) suffix++;
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const file = destination.createFile(`${prefix}${suffix ? ` (${suffix})` : ""}.csv`, "text/csv");
  try { await file.write(bytes); }
  catch (error) {
    // Only the just-created destination is eligible for cleanup. Keep a complete file even if the provider reports an error.
    try { if (file.exists && file.size !== length) file.delete(); } catch { /* The provider controls cleanup at its destination. */ }
    throw error;
  }
  return true;
}
