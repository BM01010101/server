# A Linux desktop (Ubuntu 24.04 LTS + XFCE + Firefox) that runs one X session per
# account and exposes each of them as a VNC endpoint. Apache Guacamole (the
# `portal` service) authenticates people and tunnels those sessions to the
# browser, so every account gets its own desktop and several can be used at once.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LANGUAGE=C.UTF-8 \
    MOZ_CRASHREPORTER_DISABLE=1

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        software-properties-common \
        dbus-x11 \
        dbus-user-session \
        xfce4 \
        xfce4-terminal \
        xfce4-panel \
        xfwm4 \
        xfdesktop4 \
        thunar \
        mousepad \
        xvfb \
        x11vnc \
        xauth \
        sudo \
        greybird-gtk-theme \
        libgl1 \
        mesa-utils \
        fonts-dejavu \
        fonts-noto-color-emoji \
    && add-apt-repository -y ppa:mozillateam/ppa \
    && printf 'Package: *\nPin: release o=LP-PPA-mozillateam\nPin-Priority: 1001\n' \
         > /etc/apt/preferences.d/mozilla-firefox \
    && apt-get update \
    && apt-get install -y --no-install-recommends firefox \
    && rm -rf /var/lib/apt/lists/*

# Selkies streams each machine's display over one WebSocket port (16100+), beside
# x11vnc, so Guacamole and Selkies can show the same desktop at the same time.
ARG SELKIES_VERSION=2.3.0
RUN curl -fsSL -o /tmp/selkies.deb \
        "https://github.com/selkies-project/selkies/releases/download/${SELKIES_VERSION}/selkies-${SELKIES_VERSION}-amd64.deb" \
    && apt-get update \
    && apt-get install -y --no-install-recommends /tmp/selkies.deb \
    && rm -f /tmp/selkies.deb \
    && rm -rf /var/lib/apt/lists/*

# Copy all scripts, wallpapers, and account config that docker-compose previously mounted.
RUN mkdir -p /etc/desktop /usr/share/backgrounds/osboot
COPY scripts/entrypoint.sh /usr/local/bin/desktop-entrypoint
COPY scripts/desktop-theme.sh /usr/local/bin/desktop-theme
COPY assets/wallpapers/ /usr/share/backgrounds/osboot/
COPY users.conf /etc/desktop/users.conf

RUN sed -i 's/\r$//' /usr/local/bin/desktop-entrypoint /usr/local/bin/desktop-theme /etc/desktop/users.conf \
    && chmod +x /usr/local/bin/desktop-entrypoint /usr/local/bin/desktop-theme

# Ports 5900+ are handed to the accounts in order (5900, 5901, ...), and each
# machine gets one Selkies port beside them (16100, 16101, ...).
EXPOSE 5900-5909 16100-16111

CMD ["sh", "/usr/local/bin/desktop-entrypoint"]
