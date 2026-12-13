import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, lstat, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureMod } from './modrinth';

const NAME = 'NicoClient Fabric 1.21.11';

/** Which official-launcher profile an instance uses. The defaults are the original NicoClient profile. */
export interface ProfileTarget { name: string; game: string; loader: string; /** GB of RAM, or 0/undefined to leave the launcher's choice. */ memory?: number }
const DEFAULT_JAVA_ARGS = '-XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M';

/** Sets or removes only the -Xmx part of a profile's Java arguments; anything else the player added stays. */
export function withMemory(javaArgs: unknown, memory: number | undefined): string | undefined {
  const rest = (typeof javaArgs === 'string' ? javaArgs : '').split(/\s+/).filter(arg => arg && !/^-Xmx/i.test(arg));
  if (!memory) return rest.length ? rest.join(' ') : undefined;
  if (!Number.isInteger(memory) || memory < 1 || memory > 64) throw new Error('Invalid memory setting.');
  return [`-Xmx${memory}G`, ...(rest.length ? rest : DEFAULT_JAVA_ARGS.split(' '))].join(' ');
}
export const DEFAULT_TARGET: ProfileTarget = { name: NAME, game: '1.21.11', loader: '0.20.1' };
function versionId(target: ProfileTarget): string { return `fabric-loader-${target.loader}-${target.game}`; }

export type OfficialLauncher = { kind: 'store' } | { kind: 'exe'; path: string };

// The Microsoft Store app keeps a package folder per user; older installers use Program Files.
export function findOfficialLauncher(env: NodeJS.ProcessEnv = process.env, exists: (file: string) => boolean = existsSync): OfficialLauncher | undefined {
  if (env.LOCALAPPDATA && exists(path.join(env.LOCALAPPDATA, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe'))) return { kind: 'store' };
  for (const base of [env['ProgramFiles(x86)'], env.ProgramFiles]) {
    if (!base) continue;
    const file = path.join(base, 'Minecraft Launcher', 'MinecraftLauncher.exe');
    if (exists(file)) return { kind: 'exe', path: file };
  }
  return undefined;
}

export type ProfileState = 'first-run' | 'missing' | 'ready';

export async function profileState(minecraft: string, name = NAME): Promise<ProfileState> {
  let text: string;
  try { text = await readFile(path.join(minecraft, 'launcher_profiles.json'), 'utf8'); } catch { return 'first-run'; }
  try {
    const profiles = JSON.parse(text).profiles;
    return Object.values(profiles as Record<string, any>).some(profile => profile?.name === name) ? 'ready' : 'missing';
  } catch { return 'missing'; }
}

// The NicoClient JAR is owned by the launcher, so a rebuilt or updated mod simply replaces the old one.
export async function installLocalMod(source: string, mods: string): Promise<void> {
  const info = await stat(source).catch(() => undefined);
  if (!info?.isFile()) throw new Error('The built NicoClient Fabric JAR is missing. Build the Fabric mod first.');
  const target = path.join(mods, path.basename(source));
  if (await lstat(`${target}.disabled`).catch(() => undefined)) throw new Error('The NicoClient mod is disabled. Enable it on the Mods page first.');
  const existing = await lstat(target).catch(() => undefined);
  if (existing && (!existing.isFile() || existing.isSymbolicLink())) throw new Error('The existing NicoClient mod is not a regular file.');
  const hash = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');
  if (existing && hash(await readFile(source)) === hash(await readFile(target))) return;
  const temp = `${target}.${process.pid}.tmp`;
  try { await copyFile(source, temp); await rename(temp, target); }
  catch (error: any) {
    // A running game keeps its mods open, and Windows then refuses to replace them.
    if (['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)) throw new Error('Close Minecraft first, then press PLAY again.');
    throw error;
  } finally { await unlink(temp).catch(() => {}); }
}

// Only adds NicoClient's own profile and files; existing profiles and accounts are left untouched.
export async function setupOfficialProfile(minecraft: string, game: string, modJar: string | undefined, icon?: string, target: ProfileTarget = DEFAULT_TARGET): Promise<void> {
  if (!/^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(target.game) || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(target.loader)) throw new Error('Invalid instance version.');
  const VERSION = versionId(target);
  const profileFile = path.join(minecraft, 'launcher_profiles.json');
  const original = await readFile(profileFile).catch(() => { throw new Error('The official Minecraft Launcher has not been set up yet. Install it, start it once, close it, and press PLAY again.'); });
  const profiles = JSON.parse(original.toString('utf8'));
  if (!profiles.profiles || typeof profiles.profiles !== 'object' || Array.isArray(profiles.profiles)) throw new Error('Unrecognized launcher profile file; it was not changed.');
  // The original profile is found by its name; instance profiles by their own game folder, so renaming an instance just renames its profile.
  const original_ = target.name === NAME;
  const matches = (Object.values(profiles.profiles) as any[]).filter(profile => original_ ? profile?.name === target.name : typeof profile?.gameDir === 'string' && path.resolve(profile.gameDir) === path.resolve(game));
  if (original_ && matches.some(profile => profile.lastVersionId !== VERSION || path.resolve(profile.gameDir || '') !== path.resolve(game))) throw new Error('A different profile already has the NicoClient name; it was not changed.');
  if (matches.length > 1) throw new Error('Multiple NicoClient profiles already exist; none were changed.');

  const response = await fetch(`https://meta.fabricmc.net/v2/versions/loader/${target.game}/${target.loader}/profile/json`, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Fabric profile request failed (HTTP ${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const metadata = JSON.parse(bytes.toString('utf8'));
  if (metadata.id !== VERSION || metadata.inheritsFrom !== target.game || metadata.mainClass !== 'net.fabricmc.loader.impl.launch.knot.KnotClient') throw new Error('Unexpected Fabric profile metadata.');
  const versionDir = path.join(minecraft, 'versions', VERSION);
  await mkdir(versionDir, { recursive: true });
  await writeFile(path.join(versionDir, `${VERSION}.json`), bytes);
  const mods = path.join(game, 'mods');
  await mkdir(mods, { recursive: true });
  await ensureMod(mods, 'P7dR8mSH', /^fabric-api-/i, () => {}, target.game);
  if (modJar) await installLocalMod(modJar, mods);

  // Most recently used profiles come first in the official launcher.
  const now = new Date().toISOString();
  const existing = matches[0];
  const profile = existing || (profiles.profiles[randomUUID().replace(/-/g, '')] = { name: target.name, type: 'custom', created: now, lastVersionId: VERSION, gameDir: game });
  profile.lastUsed = now; profile.name = target.name; profile.lastVersionId = VERSION;
  if (icon) profile.icon = icon;
  const javaArgs = withMemory(profile.javaArgs, target.memory);
  if (javaArgs) profile.javaArgs = javaArgs; else delete profile.javaArgs;
  const temp = path.join(minecraft, `.nicoclient-profile-${randomUUID()}.tmp`);
  try {
    await writeFile(temp, JSON.stringify(profiles, null, 2), { flag: 'wx' });
    if (!original.equals(await readFile(profileFile))) throw new Error('Launcher profiles changed during setup. Close the official launcher and retry.');
    await rename(temp, profileFile);
  } finally { await unlink(temp).catch(() => {}); }
}
