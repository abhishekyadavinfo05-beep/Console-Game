// Lightweight zero-dependency MQTT 3.1.1 over TLS WebSocket relay
// Enables cross-network mobile phone <-> Big Screen messaging on static hosts (Cloudflare Pages, etc.)

const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeUtf8String(str: string): Uint8Array {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeRemainingLength(len: number): Uint8Array {
  const bytes: number[] = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildConnectPacket(clientId: string): Uint8Array<ArrayBuffer> {
  // Protocol Name: "MQTT", Level: 4 (3.1.1), Flags: 0x02 (Clean Session), KeepAlive: 45s
  const varHeader = new Uint8Array([0, 4, 77, 81, 84, 84, 4, 0x02, 0, 45]);
  const payload = encodeUtf8String(clientId);
  const remLen = encodeRemainingLength(varHeader.length + payload.length);
  return concatBytes(new Uint8Array([0x10]), remLen, varHeader, payload);
}

function buildSubscribePacket(packetId: number, topics: string[]): Uint8Array<ArrayBuffer> {
  const varHeader = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicChunks: Uint8Array[] = [];
  for (const t of topics) {
    topicChunks.push(encodeUtf8String(t), new Uint8Array([0])); // QoS 0
  }
  const payload = concatBytes(...topicChunks);
  const remLen = encodeRemainingLength(varHeader.length + payload.length);
  return concatBytes(new Uint8Array([0x82]), remLen, varHeader, payload);
}

function buildPublishPacket(topic: string, text: string): Uint8Array<ArrayBuffer> {
  const t = encodeUtf8String(topic);
  const body = encoder.encode(text);
  const remLen = encodeRemainingLength(t.length + body.length);
  return concatBytes(new Uint8Array([0x30]), remLen, t, body);
}

const PINGREQ_PACKET = new Uint8Array([0xc0, 0x00]);
const DISCONNECT_PACKET = new Uint8Array([0xe0, 0x00]);

export interface RelayClientOptions {
  topics: string[];
  onReady?: () => void;
  onMessage: (topic: string, payloadText: string) => void;
  onError?: () => void;
}

export class MqttWsRelay {
  private ws: WebSocket | null = null;
  private brokerIdx = 0;
  private destroyed = false;
  private ready = false;
  private nextPacketId = 1;
  private rxBuf: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingPublishes: Array<{ topic: string; text: string }> = [];
  private opts: RelayClientOptions;
  private clientId: string;

  constructor(opts: RelayClientOptions) {
    this.opts = opts;
    this.clientId = `pc_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36).slice(-4)}`;
    this.connect();
  }

  public isReady(): boolean {
    return this.ready && this.ws?.readyState === WebSocket.OPEN;
  }

  public publish(topic: string, data: unknown): void {
    if (this.destroyed) return;
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    if (this.ready && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(buildPublishPacket(topic, text));
      } catch {
        // Ignore send errors on closing socket
      }
    } else {
      this.pendingPublishes.push({ topic, text });
      if (this.pendingPublishes.length > 40) this.pendingPublishes.shift();
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.ready = false;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.connectTimer) clearTimeout(this.connectTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.pingTimer = null;
    this.connectTimer = null;
    this.reconnectTimer = null;
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(DISCONNECT_PACKET);
        }
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  private connect(): void {
    if (this.destroyed) return;
    this.ready = false;
    this.rxBuf = new Uint8Array(0);

    const url = BROKERS[this.brokerIdx % BROKERS.length];
    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
    } catch {
      this.scheduleFailover();
      return;
    }

    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => {
      if (!this.ready && !this.destroyed) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        this.scheduleFailover();
      }
    }, 3500);

    ws.onopen = () => {
      if (this.destroyed || this.ws !== ws) {
        ws.close();
        return;
      }
      ws.send(buildConnectPacket(this.clientId));
    };

    ws.onmessage = (event) => {
      if (this.destroyed || this.ws !== ws) return;
      if (event.data instanceof ArrayBuffer) {
        this.handleChunk(new Uint8Array(event.data));
      }
    };

    ws.onclose = () => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.ready = false;
      if (!this.destroyed && this.ws === ws) {
        this.scheduleFailover();
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // Ignore
      }
    };
  }

  private scheduleFailover(): void {
    if (this.destroyed) return;
    if (this.reconnectTimer) return;
    this.brokerIdx = (this.brokerIdx + 1) % BROKERS.length;
    this.opts.onError?.();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 650);
  }

  private handleChunk(chunk: Uint8Array): void {
    this.rxBuf = concatBytes(this.rxBuf, chunk);

    while (this.rxBuf.length >= 2) {
      const header = this.rxBuf[0];
      const pktType = header >> 4;

      // Decode MQTT variable-length remaining length
      let multiplier = 1;
      let remLen = 0;
      let idx = 1;
      let completeHeader = false;
      while (idx < this.rxBuf.length && idx <= 4) {
        const encodedByte = this.rxBuf[idx];
        remLen += (encodedByte & 0x7f) * multiplier;
        idx += 1;
        if ((encodedByte & 0x80) === 0) {
          completeHeader = true;
          break;
        }
        multiplier *= 128;
      }

      if (!completeHeader) break;
      const totalLen = idx + remLen;
      if (this.rxBuf.length < totalLen) break;

      const body = this.rxBuf.slice(idx, totalLen);
      this.rxBuf = this.rxBuf.slice(totalLen);

      if (pktType === 2) {
        // CONNACK
        if (body.length >= 2 && body[1] === 0 && this.ws && this.ws.readyState === WebSocket.OPEN) {
          if (this.opts.topics.length > 0) {
            this.ws.send(buildSubscribePacket(this.nextPacketId++, this.opts.topics));
          } else {
            this.markReady();
          }
        }
      } else if (pktType === 9) {
        // SUBACK
        this.markReady();
      } else if (pktType === 3) {
        // PUBLISH
        if (body.length >= 2) {
          const topicLen = (body[0] << 8) | body[1];
          const qos = (header >> 1) & 0x03;
          let payloadOffset = 2 + topicLen + (qos > 0 ? 2 : 0);
          if (payloadOffset <= body.length) {
            const topic = decoder.decode(body.slice(2, 2 + topicLen));
            const payloadText = decoder.decode(body.slice(payloadOffset));
            this.opts.onMessage(topic, payloadText);
          }
        }
      }
    }
  }

  private markReady(): void {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    this.ready = true;
    while (this.pendingPublishes.length > 0) {
      const p = this.pendingPublishes.shift()!;
      this.publish(p.topic, p.text);
    }
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(PINGREQ_PACKET);
        } catch {
          // Ignore
        }
      }
    }, 22000);
    this.opts.onReady?.();
  }
}

export function getOriginNamespace(): string {
  if (typeof window === 'undefined') return 'local';
  const host = window.location.host.replace(/^www\./i, '').toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < host.length; i++) {
    hash ^= host.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 6);
}
