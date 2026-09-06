import { fileURLToPath } from 'node:url';
import { createGameServer } from '../server/index.js';
import { createStaticHandler } from '../server/static.js';

const requestHandler = await createStaticHandler(fileURLToPath(new URL('../dist/', import.meta.url)));
const game = await createGameServer({
  host: '127.0.0.1',
  port: Number(process.env.PORT) || 8788,
  maxPlayers: Number(process.env.MAX_PLAYERS) || 8,
  maxRooms: Number(process.env.MAX_ROOMS) || 1,
  requestHandler,
});
console.log(`Built Cahills game listening on http://127.0.0.1:${game.port}`);
const stop = async () => { await game.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
