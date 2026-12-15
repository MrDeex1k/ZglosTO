// Shared parser for `openssl s_client` handshake output used by the phase 12 probes.
// OpenSSL 3.5+ prints "Negotiated TLS1.3 group"; older builds only print the temp key.

export type SClientHandshake = {
  cipher: string | null;
  negotiatedGroup: string | null;
  protocol: string | null;
  verifyOk: boolean;
};

export function parseSClientOutput(output: string): SClientHandshake {
  const groupMatch =
    output.match(/Negotiated TLS1\.3 group:\s*([A-Za-z0-9_-]+)/u) ??
    output.match(/(?:Server|Peer) Temp Key:\s*([A-Za-z0-9_-]+)/u);
  const protocolMatch =
    output.match(/Protocol\s*:\s*(TLSv1\.\d)/u) ?? output.match(/New,\s*(TLSv1\.\d),/u);
  const cipherMatch =
    output.match(/Cipher\s*:\s*([A-Z0-9_-]+)/u) ?? output.match(/Cipher is\s+([A-Z0-9_-]+)/u);
  return {
    cipher: cipherMatch?.[1] ?? null,
    negotiatedGroup: groupMatch?.[1] ?? null,
    protocol: protocolMatch?.[1] ?? null,
    verifyOk: /Verify return code:\s*0 \(ok\)/u.test(output),
  };
}
