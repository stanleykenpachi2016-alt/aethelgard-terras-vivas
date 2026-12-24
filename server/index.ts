import { WorldServer } from './WorldServer';

const port = Number(process.env.PORT ?? 8081);
const server = new WorldServer();

server.start(port).then((boundPort) => {
  console.log(`[Aethelgard WorldServer] Listening on ws://0.0.0.0:${boundPort}`);
});

process.on('SIGINT', async () => {
  await server.stop();
  process.exit(0);
});
