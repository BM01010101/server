#!/bin/sh
# Automated checks for the Selkies streaming ports.
#
# Every desktop session gets one Selkies port: Mint on 16100, 16101, ... and
# Tiny 11 on 16101, 16103, ..., in the order scripts/entrypoint.sh starts them
# from users.conf. This suite proves each of those ports is reachable and that
# it enforces its HTTP basic authentication on both the web client and the
# streaming WebSocket.
#
#   ./tests/selkies-ports.sh
#   SELKIES_SCHEME=https \
#   SELKIES_HOST_TEMPLATE='%s-<preview-suffix>' \
#       ./tests/selkies-ports.sh
#
# Every machine is also checked against the browser-Origin allowlist: its own
# page origin must upgrade and an unlisted origin must be refused.
#
# SELKIES_STREAM_CHECK=1 additionally asks each machine for video and looks for
# H.264 data (needs python3 and a directly reachable port).
#
# Exit status is 0 only when every check passes.
set -u

here=$(cd "$(dirname "$0")" && pwd)
users_file=${USERS_FILE:-$here/../users.conf}

scheme=${SELKIES_SCHEME:-http}
host_template=${SELKIES_HOST_TEMPLATE:-localhost:%s}
portal_url=${PORTAL_URL:-http://localhost:3000}
ws_key='dGhlIHNhbXBsZSBub25jZQ=='

if [ ! -f "$users_file" ]; then
    echo "no account file at $users_file" >&2
    exit 2
fi

base_url() {
    printf '%s://%s' "$scheme" "$(printf "$host_template" "$1")"
}

# Prints the status line's code of a WebSocket upgrade attempt.
ws_status() {
    url=$1
    creds=$2
    origin=$3

    set -- -s --http1.1 --max-time 6 -o /dev/null -D - \
        -H 'Connection: Upgrade' \
        -H 'Upgrade: websocket' \
        -H 'Sec-WebSocket-Version: 13' \
        -H "Sec-WebSocket-Key: $ws_key"
    [ -n "$creds" ] && set -- "$@" -u "$creds"
    [ -n "$origin" ] && set -- "$@" -H "Origin: $origin"

    # A 101 keeps the socket open, so only the response headers are read.
    curl "$@" "$url/api/websockets" 2>/dev/null | head -1 | tr -d '\r' | awk '{print $2}'
}

http_status() {
    curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@"
}

passed=0
failed=0

check() {
    # POSIX sh has no locals: distinct names keep the caller's label intact.
    _label=$1
    _expected=$2
    _actual=$3

    if [ "$_actual" = "$_expected" ]; then
        passed=$((passed + 1))
        printf 'ok   %s\n' "$_label"
    else
        failed=$((failed + 1))
        printf 'FAIL %s (expected %s, got %s)\n' "$_label" "$_expected" "${_actual:-nothing}"
    fi
}

machines=
index=0
while IFS= read -r entry; do
    case "$entry" in ''|'#'*) continue ;; esac
    user=${entry%%:*}
    pass=${entry#*:}
    machines="$machines$((16100 + 2 * index))|$user|$pass|Linux Mint
$((16101 + 2 * index))|$user|$pass|Tiny 11
"
    index=$((index + 1))
done < "$users_file"

if [ -z "$machines" ]; then
    echo "no accounts in $users_file" >&2
    exit 2
fi

while IFS='|' read -r port user pass flavour; do
    [ -n "$port" ] || continue
    url=$(base_url "$port")
    label="$flavour ($user) $port"

    # The client page asks for credentials and refuses anonymous callers.
    check "$label: page without credentials is challenged" 401 "$(http_status "$url/")"
    check "$label: page with a wrong password is refused" 401 \
        "$(http_status -u "desktop:wrong-$pass" "$url/")"
    check "$label: page with the machine password is served" 200 \
        "$(http_status -u "desktop:$pass" "$url/")"

    # The stream itself is a WebSocket on the same origin and the same auth.
    check "$label: stream without credentials is refused" 401 "$(ws_status "$url" '' '')"
    check "$label: stream with a wrong password is refused" 401 \
        "$(ws_status "$url" "desktop:wrong-$pass" '')"
    check "$label: stream with the machine password upgrades" 101 \
        "$(ws_status "$url" "desktop:$pass" '')"

    # A browser sends the page's own origin: allowed. Any other origin is a
    # cross-site WebSocket hijack attempt and must be refused.
    check "$label: stream from its own page origin upgrades" 101 \
        "$(ws_status "$url" "desktop:$pass" "$url")"
    check "$label: stream from an unlisted origin is refused" 403 \
        "$(ws_status "$url" "desktop:$pass" 'https://not-allowed.example')"

    # Optional: ask the machine for video and look for H.264 data. Needs python3
    # and a directly reachable port, so it runs inside the desktop container.
    if [ "${SELKIES_STREAM_CHECK:-0}" = "1" ] && command -v python3 >/dev/null 2>&1; then
        probe=$(python3 "$here/selkies-stream.py" "$port" desktop "$pass" 2>&1)
        probe_status=$?
        check "$label: stream delivers H.264 video" 0 "$probe_status"
        [ "$probe_status" -eq 0 ] || printf '     %s\n' "$probe"
    fi
done <<EOF
$machines
EOF

# The desktop healthcheck opens the first VNC and Selkies port of each flavour.
# When the ports are reached directly, prove the same ports answer; through the
# preview proxy only the Selkies ones are published (covered above).
if [ "$scheme" = "http" ]; then
    # VNC is not published, so run the healthcheck's own probe inside the host.
    if command -v docker >/dev/null 2>&1; then
        container=$(docker ps -q --filter label=com.docker.compose.service=desktop | head -1)
        if [ -n "$container" ]; then
            if docker exec "$container" bash -c \
                'for p in 5900 5910 16100 16101; do (exec 3<>/dev/tcp/127.0.0.1/$p) 2>/dev/null || exit 1; done' \
                >/dev/null 2>&1; then
                answer=up
            else
                answer=down
            fi
            check "desktop healthcheck ports (5900, 5910, 16100, 16101) answer" up "$answer"
        fi
    fi

    # Ports in the published range with no machine behind them serve nothing.
    busy=" $(printf '%s' "$machines" | cut -d'|' -f1 | tr '\n' ' ') "
    port=16100
    while [ "$port" -le 16111 ]; do
        case "$busy" in
            *" $port "*) ;;
            *) check "idle port $port serves nothing" 000 "$(http_status "$(base_url "$port")/")" ;;
        esac
        port=$((port + 1))
    done
fi

# The launcher must offer exactly the ports the desktop host is serving.
if [ -n "$portal_url" ]; then
    listed=$(curl -s --max-time 10 "$portal_url/selkies-machines.txt" 2>/dev/null | cut -d'|' -f1 | tr '\n' ' ')
    expected=$(printf '%s' "$machines" | cut -d'|' -f1 | tr '\n' ' ')
    if [ "$listed" = "$expected" ]; then
        passed=$((passed + 1))
        echo "ok   portal lists the running machines: $expected"
    else
        failed=$((failed + 1))
        echo "FAIL portal lists [$listed], desktop serves [$expected]"
    fi
fi

echo
if [ "$failed" -ne 0 ]; then
    echo "$failed check(s) failed"
    exit 1
fi
echo "all checks passed"
