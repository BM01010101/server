#!/bin/sh
# Starts the Selkies session: it brings up its own Xvfb, session/system buses
# and sound server, then the XFCE desktop, then the streaming server.
#
# Every SELKIES_* setting is read from the environment, so tuning happens in
# docker-compose.base44.yml (see README.md) and not here.
set -eu

exec selkies session \
    --session=xfce \
    --public \
    --port=8080
