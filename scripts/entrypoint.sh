#!/bin/sh
# Starts the Selkies session: it brings up its own Xvfb, session/system buses
# and sound server, then the XFCE desktop, then the streaming server.
#
# Every SELKIES_* setting is read from the environment, so tuning happens in
# docker-compose.base44.yml (see README.md) and not here.
set -eu

# Cloudflare TURN relays WebRTC media for viewers that cannot reach this host
# directly; it is enabled as soon as its token pair is supplied as secrets.
if [ -n "${SELKIES_CLOUDFLARE_TURN_TOKEN_ID:-}" ] && [ -n "${SELKIES_CLOUDFLARE_TURN_API_TOKEN:-}" ]; then
    export SELKIES_ENABLE_CLOUDFLARE_TURN=true
fi

# WebRTC sends its media over UDP straight to this container, which the Base44
# preview proxy (a single HTTP port) cannot forward. The preview therefore starts
# on WebSockets unless a TURN relay is configured; SELKIES_ENABLE_DUAL_MODE keeps
# both transports selectable from the stream menu. Unset, or any value other than
# "1", leaves the configured mode alone.
mode="${SELKIES_MODE:-webrtc}"
if [ "${BASE44_PREVIEW_MODE:-}" = "1" ] \
    && [ -z "${SELKIES_ENABLE_CLOUDFLARE_TURN:-}" ] \
    && [ -z "${SELKIES_TURN_HOST:-}" ] \
    && [ -z "${SELKIES_RTC_CONFIG_JSON:-}" ]; then
    mode=websockets
fi
export SELKIES_MODE="$mode"

exec selkies session \
    --session=xfce \
    --public \
    --port=8080
