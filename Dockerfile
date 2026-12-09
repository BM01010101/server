# A Linux desktop (Debian + XFCE4 + Firefox) streamed to the browser by Selkies.
#
# Selkies is installed from its official .deb release: the package carries its
# own Xvfb, D-Bus daemon, PulseAudio and web client, so the image only has to
# supply the desktop environment, a browser and the GL stack.
FROM debian:bookworm-slim

ARG SELKIES_VERSION=2.3.0
ARG TARGETARCH

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LANGUAGE=C.UTF-8 \
    # The container's home is the session's own, so nothing needs quarantining.
    SELKIES_QUARANTINE_XDG=off \
    MOZ_CRASHREPORTER_DISABLE=1

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        dbus-x11 \
        xfce4 \
        xfce4-terminal \
        xfce4-panel \
        xfwm4 \
        xfdesktop4 \
        thunar \
        firefox-esr \
        libgl1 \
        libegl1 \
        libgles2 \
        mesa-utils \
        mesa-vulkan-drivers \
        fonts-dejavu \
        fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

# Selkies server + bundled runtime (Xvfb, PulseAudio, D-Bus, web client).
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    curl -fsSL -o /tmp/selkies.deb \
      "https://github.com/selkies-project/selkies/releases/download/${SELKIES_VERSION}/selkies-${SELKIES_VERSION}-${arch}.deb"; \
    apt-get update; \
    apt-get install -y --no-install-recommends /tmp/selkies.deb; \
    rm -f /tmp/selkies.deb; \
    rm -rf /var/lib/apt/lists/*; \
    selkies --version

# Keep Firefox's first run out of the way of the desktop.
RUN mkdir -p /etc/firefox-esr/policies
COPY firefox/policies.json /etc/firefox-esr/policies/policies.json

# Bind-mounted by docker-compose.base44.yml, so edits apply on restart.
COPY scripts/entrypoint.sh /usr/local/bin/desktop-entrypoint
RUN chmod 0755 /usr/local/bin/desktop-entrypoint

EXPOSE 8080

# Readiness of the streaming server itself; the session inside is what it serves.
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --retries=5 \
    CMD curl -fsS --max-time 4 http://127.0.0.1:8080/ >/dev/null || exit 1

CMD ["/usr/local/bin/desktop-entrypoint"]
