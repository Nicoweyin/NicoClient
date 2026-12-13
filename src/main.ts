import { readCosmetics, writeCosmetic, readSettings, writeSetting, listProfiles, applyProfile } from './cosmetics-config';
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron';
import { listShots, shotPath } from './screenshots';
import { findCrash } from './crashes';
import { existsSync, mkdirSync, watch, type FSWatcher } from 'node:fs';
import { cp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { totalmem } from 'node:os';
import { setupUpdater } from './updater';
import { searchMods, listMods, installMod, changeMod, checkModUpdate, updateMod, installedProjects, searchPacks, listPacks, installPack, installedPackProjects, removePack, type PackKind } from './modrinth';
import { describeJar, problem, importCandidates, importMods, strayFiles, addModFiles } from './mod-files';
import { findOfficialLauncher, profileState, setupOfficialProfile, DEFAULT_TARGET, type ProfileTarget } from './official-profile';
import { readStore, getInstance, createInstance, selectInstance, editInstance, forgetInstance, markPlayed, instanceDirectory, ensureInstanceDirectories, fabricVersions, uniqueName, MAIN_ID, NICO_GAME, type Instance } from './instances';
import { readPack, installPackInto, searchModpacks, downloadModpack } from './modpacks';
import { BUNDLES, installBundle } from './bundles';
import { spawn } from 'node:child_process';

app.setName('NicoClient');
if (process.platform === 'win32') app.setAppUserModelId('dev.nicoweyin.nicoclient');

// Keep all launcher data separate from the normal Minecraft installation.
// The main instance lives directly in this folder; other instances live in instances\<id>.
const rootDirectory = path.join(app.getPath('appData'), 'NicoClient');
let modsBusy = false;
app.setPath('userData', rootDirectory);

function resourcePath(name: string): string {
  return app.isPackaged ? path.join(process.resourcesPath, name) : path.join(app.getAppPath(), 'fabric-mod', 'build', 'libs', name);
}

const LAUNCHER_MISSING = 'The official Minecraft Launcher was not found. Install it, start it once, then press PLAY again.';
const LAUNCHER_DOWNLOAD = 'https://www.minecraft.net/en-us/download';

function minecraftDirectory(): string { return path.join(app.getPath('appData'), '.minecraft'); }

function profileIcon(): string | undefined {
  const image = nativeImage.createFromPath(path.join(__dirname, '../assets/icon.png'));
  return image.isEmpty() ? undefined : image.resize({ width: 128, height: 128 }).toDataURL();
}

/** The official-launcher profile for an instance. The main instance keeps its original profile. */
function profileTarget(instance: Instance): ProfileTarget {
  return instance.id === MAIN_ID ? { ...DEFAULT_TARGET, memory: instance.memory } : { name: `NicoClient · ${instance.name}`, game: instance.game, loader: instance.loaderVersion, memory: instance.memory };
}
const hasNicoMod = (instance: Instance) => instance.game === NICO_GAME;

/** The selected instance and its folders, created when missing. */
async function current(): Promise<{ instance: Instance; dir: string; mods: string }> {
  const instance = await getInstance(rootDirectory);
  const dir = await ensureInstanceDirectories(rootDirectory, instance);
  return { instance, dir, mods: path.join(dir, 'mods') };
}
/** Where the NicoClient mod's settings and cosmetics are: the selected instance if it runs the mod, else the main one. */
async function nicoDirectory(): Promise<string> {
  const instance = await getInstance(rootDirectory);
  return hasNicoMod(instance) ? instanceDirectory(rootDirectory, instance) : rootDirectory;
}

function openOfficialLauncher(): Promise<void> {
  const launcher = findOfficialLauncher();
  if (!launcher) return Promise.reject(new Error(LAUNCHER_MISSING));
  const child = launcher.kind === 'exe'
    ? spawn(launcher.path, [], { detached: true, stdio: 'ignore', windowsHide: true })
    : spawn('explorer.exe', ['shell:AppsFolder\\Microsoft.4297127D64EC6_8wekyb3d8bbwe!Minecraft'], { detached: true, stdio: 'ignore', windowsHide: true });
  return new Promise((resolve, reject) => {
    child.once('spawn', () => { child.unref(); resolve(); });
    child.once('error', () => reject(new Error('Could not open the official Minecraft Launcher. Start it from the Windows Start menu.')));
  });
}

function broadcast(channel: string): void {
  for (const window of BrowserWindow.getAllWindows()) if (!window.webContents.isDestroyed()) window.webContents.send(channel);
}

/** Tells the window when files appear in or leave the selected instance's mods folder. */
let watcher: FSWatcher | undefined;
async function watchMods(): Promise<void> {
  watcher?.close(); watcher = undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    const { mods } = await current();
    watcher = watch(mods, () => { clearTimeout(timer); timer = setTimeout(() => broadcast('mods-changed'), 500); });
  } catch { /* Without watching, Refresh still works. */ }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: '#080a13',
    title: 'NicoClient',
    icon: path.join(__dirname, process.platform === 'win32' ? '../assets/icon.ico' : '../assets/icon.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault();
  });
  window.once('ready-to-show', () => window.show());
  void window.loadFile(path.join(__dirname, '../ui/index.html'));
}

function trusted(event: Electron.IpcMainInvokeEvent): void {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error('Untrusted request');
}
/** Runs one mod or pack change at a time. */
async function exclusive<T>(work: () => Promise<T>): Promise<T> {
  if (modsBusy) throw new Error('Another mod operation is running.');
  modsBusy = true;
  try { return await work(); } finally { modsBusy = false; }
}
function sendProgress(event: Electron.IpcMainInvokeEvent) {
  return (name: string, percent: number) => { if (!event.sender.isDestroyed()) event.sender.send('mods-progress', { name, percent }); };
}

async function countFiles(dir: string, pattern: RegExp): Promise<number> {
  try { return (await readdir(dir)).filter(name => pattern.test(name)).length; } catch { return 0; }
}
async function describeInstances() {
  const store = await readStore(rootDirectory);
  const minecraft = minecraftDirectory();
  const instances = await Promise.all(store.instances.map(async instance => {
    const dir = instanceDirectory(rootDirectory, instance);
    return {
      ...instance,
      nicoMod: hasNicoMod(instance),
      mods: await countFiles(path.join(dir, 'mods'), /\.jar$/i),
      packs: await countFiles(path.join(dir, 'resourcepacks'), /\.zip$/i),
      shaders: await countFiles(path.join(dir, 'shaderpacks'), /\.zip$/i),
      profile: await profileState(minecraft, profileTarget(instance).name)
    };
  }));
  return { selected: store.selected, instances };
}

const PACK_FOLDERS: Record<PackKind, string> = { resourcepack: 'resourcepacks', shader: 'shaderpacks' };
async function packDirectory(kind: unknown): Promise<{ dir: string; game: string }> {
  if (kind !== 'resourcepack' && kind !== 'shader') throw new Error('Unknown pack type.');
  const { dir, instance } = await current();
  return { dir: path.join(dir, PACK_FOLDERS[kind]), game: instance.game };
}

void app.whenReady().then(async () => {
  try {
    mkdirSync(rootDirectory, { recursive: true });
    await current();
  } catch (error) {
    dialog.showErrorBox('NicoClient', `Could not create the game directories: ${String(error)}`);
    app.quit();
    return;
  }
  ipcMain.handle('open-mods-folder', async event => {
    trusted(event);
    const error = await shell.openPath((await current()).mods);
    if (error) throw new Error(error);
  });
  // Sign-in and the game itself are handled by the official launcher.
  ipcMain.handle('game-play', async (event, id: unknown) => {
    trusted(event);
    if (process.platform !== 'win32') return { ok: false, message: 'PLAY is currently supported on Windows only.' };
    if (modsBusy) return { ok: false, message: 'Wait for the current mod operation to finish.' };
    modsBusy = true;
    try {
      const instance = await getInstance(rootDirectory, id === undefined ? undefined : id);
      const dir = await ensureInstanceDirectories(rootDirectory, instance);
      if (!findOfficialLauncher()) return { ok: false, message: LAUNCHER_MISSING };
      if (!existsSync(path.join(minecraftDirectory(), 'launcher_profiles.json'))) {
        // A launcher that has never run has no profile file yet, so let it create one.
        await openOfficialLauncher();
        return { ok: false, message: 'The Minecraft Launcher is opening for its first start. Sign in there, close it, then press PLAY again.' };
      }
      const target = profileTarget(instance);
      await setupOfficialProfile(minecraftDirectory(), dir, hasNicoMod(instance) ? resourcePath('nicoclient-fabric-0.1.0.jar') : undefined, profileIcon(), target);
      await markPlayed(rootDirectory, instance.id);
      await openOfficialLauncher();
      return { ok: true, profile: target.name };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not prepare Minecraft.' };
    } finally { modsBusy = false; }
  });
  ipcMain.handle('open-game-folder', async (event, id: unknown) => {
    trusted(event);
    const instance = await getInstance(rootDirectory, id === undefined ? undefined : id);
    const error = await shell.openPath(await ensureInstanceDirectories(rootDirectory, instance));
    if (error) throw new Error(error);
  });
  // The last crash since this instance was last played, with a plain reason.
  async function lastCrash(id: unknown) {
    const instance = await getInstance(rootDirectory, id);
    if (!instance.lastPlayed) return undefined;
    // A little before PLAY was pressed: the clock of the game and the file system can differ slightly.
    const since = Math.max(Date.parse(instance.lastPlayed) - 60_000, Date.now() - 3 * 24 * 3600_000);
    return findCrash(instanceDirectory(rootDirectory, instance), since);
  }
  ipcMain.handle('instances-crash', async (event, id: unknown) => {
    trusted(event);
    const crash = await lastCrash(id);
    return crash && { kind: crash.kind, title: crash.title, detail: crash.detail, mods: crash.mods, time: crash.time, report: path.basename(crash.file) };
  });
  ipcMain.handle('instances-crash-open', async (event, id: unknown) => {
    trusted(event);
    const crash = await lastCrash(id);
    if (!crash) throw new Error('The crash report is gone.');
    const error = await shell.openPath(crash.file);
    if (error) throw new Error(error);
  });
  ipcMain.handle('launcher-info', async event => {
    trusted(event);
    const { instance } = await current();
    return { version: app.getVersion(), launcherInstalled: Boolean(findOfficialLauncher()), profile: await profileState(minecraftDirectory(), profileTarget(instance).name) };
  });
  ipcMain.handle('open-launcher-download', async event => { trusted(event); await shell.openExternal(LAUNCHER_DOWNLOAD); });

  // ---- Instances
  ipcMain.handle('instances-list', async event => { trusted(event); return describeInstances(); });
  ipcMain.handle('instances-versions', async event => { trusted(event); return fabricVersions(); });
  ipcMain.handle('instances-create', async (event, options: any) => {
    trusted(event);
    const { loader } = await fabricVersions();
    const instance = await createInstance(rootDirectory, { name: options?.name, game: options?.game, loaderVersion: loader, color: options?.color });
    await watchMods(); broadcast('mods-changed');
    return instance;
  });
  ipcMain.handle('instances-select', async (event, id: unknown) => {
    trusted(event);
    if (modsBusy) throw new Error('Wait for the current mod operation to finish.');
    const instance = await selectInstance(rootDirectory, id);
    await ensureInstanceDirectories(rootDirectory, instance);
    await watchMods(); broadcast('mods-changed');
    return instance;
  });
  ipcMain.handle('instances-edit', async (event, id: unknown, edits: any) => { trusted(event); return editInstance(rootDirectory, id, { name: edits?.name, color: edits?.color, memory: edits?.memory }); });
  ipcMain.handle('system-memory', async event => { trusted(event); return Math.floor(totalmem() / 1024 ** 3); });
  ipcMain.handle('instances-delete', async (event, id: unknown) => {
    trusted(event);
    if (modsBusy) throw new Error('Wait for the current mod operation to finish.');
    const dir = await forgetInstance(rootDirectory, id);
    // To the Recycle Bin, so a mistake can be undone.
    if (existsSync(dir)) await shell.trashItem(dir).catch(() => { throw new Error('The instance was removed from the list, but its folder is in use. Close Minecraft and delete it by hand.'); });
    await watchMods(); broadcast('mods-changed');
  });

  ipcMain.handle('instances-duplicate', async (event, id: unknown) => {
    trusted(event);
    return exclusive(async () => {
      const source = await getInstance(rootDirectory, id);
      const before = (await getInstance(rootDirectory)).id;
      const from = await ensureInstanceDirectories(rootDirectory, source);
      const copy = await createInstance(rootDirectory, { name: await uniqueName(rootDirectory, `${source.name} copy`), game: source.game, loaderVersion: source.loaderVersion, color: source.color });
      const to = instanceDirectory(rootDirectory, copy);
      // The main instance folder also holds the other instances; never copy those into the copy.
      const skip = new Set(['instances', 'instances.json', 'logs', 'crash-reports', '.smoke-test-data'].map(name => path.join(from, name)));
      try {
        for (const name of await readdir(from)) {
          const item = path.join(from, name);
          if (skip.has(item) || name.startsWith('.') || /\.(?:tmp|lock)$/i.test(name) || (source.id === MAIN_ID && !['mods', 'config', 'resourcepacks', 'shaderpacks', 'saves', 'options.txt', 'servers.dat'].includes(name))) continue;
          await cp(item, path.join(to, name), { recursive: true, force: true, errorOnExist: false });
        }
      } catch (error) {
        await forgetInstance(rootDirectory, copy.id).catch(() => {}); await rm(to, { recursive: true, force: true }).catch(() => {});
        await selectInstance(rootDirectory, before).catch(() => {});
        throw new Error(`Could not copy the instance: ${error instanceof Error ? error.message : 'failed'}. Close Minecraft and try again.`);
      }
      await watchMods(); broadcast('mods-changed');
      return copy;
    });
  });

  // ---- Modpacks: each one becomes a new instance.
  async function modpackInstance(file: string, progress: (name: string, percent: number) => void): Promise<Instance> {
    const { index } = await readPack(file);
    const before = (await getInstance(rootDirectory)).id;
    const instance = await createInstance(rootDirectory, { name: await uniqueName(rootDirectory, index.name), game: index.game, loaderVersion: index.loader, color: Math.floor(Math.random() * 8) });
    const dir = instanceDirectory(rootDirectory, instance);
    try { await installPackInto(file, dir, progress); }
    catch (error) {
      // The folder was made just now for this pack, so nothing of the player's is lost.
      await forgetInstance(rootDirectory, instance.id).catch(() => {});
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      await selectInstance(rootDirectory, before).catch(() => {});
      throw error;
    }
    await watchMods(); broadcast('mods-changed');
    return instance;
  }
  ipcMain.handle('modpacks-search', async (event, query: string) => { trusted(event); return searchModpacks(query); });
  ipcMain.handle('modpacks-install', async (event, project: unknown) => {
    trusted(event);
    return exclusive(async () => {
      const downloads = path.join(rootDirectory, '.downloads');
      const progress = sendProgress(event);
      const file = await downloadModpack(project, downloads, (name, percent) => progress('Downloading the modpack', percent));
      try { return await modpackInstance(file, progress); } finally { await rm(file, { force: true }).catch(() => {}); }
    });
  });
  ipcMain.handle('modpacks-import', async (event, file: unknown) => {
    trusted(event);
    if (typeof file !== 'string' || !path.isAbsolute(file) || !/\.mrpack$/i.test(file)) throw new Error('Choose a Modrinth modpack (.mrpack).');
    return exclusive(() => modpackInstance(file, sendProgress(event)));
  });
  ipcMain.handle('modpacks-pick', async event => {
    trusted(event);
    const window = BrowserWindow.fromWebContents(event.sender)!;
    const result = await dialog.showOpenDialog(window, { title: 'Import a modpack', filters: [{ name: 'Modrinth modpack', extensions: ['mrpack'] }], properties: ['openFile'] });
    if (result.canceled || !result.filePaths[0]) return null;
    return exclusive(() => modpackInstance(result.filePaths[0], sendProgress(event)));
  });

  // ---- Screenshots of all instances
  async function shotFolder(id: unknown): Promise<string> {
    return path.join(instanceDirectory(rootDirectory, await getInstance(rootDirectory, id)), 'screenshots');
  }
  ipcMain.handle('screenshots-list', async event => {
    trusted(event);
    const { instances } = await readStore(rootDirectory);
    return listShots(instances.map(instance => ({ instance: instance.id, folder: path.join(instanceDirectory(rootDirectory, instance), 'screenshots') })));
  });
  // Pictures go to the page as small JPEG data, so the page never reads files itself.
  ipcMain.handle('screenshots-image', async (event, id: unknown, name: unknown, large: unknown) => {
    trusted(event);
    const image = nativeImage.createFromPath(await shotPath(await shotFolder(id), name));
    if (image.isEmpty()) throw new Error('The screenshot cannot be read.');
    const width = large ? 1600 : 420;
    const sized = image.getSize().width > width ? image.resize({ width, quality: large ? 'best' : 'good' }) : image;
    return `data:image/jpeg;base64,${sized.toJPEG(large ? 90 : 78).toString('base64')}`;
  });
  ipcMain.handle('screenshots-copy', async (event, id: unknown, name: unknown) => {
    trusted(event);
    const image = nativeImage.createFromPath(await shotPath(await shotFolder(id), name));
    if (image.isEmpty()) throw new Error('The screenshot cannot be read.');
    clipboard.writeImage(image);
  });
  ipcMain.handle('screenshots-show', async (event, id: unknown, name: unknown) => { trusted(event); shell.showItemInFolder(await shotPath(await shotFolder(id), name)); });
  ipcMain.handle('screenshots-delete', async (event, id: unknown, name: unknown) => { trusted(event); await shell.trashItem(await shotPath(await shotFolder(id), name)); });

  // ---- Bundles
  ipcMain.handle('bundles-list', async event => { trusted(event); return BUNDLES; });
  ipcMain.handle('bundles-install', async (event, id: unknown) => {
    trusted(event);
    return exclusive(async () => { const { mods, instance } = await current(); return installBundle(mods, id, instance.game, sendProgress(event)); });
  });

  // ---- Resource packs and shaders
  ipcMain.handle('packs-search', async (event, kind: unknown, query: string) => { trusted(event); const { game } = await packDirectory(kind); return searchPacks(kind, query, game); });
  ipcMain.handle('packs-list', async (event, kind: unknown) => { trusted(event); const { dir } = await packDirectory(kind); return listPacks(dir); });
  ipcMain.handle('packs-installed-projects', async (event, kind: unknown) => { trusted(event); const { dir } = await packDirectory(kind); return installedPackProjects(dir); });
  ipcMain.handle('packs-install', async (event, kind: unknown, project: string) => {
    trusted(event);
    return exclusive(async () => { const { dir, game } = await packDirectory(kind); return installPack(dir, kind, project, game, sendProgress(event)); });
  });
  ipcMain.handle('packs-remove', async (event, kind: unknown, name: string) => {
    trusted(event);
    return exclusive(async () => { const { dir } = await packDirectory(kind); await removePack(dir, name); });
  });
  ipcMain.handle('packs-open-folder', async (event, kind: unknown) => {
    trusted(event);
    const { dir } = await packDirectory(kind);
    const error = await shell.openPath(dir);
    if (error) throw new Error(error);
  });

  // ---- NicoClient mod settings and cosmetics
  ipcMain.handle('cosmetics-get', async event => { trusted(event); return readCosmetics(await nicoDirectory()); });
  ipcMain.handle('cosmetics-set', async (event, slot: string, value: unknown) => { trusted(event); return writeCosmetic(await nicoDirectory(), slot, value); });
  ipcMain.handle('profiles-list', async event => { trusted(event); return listProfiles(await nicoDirectory()); });
  ipcMain.handle('profiles-apply', async (event, name: unknown) => { trusted(event); return applyProfile(await nicoDirectory(), name); });
  ipcMain.handle('settings-get', async event => { trusted(event); return readSettings(await nicoDirectory()); });
  ipcMain.handle('settings-set', async (event, name: string, value: unknown) => { trusted(event); return writeSetting(await nicoDirectory(), name, value); });

  // ---- Mods of the selected instance
  ipcMain.handle('mods-installed-projects', async event => { trusted(event); return installedProjects((await current()).mods); });
  ipcMain.handle('mods-search', async (event, query: string, category: string) => { trusted(event); return searchMods(query, category, (await current()).instance.game); });
  ipcMain.handle('mods-list', async event => {
    trusted(event);
    const { mods: dir, instance } = await current();
    const mods = await listMods(dir);
    return Promise.all(mods.map(async mod => {
      const info = await describeJar(path.join(dir, mod.name), instance.game);
      return { ...mod, title: info.title, version: info.version, problem: problem(info) };
    }));
  });
  ipcMain.handle('mods-stray', async event => { trusted(event); return strayFiles((await current()).mods); });
  ipcMain.handle('mods-import-scan', async event => {
    trusted(event);
    const { mods, instance } = await current();
    const found = await importCandidates(path.join(minecraftDirectory(), 'mods'), mods, instance.game);
    return found.map(item => ({ file: item.file, title: item.title || item.file, status: item.status, reason: item.reason }));
  });
  ipcMain.handle('mods-import', async event => {
    trusted(event);
    return exclusive(async () => { const { mods, instance } = await current(); return importMods(path.join(minecraftDirectory(), 'mods'), mods, instance.game); });
  });
  ipcMain.handle('mods-add-files', async (event, files: unknown) => {
    trusted(event);
    return exclusive(async () => { const { mods, instance } = await current(); return addModFiles(files, mods, instance.game); });
  });
  ipcMain.handle('mods-update-check', async (event, name: string) => { trusted(event); const { mods, instance } = await current(); return checkModUpdate(mods, name, instance.game); });
  ipcMain.handle('mods-change', async (event, name: string, action: string) => {
    trusted(event);
    return exclusive(async () => { await changeMod((await current()).mods, name, action); });
  });
  ipcMain.handle('mods-install', async (event, project: string) => {
    trusted(event);
    return exclusive(async () => { const { mods, instance } = await current(); await installMod(mods, project, sendProgress(event), instance.game); });
  });
  ipcMain.handle('mods-update', async (event, name: string) => {
    trusted(event);
    return exclusive(async () => { const { mods, instance } = await current(); await updateMod(mods, name, sendProgress(event), instance.game); });
  });
  await watchMods();
  createWindow();
  setupUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
