# A Linux desktop (Ubuntu 24.04 LTS + XFCE + Firefox) that runs one X session per
# account and exposes each of them as a VNC endpoint. Apache Guacamole (the
# `portal` service) authenticates people and tunnels those sessions to the
# browser, so every account gets its own desktop and several can be used at once.
#
# Mint 22 is built on this same Ubuntu 24.04 base, so this is that desktop
# without Mint's extra theming. Windows (Tiny11) is not something this image can
# ship.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LANGUAGE=C.UTF-8 \
    MOZ_CRASHREPORTER_DISABLE=1

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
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
    && rm -rf /var/lib/apt/lists/*

# Ubuntu ships Firefox as a snap stub; Mozilla's own APT repository has the deb.
RUN install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://mozilla.org \
         -o /etc/apt/keyrings/packages.mozilla.org.asc \
    && echo "deb [signed-by=/etc/apt/keyrings/packages.mozilla.org.asc] https://mozilla.org mozilla main" \
         > /etc/apt/sources.list.d/mozilla.list \
    && printf 'Package: *\nPin: origin packages.mozilla.org\nPin-Priority: 1000\n' \
         > /etc/apt/preferences.d/mozilla \
    && apt-get update \
    && apt-get install -y --no-install-recommends firefox \
    && rm -rf /var/lib/apt/lists/*

# Copy all scripts, wallpapers, and account config that docker-compose previously mounted.
RUN mkdir -p /etc/desktop /usr/share/backgrounds/osboot
COPY scripts/entrypoint.sh /usr/local/bin/desktop-entrypoint
COPY scripts/desktop-theme.sh /usr/local/bin/desktop-theme
COPY assets/wallpapers/ /usr/share/backgrounds/osboot/
COPY users.conf /etc/desktop/users.conf

RUN sed -i 's/\r$//' /usr/local/bin/desktop-entrypoint /usr/local/bin/desktop-theme /etc/desktop/users.conf \
    && chmod +x /usr/local/bin/desktop-entrypoint /usr/local/bin/desktop-theme

# Ports 5900+ are handed to the accounts in order (5900, 5901, ...).
EXPOSE 5900-5909

CMD ["sh", "/usr/local/bin/desktop-entrypoint"]
