import { networkInterfaces } from 'node:os';

// Offer actual private adapters only to a PC that opened its own local server.
export function pairingAddresses(port: number, interfaces = networkInterfaces()) {
  const candidates: { origin: string; priority: number }[] = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const { address, family, internal } of addresses ?? []) {
      if (internal || family !== 'IPv4') continue;
      if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) continue;
      const virtual = /vpn|virtual|wsl|docker|veth|vmnet|tun|ztna|br-|vmware|hyper-v|vethernet/i.test(name);
      const wifi = /wi-?fi|wireless|^wl|^en0/i.test(name);
      candidates.push({ origin: 'http://' + address + ':' + port, priority: virtual ? 10 : wifi ? 0 : 1 });
    }
  }
  return [...new Set(candidates.sort((a, b) => a.priority - b.priority).map((c) => c.origin))];
}
