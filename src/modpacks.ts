// Modrinth modpacks (.mrpack): a ZIP with modrinth.index.json, files to download and overrides to unpack.
// Format: https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack
import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { gameVersion } from './modrinth';

const API = 'https://api.modrinth.com/v2';
const AGENT = 'NicoClient (https://github.com/Nicoweyin/NicoClient)';
const MAX_PACK = 500 * 1024 * 1024;
const MAX_FILE = 500 * 1024 * 1024;
const MAX_TOTAL = 4 * 1024 * 1024 * 1024;
const MAX_FILES = 2000;
/** Hosts the format allows for downloads. Every file is checked against its SHA-512 as well. */
const DOWNLOAD_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'];

export interface PackIndex { name: string; summary: string; game: string; loader: string; files: PackFile[] }
interface PackFile { path: string; sha512: string; size: number; urls: string[] }
type Progress = (text: string, percent: number) => void;

// ---- Reading the ZIP
interface ZipEntry { name: string; method: number; packed: number; unpacked: number; local: number }

async function zipEntries(file: string): Promise<{ entries: ZipEntry[]; read: (entry: ZipEntry, limit: number) => Promise<Buffer> }> {
  const handle = await open(file, 'r');
  try {
    const size = (await handle.stat()).size;
    const tailSize = Math.min(size, 65557);
    const tail = Buffer.alloc(tailSize);
    await handle.read(tail, 0, tailSize, size - tailSize);
    let end = -1;
    for (let i = tailSize - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('This is not a modpack file (.mrpack).');
    const count = tail.readUInt16LE(end + 10), dirSize = tail.readUInt32LE(end + 12), dirOffset = tail.readUInt32LE(end + 16);
    if (count === 0xffff || dirOffset === 0xffffffff) throw new Error('This modpack is too large to read (ZIP64).');
    if (dirOffset + dirSize > size || dirSize > 32 * 1024 * 1024 || count > 20000) throw new Error('The modpack file is damaged.');
    const dir = Buffer.alloc(dirSize);
    await handle.read(dir, 0, dirSize, dirOffset);
    const entries: ZipEntry[] = [];
    let at = 0;
    for (let n = 0; n < count; n++) {
      if (at + 46 > dir.length || dir.readUInt32LE(at) !== 0x02014b50) throw new Error('The modpack file is damaged.');
      const nameLength = dir.readUInt16LE(at + 28), extra = dir.readUInt16LE(at + 30), comment = dir.readUInt16LE(at + 32);
      entries.push({ method: dir.readUInt16LE(at + 10), packed: dir.readUInt32LE(at + 20), unpacked: dir.readUInt32LE(at + 24), local: dir.readUInt32LE(at + 42), name: dir.toString('utf8', at + 46, at + 46 + nameLength) });
      at += 46 + nameLength + extra + comment;
    }
    return {
      entries,
      read: async (entry, limit) => {
        if (entry.packed > limit || entry.unpacked > limit) throw new Error(`${entry.name} in the modpack is too large.`);
        const reader = await open(file, 'r');
        try {
          const header = Buffer.alloc(30);
          await reader.read(header, 0, 30, entry.local);
          if (header.readUInt32LE(0) !== 0x04034b50) throw new Error('The modpack file is damaged.');
          const data = Buffer.alloc(entry.packed);
          await reader.read(data, 0, entry.packed, entry.local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28));
          if (entry.method === 0) return data;
          if (entry.method === 8) return inflateRawSync(data, { maxOutputLength: limit });
          throw new Error('The modpack uses an unsupported compression.');
        } finally { await reader.close(); }
      }
    };
  } finally { await handle.close(); }
}

/** A relative path inside the instance, or an error. Blocks absolute paths, drive letters, "..", and reserved Windows names. */
export function safeRelative(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 260) throw new Error('A modpack file has an invalid path.');
  const parts = value.replace(/\\/g, '/').split('/');
  if (value.startsWith('/') || /^[a-zA-Z]:/.test(value) || parts.some(part => !part || part === '.' || part === '..' || /[<>:"|?*\x00-\x1f]/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part) || /[. ]$/.test(part))) {
    throw new Error(`A modpack file has an unsafe path: ${value}`);
  }
  return parts.join(path.sep);
}

/** Reads and checks modrinth.index.json. Only Fabric packs are accepted, since every instance is a Fabric instance. */
export function parseIndex(raw: unknown): PackIndex {
  const index = raw as any;
  if (!index || index.game !== 'minecraft' || index.formatVersion !== 1) throw new Error('This modpack is not a Minecraft Modrinth pack.');
  const deps = index.dependencies || {};
  const game = gameVersion(deps.minecraft);
  if (deps.forge || deps.neoforge) throw new Error('This modpack needs Forge or NeoForge. NicoClient instances use Fabric.');
  if (deps['quilt-loader']) throw new Error('This modpack needs Quilt. NicoClient instances use Fabric.');
  const loader = deps['fabric-loader'];
  if (typeof loader !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(loader)) throw new Error('This modpack does not say which Fabric Loader it needs.');
  if (!Array.isArray(index.files) || index.files.length > MAX_FILES) throw new Error('The modpack lists too many files.');
  const files: PackFile[] = [];
  let total = 0;
  for (const item of index.files) {
    if (item?.env?.client === 'unsupported') continue;
    const sha512 = String(item?.hashes?.sha512 || '').toLowerCase();
    if (!/^[a-f0-9]{128}$/.test(sha512)) throw new Error('A modpack file has no valid SHA-512 hash.');
    const size = Number(item.fileSize);
    if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE) throw new Error('A modpack file has an invalid size.');
    total += size;
    const urls = (Array.isArray(item.downloads) ? item.downloads : []).filter((url: unknown) => {
      try { const parsed = new URL(String(url)); return parsed.protocol === 'https:' && !parsed.username && !parsed.password && DOWNLOAD_HOSTS.includes(parsed.hostname); } catch { return false; }
    });
    if (!urls.length) throw new Error(`${item.path} would come from a site NicoClient does not download from.`);
    files.push({ path: safeRelative(item.path), sha512, size, urls });
  }
  if (total > MAX_TOTAL) throw new Error('The modpack is too large.');
  const text = (value: unknown, fallback: string) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : fallback;
  return { name: text(index.name, 'Modpack'), summary: text(index.summary, ''), game, loader, files };
}

export async function readPack(file: string): Promise<{ index: PackIndex; zip: Awaited<ReturnType<typeof zipEntries>> }> {
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_PACK) throw new Error('The modpack file is missing or too large.');
  const zip = await zipEntries(file);
  const entry = zip.entries.find(item => item.name === 'modrinth.index.json');
  if (!entry) throw new Error('This is not a Modrinth modpack: modrinth.index.json is missing.');
  let raw: unknown;
  try { raw = JSON.parse((await zip.read(entry, 8 * 1024 * 1024)).toString('utf8').replace(/^﻿/, '')); } catch { throw new Error('The modpack index cannot be read.'); }
  return { index: parseIndex(raw), zip };
}

async function writeNew(target: string, data: Buffer): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${randomBytes(6).toString('hex')}.tmp`;
  try { await writeFile(temp, data, { flag: 'wx' }); await rename(temp, target); }
  finally { await unlink(temp).catch(() => {}); }
}

async function download(file: PackFile, target: string, onBytes: (count: number) => void): Promise<void> {
  // Same file already there (for example a re-run): keep it.
  const existing = await lstat(target).catch(() => undefined);
  if (existing?.isFile() && existing.size === file.size && createHash('sha512').update(await readFile(target)).digest('hex') === file.sha512) { onBytes(file.size); return; }
  let last: unknown;
  for (const url of file.urls) {
    try {
      // GitHub release links redirect to its storage host; the hash below is what makes a file trusted.
      const response = await fetch(url, { headers: { 'User-Agent': AGENT }, redirect: 'follow', signal: AbortSignal.timeout(300000) });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      const chunks: Buffer[] = []; let received = 0;
      for await (const chunk of response.body as any) {
        received += chunk.length;
        if (received > file.size) throw new Error('larger than the modpack says');
        chunks.push(Buffer.from(chunk)); onBytes(chunk.length);
      }
      const data = Buffer.concat(chunks);
      if (data.length !== file.size || createHash('sha512').update(data).digest('hex') !== file.sha512) throw new Error('hash does not match');
      await writeNew(target, data);
      return;
    } catch (error) { last = error; }
  }
  throw new Error(`Could not download ${path.basename(file.path)}: ${last instanceof Error ? last.message : 'failed'}.`);
}

/** Downloads the pack's files and unpacks its overrides into an instance folder. */
export async function installPackInto(packFile: string, dir: string, progress: Progress): Promise<PackIndex> {
  const { index, zip } = await readPack(packFile);
  const root = path.resolve(dir);
  const inside = (relative: string) => {
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep)) throw new Error(`A modpack file would land outside the instance: ${relative}`);
    return target;
  };
  const total = index.files.reduce((sum, file) => sum + file.size, 0) || 1;
  let done = 0;
  for (const file of index.files) {
    await download(file, inside(file.path), count => { done += count; progress(path.basename(file.path), Math.min(95, (done / total) * 90)); });
  }
  // client-overrides win over overrides, as the format says.
  let unpacked = 0;
  for (const prefix of ['overrides/', 'client-overrides/']) {
    for (const entry of zip.entries) {
      if (!entry.name.startsWith(prefix) || entry.name.endsWith('/')) continue;
      const relative = safeRelative(entry.name.slice(prefix.length));
      unpacked += entry.unpacked;
      if (unpacked > MAX_TOTAL) throw new Error('The modpack overrides are too large.');
      const target = inside(relative);
      await rm(target, { force: true });
      await writeNew(target, await zip.read(entry, MAX_FILE));
    }
  }
  progress('Complete', 100);
  return index;
}

// ---- Modrinth modpack search and download
export async function searchModpacks(query: string): Promise<any[]> {
  if (typeof query !== 'string' || query.length > 120) throw new Error('Invalid search query.');
  const facets = [['project_type:modpack'], ['categories:fabric']];
  const params = new URLSearchParams({ query, limit: '24', index: query.trim() ? 'relevance' : 'downloads', facets: JSON.stringify(facets) });
  const response = await fetch(`${API}/search?${params}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Modrinth request failed (HTTP ${response.status}).`);
  const result: any = await response.json();
  return (result.hits || []).map((hit: any) => ({
    id: hit.project_id, title: hit.title, description: hit.description, downloads: hit.downloads,
    icon: typeof hit.icon_url === 'string' && hit.icon_url.startsWith('https://cdn.modrinth.com/') ? hit.icon_url : '',
    versions: Array.isArray(hit.versions) ? hit.versions.filter((v: unknown) => typeof v === 'string' && /^\d+\.\d+(\.\d+)?$/.test(v)).slice(-1) : []
  }));
}

/** Downloads the newest Fabric release of a modpack to a temporary file and returns its path. */
export async function downloadModpack(project: unknown, folder: string, progress: Progress): Promise<string> {
  if (typeof project !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(project)) throw new Error('Invalid Modrinth ID.');
  const params = new URLSearchParams({ loaders: JSON.stringify(['fabric']) });
  const response = await fetch(`${API}/project/${project}/version?${params}`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Modrinth request failed (HTTP ${response.status}).`);
  const versions: any[] = await response.json();
  const version = versions.find(item => item.version_type === 'release') || versions[0];
  if (!version) throw new Error('This modpack has no Fabric version.');
  const file = (version.files || []).find((item: any) => item.primary && /\.mrpack$/i.test(item.filename)) || (version.files || []).find((item: any) => /\.mrpack$/i.test(item.filename));
  const sha512 = String(file?.hashes?.sha512 || '').toLowerCase();
  if (!file || !/^[a-f0-9]{128}$/.test(sha512) || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_PACK) throw new Error('Invalid Modrinth file metadata.');
  const url = new URL(file.url);
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.modrinth.com') throw new Error('Unsafe download URL.');
  await mkdir(folder, { recursive: true });
  const target = path.join(folder, `pack-${randomBytes(8).toString('hex')}.mrpack`);
  const pack: PackFile = { path: path.basename(target), sha512, size: file.size, urls: [url.toString()] };
  let done = 0;
  await download(pack, target, count => { done += count; progress('Modpack', (done / file.size) * 100); });
  return target;
}
