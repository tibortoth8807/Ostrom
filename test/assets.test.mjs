import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const name of ['AK', 'Shotgun', 'Pistol', 'Grenade']) {
  test(`assets/weapons/${name}.glb is a valid single-buffer glTF binary`, () => {
    const b = readFileSync(new URL(`../assets/weapons/${name}.glb`, import.meta.url));
    assert.equal(b.readUInt32LE(0), 0x46546c67, 'magic');
    assert.equal(b.readUInt32LE(4), 2, 'version');
    assert.equal(b.readUInt32LE(8), b.length, 'total length');
    const jsonLen = b.readUInt32LE(12);
    assert.equal(b.readUInt32LE(16), 0x4e4f534a, 'JSON chunk');
    const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString());
    assert.equal(b.readUInt32LE(24 + jsonLen), 0x004e4942, 'BIN chunk');
    assert.equal(json.buffers.length, 1);
    assert.equal(json.buffers[0].uri, undefined, 'no external or data URI');
    assert.ok(json.meshes.length >= 1);
  });
}
