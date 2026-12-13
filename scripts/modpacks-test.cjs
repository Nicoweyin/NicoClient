'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const { parseIndex, safeRelative, installPackInto, readPack } = require('../dist/modpacks.js');

// A small ZIP writer (deflate) for test packs.
function zip(files) {
  const locals = [], centrals = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), packed = zlib.deflateRawSync(data), nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed); centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const dir = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}
const sha = data => createHash('sha512').update(data).digest('hex');
const file = (p, data, extra = {}) => ({ path: p, hashes: { sha1: 'x', sha512: sha(data) }, fileSize: data.length, downloads: [`https://cdn.modrinth.com/data/${encodeURIComponent(p)}`], ...extra });
const index = (files, deps = { minecraft: '1.20.1', 'fabric-loader': '0.16.10' }) => ({ formatVersion: 1, game: 'minecraft', versionId: '1', name: 'Test Pack', files, dependencies: deps });

async function withDir(work) {
  const base = path.join(__dirname, '..', '.smoke-test-data'); await fs.mkdir(base, { recursive: true });
  const dir = await fs.mkdtemp(path.join(base, 'modpack-'));
  try { await work(dir); } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

test('modpack paths cannot leave the instance', () => {
  assert.equal(safeRelative('mods/sodium.jar'), path.join('mods', 'sodium.jar'));
  for (const bad of ['../x.jar', 'mods/../../x', '/etc/x', 'C:/x', 'mods\\..\\x', 'mods/con.jar', 'mods/', '', 'a/./b', 'mods/x.jar.']) assert.throws(() => safeRelative(bad), /path/, bad);
});

test('only Fabric packs with checked files and allowed hosts are accepted', () => {
  const jar = Buffer.from('jar');
  const ok = parseIndex(index([file('mods/a.jar', jar), file('mods/server.jar', jar, { env: { client: 'unsupported', server: 'required' } })]));
  assert.deepEqual([ok.name, ok.game, ok.loader, ok.files.length], ['Test Pack', '1.20.1', '0.16.10', 1]);
  assert.throws(() => parseIndex(index([], { minecraft: '1.20.1', forge: '47.1.0' })), /Forge/);
  assert.throws(() => parseIndex(index([], { minecraft: '1.20.1', 'quilt-loader': '0.20.0' })), /Quilt/);
  assert.throws(() => parseIndex(index([], { minecraft: '1.20.1' })), /Fabric Loader/);
  assert.throws(() => parseIndex(index([{ ...file('mods/a.jar', jar), downloads: ['https://evil.example/a.jar'] }])), /does not download from/);
  assert.throws(() => parseIndex(index([{ ...file('mods/a.jar', jar), downloads: ['http://cdn.modrinth.com/a.jar'] }])), /does not download from/);
  assert.throws(() => parseIndex(index([{ ...file('mods/a.jar', jar), hashes: { sha1: 'x' } }])), /SHA-512/);
  assert.throws(() => parseIndex(index([file('../a.jar', jar)])), /unsafe path/);
  assert.throws(() => parseIndex({ ...index([]), game: 'other' }), /not a Minecraft/);
});

test('a pack downloads verified files and unpacks overrides, client ones last', () => withDir(async dir => {
  const jar = Buffer.from('mod jar bytes');
  const pack = path.join(dir, 'pack.mrpack');
  await fs.writeFile(pack, zip({
    'modrinth.index.json': JSON.stringify(index([file('mods/a.jar', jar)])),
    'overrides/config/a.toml': 'from overrides', 'overrides/options.txt': 'keep',
    'client-overrides/config/a.toml': 'from client-overrides'
  }));
  const target = path.join(dir, 'instance'); await fs.mkdir(target);
  const original = global.fetch;
  global.fetch = async input => { assert.match(String(input), /^https:\/\/cdn\.modrinth\.com\//); return new Response(jar); };
  try {
    const progress = [];
    const result = await installPackInto(pack, target, (_t, p) => progress.push(p));
    assert.equal(result.game, '1.20.1');
    assert.equal(await fs.readFile(path.join(target, 'mods', 'a.jar'), 'utf8'), 'mod jar bytes');
    assert.equal(await fs.readFile(path.join(target, 'config', 'a.toml'), 'utf8'), 'from client-overrides');
    assert.equal(await fs.readFile(path.join(target, 'options.txt'), 'utf8'), 'keep');
    assert.equal(progress.at(-1), 100);
    global.fetch = async () => new Response('tampered!!!!!');
    await fs.rm(path.join(target, 'mods', 'a.jar'));
    await assert.rejects(installPackInto(pack, target, () => {}), /hash|larger/);
    await assert.rejects(fs.stat(path.join(target, 'mods', 'a.jar')));
  } finally { global.fetch = original; }
}));

test('an override that escapes the instance is refused', () => withDir(async dir => {
  const pack = path.join(dir, 'evil.mrpack');
  await fs.writeFile(pack, zip({ 'modrinth.index.json': JSON.stringify(index([])), 'overrides/../../evil.txt': 'x' }));
  await fs.mkdir(path.join(dir, 'instance'));
  await assert.rejects(installPackInto(pack, path.join(dir, 'instance'), () => {}), /unsafe path/);
  await assert.rejects(fs.stat(path.join(dir, 'evil.txt')));
  await fs.writeFile(path.join(dir, 'notapack.mrpack'), 'hello');
  await assert.rejects(readPack(path.join(dir, 'notapack.mrpack')), /not a modpack/);
}));
