import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { DEFAULT_APPEARANCE, ServerMessage } from '../shared/protocol';
import { WorldServer } from '../server/WorldServer';

function waitForMessage<T extends ServerMessage['type']>(
  ws: WebSocket,
  type: T,
  timeoutMs = 3000,
): Promise<Extract<ServerMessage, { type: T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}`)), timeoutMs);
    const handler = (raw: WebSocket.RawData) => {
      const msg = JSON.parse(String(raw)) as ServerMessage;
      if (msg.type === type) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(msg as Extract<ServerMessage, { type: T }>);
      }
    };
    ws.on('message', handler);
  });
}

async function run(): Promise<void> {
  const tmpFile = path.join(os.tmpdir(), `aethelgard-test-${Date.now()}.json`);
  const server = new WorldServer({ persistenceFile: tmpFile });
  const port = await server.start(0);
  const url = `ws://127.0.0.1:${port}`;

  const c1 = new WebSocket(url);
  const w1 = await waitForMessage(c1, 'welcome');
  assert.ok(w1.playerId.startsWith('plr_'), 'Client 1 should receive a server-assigned playerId');

  const c2 = new WebSocket(url);
  const [w2, joinedOn1] = await Promise.all([
    waitForMessage(c2, 'welcome'),
    waitForMessage(c1, 'player_joined'),
  ]);
  assert.equal(joinedOn1.player.id, w2.playerId, 'Client 1 should see Client 2 join');

  // 1. Authoritative building placement sync + persistence
  const bldOn2Promise = waitForMessage(c2, 'building_placed');
  c1.send(
    JSON.stringify({
      type: 'place_building',
      piece: {
        id: 'test_door_1',
        type: 'door_wall',
        position: { x: 18, y: 3.1, z: 26 },
        rotationY: 0,
        doorOpen: false,
      },
    }),
  );
  const bldOn2 = await bldOn2Promise;
  assert.equal(bldOn2.piece.id, 'test_door_1');
  assert.equal(bldOn2.piece.ownerId, w1.playerId, 'Server must stamp authoritative ownerId');
  assert.ok(fs.existsSync(tmpFile), 'World state should persist to disk');

  // 2. Authoritative door toggle broadcast
  const doorOn1Promise = waitForMessage(c1, 'door_toggled');
  c2.send(JSON.stringify({ type: 'toggle_door', pieceId: 'test_door_1' }));
  const doorOn1 = await doorOn1Promise;
  assert.equal(doorOn1.doorOpen, true);

  // 3. Anti-duplication harvest check
  const harvestOkPromise = waitForMessage(c2, 'node_harvested');
  c1.send(
    JSON.stringify({
      type: 'harvest_node',
      nodeId: 'node_crystal_99',
      resource: 'crystal',
      amount: 1,
    }),
  );
  const harvestOk = await harvestOkPromise;
  assert.equal(harvestOk.nodeId, 'node_crystal_99');

  const rejectPromise = waitForMessage(c2, 'action_rejected');
  c2.send(
    JSON.stringify({
      type: 'harvest_node',
      nodeId: 'node_crystal_99',
      resource: 'crystal',
      amount: 1,
    }),
  );
  const rejected = await rejectPromise;
  assert.ok(rejected.reason.includes('antiduplicação'), 'Double harvest must be rejected authoritatively');

  // 4. Player movement & appearance synchronization tick
  c1.send(JSON.stringify({ type: 'hello', appearance: { ...DEFAULT_APPEARANCE, name: 'Arwen' } }));
  c1.send(JSON.stringify({ type: 'move', position: { x: 25, y: 3.4, z: 22 }, yaw: 1.2, anim: 'run' }));
  const tick = await waitForMessage(c2, 'world_tick');
  const peer1 = tick.players.find((p) => p.id === w1.playerId);
  assert.ok(peer1, 'World tick should include Client 1');
  assert.equal(peer1.position.x, 25);

  c1.close();
  c2.close();
  await server.stop();
  fs.rmSync(tmpFile, { force: true });

  console.log('✅ All authoritative multiplayer WorldServer tests passed!');
}

run().catch((err) => {
  console.error('❌ Server test failed:', err);
  process.exit(1);
});
