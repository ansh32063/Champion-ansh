import { ClientToServerMessage, ServerToClientMessage } from './onlineTypes';

type MessageListener = (msg: ServerToClientMessage) => void;

function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'srv';
  const existing = window.sessionStorage.getItem('cc3d_client_id');
  if (existing) return existing;
  const fresh = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  window.sessionStorage.setItem('cc3d_client_id', fresh);
  return fresh;
}

class OnlineClient {
  public readonly clientId = getOrCreateClientId();
  private ws: WebSocket | null = null;
  private listeners = new Set<MessageListener>();
  private queue: ClientToServerMessage[] = [];
  private activeRoomCode: string | null = null;
  private reconnectTimer: number | null = null;
  private manuallyClosed = false;

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manuallyClosed = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.activeRoomCode) {
        ws.send(
          JSON.stringify({
            type: 'room:sync',
            clientId: this.clientId,
            code: this.activeRoomCode,
          } satisfies ClientToServerMessage),
        );
      }
      while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.queue.shift();
        if (msg) ws.send(JSON.stringify(msg));
      }
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as ServerToClientMessage;
        if (parsed.type === 'room:state') {
          this.activeRoomCode = parsed.room.code;
        }
        this.listeners.forEach((fn) => fn(parsed));
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (!this.manuallyClosed && this.activeRoomCode) {
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      }
    };
  }

  public send(msg: ClientToServerMessage): void {
    this.connect();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      this.queue.push(msg);
    }
  }

  public clearRoom(): void {
    this.activeRoomCode = null;
  }

  public subscribe(fn: MessageListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const onlineClient = new OnlineClient();
