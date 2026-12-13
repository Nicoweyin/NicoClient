'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { readStore, createInstance, selectInstance, editInstance, forgetInstance, markPlayed, instanceDirectory, getInstance } = require('../dist/instances.js');
const { setupOfficialProfile } = require('../dist/official-profile.js');
const { installBundle, BUNDLES } = require('../dist/bundles.js');

async function withDir(work) {
  const base = path.join(__dirname, '..', '.smoke-test-data'); await fs.mkdir(base, { recursive: true });
  const dir = await fs.mkdtemp(path.join(base, 'instances-'));
  try { await work(dir); } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

test('the main instance is always there and keeps the original folder', () => withDir(async root => {
  const store = await readStore(root);
  assert.equal(store.selected, 'main');
  assert.deepEqual(store.instances.map(item => [item.id, item.game]), [['main', '1.21.11']]);
  assert.equal(instanceDirectory(root, store.instances[0]), root);
  await fs.writeFile(path.join(root, 'instances.json'), 'broken');
  assert.equal((await readStore(root)).instances.length, 1);
}));

test('instances are created, selected, renamed and forgotten safely', () => withDir(async root => {
  const created = await createInstance(root, { name: '  Old  PvP ', game: '1.20.1', loaderVersion: '0.20.1', color: 3 });
  assert.equal(created.name, 'Old PvP');
  assert.match(created.id, /^[a-f0-9]{12}$/);
  assert.equal((await getInstance(root)).id, created.id, 'a new instance becomes the selected one');
  const dir = instanceDirectory(root, created);
  assert.equal(dir, path.join(root, 'instances', created.id));
  assert.deepEqual((await fs.readdir(dir)).sort(), ['config', 'logs', 'mods', 'resourcepacks', 'shaderpacks']);
  await assert.rejects(createInstance(root, { name: 'old pvp', game: '1.20.1', loaderVersion: '0.20.1' }), /already has this name/);
  await assert.rejects(createInstance(root, { name: 'Bad', game: '1.20.1/../x', loaderVersion: '0.20.1' }), /Invalid Minecraft version/);
  await assert.rejects(createInstance(root, { name: '', game: '1.20.1', loaderVersion: '0.20.1' }), /name/);
  await assert.rejects(createInstance(root, { name: 'x'.repeat(33), game: '1.20.1', loaderVersion: '0.20.1' }), /32/);
  assert.equal((await editInstance(root, created.id, { name: 'Classic', color: 9 })).color, 1);
  await markPlayed(root, created.id);
  assert.ok((await getInstance(root, created.id)).lastPlayed);
  await selectInstance(root, 'main');
  await assert.rejects(selectInstance(root, 'nope'), /no longer exists/);
  await assert.rejects(forgetInstance(root, 'main'), /cannot be deleted/);
  await selectInstance(root, created.id);
  assert.equal(await forgetInstance(root, created.id), dir);
  const store = await readStore(root);
  assert.equal(store.selected, 'main');
  assert.equal(store.instances.length, 1);
}));

test('a stored instance with a tampered id or version is ignored', () => withDir(async root => {
  await fs.writeFile(path.join(root, 'instances.json'), JSON.stringify({ selected: '../../x', instances: [
    { id: '../../x', name: 'Evil', game: '1.20.1', loaderVersion: '0.20.1' },
    { id: 'aaaaaaaaaaaa', name: 'Odd', game: '1.20.1"', loaderVersion: '0.20.1' },
    { id: 'bbbbbbbbbbbb', name: 'Fine', game: '26.1.2', loaderVersion: '0.20.1' }
  ] }));
  const store = await readStore(root);
  assert.deepEqual(store.instances.map(item => item.name), ['NicoClient', 'Fine']);
  assert.equal(store.selected, 'main');
}));

test('instance profiles use their own version and folder and follow renames', () => withDir(async dir => {
  const minecraft = path.join(dir, '.minecraft'), game = path.join(dir, 'inst');
  await fs.mkdir(path.join(game, 'mods'), { recursive: true }); await fs.mkdir(minecraft);
  await fs.writeFile(path.join(game, 'mods', 'fabric-api-0.92.jar'), 'api');
  const file = path.join(minecraft, 'launcher_profiles.json');
  await fs.writeFile(file, JSON.stringify({ profiles: { keep: { name: 'Mine' } } }));
  const original = global.fetch;
  const urls = [];
  global.fetch = async input => {
    const url = String(input); urls.push(url);
    if (url.startsWith('https://meta.fabricmc.net/')) return Response.json({ id: 'fabric-loader-0.20.1-1.20.1', inheritsFrom: '1.20.1', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient' });
    if (url.includes('/version_file/')) return Response.json({ id: 'v', project_id: 'P7dR8mSH', game_versions: ['1.20.1'], loaders: ['fabric'] });
    throw new Error('Unexpected ' + url);
  };
  try {
    await setupOfficialProfile(minecraft, game, undefined, undefined, { name: 'NicoClient · Old', game: '1.20.1', loader: '0.20.1' });
    await setupOfficialProfile(minecraft, game, undefined, undefined, { name: 'NicoClient · Renamed', game: '1.20.1', loader: '0.20.1' });
    const profiles = JSON.parse(await fs.readFile(file, 'utf8')).profiles;
    const ours = Object.values(profiles).filter(profile => profile.gameDir === game);
    assert.equal(ours.length, 1);
    assert.equal(ours[0].name, 'NicoClient · Renamed');
    assert.equal(ours[0].lastVersionId, 'fabric-loader-0.20.1-1.20.1');
    assert.deepEqual(profiles.keep, { name: 'Mine' });
    assert.ok(urls.some(url => url.includes('/loader/1.20.1/0.20.1/profile/json')));
    assert.deepEqual(await fs.readdir(path.join(game, 'mods')), ['fabric-api-0.92.jar'], 'no NicoClient mod outside 1.21.11');
  } finally { global.fetch = original; }
}));

test('a bundle installs what exists for the version and reports the rest', () => withDir(async dir => {
  const { createHash } = require('node:crypto');
  const bundle = BUNDLES.find(item => item.id === 'pvp');
  const available = new Set([bundle.mods[0].id, bundle.mods[1].id]);
  const original = global.fetch;
  global.fetch = async input => {
    const url = new URL(String(input));
    if (url.hostname === 'cdn.modrinth.com') return new Response(Buffer.from(url.pathname.slice(1)));
    if (url.pathname.includes('/version_file/')) return new Response('', { status: 404 });
    const match = url.pathname.match(/\/project\/(\w+)\/version$/);
    if (match) {
      assert.equal(url.searchParams.get('game_versions'), '["1.20.1"]');
      if (!available.has(match[1])) return Response.json([]);
      const bytes = Buffer.from(match[1]);
      return Response.json([{ id: `v${match[1]}`, project_id: match[1], version_type: 'release', game_versions: ['1.20.1'], loaders: ['fabric'], dependencies: [], files: [{ filename: `${match[1]}.jar`, url: `https://cdn.modrinth.com/${match[1]}`, primary: true, size: bytes.length, hashes: { sha512: createHash('sha512').update(bytes).digest('hex') } }] }]);
    }
    throw new Error('Unexpected ' + url);
  };
  try {
    const result = await installBundle(dir, 'pvp', '1.20.1', () => {});
    assert.deepEqual(result.installed, [bundle.mods[0].name, bundle.mods[1].name]);
    assert.equal(result.skipped.length, bundle.mods.length - 2);
    assert.match(result.skipped[0].reason, /not available for 1\.20\.1/);
    assert.deepEqual((await fs.readdir(dir)).sort(), [...available].map(id => `${id}.jar`).sort());
    await assert.rejects(installBundle(dir, 'nope', '1.20.1', () => {}), /Unknown bundle/);
  } finally { global.fetch = original; }
}));

test('RAM changes only -Xmx and keeps the player\'s own Java arguments', () => {
  const { withMemory } = require('../dist/official-profile.js');
  assert.equal(withMemory(undefined, 0), undefined);
  assert.match(withMemory(undefined, 4), /^-Xmx4G -XX:\+UnlockExperimentalVMOptions/);
  assert.equal(withMemory('-Xmx2G -Dfoo=1', 6), '-Xmx6G -Dfoo=1');
  assert.equal(withMemory('-Xmx2G -Dfoo=1', 0), '-Dfoo=1');
  assert.equal(withMemory('-Xmx8G', 0), undefined);
  assert.throws(() => withMemory('', 999), /memory/);
});

test('instance memory is stored, validated and cleared', () => withDir(async root => {
  assert.equal((await editInstance(root, 'main', { memory: 6 })).memory, 6);
  assert.equal((await getInstance(root, 'main')).memory, 6);
  await assert.rejects(editInstance(root, 'main', { memory: 5 }), /memory/);
  assert.equal((await editInstance(root, 'main', { memory: 0 })).memory, undefined);
}));

test('the screenshot gallery lists PNGs newest first and refuses unsafe names', () => withDir(async root => {
  const { listShots, shotPath } = require('../dist/screenshots.js');
  const a = path.join(root, 'a'), b = path.join(root, 'b');
  await fs.mkdir(a); await fs.mkdir(b);
  await fs.writeFile(path.join(a, 'old.png'), 'x'); await fs.utimes(path.join(a, 'old.png'), 1000, 1000);
  await fs.writeFile(path.join(b, 'new.png'), 'y'); await fs.writeFile(path.join(b, 'notes.txt'), 'z');
  const list = await listShots([{ instance: 'main', folder: a }, { instance: 'x', folder: b }, { instance: 'gone', folder: path.join(root, 'none') }]);
  assert.deepEqual(list.map(shot => shot.name), ['new.png', 'old.png']);
  assert.equal(await shotPath(a, 'old.png'), path.join(a, 'old.png'));
  for (const bad of ['../a/old.png', 'x\\old.png', 'old.jpg', '.hidden.png']) await assert.rejects(shotPath(a, bad), /Invalid/);
  await assert.rejects(shotPath(a, 'missing.png'));
}));

test('the crash helper explains common crashes in plain words', () => {
  const { explainCrash } = require('../dist/crashes.js');
  assert.equal(explainCrash('[main/INFO] Loading Minecraft\n[Render thread/INFO] Stopping!'), undefined);
  const missing = explainCrash("Incompatible mods found!\n - Mod 'Sodium Extra' (sodium-extra) 0.6 requires any version of 'Sodium' (sodium), which is missing!\n\t - You must install any version of sodium.");
  assert.equal(missing.kind, 'mods');
  assert.match(missing.detail, /Sodium Extra.*requires.*Sodium.*which is missing/);
  assert.equal(explainCrash('java.lang.OutOfMemoryError: Java heap space').kind, 'memory');
  assert.equal(explainCrash('GLFW error 65542: WGL: The driver does not appear to support OpenGL').kind, 'graphics');
  const mixin = explainCrash('Caused by: org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: Mixin apply for mod badmod failed badmod.mixins.json:FooMixin');
  assert.equal(mixin.kind, 'mod'); assert.deepEqual(mixin.mods, ['badmod']);
  const report = explainCrash('---- Minecraft Crash Report ----\nDescription: Rendering overlay\n\nSuspected Mods: \n\tIris (iris)\n\tSodium (sodium)\nStacktrace:');
  assert.equal(report.kind, 'crash'); assert.equal(report.title, 'Rendering overlay'); assert.deepEqual(report.mods, ['Iris', 'Sodium']);
});

test('the crash helper finds only crashes newer than the last start', () => withDir(async root => {
  const { findCrash } = require('../dist/crashes.js');
  await fs.mkdir(path.join(root, 'crash-reports')); await fs.mkdir(path.join(root, 'logs'));
  const old = path.join(root, 'crash-reports', 'crash-2026-01-01_10.00.00-client.txt');
  await fs.writeFile(old, '---- Minecraft Crash Report ----\nDescription: Old crash');
  await fs.utimes(old, 1000, 1000);
  await fs.writeFile(path.join(root, 'logs', 'latest.log'), '[main/INFO] fine');
  assert.equal(await findCrash(root, 5_000_000), undefined);
  assert.equal((await findCrash(root, 0)).title, 'Old crash');
  await fs.writeFile(path.join(root, 'logs', 'latest.log'), 'Exception in thread "main" java.lang.OutOfMemoryError: Java heap space');
  const crash = await findCrash(root, 5_000_000);
  assert.equal(crash.kind, 'memory'); assert.equal(path.basename(crash.file), 'latest.log');
}));
