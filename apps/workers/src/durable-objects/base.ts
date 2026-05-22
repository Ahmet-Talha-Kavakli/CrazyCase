import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';

/**
 * BaseGameRoom — shared infrastructure for every game's Durable Object.
 *
 * Handles: WebSocket fan-out to spectators, server seed lifecycle (create/hash/reveal/rotate),
 * round nonce tracking. Game-specific tick loops and outcome computation live in subclasses.
 */
export abstract class BaseGameRoom {
  protected state: DurableObjectState;
  protected env: unknown;
  protected sessions: Set<WebSocket> = new Set();

  protected serverSeed: string | null = null;
  protected serverSeedHash: string | null = null;
  protected nonce = 0;

  constructor(state: DurableObjectState, env: unknown) {
    this.state = state;
    this.env = env;
  }

  protected abstract get gameType(): string;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocket();
    }

    if (url.pathname === '/state') {
      return Response.json(await this.snapshot());
    }

    if (url.pathname === '/rotate-seed') {
      const revealed = await this.rotateSeed();
      return Response.json({ revealedServerSeed: revealed });
    }

    return new Response('Not found', { status: 404 });
  }

  protected handleWebSocket(): Response {
    const [client, server] = Object.values(new WebSocketPair());
    server!.accept();
    this.sessions.add(server!);
    server!.addEventListener('close', () => this.sessions.delete(server!));
    return new Response(null, { status: 101, webSocket: client });
  }

  protected broadcast(message: unknown): void {
    const payload = JSON.stringify(message);
    for (const ws of this.sessions) {
      try {
        ws.send(payload);
      } catch {
        this.sessions.delete(ws);
      }
    }
  }

  protected async ensureSeed(): Promise<{ serverSeed: string; serverSeedHash: string }> {
    if (this.serverSeed === null || this.serverSeedHash === null) {
      this.serverSeed = await createServerSeed();
      this.serverSeedHash = await hashServerSeed(this.serverSeed);
    }
    return { serverSeed: this.serverSeed, serverSeedHash: this.serverSeedHash };
  }

  protected async rotateSeed(): Promise<string> {
    const revealed = this.serverSeed;
    if (revealed === null) {
      throw new Error('No server seed to rotate');
    }
    this.serverSeed = await createServerSeed();
    this.serverSeedHash = await hashServerSeed(this.serverSeed);
    this.nonce = 0;
    this.broadcast({ type: 'seed-rotated', revealedServerSeed: revealed, newServerSeedHash: this.serverSeedHash });
    return revealed;
  }

  protected abstract snapshot(): Promise<unknown>;
}
