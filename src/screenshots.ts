// Screenshots of every instance, for the launcher's gallery.
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';

export interface ShotInfo { instance: string; name: string; time: number; size: number }

export function safeShotName(value: unknown): string {
  if (typeof value !== 'string' || value.length > 200 || !/^[^<>:"/\\|?*\x00-\x1f]+\.png$/i.test(value) || value.startsWith('.')) throw new Error('Invalid screenshot name.');
  return value;
}

/** The file of one screenshot, checked to be a regular PNG directly in that folder. */
export async function shotPath(folder: string, name: unknown): Promise<string> {
  const file = path.join(folder, safeShotName(name));
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('That screenshot is gone.');
  return file;
}

/** Newest first, at most `limit` across all folders. */
export async function listShots(folders: { instance: string; folder: string }[], limit = 300): Promise<ShotInfo[]> {
  const all: ShotInfo[] = [];
  for (const { instance, folder } of folders) {
    let names: string[] = [];
    try { names = await readdir(folder); } catch { continue; }
    for (const name of names) {
      if (!/\.png$/i.test(name) || name.startsWith('.')) continue;
      const stat = await lstat(path.join(folder, name)).catch(() => undefined);
      if (stat?.isFile() && !stat.isSymbolicLink()) all.push({ instance, name, time: stat.mtimeMs, size: stat.size });
    }
  }
  return all.sort((a, b) => b.time - a.time).slice(0, limit);
}
