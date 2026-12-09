#!/bin/sh
# Injects the boot menu into Guacamole's web application, then hands over to the
# image's own startup script.
#
# Guacamole's war is patched in place (rather than in the Dockerfile) so edits to
# portal/os-menu.js apply on a container restart, without a rebuild.
set -eu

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
    # Tomcat explodes the war again only when it is newer than the deployed copy.
    rm -rf "${HOME:-/home/guacamole}/tomcat/webapps/ROOT" \
           "${HOME:-/home/guacamole}/tomcat/webapps/ROOT.war"
    echo 'boot menu injected into the Guacamole web application'
fi

exec /opt/guacamole/bin/start.sh
