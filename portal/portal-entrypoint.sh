#!/bin/sh
set -eu

# Apply Guacamole PostgreSQL schema on first boot if database is empty
if [ -n "${POSTGRESQL_HOSTNAME:-}" ] && [ -f /usr/local/share/guac-init.sql ]; then
    export PGPASSWORD="${POSTGRESQL_PASSWORD:-}"
    until pg_isready -h "$POSTGRESQL_HOSTNAME" -p "${POSTGRESQL_PORT:-5432}" -U "$POSTGRESQL_USER" >/dev/null 2>&1; do
        echo "Waiting for PostgreSQL at $POSTGRESQL_HOSTNAME..."
        sleep 2
    done
    TABLE_EXISTS=$(psql -h "$POSTGRESQL_HOSTNAME" -p "${POSTGRESQL_PORT:-5432}" -U "$POSTGRESQL_USER" -d "$POSTGRESQL_DATABASE" -tAc "SELECT to_regclass('public.guacamole_user');" || true)
    if [ "$TABLE_EXISTS" != "guacamole_user" ]; then
        echo "Applying Guacamole PostgreSQL schema..."
        psql -v ON_ERROR_STOP=1 -h "$POSTGRESQL_HOSTNAME" -p "${POSTGRESQL_PORT:-5432}" -U "$POSTGRESQL_USER" -d "$POSTGRESQL_DATABASE" -f /usr/local/share/guac-init.sql >/dev/null
        echo "Guacamole schema applied."
    fi
fi

war=/opt/guacamole/guacamole.war
overlay=${OS_MENU_JS:-/usr/local/share/os-menu.js}

if [ -f "$overlay" ] && [ -w "$war" ]; then
    work=$(mktemp -d)
    unzip -q "$war" -d "$work"
    cp "$overlay" "$work/os-menu.js"
    if ! grep -q 'os-menu.js' "$work/index.html"; then
        sed -i 's#</body>#<script src="os-menu.js"></script></body>#' "$work/index.html"
    fi

    launcher=${SELKIES_LAUNCHER_JS:-/usr/local/share/selkies-launcher.js}
    if [ -f "$launcher" ]; then
        cp "$launcher" "$work/selkies-launcher.js"
        if ! grep -q 'selkies-launcher.js' "$work/index.html"; then
            sed -i 's#</body>#<script src="selkies-launcher.js"></script></body>#' "$work/index.html"
        fi

        # The launcher opens one port per machine, in the order the desktop host
        # starts them: Mint then Tiny 11 for each account, from 16100 up.
        { printf '%s\n' "${DESKTOP_USERS:-$(cat /etc/desktop/users.conf 2>/dev/null || true)}" \
            | tr -d '\r' \
            | grep -v '^[[:space:]]*#' \
            | tr ',' '\n' \
            | sed 's/^[[:space:]]*//' > /tmp/selkies-users; } || true
        i=0
        : > "$work/selkies-machines.txt"
        while IFS= read -r entry; do
            case "$entry" in ''|'#'*) continue ;; esac
            user=${entry%%:*}
            printf '%s|Linux Mint (%s)\n' "$((16100 + 2 * i))" "$user" >> "$work/selkies-machines.txt"
            printf '%s|Tiny 11 (%s)\n' "$((16101 + 2 * i))" "$user" >> "$work/selkies-machines.txt"
            i=$((i + 1))
        done < /tmp/selkies-users
        rm -f /tmp/selkies-users
        echo "low-latency launcher injected with $i machine(s)"
    fi

    rm -f "$war"
    ( cd "$work" && /opt/java/openjdk/bin/jar cf "$war" . )
    rm -rf "$work"
    rm -rf "${HOME:-/home/guacamole}/tomcat/webapps/ROOT" \
           "${HOME:-/home/guacamole}/tomcat/webapps/ROOT.war"
    echo 'boot menu injected into the Guacamole web application'
fi

exec /opt/guacamole/bin/start.sh
