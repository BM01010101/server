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
    rm -f "$war"
    ( cd "$work" && /opt/java/openjdk/bin/jar cf "$war" . )
    rm -rf "$work"
    rm -rf "${HOME:-/home/guacamole}/tomcat/webapps/ROOT" \
           "${HOME:-/home/guacamole}/tomcat/webapps/ROOT.war"
    echo 'boot menu injected into the Guacamole web application'
fi

exec /opt/guacamole/bin/start.sh
