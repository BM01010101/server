#!/bin/sh
# Starts one X session per account: Xvfb, the XFCE desktop and an x11vnc server
# on 5900, 5901, ... in the order the accounts are listed. Guacamole connects to
# those ports with each account's own password.
set -eu

# A restart keeps /tmp, and a stale lock or socket stops Xvfb from claiming the
# display it was using before.
rm -f /tmp/.X*-lock
rm -f /tmp/.X11-unix/X*

users="${DESKTOP_USERS:-$(cat /etc/desktop/users.conf)}"
users=$(printf '%s\n' "$users" | grep -v '^[[:space:]]*#' | tr ',' '\n')

i=0
while IFS= read -r entry; do
    case "$entry" in ''|'#'*) continue ;; esac
    user=${entry%%:*}
    pass=${entry#*:}

    id -u "$user" >/dev/null 2>&1 || useradd -m -s /bin/bash "$user"
    printf '%s:%s\n' "$user" "$pass" | chpasswd
    printf '%s ALL=(ALL) NOPASSWD:ALL\n' "$user" > "/etc/sudoers.d/desktop-$user"
    chmod 0440 "/etc/sudoers.d/desktop-$user"

    display=":$((10 + i))"
    port=$((5900 + i))

    Xvfb "$display" -screen 0 1600x900x24 -ac -nolisten tcp &
    # Wait for the display socket before anything connects to it.
    while [ ! -S "/tmp/.X11-unix/X$((10 + i))" ]; do sleep 0.2; done
    su - "$user" -c "DISPLAY=$display dbus-run-session -- xfce4-session" >/dev/null 2>&1 &

    printf '%s\n' "$pass" > "/tmp/vncpass-$i"
    chmod 600 "/tmp/vncpass-$i"
    # The display socket appears before Xvfb accepts clients, so retry until it
    # answers; a running server stays up (x11vnc only returns when it stops).
    (
        for attempt in 1 2 3 4 5 6 7 8 9 10; do
            x11vnc -display "$display" -rfbport "$port" -passwdfile "/tmp/vncpass-$i" \
                -forever -shared -repeat -noxdamage \
                >> "/tmp/x11vnc-$i.log" 2>&1 && exit 0
            sleep 1
        done
    ) &

    i=$((i + 1))
done <<EOF
$users
EOF

printf 'started %s desktop session(s)\n' "$i"
wait
