#!/bin/sh
# Starts two X sessions per account, one per operating-system flavour:
#
#   Linux Mint   display :10, :11, ...   VNC 5900, 5901, ...   Selkies 16100, 16102, ...
#   Tiny 11      display :20, :21, ...   VNC 5910, 5911, ...   Selkies 16101, 16103, ...
#
# Guacamole holds one connection per flavour, so picking an OS in the boot menu
# simply opens that account's matching VNC endpoint.
set -eu

# A restart keeps /tmp, and a stale lock or socket stops Xvfb from claiming the
# display it was using before.
rm -f /tmp/.X*-lock
rm -f /tmp/.X11-unix/X*

users="${DESKTOP_USERS:-$(cat /etc/desktop/users.conf)}"
users=$(printf '%s\n' "$users" | grep -v '^[[:space:]]*#' | tr ',' '\n')

# start_session <user> <display-number> <vnc-port> <flavour> <index> <selkies-port>
start_session() {
    user=$1
    dnum=$2
    port=$3
    flavour=$4
    idx=$5
    sport=$6
    display=":$dnum"

    Xvfb "$display" -screen 0 1920x1080x24 -ac -nolisten tcp &
    # Wait for the display socket before anything connects to it.
    while [ ! -S "/tmp/.X11-unix/X$dnum" ]; do sleep 0.2; done

    # The theme is applied a few seconds into the session, once xfdesktop has
    # created its backdrop properties, then the session runs until it exits.
    su - "$user" -c "DISPLAY=$display dbus-run-session -- sh -c 'xfce4-session & sleep 5; /usr/local/bin/desktop-theme $flavour; wait'" \
        >/dev/null 2>&1 &

    printf '%s\n' "$pass" > "/tmp/vncpass-$port"
    chmod 600 "/tmp/vncpass-$port"
    # The display socket appears before Xvfb accepts clients, so retry until it
    # answers; a running server stays up (x11vnc only returns when it stops).
    (
        for attempt in 1 2 3 4 5 6 7 8 9 10; do
            x11vnc -display "$display" -rfbport "$port" -passwdfile "/tmp/vncpass-$port" \
                -forever -shared -repeat -noxdamage \
                >> "/tmp/x11vnc-$port.log" 2>&1 && exit 0
            sleep 1
        done
    ) &

    # Selkies serves the same display over one WebSocket port: low latency and
    # H.264 instead of VNC, for browsers that reach it directly.
    (
        for attempt in 1 2 3 4 5 6 7 8 9 10; do
            DISPLAY="$display" XDG_RUNTIME_DIR=/tmp \
                selkies --public --port="$sport" \
                    --basic-auth-user=desktop --basic-auth-password="$pass" \
                    --encoder=h264enc --enable-resize=false \
                    --audio-enabled=false --video-on-start \
                    >> "/tmp/selkies-$sport.log" 2>&1 && exit 0
            sleep 1
        done
    ) &

    printf 'session %s: %s on display %s, vnc %s, selkies %s\n' \
        "$flavour" "$user" "$display" "$port" "$sport"
}

i=0
while IFS= read -r entry; do
    case "$entry" in ''|'#'*) continue ;; esac
    user=${entry%%:*}
    pass=${entry#*:}

    id -u "$user" >/dev/null 2>&1 || useradd -m -s /bin/bash "$user"
    printf '%s:%s\n' "$user" "$pass" | chpasswd
    printf '%s ALL=(ALL) NOPASSWD:ALL\n' "$user" > "/etc/sudoers.d/desktop-$user"
    chmod 0440 "/etc/sudoers.d/desktop-$user"

    start_session "$user" "$((10 + i))" "$((5900 + i))" mint "$i" "$((16100 + 2 * i))"
    start_session "$user" "$((20 + i))" "$((5910 + i))" tiny11 "$i" "$((16101 + 2 * i))"

    i=$((i + 1))
done <<EOF
$users
EOF

printf 'started %s account(s) with 2 desktops each\n' "$i"
wait
