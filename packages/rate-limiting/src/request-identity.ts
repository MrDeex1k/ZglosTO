import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

function expandIpv6Groups(address: string): string[] | null {
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 1) return null;
  const groups = [...left, ...Array.from({ length: missing }, () => '0'), ...right];
  if (groups.length !== 8) return null;
  return groups.map((group) => group.padStart(4, '0'));
}

function normalizedAddress(value: string | null): string | null {
  if (value === null) return null;
  const withoutWhitespace = value.trim();
  if (!withoutWhitespace) return null;
  const withoutZone = withoutWhitespace.split('%', 1)[0] ?? '';
  const unwrapped = (
    withoutZone.startsWith('[') && withoutZone.endsWith(']')
      ? withoutZone.slice(1, -1)
      : withoutZone
  ).toLowerCase();
  const ipv4 = unwrapped.startsWith('::ffff:') ? unwrapped.slice('::ffff:'.length) : unwrapped;
  const version = isIP(ipv4);
  if (version === 0) return null;
  return ipv4;
}

export function clientRateLimitKey(address: string): string {
  if (!address.includes(':')) return address;
  // Group IPv6 clients by their /64 prefix so a single allocation cannot bypass per-IP limits.
  const groups = expandIpv6Groups(address);
  return groups === null ? address : `${groups.slice(0, 4).join(':')}::/64`;
}

export interface ClientAddressInput {
  forwardedFor: string | null;
  peerAddress: string | null;
  trustedProxyHops: number;
}

export function resolveClientAddress(input: ClientAddressInput): string {
  return clientRateLimitKey(resolveClientIp(input));
}

export function resolveClientIp(input: ClientAddressInput): string {
  if (!Number.isInteger(input.trustedProxyHops) || input.trustedProxyHops <= 0) {
    throw new Error('trustedProxyHops must be a positive integer');
  }

  const peerAddress = normalizedAddress(input.peerAddress);
  if (peerAddress === null) return 'unknown';
  if (input.forwardedFor === null) return peerAddress;

  const forwardedAddresses = input.forwardedFor.split(',').map(normalizedAddress);
  const chain = [...forwardedAddresses, peerAddress];
  const clientIndex = chain.length - input.trustedProxyHops - 1;
  // Invalid or missing proxy slots must never shift attacker-controlled entries
  // into the client position. Collapse malformed chains into a shared bucket.
  if (clientIndex < 0) return peerAddress;
  if (chain.slice(clientIndex).some((address) => address === null)) return 'unknown';
  return chain[clientIndex] ?? 'unknown';
}

export class RateLimitKeyHasher {
  readonly #secret: Buffer;

  constructor(secret: Uint8Array = randomBytes(32)) {
    if (secret.byteLength < 32) {
      throw new Error('Rate limit hash secret must contain at least 32 bytes');
    }
    this.#secret = Buffer.from(secret);
  }

  hash(namespace: string, identifier: string): string {
    if (!namespace || !identifier) {
      throw new Error('Rate limit namespace and identifier must not be empty');
    }
    return createHmac('sha256', this.#secret)
      .update(namespace)
      .update('\0')
      .update(identifier)
      .digest('base64url');
  }
}
