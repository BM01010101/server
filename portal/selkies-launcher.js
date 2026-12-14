/*
 * Low-latency launcher for the Guacamole portal.
 *
 * Every machine already streams over Guacamole's VNC tunnel. Selkies streams
 * the same desktop a second way, over its own WebSocket port (16100+), which is
 * noticeably smoother for pointer and video. A pill in the bottom-left corner
 * lists the machines the desktop host started and opens the matching port.
 *
 * The list comes from selkies-machines.txt, which portal/portal-entrypoint.sh
 * writes into the web application from the account list.
 *
 * Injected into Guacamole's index.html by portal/portal-entrypoint.sh.
 */
(function () {
    'use strict';

    if (window.__selkiesLauncherLoaded) return;
    window.__selkiesLauncherLoaded = true;

    var CSS =
        '.slk-launch{position:fixed;left:14px;bottom:14px;z-index:2147483000;display:flex;' +
        'align-items:center;gap:7px;padding:8px 13px;border-radius:999px;cursor:pointer;' +
        'border:1px solid rgba(255,255,255,.18);background:rgba(12,16,22,.55);color:#e8f2ff;' +
        'font:600 11px/1 "JetBrains Mono",Consolas,monospace;letter-spacing:.16em;' +
        'text-transform:uppercase;opacity:.45;transition:opacity .18s ease,box-shadow .18s ease;' +
        'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);}' +
        '.slk-launch:hover,.slk-launch:focus-visible{opacity:1;outline:none;' +
        'box-shadow:0 0 0 1px rgba(120,200,255,.5),0 6px 22px rgba(0,0,0,.45);}' +
        '.slk-launch i{width:7px;height:7px;border-radius:50%;background:#8fdc5a;' +
        'box-shadow:0 0 8px #8fdc5a;}' +
        '.slk-panel{position:fixed;left:14px;bottom:60px;z-index:2147483001;width:266px;' +
        'max-height:70vh;overflow:auto;padding:16px;border-radius:16px;' +
        'border:1px solid rgba(255,255,255,.12);color:#e9f1f8;' +
        'background:linear-gradient(165deg,rgba(20,28,38,.97),rgba(8,12,18,.98));' +
        'box-shadow:0 18px 48px -18px rgba(0,0,0,.9);' +
        'font-family:"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
        'opacity:0;pointer-events:none;transform:translateY(6px);' +
        'transition:opacity .18s ease,transform .18s ease;}' +
        '.slk-panel.open{opacity:1;pointer-events:auto;transform:none;}' +
        '.slk-kicker{font-size:10px;letter-spacing:.3em;text-transform:uppercase;color:#7fa4c4;' +
        'font-family:"JetBrains Mono",Consolas,monospace;}' +
        '.slk-title{font-size:15px;font-weight:600;margin:6px 0 12px;}' +
        '.slk-row{display:flex;align-items:center;justify-content:space-between;gap:10px;' +
        'width:100%;padding:9px 11px;margin-bottom:6px;border-radius:10px;cursor:pointer;' +
        'border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03);' +
        'color:#e9f1f8;font:inherit;font-size:13px;text-align:left;' +
        'transition:border-color .15s ease,background .15s ease;}' +
        '.slk-row:hover{border-color:rgba(120,200,255,.55);background:rgba(120,200,255,.1);}' +
        '.slk-row span{font:400 11px/1 "JetBrains Mono",Consolas,monospace;color:#8fa7bb;}' +
        '.slk-hint{margin-top:10px;font-size:11px;line-height:1.5;color:#7f97ab;}' +
        '.slk-hint b{color:#b9cddd;font-weight:600;}';

    var machines = null;
    var loading = false;
    var ui = null;

    function el(tag, cls, html) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (html !== undefined) node.innerHTML = html;
        return node;
    }

    /* The preview proxy serves every port on its own host, 3000-<suffix>. */
    function targetUrl(port) {
        var host = window.location.hostname;
        var suffix = /^3000-(.+)$/.exec(host);
        if (suffix) return window.location.protocol + '//' + port + '-' + suffix[1] + '/';
        return window.location.protocol + '//' + host + ':' + port + '/';
    }

    function render(error) {
        var list = ui.list;
        list.innerHTML = '';

        if (error) {
            list.appendChild(el('div', 'slk-hint', 'machine list unavailable: ' + error));
            return;
        }
        if (!machines || !machines.length) {
            list.appendChild(el('div', 'slk-hint', 'no machines are running'));
            return;
        }

        machines.forEach(function (machine) {
            var row = el('button', 'slk-row',
                '<span style="color:#e9f1f8;font:inherit">' + machine.label + '</span>' +
                '<span>' + machine.port + '</span>');
            row.type = 'button';
            row.title = machine.label + ' at low latency';
            row.addEventListener('click', function () {
                window.open(targetUrl(machine.port), '_blank', 'noopener');
            });
            list.appendChild(row);
        });
    }

    function loadMachines() {
        if (machines || loading) return;
        loading = true;
        fetch('/selkies-machines.txt', { credentials: 'same-origin' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.text();
            })
            .then(function (text) {
                machines = text.split('\n').map(function (line) {
                    var at = line.indexOf('|');
                    if (at < 1) return null;
                    return {
                        port: parseInt(line.slice(0, at), 10),
                        label: line.slice(at + 1).trim()
                    };
                }).filter(function (machine) {
                    return machine && machine.port > 0 && machine.label;
                });
                render();
            })
            .catch(function (failure) {
                machines = [];
                render(failure.message || 'could not load');
            })
            .then(function () {
                loading = false;
            });
    }

    function open() {
        ui.panel.classList.add('open');
        loadMachines();
    }

    function close() {
        ui.panel.classList.remove('open');
    }

    function build() {
        document.head.appendChild(el('style', null, CSS));

        var button = el('button', 'slk-launch', '<i></i>Low latency');
        button.type = 'button';
        button.title = 'Open a desktop at low latency';
        button.setAttribute('aria-label', 'Open a desktop at low latency');

        var panel = el('div', 'slk-panel');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Low-latency desktops');

        var list = el('div', 'slk-list');
        panel.appendChild(el('div', 'slk-kicker', 'Low latency'));
        panel.appendChild(el('div', 'slk-title', 'Open a machine'));
        panel.appendChild(list);
        panel.appendChild(el('div', 'slk-hint',
            'sign in as <b>desktop</b> with that machine\u2019s password'));

        button.addEventListener('click', function () {
            panel.classList.contains('open') ? close() : open();
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && panel.classList.contains('open')) {
                event.preventDefault();
                close();
            }
        });

        document.body.appendChild(panel);
        document.body.appendChild(button);

        ui = { button: button, panel: panel, list: list };
    }

    function start() {
        if (!document.body || !document.head) {
            return setTimeout(start, 60);
        }
        build();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
