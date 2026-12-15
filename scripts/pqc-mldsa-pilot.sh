#!/usr/bin/env bash
# ML-DSA (FIPS 204, X.509 per RFC 9881) pilot on a throwaway test chain.
# Proves that one TLS 1.3 endpoint can serve an ML-DSA chain to clients that
# offer ML-DSA signatures while classical clients keep receiving ECDSA, and
# records whether the Bun TLS client (used by the application services) can
# verify an ML-DSA-only server. Nothing here touches the service or database CA.
#
# Usage: OPENSSL=/path/to/openssl-3.5+ scripts/pqc-mldsa-pilot.sh

set -Eeuo pipefail

openssl_bin=${OPENSSL:-openssl}
signature_algorithms=$("$openssl_bin" list -signature-algorithms 2>/dev/null || true)
if [[ "$signature_algorithms" != *ML-DSA-65* ]]; then
    printf 'OpenSSL 3.5+ with ML-DSA is required (found: %s)\n' "$("$openssl_bin" version 2>&1)" >&2
    exit 69
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/zglosto-mldsa-pilot.XXXXXX")
server_pids=()
cleanup() {
    for pid in ${server_pids[@]+"${server_pids[@]}"}; do kill "$pid" 2>/dev/null || true; done
    wait 2>/dev/null || true
    rm -rf -- "$work"
}
trap cleanup EXIT
cd "$work"

host=mldsa-pilot.internal
leaf_ext=$'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:'"$host"
ca_ext=(-addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign)

issue_chain() { # prefix root-key-algorithm leaf-key-algorithm
    local prefix=$1
    "$openssl_bin" req -x509 -newkey "$2" -nodes -days 1 -keyout "$prefix-root.key" \
        -out "$prefix-root.crt" -subj "/CN=ZglosTO $prefix pilot root (TEST ONLY)" "${ca_ext[@]}" 2>/dev/null
    "$openssl_bin" req -newkey "$3" -nodes -keyout "$prefix.key" -out "$prefix.csr" -subj "/CN=$host" 2>/dev/null
    "$openssl_bin" x509 -req -in "$prefix.csr" -CA "$prefix-root.crt" -CAkey "$prefix-root.key" \
        -CAcreateserial -days 1 -out "$prefix.crt" -extfile <(printf '%s\n' "$leaf_ext") 2>/dev/null
}
"$openssl_bin" ecparam -name prime256v1 -out p256.pem
issue_chain mldsa ML-DSA-87 ML-DSA-65
issue_chain classical ec:p256.pem ec:p256.pem
"$openssl_bin" req -x509 -newkey ML-DSA-65 -nodes -days 1 -keyout foreign.key -out foreign.crt \
    -subj '/CN=Foreign pilot root' 2>/dev/null
cat mldsa-root.crt classical-root.crt > both-roots.crt

dual_port=$((20000 + RANDOM % 20000))
mldsa_port=$((dual_port + 1))
"$openssl_bin" s_server -accept "127.0.0.1:$dual_port" -tls1_3 -groups X25519MLKEM768 -www -quiet \
    -cert mldsa.crt -key mldsa.key -dcert classical.crt -dkey classical.key >/dev/null 2>&1 &
server_pids+=("$!")
"$openssl_bin" s_server -accept "127.0.0.1:$mldsa_port" -tls1_3 -groups X25519MLKEM768 -www -quiet \
    -cert mldsa.crt -key mldsa.key >/dev/null 2>&1 &
server_pids+=("$!")
sleep 1

failures=0
expect() { # label expected-signature|reject port s_client-args...
    local label=$1 expected=$2 port=$3 output signature
    shift 3
    if output=$(printf '' | "$openssl_bin" s_client -connect "127.0.0.1:$port" -servername "$host" \
        -verify_hostname "$host" -verify_return_error -groups X25519MLKEM768 "$@" 2>&1); then
        signature=$(sed -n 's/^Peer signature type: //p' <<< "$output" | head -n 1)
    else
        signature=reject
    fi
    if [ "$signature" = "$expected" ]; then
        printf 'PASS %-40s %s\n' "$label" "$signature"
    else
        printf 'FAIL %-40s expected %s, got %s\n' "$label" "$expected" "${signature:-none}"
        failures=$((failures + 1))
    fi
}
expect 'ML-DSA client receives ML-DSA chain' mldsa65 "$dual_port" -CAfile mldsa-root.crt -sigalgs mldsa65
expect 'classical client still receives ECDSA' ecdsa_secp256r1_sha256 "$dual_port" \
    -CAfile classical-root.crt -sigalgs ecdsa_secp256r1_sha256:rsa_pss_rsae_sha256
expect 'default OpenSSL 3.5 client prefers ML-DSA' mldsa65 "$dual_port" -CAfile both-roots.crt
expect 'foreign root rejected (ML-DSA)' reject "$dual_port" -CAfile foreign.crt -sigalgs mldsa65
expect 'foreign root rejected (classical)' reject "$dual_port" -CAfile mldsa-root.crt \
    -sigalgs ecdsa_secp256r1_sha256

if command -v bun >/dev/null 2>&1; then
    bun_probe() { # port ca
        PORT=$1 CA=$2 HOST=$host bun -e '
const response = await fetch(`https://127.0.0.1:${process.env.PORT}/`, {
  tls: { ca: await Bun.file(process.env.CA).text(), serverName: process.env.HOST },
}).catch((error) => ({ status: `error ${error.code ?? error.message}` }));
console.log(response.status);'
    }
    bun_dual=$(bun_probe "$dual_port" both-roots.crt)
    bun_mldsa=$(bun_probe "$mldsa_port" mldsa-root.crt)
    if [ "$bun_dual" = 200 ]; then
        printf 'PASS %-40s %s\n' "Bun $(bun --version) dual-cert endpoint" 'HTTP 200 (classical fallback)'
    else
        printf 'FAIL %-40s %s\n' "Bun $(bun --version) dual-cert endpoint" "$bun_dual"
        failures=$((failures + 1))
    fi
    # Informational: a 200 here means the documented Bun blocker is gone.
    printf 'INFO %-40s %s\n' "Bun $(bun --version) ML-DSA-only endpoint" "$bun_mldsa"
fi

exit "$((failures > 0))"
