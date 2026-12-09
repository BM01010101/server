#!/bin/sh
# Applies one of the two desktop flavours to the X session that is already
# running. Called from the session itself, so xfconf talks to that session's
# bus and the changes show up immediately.
#
#   desktop-theme mint     green Linux Mint look
#   desktop-theme tiny11   dark Windows 11 look
set -eu

flavour="${1:-mint}"

case "$flavour" in
    mint)
        gtk_theme=Greybird
        icon_theme=Adwaita
        wallpaper=/usr/share/backgrounds/osboot/mint.png
        panel_rgba="0.043 0.114 0.086 0.92"
        ;;
    tiny11)
        gtk_theme=Greybird-dark
        icon_theme=Adwaita
        wallpaper=/usr/share/backgrounds/osboot/tiny11.png
        panel_rgba="0.031 0.055 0.086 0.94"
        ;;
    *)
        echo "unknown desktop flavour: $flavour" >&2
        exit 2
        ;;
esac

# xfdesktop creates the backdrop properties a moment after the session starts;
# wait for them so the wallpaper is set on the monitor that actually exists.
i=0
props=""
while [ "$i" -lt 40 ]; do
    props=$(xfconf-query -c xfce4-desktop -l 2>/dev/null | grep 'last-image$' || true)
    [ -n "$props" ] && break
    i=$((i + 1))
    sleep 0.5
done

if [ -n "$props" ]; then
    for prop in $props; do
        xfconf-query -c xfce4-desktop -p "$prop" -s "$wallpaper"
        xfconf-query -c xfce4-desktop \
            -p "$(printf '%s' "$prop" | sed 's#/last-image$#/image-style#')" -s 5 2>/dev/null || true
    done
else
    xfconf-query -c xfce4-desktop -p /backdrop/screen0/monitor0/workspace0/last-image \
        -s "$wallpaper" -n -t string
    xfconf-query -c xfce4-desktop -p /backdrop/screen0/monitor0/workspace0/image-style \
        -s 5 -n -t int
fi

xfconf-query -c xsettings -p /Net/ThemeName -s "$gtk_theme" -n -t string
xfconf-query -c xsettings -p /Net/IconThemeName -s "$icon_theme" -n -t string

# Solid panel colour, so the two flavours are unmistakably different.
xfconf-query -c xfce4-panel -p /panels/panel-1/background-style -s 1 -n -t int 2>/dev/null || true
xfconf-query -c xfce4-panel -p /panels/panel-1/background-rgba \
    -s "${panel_rgba%% *}" -t double \
    -s "$(printf '%s' "$panel_rgba" | cut -d' ' -f2)" -t double \
    -s "$(printf '%s' "$panel_rgba" | cut -d' ' -f3)" -t double \
    -s "${panel_rgba##* }" -t double 2>/dev/null || true

echo "desktop flavour applied: $flavour"
