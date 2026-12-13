// Instances: separate game folders, each with its own Minecraft version, mods, packs and settings.
// The first instance is the original NicoClient folder, so nothing moves for existing players.
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gameVersion } from './modrinth';

export const MAIN_ID = 'main';
/** The Minecraft version the NicoClient mod is built for. Other versions get Fabric and Modrinth mods only. */
export const NICO_GAME = '1.21.11';
export const NICO_LOADER = '0.20.1';
const COLORS = 8;
const MAX_INSTANCES = 40;

export interface Instance {
  id: string;
  name: string;
  game: string;
  loader: 'fabric';
  loaderVersion: string;
  color: number;
  created: string;
  lastPlayed?: string;
  /** Gigabytes of RAM for the game, or 0 to let the official launcher decide. */
  memory?: number;
}
export const MEMORY_CHOICES = [0, 2, 3, 4, 6, 8, 12, 16];
function memory(value: unknown): number {
  if (value === undefined || value === null) return 0;
  if (typeof value !== 'number' || !MEMORY_CHOICES.includes(value)) throw new Error('Invalid memory setting.');
  return value;
}
interface Store { selected: string; instances: Instance[] }

function storeFile(root: string): string { return path.join(root, 'instances.json'); }

function mainInstance(): Instance {
  return { id: MAIN_ID, name: 'NicoClient', game: NICO_GAME, loader: 'fabric', loaderVersion: NICO_LOADER, color: 0, created: new Date(0).toISOString() };
}

export function cleanName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Give the instance a name.');
  const name = value.replace(/[\x00-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Give the instance a name.');
  if (name.length > 32) throw new Error('Instance names can have at most 32 characters.');
  return name;
}
function loaderVersion(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value)) throw new Error('Invalid Fabric Loader version.');
  return value;
}
function validId(value: unknown): value is string { return typeof value === 'string' && (value === MAIN_ID || /^[a-f0-9]{12}$/.test(value)); }

/** Reads the instance list. A missing or damaged file falls back to the main instance alone. */
export async function readStore(root: string): Promise<Store> {
  let raw: any;
  try { raw = JSON.parse(await readFile(storeFile(root), 'utf8')); } catch { raw = {}; }
  const instances: Instance[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.instances) ? raw.instances : []) {
    try {
      if (!validId(item?.id) || seen.has(item.id)) continue;
      const instance: Instance = item.id === MAIN_ID
        ? { ...mainInstance(), name: cleanName(item.name ?? 'NicoClient'), color: Number.isInteger(item.color) ? Math.abs(item.color) % COLORS : 0 }
        : { id: item.id, name: cleanName(item.name), game: gameVersion(item.game), loader: 'fabric', loaderVersion: loaderVersion(item.loaderVersion), color: Number.isInteger(item.color) ? Math.abs(item.color) % COLORS : 0, created: typeof item.created === 'string' ? item.created : new Date().toISOString() };
      if (typeof item.lastPlayed === 'string') instance.lastPlayed = item.lastPlayed;
      try { const gb = memory(item.memory); if (gb) instance.memory = gb; } catch { /* Ignored: back to automatic. */ }
      instances.push(instance); seen.add(instance.id);
    } catch { /* A broken entry is left out rather than breaking the launcher. */ }
  }
  if (!seen.has(MAIN_ID)) instances.unshift(mainInstance());
  const selected = typeof raw.selected === 'string' && seen.has(raw.selected) ? raw.selected : MAIN_ID;
  return { selected, instances };
}

async function writeStore(root: string, store: Store): Promise<void> {
  await mkdir(root, { recursive: true });
  const temp = path.join(root, `.instances-${randomBytes(6).toString('hex')}.tmp`);
  try { await writeFile(temp, JSON.stringify(store, null, 2), { flag: 'wx' }); await rename(temp, storeFile(root)); }
  finally { await unlink(temp).catch(() => {}); }
}

// One change at a time, so two quick clicks never lose an update.
let queue: Promise<unknown> = Promise.resolve();
function change<T>(root: string, edit: (store: Store) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => { const store = await readStore(root); const result = await edit(store); await writeStore(root, store); return result; });
  queue = run.catch(() => {});
  return run;
}

export function instanceDirectory(root: string, instance: Pick<Instance, 'id'>): string {
  if (!validId(instance.id)) throw new Error('Invalid instance.');
  return instance.id === MAIN_ID ? root : path.join(root, 'instances', instance.id);
}
export async function ensureInstanceDirectories(root: string, instance: Instance): Promise<string> {
  const dir = instanceDirectory(root, instance);
  for (const sub of ['mods', 'config', 'resourcepacks', 'shaderpacks', 'logs']) await mkdir(path.join(dir, sub), { recursive: true });
  const mods = await lstat(path.join(dir, 'mods'));
  if (!mods.isDirectory() || mods.isSymbolicLink()) throw new Error('The instance mods folder must be a real folder.');
  return dir;
}

export async function getInstance(root: string, id?: unknown): Promise<Instance> {
  const store = await readStore(root);
  const wanted = id === undefined ? store.selected : id;
  const found = store.instances.find(item => item.id === wanted);
  if (!found) throw new Error('That instance no longer exists.');
  return found;
}

export async function createInstance(root: string, options: { name: unknown; game: unknown; loaderVersion: unknown; color?: unknown }): Promise<Instance> {
  const instance: Instance = {
    id: randomBytes(6).toString('hex'), name: cleanName(options.name), game: gameVersion(options.game), loader: 'fabric',
    loaderVersion: loaderVersion(options.loaderVersion), color: Number.isInteger(options.color) ? Math.abs(options.color as number) % COLORS : 1,
    created: new Date().toISOString()
  };
  await change(root, store => {
    if (store.instances.length >= MAX_INSTANCES) throw new Error(`You can have up to ${MAX_INSTANCES} instances.`);
    if (store.instances.some(item => item.name.toLowerCase() === instance.name.toLowerCase())) throw new Error('Another instance already has this name.');
    store.instances.push(instance); store.selected = instance.id;
  });
  await ensureInstanceDirectories(root, instance);
  return instance;
}

export function selectInstance(root: string, id: unknown): Promise<Instance> {
  return change(root, store => {
    const found = store.instances.find(item => item.id === id);
    if (!found) throw new Error('That instance no longer exists.');
    store.selected = found.id; return found;
  });
}

export function editInstance(root: string, id: unknown, edits: { name?: unknown; color?: unknown; memory?: unknown }): Promise<Instance> {
  return change(root, store => {
    const found = store.instances.find(item => item.id === id);
    if (!found) throw new Error('That instance no longer exists.');
    if (edits.name !== undefined) {
      const name = cleanName(edits.name);
      if (store.instances.some(item => item !== found && item.name.toLowerCase() === name.toLowerCase())) throw new Error('Another instance already has this name.');
      found.name = name;
    }
    if (edits.color !== undefined) {
      if (!Number.isInteger(edits.color)) throw new Error('Invalid color.');
      found.color = Math.abs(edits.color as number) % COLORS;
    }
    if (edits.memory !== undefined) {
      const gb = memory(edits.memory);
      if (gb) found.memory = gb; else delete found.memory;
    }
    return found;
  });
}

export function markPlayed(root: string, id: string): Promise<void> {
  return change(root, store => { const found = store.instances.find(item => item.id === id); if (found) found.lastPlayed = new Date().toISOString(); });
}

/** Removes an instance from the list and returns its folder, which the caller moves to the Recycle Bin. */
export function forgetInstance(root: string, id: unknown): Promise<string> {
  return change(root, store => {
    if (id === MAIN_ID) throw new Error('The main NicoClient instance cannot be deleted.');
    const index = store.instances.findIndex(item => item.id === id);
    if (index < 0) throw new Error('That instance no longer exists.');
    const [removed] = store.instances.splice(index, 1);
    if (store.selected === removed.id) store.selected = MAIN_ID;
    return instanceDirectory(root, removed);
  });
}

// ---- Versions Fabric supports, newest first.
const META = 'https://meta.fabricmc.net/v2/versions';
let versionCache: { at: number; value: { games: string[]; loader: string } } | undefined;
export async function fabricVersions(): Promise<{ games: string[]; loader: string }> {
  if (versionCache && Date.now() - versionCache.at < 10 * 60 * 1000) return versionCache.value;
  const get = async (url: string) => {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Fabric version list failed (HTTP ${response.status}).`);
    return response.json() as Promise<any[]>;
  };
  const [games, loaders] = await Promise.all([get(`${META}/game`), get(`${META}/loader`)]);
  const releases = games.filter(item => item?.stable && typeof item.version === 'string' && /^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/.test(item.version)).map(item => item.version as string);
  const loader = loaders.find(item => item?.stable && typeof item.version === 'string' && /^\d+\.\d+\.\d+$/.test(item.version))?.version;
  if (!releases.length || !loader) throw new Error('Fabric returned no versions.');
  versionCache = { at: Date.now(), value: { games: releases.slice(0, 60), loader } };
  return versionCache.value;
}

/** A free instance name based on the given one: "Name", "Name 2", "Name 3" … within 32 characters. */
export async function uniqueName(root: string, wanted: string): Promise<string> {
  const base = cleanName(wanted.slice(0, 32));
  const taken = new Set((await readStore(root)).instances.map(item => item.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 100; n++) {
    const suffix = ` ${n}`;
    const name = base.slice(0, 32 - suffix.length).trimEnd() + suffix;
    if (!taken.has(name.toLowerCase())) return name;
  }
  throw new Error('Too many instances with this name.');
}
