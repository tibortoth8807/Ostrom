import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../assets/', import.meta.url);
const files = readdirSync(root, { recursive: true }).filter(f => f.endsWith('.glb'));

test('the models the game loads are all present', () => {
  for (const f of ['weapons/AK.glb', 'weapons/Shotgun.glb', 'weapons/Pistol.glb', 'weapons/Grenade.glb',
    'characters/Character_Soldier.glb', 'environment/Container_Long.glb', 'environment/Crate.glb',
    'environment/ExplodingBarrel.glb', 'environment/StreetLight.glb', 'environment/TrafficCone.glb', 'environment/Debris_Tires.glb'])
    assert.ok(files.map(x => x.replaceAll('\\', '/')).includes(f), f);
});

for (const name of files) {
  test(`${name} is a valid single-buffer glTF binary`, () => {
    const b = readFileSync(new URL(name, root));
    assert.equal(b.readUInt32LE(0), 0x46546c67, 'magic');
    assert.equal(b.readUInt32LE(4), 2, 'version');
    assert.equal(b.readUInt32LE(8), b.length, 'total length');
    const jsonLen = b.readUInt32LE(12);
    assert.equal(b.readUInt32LE(16), 0x4e4f534a, 'JSON chunk');
    const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString());
    assert.equal(b.readUInt32LE(24 + jsonLen), 0x004e4942, 'BIN chunk');
    assert.equal(json.buffers.length, 1);
    assert.equal(json.buffers[0].uri, undefined, 'no external or data URI');
    if (name.includes('Character_Soldier')) {
      const anims = json.animations.map(a => a.name);
      for (const a of ['Idle', 'Idle_Shoot', 'Walk', 'Walk_Shoot', 'Run_Gun', 'Run_Shoot', 'Death']) assert.ok(anims.includes(a), `animation ${a}`);
      assert.ok(json.materials.some(m => m.name === 'Character_Main'), 'team colour material');
      assert.ok(json.nodes.some(n => n.name === 'AK'), 'AK on the hand bone');
    }
  });
}
