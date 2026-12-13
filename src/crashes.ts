// Finds the last crash of an instance and says in plain words what went wrong.
import { open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export type CrashKind = 'mods' | 'memory' | 'mod' | 'graphics' | 'java' | 'crash';
export interface CrashInfo { kind: CrashKind; title: string; detail: string; mods: string[] }
export interface FoundCrash extends CrashInfo { file: string; time: number }

const LIMIT = 2 * 1024 * 1024;

function unique(items: string[]): string[] { return [...new Set(items.map(item => item.trim()).filter(Boolean))].slice(0, 5); }

/** What a crash report or log says, or undefined when it shows no crash. */
export function explainCrash(text: string): CrashInfo | undefined {
  if (/Incompatible mods? (?:found|set)|Mod resolution (?:failed|encountered)/i.test(text)) {
    const lines = text.split(/\r?\n/).filter(line => /requires|which is missing|is incompatible with|conflicts with|breaks/i.test(line) && /^\s*-|Mod '/.test(line));
    return { kind: 'mods', title: 'A mod is missing something or does not fit', detail: lines.length ? unique(lines.map(line => line.replace(/^\s*-\s*/, '').replace(/\s*\[.*$/, ''))).join('\n') : 'Fabric found mods that do not work together. Check the mods of this instance.', mods: [] };
  }
  if (/java\.lang\.OutOfMemoryError/.test(text)) {
    return { kind: 'memory', title: 'Minecraft ran out of memory', detail: 'Give this instance more RAM (Edit in the ⋯ menu). 4 to 6 GB is enough for most modpacks.', mods: [] };
  }
  if (/UnsupportedClassVersionError|requires (?:version [^ ]+ of )?'?Java'?|requires Java \d+/i.test(text)) {
    return { kind: 'java', title: 'A mod needs a newer Java', detail: 'In the Minecraft Launcher, open the installation and leave Java on the bundled (default) runtime.', mods: [] };
  }
  if (/Pixel format not accelerated|GLFW error 65542|WGL: The driver does not appear to support OpenGL|Failed to create (?:the )?(?:OpenGL|GL) context/i.test(text)) {
    return { kind: 'graphics', title: 'The graphics driver could not start Minecraft', detail: 'Update your graphics driver from NVIDIA, AMD or Intel and try again.', mods: [] };
  }
  const mixin = [...text.matchAll(/(?:Mixin apply (?:for mod|failed)[^\n]*?|from mod )([a-z0-9_-]{2,64})/gi)].map(match => match[1]);
  if (mixin.length) {
    const mods = unique(mixin.filter(id => !/^(?:minecraft|java|fabricloader|mixin)$/i.test(id)));
    if (mods.length) return { kind: 'mod', title: `The mod ${mods[0]} broke while starting`, detail: 'Update or remove this mod. It may not fit this Minecraft version.', mods };
  }
  if (/---- Minecraft Crash Report ----/.test(text)) {
    const description = /^Description: (.+)$/m.exec(text)?.[1]?.trim() || 'Minecraft crashed';
    const suspected: string[] = [];
    const block = /Suspected Mods?:\s*([^\n]*)((?:\n\t[^\n]*)*)/i.exec(text);
    if (block) for (const part of (block[1] + block[2]).split(/[\n,]/)) {
      const name = part.replace(/^\s+/, '').replace(/\s*\(.*$/, '').trim();
      if (name && !/^(?:None|Unknown|Minecraft|Fabric Loader)$/i.test(name)) suspected.push(name);
    }
    const mods = unique(suspected);
    return { kind: 'crash', title: description.length > 90 ? `${description.slice(0, 87)}…` : description, detail: mods.length ? `Probably caused by: ${mods.join(', ')}. Try updating or removing it.` : 'Open the report to see the details.', mods };
  }
  return undefined;
}

async function readEnd(file: string): Promise<string> {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, LIMIT);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, size - length);
    return buffer.toString('utf8');
  } finally { await handle.close(); }
}

/** The newest crash in this game folder after `since` (ms), from crash-reports or logs/latest.log. */
export async function findCrash(dir: string, since: number): Promise<FoundCrash | undefined> {
  const candidates: { file: string; time: number }[] = [];
  const reports = path.join(dir, 'crash-reports');
  try {
    for (const name of await readdir(reports)) {
      if (!/^crash-.*\.txt$/i.test(name)) continue;
      const info = await stat(path.join(reports, name)).catch(() => undefined);
      if (info?.isFile() && info.mtimeMs > since) candidates.push({ file: path.join(reports, name), time: info.mtimeMs });
    }
  } catch { /* No reports yet. */ }
  const log = path.join(dir, 'logs', 'latest.log');
  const logInfo = await stat(log).catch(() => undefined);
  if (logInfo?.isFile() && logInfo.mtimeMs > since) candidates.push({ file: log, time: logInfo.mtimeMs });
  for (const candidate of candidates.sort((a, b) => b.time - a.time)) {
    const info = explainCrash(await readEnd(candidate.file).catch(() => ''));
    if (info) return { ...info, ...candidate };
  }
  return undefined;
}
