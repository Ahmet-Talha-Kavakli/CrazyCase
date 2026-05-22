import { CrashRound } from './durable-objects/crash-round.js';
import { JackpotRound } from './durable-objects/jackpot-round.js';
import { CoinflipMatch } from './durable-objects/coinflip-match.js';
import { CaseBattleRoom } from './durable-objects/case-battle-room.js';

export { CrashRound, JackpotRound, CoinflipMatch, CaseBattleRoom };

export interface Env {
  CRASH_ROUND: DurableObjectNamespace;
  JACKPOT_ROUND: DurableObjectNamespace;
  COINFLIP_MATCH: DurableObjectNamespace;
  CASE_BATTLE_ROOM: DurableObjectNamespace;
}

const ROOM_NAMESPACES: Record<string, keyof Env> = {
  'crash': 'CRASH_ROUND',
  'jackpot': 'JACKPOT_ROUND',
  'coinflip': 'COINFLIP_MATCH',
  'case-battle': 'CASE_BATTLE_ROOM',
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/rooms\/([a-z-]+)\/([a-zA-Z0-9_-]+)\/?(.*)$/);
    if (!match) {
      return new Response('Not found', { status: 404 });
    }

    const [, gameType, roomId, rest] = match;
    const namespaceKey = ROOM_NAMESPACES[gameType!];
    if (!namespaceKey) {
      return new Response(`Unknown game type: ${gameType}`, { status: 404 });
    }

    const namespace = env[namespaceKey] as DurableObjectNamespace;
    const id = namespace.idFromName(roomId!);
    const stub = namespace.get(id);

    const subPath = rest ?? '';
    const forwarded = new Request(new URL(`/${subPath}`, request.url), request);
    return stub.fetch(forwarded);
  },
} satisfies ExportedHandler<Env>;
