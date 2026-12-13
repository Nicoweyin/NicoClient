'use strict';

// The instance list from the main process; filled by refreshInstances().
let instancesState = { selected: 'main', instances: [] };
function selectedInstance() { return instancesState.instances.find(item => item.id === instancesState.selected); }
let packKindShown = '';

// Short messages in the corner, so feedback shows wherever you are in the launcher.
function toast(text, kind = 'good') {
  const box = document.getElementById('toasts');
  const item = document.createElement('div');
  item.className = `toast ${kind}`;
  item.textContent = text;
  box.append(item);
  while (box.childElementCount > 3) box.firstElementChild.remove();
  setTimeout(() => { item.classList.add('leaving'); setTimeout(() => item.remove(), 300); }, 3200);
}

function showPage(page) {
  document.querySelectorAll('.nav, .page').forEach((element) => element.classList.remove('active'));
  document.querySelector(`.nav[data-page="${page}"]`).classList.add('active');
  document.getElementById(page).classList.add('active');
  document.getElementById('page-title').textContent = page === 'mods' ? 'BROWSE' : page.toUpperCase();
  window.scrollTo(0, 0);
  if (page === 'mods') void openModsPage();
  if (page === 'instances') void refreshInstances();
  if (page === 'screenshots') void refreshShots();
  if (page === 'home') { void refreshStatus(); void refreshSettings(); void refreshProfiles(); void renderHomeLook(); void refreshInstances(); }
  if (page === 'cosmetics') void openCosmeticsPage();
  if (page === 'settings') void refreshSettings();
}
document.querySelectorAll('.nav').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.page)));
// Ctrl+1 to Ctrl+6 switch pages; / jumps to the mod search.
document.addEventListener('keydown', event => {
  const pages = ['home', 'instances', 'mods', 'screenshots', 'cosmetics', 'settings'];
  if (event.ctrlKey && !event.shiftKey && !event.altKey && /^[1-6]$/.test(event.key)) { event.preventDefault(); showPage(pages[Number(event.key) - 1]); return; }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (event.key === '/' && !typing) { event.preventDefault(); showPage('mods'); showTab('mods'); document.getElementById('mod-query').focus(); }
});
document.getElementById('look-card').addEventListener('click', () => showPage('cosmetics'));

// ---- Theme and game settings. The accent matches the in-game accent colors in Ui.java.
const ACCENT_COLORS = [['Violet', '#736af5'], ['Blue', '#4c8dff'], ['Cyan', '#22b8cf'], ['Green', '#34c77b'], ['Pink', '#ec5fa6']];
const QUICK_MODULES = [
  ['fps', 'FPS Counter', 'Frames per second'], ['keys', 'Keystrokes', 'The movement keys you press'],
  ['coords', 'Coordinates', 'Your position in the world'], ['armor', 'Armor HUD', 'Armor and durability'],
  ['zoom', 'Zoom', 'Hold C to look closer'], ['fullbright', 'Fullbright', 'See clearly in the dark'],
  ['crosshair', 'Custom Crosshair', 'Your own crosshair style'], ['togglesprint', 'Toggle Sprint', 'Press once to keep sprinting'],
  ['waypoints', 'Waypoints', 'Save places and blocks'], ['nofog', 'No Fog', 'Removes distance fog'],
  ['particles', 'Reduced Particles', 'Fewer particles, more FPS'], ['dynamicfps', 'Dynamic FPS', 'Saves power in the background']
];
const HUD_SCALES = [75, 100, 125, 150];
let gameSettings = null;

function lighten(hex, amount) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = shift => Math.round(((value >> shift) & 255) + (255 - ((value >> shift) & 255)) * amount);
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}
function applyTheme(accent) {
  const hex = (ACCENT_COLORS[accent] || ACCENT_COLORS[0])[1];
  const value = Number.parseInt(hex.slice(1), 16);
  const root = document.documentElement.style;
  root.setProperty('--accent', hex);
  root.setProperty('--accent-light', lighten(hex, 0.4));
  root.setProperty('--accent-rgb', `${value >> 16 & 255},${value >> 8 & 255},${value & 255}`);
}
function monogram(name) {
  const words = name.split(/\s+/).filter(word => /^[\p{L}\p{N}]/u.test(word));
  if (!words.length) return name.slice(0, 2);
  return words.length > 1 ? (words[0][0] + words[1][0]).toUpperCase() : words[0].slice(0, 2);
}
const settingsStatus = document.getElementById('settings-status');
const quickStatus = document.getElementById('quick-status');
async function changeSetting(name, value, status) {
  try {
    gameSettings = await window.nicoClient.setSetting(name, value);
    status.textContent = 'Saved. A running game follows within two seconds.';
    if (name.startsWith('module:')) {
      const entry = QUICK_MODULES.find(([id]) => `module:${id}` === name);
      toast(`${entry ? entry[1] : 'Module'} ${value ? 'on' : 'off'}`);
    } else toast('Saved');
  } catch (error) {
    status.textContent = friendlyError(error, 'Could not save the setting.');
    toast(status.textContent, 'bad');
  }
  renderSettings();
}
function renderSettings() {
  if (!gameSettings) return;
  applyTheme(gameSettings.accent);
  const quick = document.getElementById('quick-modules');
  if (!quick.childElementCount) {
    for (const [id, name, detail] of QUICK_MODULES) {
      const tile = document.createElement('button');
      tile.className = 'quick'; tile.dataset.module = id;
      const mono = document.createElement('span'); mono.className = 'mono'; mono.textContent = monogram(name);
      const text = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = name;
      const small = document.createElement('small'); small.textContent = detail;
      text.append(title, small);
      const toggle = document.createElement('input'); toggle.type = 'checkbox'; toggle.className = 'switch'; toggle.tabIndex = -1; toggle.setAttribute('aria-hidden', 'true');
      tile.append(mono, text, toggle);
      tile.addEventListener('click', () => changeSetting(`module:${id}`, !gameSettings.modules[id], quickStatus));
      quick.append(tile);
    }
  }
  quick.querySelectorAll('.quick').forEach(tile => {
    const on = Boolean(gameSettings.modules[tile.dataset.module]);
    tile.classList.toggle('on', on);
    tile.setAttribute('aria-pressed', String(on));
    tile.querySelector('.switch').checked = on;
  });
  const swatches = document.getElementById('accent-swatches');
  if (!swatches.childElementCount) {
    ACCENT_COLORS.forEach(([name, hex], index) => {
      const swatch = document.createElement('button');
      swatch.className = 'swatch'; swatch.setAttribute('role', 'radio'); swatch.setAttribute('aria-label', name); swatch.title = name;
      swatch.style.background = hex; swatch.style.setProperty('--glow', hex);
      swatch.addEventListener('click', () => changeSetting('accent', index, settingsStatus));
      swatches.append(swatch);
    });
  }
  swatches.querySelectorAll('.swatch').forEach((swatch, index) => swatch.setAttribute('aria-checked', String(index === gameSettings.accent)));
  const scale = document.getElementById('hud-scale');
  if (!scale.childElementCount) {
    for (const value of HUD_SCALES) {
      const option = document.createElement('button');
      option.textContent = `${value}%`; option.setAttribute('role', 'radio'); option.dataset.value = String(value);
      option.addEventListener('click', () => changeSetting('hudScale', value, settingsStatus));
      scale.append(option);
    }
  }
  scale.querySelectorAll('button').forEach(option => option.setAttribute('aria-checked', String(Number(option.dataset.value) === gameSettings.hudScale)));
  document.getElementById('server-safe').checked = gameSettings.serverSafe;
  const other = document.getElementById('quick-other');
  const instance = selectedInstance();
  other.hidden = !instance || instance.nicoMod;
  if (instance && !instance.nicoMod) other.textContent = `${instance.name} runs Minecraft ${instance.game}, where the NicoClient mod is not available. These switches apply to your 1.21.11 NicoClient instance.`;
}
document.getElementById('server-safe').addEventListener('change', event => changeSetting('serverSafe', event.target.checked, settingsStatus));
// Profiles are saved in the game; the launcher lists them and applies one with a click.
let lastProfile = null;
async function refreshProfiles() {
  const list = document.getElementById('profile-list');
  let names = [];
  try { names = await window.nicoClient.profiles(); } catch { /* Shown as empty. */ }
  list.replaceChildren();
  document.getElementById('profile-hint').textContent = names.length ? 'Save your own in the game: Right Shift, then Profiles.' : 'Start the game once to get the PvP, Survival and Performance presets.';
  for (const name of names) {
    const button = document.createElement('button');
    button.className = 'profile';
    button.classList.toggle('active', name === lastProfile);
    const mono = document.createElement('span'); mono.className = 'mono'; mono.textContent = monogram(name);
    const label = document.createElement('span'); label.textContent = name;
    button.append(mono, label);
    button.addEventListener('click', async () => {
      try {
        gameSettings = await window.nicoClient.applyProfile(name);
        lastProfile = name;
        renderSettings();
        toast(`Profile ${name} applied`);
        void refreshProfiles();
      } catch (error) { toast(friendlyError(error, 'Could not apply the profile.'), 'bad'); }
    });
    list.append(button);
  }
}

async function refreshSettings() {
  try { gameSettings = await window.nicoClient.settings(); renderSettings(); }
  catch (error) { quickStatus.textContent = friendlyError(error, 'Could not read the game settings.'); }
}
void refreshSettings();

document.getElementById('open-mods').addEventListener('click', async () => {
  const status = document.getElementById('mods-status');
  status.textContent = '';
  try {
    await window.nicoClient.openModsFolder();
  } catch (error) {
    status.textContent = 'Could not open the mods folder. Please check that it is accessible.';
  }
});

// Electron prefixes IPC errors with its channel name; users only need the reason.
function friendlyError(error, fallback) {
  const message = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : '';
  return message || fallback;
}

const play = document.getElementById('play');
const playSide = document.getElementById('play-side');
const gameStatus = document.getElementById('game-status');
playSide.addEventListener('click', () => { showPage('home'); play.click(); });
async function playInstance(id) {
  const instance = instancesState.instances.find(item => item.id === id);
  if (play.disabled) return;
  play.disabled = true; playSide.disabled = true; play.classList.add('busy');
  gameStatus.textContent = `Preparing ${instance ? instance.name : 'the instance'}…`;
  try {
    const result = await window.nicoClient.play(id);
    gameStatus.textContent = result.ok ? `Opening the Minecraft Launcher. Choose "${result.profile}" there and press Play. If the profile is missing, close the launcher and press PLAY again.` : result.message;
    toast(result.ok ? 'Minecraft Launcher is opening' : 'Could not start: see the message under PLAY', result.ok ? 'good' : 'bad');
    if (!result.ok) showPage('home');
    void refreshMods(); void refreshStatus(); void refreshInstances();
  } catch { gameStatus.textContent = 'Could not prepare Minecraft.'; }
  finally { play.disabled = false; playSide.disabled = false; play.classList.remove('busy'); }
}
play.addEventListener('click', () => playInstance(instancesState.selected));

document.getElementById('get-launcher').addEventListener('click', () => { void window.nicoClient.openLauncherDownload(); });
async function refreshStatus(showHint = false) {
  try {
    const info = await window.nicoClient.launcherInfo();
    document.getElementById('app-version').textContent = info.version;
    document.getElementById('news-title').textContent = `New in ${info.version}`;
    const ready = info.launcherInstalled && info.profile === 'ready';
    const tile = (id, text, good) => { const element = document.getElementById(id); element.textContent = text; element.closest('.status-tile').className = `status-tile ${good ? 'good' : 'warn'}`; };
    tile('tile-launcher', info.launcherInstalled ? 'Installed' : 'Not found', info.launcherInstalled);
    tile('tile-profile', !info.launcherInstalled || info.profile === 'first-run' ? 'Not ready yet' : info.profile === 'ready' ? 'Ready' : 'Press PLAY to set up', ready);
    document.getElementById('status-dot').className = `status-dot ${ready ? 'good' : 'warn'}`;
    document.getElementById('status-text').textContent = ready ? 'Ready to play' : 'Setup needed';
    document.getElementById('get-launcher').hidden = info.launcherInstalled;
    if (showHint && !info.launcherInstalled) gameStatus.textContent = 'NicoClient plays through the official Minecraft Launcher, which is not installed yet.';
  } catch { /* The status tiles are only informative. */ }
}
void refreshStatus(true);

function renderUpdate(state) {
  document.getElementById('update-status').textContent = `${state.message}${state.version ? ` (${state.version})` : ''}`;
  const notes = document.getElementById('update-notes');
  notes.textContent = state.notes || '';
  notes.hidden = !state.notes;
  const progress = document.getElementById('update-progress');
  progress.hidden = state.status !== 'downloading';
  progress.value = state.percent || 0;
  document.getElementById('update-install').hidden = state.status !== 'downloaded';
  const active = state.status === 'downloading' || state.status === 'downloaded';
  const chip = document.getElementById('update-chip');
  chip.textContent = state.status === 'downloaded' ? 'UPDATE READY' : state.status === 'downloading' ? 'UPDATING…' : 'EARLY ACCESS';
  chip.classList.toggle('update', active);
  document.getElementById('update-banner').hidden = !active;
  if (active) {
    const ready = state.status === 'downloaded';
    document.getElementById('update-banner-title').textContent = ready ? `NicoClient ${state.version} is ready` : `Downloading NicoClient ${state.version}…`;
    document.getElementById('update-banner-text').textContent = ready ? 'Restart now, or it installs the next time you start NicoClient.' : `${Math.round(state.percent || 0)}%`;
    const bar = document.getElementById('update-banner-progress');
    bar.hidden = ready;
    bar.value = state.percent || 0;
    document.getElementById('update-banner-install').hidden = !ready;
  }
}
window.nicoClient.onUpdate(renderUpdate);
window.nicoClient.updateState().then(renderUpdate);
document.getElementById('update-check').addEventListener('click', () => window.nicoClient.checkUpdates());
document.getElementById('update-install').addEventListener('click', () => window.nicoClient.installUpdate());
document.getElementById('update-banner-install').addEventListener('click', () => window.nicoClient.installUpdate());

const modStatus = document.getElementById('mod-status');
const modProgress = document.getElementById('mod-progress');
window.nicoClient.onModsProgress(({ name, percent }) => {
  modProgress.hidden = false;
  modProgress.value = percent;
  modStatus.textContent = `${name} · ${Math.round(percent)}%`;
});
let modUpdateChecks = [], modUpdateAll = [];
document.getElementById('update-all-mods').addEventListener('click', async event => {
  const pending = modUpdateAll.map(item => item()).filter(Boolean);
  if (!pending.length) return;
  event.target.disabled = true; modProgress.hidden = false;
  const failed = [];
  for (const [index, mod] of pending.entries()) {
    modStatus.textContent = `Updating ${mod.title} (${index + 1} of ${pending.length})…`;
    try { await window.nicoClient.updateMod(mod.name); } catch (error) { failed.push(`${mod.title}: ${friendlyError(error, 'failed')}`); }
  }
  modProgress.hidden = true; event.target.disabled = false;
  modStatus.textContent = `${pending.length - failed.length} of ${pending.length} mods updated. Restart Minecraft to load them.${failed.length ? ` ${failed.join('; ')}` : ''}`;
  toast(failed.length ? `${failed.length} update${failed.length === 1 ? '' : 's'} failed` : 'All mods updated', failed.length ? 'bad' : 'good');
  await refreshMods();
  void Promise.all(modUpdateChecks.map(check => check().catch(() => undefined)));
});
document.getElementById('check-all-mods').addEventListener('click', async event => {
  event.target.disabled = true;
  modStatus.textContent = 'Checking installed mods for updates…';
  const results = await Promise.all(modUpdateChecks.map(check => check().catch(() => undefined)));
  const available = results.filter(result => result?.status === 'available').length;
  const failed = results.filter(result => !result).length;
  modStatus.textContent = `${available ? `${available} update${available === 1 ? '' : 's'} available.` : 'No updates found.'}${failed ? ` ${failed} could not be checked.` : ''}`;
  document.getElementById('update-all-mods').hidden = !available;
  event.target.disabled = false;
});
// "entityculling-fabric-1.11.3-mc1.21.11.jar" reads better as a name and a version.
function describeMod(file) {
  const base = file.replace(/\.disabled$/, '').replace(/\.jar$/i, '');
  if (/^nicoclient-fabric-/i.test(base)) return { title: 'NicoClient', detail: 'The NicoClient mod', required: true };
  if (/^fabric-api-/i.test(base)) return { title: 'Fabric API', detail: base.replace(/^fabric-api-/i, ''), required: true };
  const match = base.match(/^(.+?)[-_ ]+(?:(?:fabric|mc)[-_ ]*)*v?(\d.*)$/i);
  const raw = match ? match[1] : base;
  const title = raw.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, letter => letter.toUpperCase());
  return { title, detail: match ? match[2] : '', required: false };
}
async function refreshMods() {
  const container = document.getElementById('installed-mods');
  modUpdateChecks = []; modUpdateAll = [];
  document.getElementById('update-all-mods').hidden = true;
  try {
    const mods = await window.nicoClient.listMods();
    document.getElementById('tile-mods').textContent = String(mods.filter(mod => mod.enabled).length);
    document.getElementById('tile-mods').closest('.status-tile').className = 'status-tile good';
    container.replaceChildren();
    if (!mods.length) container.textContent = 'No installed mods yet.';
    for (const mod of mods) {
      const row = document.createElement('div'); row.className = 'installed-row';
      const about = describeMod(mod.name);
      if (mod.title && !about.required) about.title = mod.title;
      if (mod.version) about.detail = mod.version;
      const label = document.createElement('div'); label.className = 'installed-name';
      const title = document.createElement('strong'); title.textContent = about.title;
      const detail = document.createElement('small'); detail.textContent = [about.detail, about.required ? 'Required' : mod.enabled ? '' : 'Disabled'].filter(Boolean).join(' · ');
      label.append(title, detail);
      if (mod.problem && mod.enabled) {
        const warning = document.createElement('small'); warning.className = 'problem'; warning.textContent = `⚠ ${mod.problem}. It will not load; Minecraft may not start.`;
        label.append(warning);
      }
      const mono = document.createElement('span'); mono.className = 'mono'; mono.textContent = monogram(about.title);
      const left = document.createElement('div'); left.className = 'installed-left'; left.append(mono, label);
      row.append(left);
      if (!mod.enabled) row.classList.add('disabled');
      const actions = document.createElement('div'); actions.className = 'button-row';
      const update = document.createElement('button'); update.className = 'secondary'; update.textContent = 'Update'; update.hidden = true;
      update.addEventListener('click', async () => {
        update.disabled = true; modProgress.hidden = false;
        try { await window.nicoClient.updateMod(mod.name); modStatus.textContent = `${mod.name} updated. Restart Minecraft to load it.`; toast(`${about.title} updated`); await refreshMods(); }
        catch (error) { modStatus.textContent = friendlyError(error, 'Update failed.'); toast(modStatus.textContent, 'bad'); update.disabled = false; }
        finally { modProgress.hidden = true; }
      });
      actions.append(update);
      modUpdateChecks.push(async () => {
        const result = await window.nicoClient.checkModUpdate(mod.name);
        update.hidden = result.status !== 'available';
        if (result.status === 'available') document.getElementById('update-all-mods').hidden = false;
        return result;
      });
      modUpdateAll.push(() => (update.hidden || update.disabled ? null : { name: mod.name, title: about.title }));
      if (about.required) {
        const pill = document.createElement('span'); pill.className = 'pill'; pill.textContent = 'Required'; actions.append(pill);
      } else {
        const remove = document.createElement('button'); remove.className = 'secondary danger'; remove.textContent = 'Uninstall';
        const toggle = document.createElement('input'); toggle.type = 'checkbox'; toggle.className = 'switch'; toggle.checked = mod.enabled;
        toggle.setAttribute('aria-label', `${about.title} enabled`);
        const run = async (action, control) => {
          control.disabled = true;
          try {
            await window.nicoClient.changeMod(mod.name, action);
            toast(action === 'remove' ? `${about.title} uninstalled` : `${about.title} ${mod.enabled ? 'disabled' : 'enabled'}`);
            await refreshMods();
          } catch {
            modStatus.textContent = 'Mod operation failed. The file may be unmanaged, unavailable, or in use.';
            toast('Mod operation failed', 'bad');
            if (control === toggle) toggle.checked = mod.enabled;
          } finally { control.disabled = false; }
        };
        remove.addEventListener('click', () => { if (confirm(`Uninstall ${about.title}? Other mods may depend on it.`)) void run('remove', remove); });
        toggle.addEventListener('change', () => run('toggle', toggle));
        actions.append(remove, toggle);
      }
      row.append(actions); container.append(row);
    }
  } catch { container.textContent = 'Could not read the NicoClient mods folder.'; }
  void refreshImport();
  void refreshStray();
}
document.getElementById('refresh-mods').addEventListener('click', refreshMods);
document.getElementById('open-mods-here').addEventListener('click', async () => {
  try { await window.nicoClient.openModsFolder(); } catch { toast('Could not open the mods folder', 'bad'); }
});
// Mods dropped into the folder show up at once.
window.nicoClient.onModsChanged(() => { void refreshMods(); void refreshInstances(); if (modsPageOpened) { void runSearch(); if (packKindShown) void refreshPacks(); } });

// Mods from the normal Minecraft folder (.minecraft\mods) can come over in one click.
let importBusy = false;
async function refreshImport() {
  const card = document.getElementById('import-card');
  let found = [];
  try { found = await window.nicoClient.scanImport(); } catch { card.hidden = true; return; }
  const ready = found.filter(item => item.status === 'ready');
  const incompatible = found.filter(item => item.status === 'incompatible');
  if (!ready.length) { card.hidden = true; return; }
  card.hidden = false;
  document.getElementById('import-title').textContent = `${ready.length} mod${ready.length === 1 ? '' : 's'} found in your normal Minecraft folder`;
  document.getElementById('import-text').textContent = 'NicoClient uses its own mods folder. Import them to use them here' + (incompatible.length ? `; ${incompatible.length === 1 ? 'one that would not run is' : incompatible.length + ' that would not run are'} left out.` : '.');
  const button = document.getElementById('import-mods');
  button.textContent = `Import ${ready.length === 1 ? 'mod' : `all ${ready.length}`}`;
  const list = document.getElementById('import-list');
  list.replaceChildren(...found.map(item => {
    const li = document.createElement('li'); li.className = item.status;
    const name = document.createElement('span'); name.textContent = item.title;
    const state = document.createElement('span'); state.textContent = item.status === 'ready' ? 'Will be imported' : item.reason;
    li.append(name, state); return li;
  }));
}
document.getElementById('import-details').addEventListener('click', event => {
  const list = document.getElementById('import-list');
  list.hidden = !list.hidden;
  event.target.textContent = list.hidden ? 'Details' : 'Hide';
});
document.getElementById('import-mods').addEventListener('click', async event => {
  if (importBusy) return;
  importBusy = true; event.target.disabled = true;
  try {
    const result = await window.nicoClient.importMods();
    const count = result.imported.length;
    toast(count ? `${count} mod${count === 1 ? '' : 's'} imported` : 'Nothing new to import');
    modStatus.textContent = count ? `Imported ${result.imported.join(', ')}. Restart Minecraft to load them.` : '';
    await refreshMods();
  } catch (error) { toast(friendlyError(error, 'Import failed.'), 'bad'); }
  finally { importBusy = false; event.target.disabled = false; }
});
async function refreshStray() {
  const note = document.getElementById('stray-files');
  let stray = [];
  try { stray = await window.nicoClient.strayMods(); } catch { /* not important */ }
  note.hidden = !stray.length;
  if (stray.length) {
    const shown = stray.slice(0, 4).join(', ') + (stray.length > 4 ? ` and ${stray.length - 4} more` : '');
    note.textContent = `⚠ Minecraft ignores ${shown}. Mods must be .jar files directly in the mods folder: unpack .zip downloads and move mods out of subfolders.`;
  }
}
// Only the newest search may fill the list, however the answers arrive.
let searchNumber = 0;
async function runSearch() {
  const number = ++searchNumber;
  const query = document.getElementById('mod-query').value.trim();
  const category = document.querySelector('.chip.active')?.dataset.category || '';
  if (document.querySelector('.tab.active')?.dataset.tab === 'mods') modStatus.textContent = query ? 'Searching Modrinth…' : 'Loading mods…';
  const results = document.getElementById('mod-results');
  // Placeholder cards keep the page steady while Modrinth answers.
  results.replaceChildren(...Array.from({ length: 6 }, () => { const card = document.createElement('div'); card.className = 'mod-card skeleton'; return card; }));
  try {
    const [mods, installed] = await Promise.all([window.nicoClient.searchMods(query, category), window.nicoClient.installedProjects().catch(() => [])]);
    if (number !== searchNumber) return;
    results.replaceChildren();
    const status = document.querySelector('.tab.active')?.dataset.tab === 'mods' ? modStatus : { textContent: '' };
    const label = document.querySelector('.chip.active')?.textContent || 'Popular';
    const game = selectedInstance()?.game || '1.21.11';
    status.textContent = mods.length ? (query ? `${mods.length} compatible results for ${game}` : `${label} mods for Fabric ${game}`) : `No compatible mods for ${game} found.`;
    for (const mod of mods) {
      const card = document.createElement('article'); card.className = 'mod-card';
      const image = document.createElement('img'); image.alt = ''; if (mod.icon) image.src = mod.icon; card.append(image);
      const title = document.createElement('h3'); title.textContent = mod.title; card.append(title);
      const downloads = document.createElement('small'); downloads.textContent = `${Number(mod.downloads).toLocaleString()} downloads`; card.append(downloads);
      const description = document.createElement('p'); description.textContent = mod.description; card.append(description);
      const install = document.createElement('button'); install.className = 'secondary';
      const isInstalled = installed.includes(mod.id);
      install.textContent = isInstalled ? 'Installed' : 'Install';
      install.disabled = isInstalled;
      install.addEventListener('click', async () => {
        install.disabled = true; modProgress.hidden = false; modStatus.textContent = 'Resolving compatible dependencies…';
        try { await window.nicoClient.installMod(mod.id); modStatus.textContent = `${mod.title} installed. Restart Minecraft to load mods.`; install.textContent = 'Installed'; toast(`${mod.title} installed`); await refreshMods(); }
        catch (error) { modStatus.textContent = friendlyError(error, 'Installation failed. Check your connection and try again.'); toast(modStatus.textContent, 'bad'); install.disabled = false; }
        finally { modProgress.hidden = true; }
      });
      card.append(install); results.append(card);
    }
  } catch { if (number === searchNumber) { results.replaceChildren(); modStatus.textContent = 'Could not reach Modrinth. Check your connection and try again.'; } }
}
let searchTimer;
document.getElementById('mod-query').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 300); });
document.querySelectorAll('.chip').forEach(chip => chip.addEventListener('click', () => {
  document.querySelectorAll('.chip').forEach(other => other.classList.toggle('active', other === chip));
  clearTimeout(searchTimer); void runSearch();
}));
document.getElementById('mod-search-form').addEventListener('submit', event => { event.preventDefault(); clearTimeout(searchTimer); void runSearch(); });
let modsPageOpened = false;
async function openModsPage() {
  void renderBundles();
  if (modsPageOpened) return;
  modsPageOpened = true;
  await runSearch();
  await Promise.all(modUpdateChecks.map(check => check().catch(() => undefined)));
}
void refreshMods();

document.getElementById('open-game').addEventListener('click', async () => {
  try { await window.nicoClient.openGameFolder(); }
  catch { document.getElementById('mods-status').textContent = 'Could not open the game folder.'; }
});

// Drag mods onto the window: they are copied into the NicoClient mods folder.
(() => {
  const zone = document.getElementById('drop-zone');
  let depth = 0;
  const hasFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', event => { if (!hasFiles(event)) return; event.preventDefault(); depth++; zone.hidden = false; });
  window.addEventListener('dragover', event => { if (!hasFiles(event)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; });
  window.addEventListener('dragleave', event => { if (!hasFiles(event)) return; depth = Math.max(0, depth - 1); if (!depth) zone.hidden = true; });
  window.addEventListener('drop', async event => {
    if (!hasFiles(event)) return;
    event.preventDefault(); depth = 0; zone.hidden = true;
    const all = [...event.dataTransfer.files];
    const packs = all.filter(file => /\.mrpack$/i.test(file.name));
    for (const pack of packs) await importModpackFile(() => window.nicoClient.importModpack(pack), pack.name);
    const files = all.filter(file => !/\.mrpack$/i.test(file.name));
    if (!files.length) return;
    try {
      const result = await window.nicoClient.addModFiles(files);
      if (result.added.length) toast(`${result.added.length} mod${result.added.length === 1 ? '' : 's'} installed`);
      if (result.skipped.length) toast(`${result.skipped.length} left out: ${result.skipped.slice(0, 2).map(item => `${item.file} (${item.reason})`).join(', ')}${result.skipped.length > 2 ? ' …' : ''}`, result.added.length ? undefined : 'bad');
      modStatus.textContent = [result.added.length ? `Installed ${result.added.join(', ')}. Restart Minecraft to load them.` : '', ...result.skipped.map(item => `${item.file}: ${item.reason}.`)].filter(Boolean).join(' ');
      showPage('mods'); showTab('mods');
      await refreshMods();
      document.getElementById('installed-mods').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (error) { toast(friendlyError(error, 'Could not install the dropped files.'), 'bad'); }
  });
})();


// ---- Instances
const INSTANCE_COLORS = ['#736af5', '#4c8dff', '#22b8cf', '#34c77b', '#f2b84b', '#ff7a59', '#ec5fa6', '#9aa1bf'];
function instanceColor(instance) { return INSTANCE_COLORS[instance.color % INSTANCE_COLORS.length]; }
function instanceBadge(element, instance) {
  element.textContent = monogram(instance.name);
  element.style.setProperty('--inst', instanceColor(instance));
}
function playedText(instance) {
  if (!instance.lastPlayed) return 'Never played';
  const minutes = Math.round((Date.now() - Date.parse(instance.lastPlayed)) / 60000);
  if (minutes < 2) return 'Played just now';
  if (minutes < 60) return `Played ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Played ${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Played yesterday' : `Played ${days} days ago`;
}
function instanceLabel(instance) { return instance.name.includes(instance.game) ? instance.name : `${instance.name} · ${instance.game}`; }

async function refreshInstances() {
  try { instancesState = await window.nicoClient.instances(); } catch { return; }
  const instance = selectedInstance();
  if (!instance) return;
  instanceBadge(document.getElementById('side-badge'), instance);
  instanceBadge(document.getElementById('browse-badge'), instance);
  document.getElementById('side-name').textContent = instance.name;
  document.getElementById('side-version').textContent = `Fabric ${instance.game}${instance.nicoMod ? ' · NicoClient' : ''}`;
  document.getElementById('hero-version').textContent = instanceLabel(instance);
  document.getElementById('browse-name').textContent = instanceLabel(instance);
  document.getElementById('drop-text').textContent = `Fabric ${instance.game} .jar files go into ${instance.name}. They are copied; your originals stay where they are.`;
  renderSettings();
  renderInstanceGrid();
  renderJumpRow();
  void checkCrash();
}

function instanceCard(instance, compact) {
  const card = document.createElement('article');
  card.className = `instance-card${compact ? ' compact' : ''}${instance.id === instancesState.selected ? ' selected' : ''}`;
  card.style.setProperty('--inst', instanceColor(instance));
  const banner = document.createElement('div'); banner.className = 'instance-banner';
  const badge = document.createElement('span'); badge.className = 'inst-badge big'; instanceBadge(badge, instance);
  const chip = document.createElement('span'); chip.className = 'version-chip'; chip.textContent = instance.game;
  banner.append(badge, chip);
  if (instance.nicoMod) { const nico = document.createElement('span'); nico.className = 'nico-chip'; nico.textContent = 'NICOCLIENT'; banner.append(nico); }
  const body = document.createElement('div'); body.className = 'instance-body';
  const title = document.createElement('h3'); title.textContent = instance.name;
  const meta = document.createElement('small');
  meta.textContent = compact ? playedText(instance) : `Fabric ${instance.loaderVersion} · ${instance.mods} mod${instance.mods === 1 ? '' : 's'}${instance.packs ? ` · ${instance.packs} pack${instance.packs === 1 ? '' : 's'}` : ''}${instance.shaders ? ` · ${instance.shaders} shader${instance.shaders === 1 ? '' : 's'}` : ''}${instance.memory ? ` · ${instance.memory} GB` : ''}`;
  body.append(title, meta);
  if (!compact) { const played = document.createElement('small'); played.className = 'played'; played.textContent = playedText(instance); body.append(played); }
  const actions = document.createElement('div'); actions.className = 'instance-actions';
  const playButton = document.createElement('button'); playButton.className = 'primary small'; playButton.textContent = '▶ Play';
  playButton.addEventListener('click', async event => { event.stopPropagation(); await chooseInstance(instance.id, true); void playInstance(instance.id); });
  actions.append(playButton);
  if (!compact) {
    const manage = document.createElement('button'); manage.className = 'secondary small'; manage.textContent = 'Mods';
    manage.addEventListener('click', async event => { event.stopPropagation(); await chooseInstance(instance.id, true); showPage('mods'); showTab('mods'); });
    const more = document.createElement('button'); more.className = 'secondary small icon'; more.textContent = '⋯'; more.setAttribute('aria-label', `More for ${instance.name}`);
    more.addEventListener('click', event => { event.stopPropagation(); openInstanceMenu(instance, more); });
    actions.append(manage, more);
  }
  body.append(actions);
  card.append(banner, body);
  card.tabIndex = 0;
  card.addEventListener('click', () => chooseInstance(instance.id));
  card.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target === card) void chooseInstance(instance.id); });
  return card;
}
function renderInstanceGrid() {
  const grid = document.getElementById('instance-grid');
  const cards = instancesState.instances.map(instance => instanceCard(instance, false));
  const add = document.createElement('button'); add.className = 'instance-card add';
  add.innerHTML = '<span>+</span><strong>New instance</strong><small>Any Fabric version</small>';
  add.addEventListener('click', () => openInstanceDialog());
  grid.replaceChildren(...cards, add);
}
function renderJumpRow() {
  const recent = [...instancesState.instances].sort((a, b) => (Date.parse(b.lastPlayed || 0) || 0) - (Date.parse(a.lastPlayed || 0) || 0)).slice(0, 4);
  document.getElementById('jump-row').replaceChildren(...recent.map(instance => instanceCard(instance, true)));
}
async function chooseInstance(id, quiet) {
  if (id === instancesState.selected) return;
  try {
    const instance = await window.nicoClient.selectInstance(id);
    if (!quiet) toast(`${instance.name} selected`);
    modsPageOpened = false;
    await refreshInstances();
    await Promise.all([refreshSettings(), refreshProfiles(), refreshMods(), refreshStatus()]);
    if (document.getElementById('mods').classList.contains('active')) { void openModsPage(); if (packKindShown) void refreshPacks(); }
  } catch (error) { toast(friendlyError(error, 'Could not switch the instance.'), 'bad'); }
}
for (const id of ['instance-switch', 'hero-instance', 'browse-target', 'home-all-instances']) document.getElementById(id).addEventListener('click', () => showPage('instances'));
document.getElementById('new-instance').addEventListener('click', () => openInstanceDialog());

// Create and rename dialog
const dialog = document.getElementById('instance-dialog');
let dialogEditing = null, dialogColor = 1, dialogMemory = 0, systemMemory = 0;
async function renderDialogMemory() {
  if (!systemMemory) systemMemory = await window.nicoClient.systemMemory().catch(() => 16);
  const box = document.getElementById('instance-memory');
  // Leave at least 2 GB for Windows and the launcher.
  const choices = [0, 2, 3, 4, 6, 8, 12, 16].filter(gb => gb === 0 || gb <= systemMemory - 2 || gb === dialogMemory);
  box.replaceChildren(...choices.map(gb => {
    const option = document.createElement('button'); option.type = 'button'; option.setAttribute('role', 'radio');
    option.textContent = gb ? `${gb} GB` : 'Auto';
    option.setAttribute('aria-checked', String(gb === dialogMemory));
    option.addEventListener('click', () => { dialogMemory = gb; void renderDialogMemory(); });
    return option;
  }));
  document.getElementById('memory-hint').textContent = `Auto lets the Minecraft Launcher decide (2 GB). Big modpacks and shaders like 4 to 8 GB. This PC has ${systemMemory} GB.`;
}
function renderDialogColors() {
  const box = document.getElementById('instance-colors');
  if (!box.childElementCount) INSTANCE_COLORS.forEach((hex, index) => {
    const swatch = document.createElement('button'); swatch.type = 'button'; swatch.className = 'swatch'; swatch.setAttribute('role', 'radio');
    swatch.style.background = hex; swatch.style.setProperty('--glow', hex); swatch.setAttribute('aria-label', `Color ${index + 1}`);
    swatch.addEventListener('click', () => { dialogColor = index; renderDialogColors(); });
    box.append(swatch);
  });
  box.querySelectorAll('.swatch').forEach((swatch, index) => swatch.setAttribute('aria-checked', String(index === dialogColor)));
}
async function openInstanceDialog(instance) {
  dialogEditing = instance || null;
  dialogColor = instance ? instance.color : (instancesState.instances.length % INSTANCE_COLORS.length);
  dialogMemory = instance?.memory || 0;
  void renderDialogMemory();
  document.getElementById('dialog-eyebrow').textContent = instance ? 'EDIT INSTANCE' : 'NEW INSTANCE';
  document.getElementById('dialog-title').textContent = instance ? instance.name : 'Create an instance';
  document.getElementById('dialog-save').textContent = instance ? 'Save' : 'Create';
  document.getElementById('instance-name').value = instance ? instance.name : '';
  document.getElementById('version-field').hidden = Boolean(instance);
  document.getElementById('dialog-status').textContent = '';
  renderDialogColors();
  dialog.showModal();
  document.getElementById('instance-name').focus();
  if (!instance) {
    const select = document.getElementById('instance-version');
    if (!select.childElementCount) {
      select.disabled = true;
      select.replaceChildren(new Option('Loading versions…', ''));
      try {
        const { games } = await window.nicoClient.gameVersions();
        select.replaceChildren(...games.map(game => new Option(game === '1.21.11' ? `${game}  ·  NicoClient mod` : game, game)));
        select.value = games.includes('1.21.11') ? '1.21.11' : games[0];
        select.disabled = false;
      } catch { select.replaceChildren(new Option('Could not load versions', '')); document.getElementById('dialog-status').textContent = 'Fabric could not be reached. Check your connection and open this again.'; }
    }
  }
}
document.getElementById('instance-version').addEventListener('change', event => {
  document.getElementById('version-hint').textContent = event.target.value === '1.21.11' ? 'Includes the NicoClient mod: HUD, cosmetics, zoom, freelook and all modules.' : 'Fabric and Modrinth mods only. The NicoClient mod runs on 1.21.11.';
});
document.getElementById('dialog-cancel').addEventListener('click', event => { event.preventDefault(); dialog.close(); });
document.getElementById('instance-form').addEventListener('submit', async event => {
  event.preventDefault();
  const save = document.getElementById('dialog-save');
  const status = document.getElementById('dialog-status');
  const name = document.getElementById('instance-name').value;
  save.disabled = true; status.textContent = dialogEditing ? 'Saving…' : 'Creating the instance…';
  try {
    if (dialogEditing) {
      await window.nicoClient.editInstance(dialogEditing.id, { name, color: dialogColor, memory: dialogMemory });
      toast('Instance saved');
      dialog.close(); await refreshInstances();
    } else {
      const game = document.getElementById('instance-version').value;
      if (!game) throw new Error('Choose a Minecraft version.');
      let instance = await window.nicoClient.createInstance({ name, game, color: dialogColor });
      if (dialogMemory) instance = await window.nicoClient.editInstance(instance.id, { memory: dialogMemory });
      toast(`${instance.name} created`);
      dialog.close();
      modsPageOpened = false;
      await refreshInstances();
      await Promise.all([refreshSettings(), refreshMods(), refreshStatus()]);
      showPage('mods'); showTab('bundles');
      modStatus.textContent = `${instance.name} is ready. Add a bundle or some mods, then press Play.`;
    }
  } catch (error) { status.textContent = friendlyError(error, 'Could not save the instance.'); }
  finally { save.disabled = false; }
});

// The ⋯ menu on instance cards
const menu = document.getElementById('instance-menu');
let menuInstance = null;
function openInstanceMenu(instance, anchor) {
  menuInstance = instance;
  menu.querySelector('[data-action="delete"]').hidden = instance.id === 'main';
  const box = anchor.getBoundingClientRect();
  menu.hidden = false;
  menu.style.left = `${Math.min(window.innerWidth - menu.offsetWidth - 12, box.left)}px`;
  menu.style.top = `${Math.min(window.innerHeight - menu.offsetHeight - 12, box.bottom + 6)}px`;
  menu.querySelector('button:not([hidden])').focus();
}
document.addEventListener('click', event => { if (!menu.hidden && !menu.contains(event.target)) menu.hidden = true; });
document.addEventListener('keydown', event => { if (event.key === 'Escape') menu.hidden = true; });
menu.addEventListener('click', async event => {
  const action = event.target.closest('button')?.dataset.action;
  const instance = menuInstance;
  menu.hidden = true;
  if (!action || !instance) return;
  if (action === 'rename') void openInstanceDialog(instance);
  if (action === 'duplicate') {
    toast(`Copying ${instance.name}…`);
    try { const copy = await window.nicoClient.duplicateInstance(instance.id); toast(`${copy.name} created`); await afterInstanceChange(); }
    catch (error) { toast(friendlyError(error, 'Could not copy the instance.'), 'bad'); }
  }
  if (action === 'folder') { try { await window.nicoClient.openGameFolder(instance.id); } catch { toast('Could not open the folder', 'bad'); } }
  if (action === 'delete') {
    if (!confirm(`Delete ${instance.name}? Its folder with mods, packs and worlds goes to the Recycle Bin.`)) return;
    try { await window.nicoClient.deleteInstance(instance.id); toast(`${instance.name} moved to the Recycle Bin`); await refreshInstances(); await Promise.all([refreshSettings(), refreshMods(), refreshStatus()]); }
    catch (error) { toast(friendlyError(error, 'Could not delete the instance.'), 'bad'); await refreshInstances(); }
  }
});
void refreshInstances();

// ---- Browse tabs
function showTab(tab) {
  document.querySelectorAll('.tab').forEach(button => { const on = button.dataset.tab === tab; button.classList.toggle('active', on); button.setAttribute('aria-selected', String(on)); });
  const panel = tab === 'resourcepack' || tab === 'shader' ? 'packs' : tab;
  document.querySelectorAll('.tab-panel').forEach(element => element.classList.toggle('active', element.dataset.panel === panel));
  modStatus.textContent = '';
  packKindShown = panel === 'packs' ? tab : '';
  if (packKindShown) { document.getElementById('pack-query').value = ''; void refreshPacks(); void runPackSearch(); }
  if (tab === 'bundles') void renderBundles();
  if (tab === 'modpacks' && !document.getElementById('modpack-results').childElementCount) void runModpackSearch();
}
document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => showTab(button.dataset.tab)));

// ---- Bundles
let bundleList = null;
async function renderBundles() {
  const grid = document.getElementById('bundle-grid');
  try { bundleList = bundleList || await window.nicoClient.bundles(); } catch { grid.textContent = 'Could not load the bundles.'; return; }
  const instance = selectedInstance();
  grid.replaceChildren(...bundleList.map(bundle => {
    const card = document.createElement('article'); card.className = 'bundle-card'; card.style.setProperty('--bundle', bundle.color);
    const head = document.createElement('div'); head.className = 'bundle-head';
    const icon = document.createElement('span'); icon.className = 'bundle-icon'; icon.textContent = monogram(bundle.name);
    const text = document.createElement('div');
    const title = document.createElement('h3'); title.textContent = bundle.name;
    const tagline = document.createElement('small'); tagline.textContent = `${bundle.mods.length} mods · ${bundle.tagline}`;
    text.append(title, tagline); head.append(icon, text);
    const list = document.createElement('div'); list.className = 'bundle-mods';
    for (const mod of bundle.mods) { const pill = document.createElement('span'); pill.textContent = mod.name; list.append(pill); }
    const install = document.createElement('button'); install.className = 'primary'; install.textContent = `Install into ${instance ? instance.name : 'instance'}`;
    install.addEventListener('click', () => installBundleNow(bundle, install));
    card.append(head, list, install);
    return card;
  }));
}
async function installBundleNow(bundle, button) {
  document.querySelectorAll('.bundle-card button, #shader-bundle').forEach(element => { element.disabled = true; });
  modProgress.hidden = false; modStatus.textContent = `Installing ${bundle.name}…`;
  try {
    const result = await window.nicoClient.installBundle(bundle.id);
    const skipped = result.skipped.map(item => `${item.name} (${item.reason})`).join(', ');
    modStatus.textContent = `${bundle.name}: ${result.installed.length} of ${bundle.mods.length} mods ready.${skipped ? ` Skipped: ${skipped}.` : ''} Restart Minecraft to load them.`;
    toast(`${bundle.name} installed${result.skipped.length ? ` (${result.skipped.length} skipped)` : ''}`, result.installed.length ? 'good' : 'bad');
    if (button) button.textContent = 'Installed ✓';
    await refreshMods(); void refreshInstances();
  } catch (error) { modStatus.textContent = friendlyError(error, 'The bundle could not be installed.'); toast(modStatus.textContent, 'bad'); }
  finally { modProgress.hidden = true; document.querySelectorAll('.bundle-card button, #shader-bundle').forEach(element => { element.disabled = false; }); }
}
document.getElementById('shader-bundle').addEventListener('click', async () => {
  bundleList = bundleList || await window.nicoClient.bundles();
  const bundle = bundleList.find(item => item.id === 'shaders');
  if (bundle) await installBundleNow(bundle, null);
  void refreshPacks();
});

// ---- Resource packs and shaders
const PACK_TEXT = {
  resourcepack: { title: 'Installed resource packs', placeholder: 'Search resource packs', note: 'Turn packs on in the game: Options, Resource Packs.' },
  shader: { title: 'Installed shaders', placeholder: 'Search Iris shaders', note: 'Pick a shader in the game: Options, Video Settings, Shader Packs.' }
};
let packSearchNumber = 0;
async function runPackSearch() {
  const kind = packKindShown; if (!kind) return;
  const number = ++packSearchNumber;
  const query = document.getElementById('pack-query').value.trim();
  const results = document.getElementById('pack-results');
  results.replaceChildren(...Array.from({ length: 6 }, () => { const card = document.createElement('div'); card.className = 'mod-card skeleton'; return card; }));
  try {
    const [packs, installed] = await Promise.all([window.nicoClient.searchPacks(kind, query), window.nicoClient.installedPacks(kind).catch(() => [])]);
    if (number !== packSearchNumber) return;
    const game = selectedInstance()?.game || '';
    modStatus.textContent = packs.length ? `${packs.length} ${kind === 'shader' ? 'shaders' : 'resource packs'} for ${game}` : `Nothing found for ${game}.`;
    results.replaceChildren(...packs.map(pack => {
      const card = document.createElement('article'); card.className = 'mod-card';
      const image = document.createElement('img'); image.alt = ''; if (pack.icon) image.src = pack.icon;
      const title = document.createElement('h3'); title.textContent = pack.title;
      const downloads = document.createElement('small'); downloads.textContent = `${Number(pack.downloads).toLocaleString()} downloads`;
      const description = document.createElement('p'); description.textContent = pack.description;
      const install = document.createElement('button'); install.className = 'secondary';
      const done = installed.includes(pack.id);
      install.textContent = done ? 'Installed' : 'Install'; install.disabled = done;
      install.addEventListener('click', async () => {
        install.disabled = true; modProgress.hidden = false; modStatus.textContent = `Downloading ${pack.title}…`;
        try { await window.nicoClient.installPack(kind, pack.id); install.textContent = 'Installed'; modStatus.textContent = `${pack.title} installed. ${PACK_TEXT[kind].note}`; toast(`${pack.title} installed`); void refreshPacks(); void refreshInstances(); }
        catch (error) { modStatus.textContent = friendlyError(error, 'Download failed.'); toast(modStatus.textContent, 'bad'); install.disabled = false; }
        finally { modProgress.hidden = true; }
      });
      card.append(image, title, downloads, description, install);
      return card;
    }));
  } catch { if (number === packSearchNumber) { results.replaceChildren(); modStatus.textContent = 'Could not reach Modrinth. Check your connection and try again.'; } }
}
async function refreshPacks() {
  const kind = packKindShown; if (!kind) return;
  document.getElementById('packs-installed-title').textContent = PACK_TEXT[kind].title;
  document.getElementById('pack-query').placeholder = PACK_TEXT[kind].placeholder;
  document.getElementById('packs-note').textContent = PACK_TEXT[kind].note;
  const container = document.getElementById('installed-packs');
  if (kind === 'shader') {
    let mods = [];
    try { mods = await window.nicoClient.listMods(); } catch { /* hint stays hidden */ }
    document.getElementById('shader-hint').hidden = mods.some(mod => mod.enabled && /^iris/i.test(mod.name));
  } else document.getElementById('shader-hint').hidden = true;
  try {
    const packs = await window.nicoClient.listPacks(kind);
    if (kind !== packKindShown) return;
    container.replaceChildren();
    if (!packs.length) container.textContent = 'Nothing installed yet.';
    for (const pack of packs) {
      const row = document.createElement('div'); row.className = 'installed-row';
      const left = document.createElement('div'); left.className = 'installed-left';
      const name = pack.name.replace(/\.zip$/i, '').replace(/[-_]+/g, ' ');
      const mono = document.createElement('span'); mono.className = 'mono'; mono.textContent = monogram(name);
      const label = document.createElement('div'); label.className = 'installed-name';
      const title = document.createElement('strong'); title.textContent = name;
      const detail = document.createElement('small'); detail.textContent = pack.folder ? 'Folder' : pack.name;
      label.append(title, detail); left.append(mono, label); row.append(left);
      if (!pack.folder) {
        const remove = document.createElement('button'); remove.className = 'secondary danger'; remove.textContent = 'Remove';
        remove.addEventListener('click', async () => {
          if (!confirm(`Remove ${name}?`)) return;
          remove.disabled = true;
          try { await window.nicoClient.removePack(kind, pack.name); toast(`${name} removed`); void refreshPacks(); void runPackSearch(); void refreshInstances(); }
          catch (error) { toast(friendlyError(error, 'Could not remove it.'), 'bad'); remove.disabled = false; }
        });
        row.append(remove);
      }
      container.append(row);
    }
  } catch { container.textContent = 'Could not read the folder.'; }
}
let packTimer;
document.getElementById('pack-query').addEventListener('input', () => { clearTimeout(packTimer); packTimer = setTimeout(runPackSearch, 300); });
document.getElementById('pack-search-form').addEventListener('submit', event => { event.preventDefault(); clearTimeout(packTimer); void runPackSearch(); });
document.getElementById('open-packs').addEventListener('click', async () => { try { await window.nicoClient.openPackFolder(packKindShown); } catch { toast('Could not open the folder', 'bad'); } });


// ---- Modpacks
async function afterInstanceChange() {
  modsPageOpened = false;
  await refreshInstances();
  await Promise.all([refreshSettings(), refreshProfiles(), refreshMods(), refreshStatus()]);
}
let modpackBusy = false;
async function importModpackFile(run, label) {
  if (modpackBusy) { toast('A modpack is already being installed', 'bad'); return; }
  modpackBusy = true;
  showPage('mods'); showTab('modpacks');
  document.querySelectorAll('#modpack-results button, #import-modpack').forEach(element => { element.disabled = true; });
  modProgress.hidden = false; modStatus.textContent = `Installing ${label}…`;
  try {
    const instance = await run();
    if (!instance) { modStatus.textContent = ''; return; }
    toast(`${instance.name} is ready`);
    await afterInstanceChange();
    modStatus.textContent = `${instance.name} (${instance.game}) is installed as a new instance and selected. Press Play to start it.`;
  } catch (error) { modStatus.textContent = friendlyError(error, 'The modpack could not be installed.'); toast(modStatus.textContent, 'bad'); }
  finally {
    modpackBusy = false; modProgress.hidden = true;
    document.querySelectorAll('#modpack-results button, #import-modpack').forEach(element => { element.disabled = false; });
  }
}
document.getElementById('import-modpack').addEventListener('click', () => importModpackFile(() => window.nicoClient.pickModpack(), 'the modpack'));
let modpackSearchNumber = 0;
async function runModpackSearch() {
  const number = ++modpackSearchNumber;
  const query = document.getElementById('modpack-query').value.trim();
  const results = document.getElementById('modpack-results');
  results.replaceChildren(...Array.from({ length: 6 }, () => { const card = document.createElement('div'); card.className = 'mod-card skeleton'; return card; }));
  try {
    const packs = await window.nicoClient.searchModpacks(query);
    if (number !== modpackSearchNumber) return;
    results.replaceChildren(...packs.map(pack => {
      const card = document.createElement('article'); card.className = 'mod-card';
      const image = document.createElement('img'); image.alt = ''; if (pack.icon) image.src = pack.icon;
      const title = document.createElement('h3'); title.textContent = pack.title;
      const downloads = document.createElement('small'); downloads.textContent = `${Number(pack.downloads).toLocaleString()} downloads${pack.versions.length ? ` · up to ${pack.versions[0]}` : ''}`;
      const description = document.createElement('p'); description.textContent = pack.description;
      const install = document.createElement('button'); install.className = 'secondary'; install.textContent = 'Install as instance';
      install.disabled = modpackBusy;
      install.addEventListener('click', () => importModpackFile(() => window.nicoClient.installModpack(pack.id), pack.title));
      card.append(image, title, downloads, description, install);
      return card;
    }));
    if (!packs.length) results.textContent = 'No Fabric modpacks found.';
  } catch { if (number === modpackSearchNumber) { results.replaceChildren(); modStatus.textContent = 'Could not reach Modrinth. Check your connection and try again.'; } }
}
let modpackTimer;
document.getElementById('modpack-query').addEventListener('input', () => { clearTimeout(modpackTimer); modpackTimer = setTimeout(runModpackSearch, 300); });
document.getElementById('modpack-search-form').addEventListener('submit', event => { event.preventDefault(); clearTimeout(modpackTimer); void runModpackSearch(); });


// ---- Screenshots
let shots = [], shotFilter = '', shotShown = -1;
const shotStatus = document.getElementById('shot-status');
function visibleShots() { return shotFilter ? shots.filter(shot => shot.instance === shotFilter) : shots; }
function shotInstanceName(id) { return instancesState.instances.find(item => item.id === id)?.name || 'Instance'; }
async function refreshShots() {
  try { shots = await window.nicoClient.screenshots(); } catch { shotStatus.textContent = 'Could not read the screenshot folders.'; return; }
  if (shotFilter && !shots.some(shot => shot.instance === shotFilter)) shotFilter = '';
  const filter = document.getElementById('shot-filter');
  const ids = [...new Set(shots.map(shot => shot.instance))];
  filter.replaceChildren(...[['', 'All'], ...ids.map(id => [id, shotInstanceName(id)])].map(([id, label]) => {
    const chip = document.createElement('button'); chip.className = `chip${id === shotFilter ? ' active' : ''}`;
    chip.textContent = `${label} · ${id ? shots.filter(shot => shot.instance === id).length : shots.length}`;
    chip.addEventListener('click', () => { shotFilter = id; void refreshShots(); });
    return chip;
  }));
  filter.hidden = ids.length < 2;
  renderShots();
}
// Thumbnails load as they scroll into view.
const thumbObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const image = entry.target; thumbObserver.unobserve(image);
    window.nicoClient.screenshotImage(image.dataset.instance, image.dataset.name).then(url => { image.src = url; image.classList.add('loaded'); }).catch(() => image.classList.add('broken'));
  }
}, { rootMargin: '300px' });
function shotDate(time) { return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
function renderShots() {
  const grid = document.getElementById('shot-grid');
  const list = visibleShots();
  shotStatus.textContent = list.length ? `${list.length} screenshot${list.length === 1 ? '' : 's'}` : 'No screenshots yet. Press F2 in the game to take one.';
  grid.replaceChildren(...list.map((shot, index) => {
    const card = document.createElement('button'); card.className = 'shot-card';
    const image = document.createElement('img'); image.alt = shot.name; image.dataset.instance = shot.instance; image.dataset.name = shot.name;
    const caption = document.createElement('span');
    const when = document.createElement('strong'); when.textContent = shotDate(shot.time);
    const where = document.createElement('small'); where.textContent = shotInstanceName(shot.instance);
    caption.append(when, where);
    card.append(image, caption);
    card.addEventListener('click', () => openShot(index));
    thumbObserver.observe(image);
    return card;
  }));
}
const shotDialog = document.getElementById('shot-dialog');
async function openShot(index) {
  const list = visibleShots();
  if (!list.length) { shotDialog.close(); return; }
  shotShown = (index + list.length) % list.length;
  const shot = list[shotShown];
  document.getElementById('shot-title').textContent = shotDate(shot.time);
  document.getElementById('shot-meta').textContent = `${shotInstanceName(shot.instance)} · ${shot.name} · ${(shot.size / 1048576).toFixed(1)} MB`;
  const large = document.getElementById('shot-large');
  large.classList.remove('loaded');
  if (!shotDialog.open) shotDialog.showModal();
  try { const url = await window.nicoClient.screenshotImage(shot.instance, shot.name, true); if (visibleShots()[shotShown] === shot) { large.src = url; large.classList.add('loaded'); } }
  catch (error) { toast(friendlyError(error, 'Could not open the screenshot.'), 'bad'); }
}
function currentShot() { return visibleShots()[shotShown]; }
document.getElementById('shot-prev').addEventListener('click', () => openShot(shotShown - 1));
document.getElementById('shot-next').addEventListener('click', () => openShot(shotShown + 1));
document.getElementById('shot-close').addEventListener('click', () => shotDialog.close());
shotDialog.addEventListener('keydown', event => { if (event.key === 'ArrowLeft') void openShot(shotShown - 1); if (event.key === 'ArrowRight') void openShot(shotShown + 1); });
shotDialog.addEventListener('click', event => { if (event.target === shotDialog) shotDialog.close(); });
document.getElementById('shot-copy').addEventListener('click', async () => {
  const shot = currentShot(); if (!shot) return;
  try { await window.nicoClient.copyScreenshot(shot.instance, shot.name); toast('Copied. Paste it anywhere with Ctrl+V'); } catch (error) { toast(friendlyError(error, 'Could not copy.'), 'bad'); }
});
document.getElementById('shot-show').addEventListener('click', () => { const shot = currentShot(); if (shot) window.nicoClient.showScreenshot(shot.instance, shot.name).catch(() => toast('Could not open the folder', 'bad')); });
document.getElementById('shot-delete').addEventListener('click', async () => {
  const shot = currentShot(); if (!shot || !confirm('Move this screenshot to the Recycle Bin?')) return;
  try {
    await window.nicoClient.deleteScreenshot(shot.instance, shot.name);
    toast('Moved to the Recycle Bin');
    shots = shots.filter(item => item !== shot);
    renderShots();
    if (visibleShots().length) void openShot(shotShown); else shotDialog.close();
  } catch (error) { toast(friendlyError(error, 'Could not delete it.'), 'bad'); }
});


// ---- Crash helper: tells in plain words why the last game of the selected instance crashed.
let crashShown = null;
async function checkCrash() {
  const card = document.getElementById('crash-card');
  const instance = selectedInstance();
  let crash = null;
  try { crash = instance ? await window.nicoClient.instanceCrash(instance.id) : null; } catch { crash = null; }
  const seen = Number(localStorage.getItem(`crashSeen:${instance?.id}`) || 0);
  if (!crash || crash.time <= seen) { card.hidden = true; crashShown = null; return; }
  crashShown = { id: instance.id, ...crash };
  document.getElementById('crash-when').textContent = `${instance.name.toUpperCase()} CRASHED · ${new Date(crash.time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
  document.getElementById('crash-title').textContent = crash.title;
  document.getElementById('crash-detail').textContent = crash.detail;
  const fix = document.getElementById('crash-fix');
  fix.hidden = !['memory', 'mod', 'mods', 'crash'].includes(crash.kind) || (crash.kind === 'crash' && !crash.mods.length);
  fix.textContent = crash.kind === 'memory' ? 'Give it more RAM' : 'Check the mods';
  card.hidden = false;
}
document.getElementById('crash-dismiss').addEventListener('click', () => {
  if (crashShown) localStorage.setItem(`crashSeen:${crashShown.id}`, String(crashShown.time));
  document.getElementById('crash-card').hidden = true;
});
document.getElementById('crash-open').addEventListener('click', () => { if (crashShown) window.nicoClient.openCrash(crashShown.id).catch(error => toast(friendlyError(error, 'Could not open the report.'), 'bad')); });
document.getElementById('crash-fix').addEventListener('click', () => {
  if (!crashShown) return;
  if (crashShown.kind === 'memory') { showPage('instances'); openInstanceDialog(selectedInstance()); return; }
  showPage('mods');
  document.querySelector('.tab[data-tab="mods"]')?.click();
  // Point at the suspected mod in the installed list once it is drawn.
  setTimeout(() => {
    const list = document.getElementById('installed-mods');
    const wanted = crashShown.mods.map(mod => mod.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const rows = [...list.children].filter(row => wanted.some(mod => mod && row.textContent.toLowerCase().replace(/[^a-z0-9]/g, '').includes(mod)));
    for (const row of rows) { row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }
    (rows[0] || list).scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 400);
});
window.addEventListener('focus', () => { void checkCrash(); });
