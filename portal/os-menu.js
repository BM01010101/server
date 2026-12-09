/*
 * Secret boot menu for the Guacamole portal.
 *
 * A small button in the top-right corner of every page opens a full-screen
 * boot menu. Picking Linux Mint or Tiny 11 signs the choice in to the matching
 * VNC desktop by opening that account's Guacamole connection directly, so the
 * browser lands straight in the chosen OS instead of the connection list.
 *
 * Injected into Guacamole's index.html by portal/portal-entrypoint.sh.
 */
(function () {
    'use strict';

    if (window.__osBootMenuLoaded) return;
    window.__osBootMenuLoaded = true;

    var OSES = [
        {
            id: 'mint',
            name: 'Linux Mint',
            sub: 'XFCE desktop',
            match: 'linux mint',
            accent: '#8fdc5a',
            logo:
                '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">' +
                '<defs><linearGradient id="osb-mint" x1="0" y1="0" x2="1" y2="1">' +
                '<stop offset="0" stop-color="#a8e063"/><stop offset="1" stop-color="#2f9e5f"/>' +
                '</linearGradient></defs>' +
                '<path d="M50 12C47 32 33 46 13 49 16 29 30 15 50 12z" fill="url(#osb-mint)"/>' +
                '<path d="M50 12C36 20 24 32 16 46" fill="none" stroke="#0d3a2a" stroke-width="2" ' +
                'stroke-linecap="round" opacity=".55"/>' +
                '</svg>'
        },
        {
            id: 'tiny11',
            name: 'Tiny 11',
            sub: 'Windows 11 style',
            match: 'tiny 11',
            accent: '#4cc2ff',
            logo:
                '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">' +
                '<rect x="5" y="5" width="25" height="25" rx="3" fill="#4cc2ff"/>' +
                '<rect x="34" y="5" width="25" height="25" rx="3" fill="#4cc2ff" opacity=".85"/>' +
                '<rect x="5" y="34" width="25" height="25" rx="3" fill="#4cc2ff" opacity=".85"/>' +
                '<rect x="34" y="34" width="25" height="25" rx="3" fill="#4cc2ff" opacity=".7"/>' +
                '</svg>'
        }
    ];

    var CSS =
        '.osb-launch{position:fixed;top:14px;right:14px;width:38px;height:38px;padding:0;' +
        'border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(12,16,22,.55);' +
        'color:#e8f2ff;display:flex;align-items:center;justify-content:center;cursor:pointer;' +
        'z-index:2147483000;opacity:.3;transition:opacity .18s ease,transform .18s ease,box-shadow .18s ease;' +
        'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);}' +
        '.osb-launch:hover,.osb-launch:focus-visible{opacity:1;transform:scale(1.06);' +
        'box-shadow:0 0 0 1px rgba(120,200,255,.5),0 6px 22px rgba(0,0,0,.45);outline:none;}' +
        '.osb-launch svg{width:19px;height:19px;display:block;}' +
        '.osb-overlay{position:fixed;inset:0;z-index:2147483001;display:flex;flex-direction:column;' +
        'align-items:center;justify-content:center;gap:26px;padding:32px;' +
        'background:radial-gradient(120% 90% at 50% 0%,rgba(22,34,48,.94),rgba(5,8,12,.97));' +
        'color:#e9f1f8;font-family:"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
        'opacity:0;pointer-events:none;transition:opacity .22s ease;}' +
        '.osb-overlay.open{opacity:1;pointer-events:auto;}' +
        '.osb-head{text-align:center;}' +
        '.osb-kicker{font-size:11px;letter-spacing:.34em;text-transform:uppercase;color:#7fa4c4;' +
        'font-family:"JetBrains Mono",Consolas,monospace;}' +
        '.osb-title{font-size:26px;font-weight:300;letter-spacing:.04em;margin-top:8px;}' +
        '.osb-cards{display:flex;gap:22px;flex-wrap:wrap;justify-content:center;}' +
        '.osb-card{width:264px;min-height:300px;border-radius:18px;padding:26px 22px 20px;' +
        'border:1px solid rgba(255,255,255,.09);cursor:pointer;display:flex;flex-direction:column;' +
        'align-items:center;gap:14px;text-align:center;' +
        'background:linear-gradient(165deg,rgba(255,255,255,.07),rgba(255,255,255,.015));' +
        'transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease,background .18s ease;}' +
        '.osb-card:hover{transform:translateY(-3px);border-color:rgba(255,255,255,.22);}' +
        '.osb-card.sel{transform:translateY(-6px);border-color:var(--osb-accent);' +
        'box-shadow:0 0 0 1px var(--osb-accent),0 18px 48px -18px var(--osb-accent);' +
        'background:linear-gradient(165deg,rgba(255,255,255,.11),rgba(255,255,255,.02));}' +
        '.osb-logo{height:84px;display:flex;align-items:center;justify-content:center;}' +
        '.osb-name{font-size:19px;font-weight:600;letter-spacing:.01em;}' +
        '.osb-sub{font-size:12px;color:#8fa7bb;letter-spacing:.05em;}' +
        '.osb-pick{margin-top:auto;font-size:11px;letter-spacing:.22em;text-transform:uppercase;' +
        'padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);color:#b9cddd;' +
        'font-family:"JetBrains Mono",Consolas,monospace;}' +
        '.osb-card.sel .osb-pick{border-color:var(--osb-accent);color:var(--osb-accent);}' +
        '.osb-foot{font-size:12px;color:#6f8699;font-family:"JetBrains Mono",Consolas,monospace;' +
        'letter-spacing:.08em;}' +
        '.osb-boot{display:none;flex-direction:column;align-items:center;gap:18px;text-align:center;}' +
        '.osb-boot.on{display:flex;}' +
        '.osb-boot-name{font-size:22px;font-weight:300;letter-spacing:.05em;}' +
        '.osb-bar{width:280px;height:4px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;}' +
        '.osb-bar span{display:block;height:100%;width:12%;border-radius:999px;' +
        'background:linear-gradient(90deg,#5aa9ff,#9fe8ff);transition:width .5s ease;}' +
        '.osb-status{font-size:12px;color:#8fa7bb;font-family:"JetBrains Mono",Consolas,monospace;' +
        'letter-spacing:.08em;min-height:16px;}' +
        '.osb-error{color:#ff9d9d;}' +
        '.osb-back{margin-top:4px;background:none;border:1px solid rgba(255,255,255,.18);' +
        'color:#c9dbe9;border-radius:999px;padding:8px 18px;font-size:12px;letter-spacing:.12em;' +
        'text-transform:uppercase;cursor:pointer;}' +
        '@media (max-width:640px){.osb-card{width:min(320px,86vw);min-height:0;}' +
        '.osb-title{font-size:21px;}}';

    var state = { index: 0, busy: false };

    function el(tag, cls, html) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (html !== undefined) node.innerHTML = html;
        return node;
    }

    /* The last successful Guacamole sign-in, wherever the app stored it. */
    function readAuth() {
        var stores = [window.localStorage, window.sessionStorage];
        for (var s = 0; s < stores.length; s++) {
            var store;
            try {
                store = stores[s];
                if (!store) continue;
            } catch (e) {
                continue;
            }
            for (var i = 0; i < store.length; i++) {
                var raw;
                try {
                    raw = store.getItem(store.key(i));
                } catch (e) {
                    continue;
                }
                if (!raw || raw.indexOf('authToken') === -1) continue;
                var value;
                try {
                    value = JSON.parse(raw);
                } catch (e) {
                    continue;
                }
                if (value && value.authToken) {
                    return { token: value.authToken, dataSource: value.dataSource || 'postgresql' };
                }
            }
        }
        return null;
    }

    function waitForAuth(timeoutMs) {
        return new Promise(function (resolve, reject) {
            var started = Date.now();
            (function poll() {
                var auth = readAuth();
                if (auth) return resolve(auth);
                if (Date.now() - started > timeoutMs) return reject(new Error('signed out'));
                setTimeout(poll, 400);
            })();
        });
    }

    function findConnection(auth, os) {
        var url = '/api/session/data/' + encodeURIComponent(auth.dataSource) +
            '/connections?token=' + encodeURIComponent(auth.token);
        return fetch(url, { credentials: 'same-origin' }).then(function (res) {
            if (!res.ok) throw new Error('connections ' + res.status);
            return res.json();
        }).then(function (connections) {
            var ids = Object.keys(connections || {});
            for (var i = 0; i < ids.length; i++) {
                var name = String(connections[ids[i]].name || '').toLowerCase();
                if (name.indexOf(os.match) !== -1) return ids[i];
            }
            return null;
        });
    }

    function openConnection(id) {
        var target = '#/client/' + id;
        // Leaving one client straight for another keeps the running session on
        // screen, so step through the home page first.
        if (window.location.hash.indexOf('#/client/') === 0 && window.location.hash !== target) {
            window.location.hash = '#/';
            setTimeout(function () { window.location.hash = target; }, 320);
        } else {
            window.location.hash = target;
        }
    }

    var ui = null;

    function build() {
        var style = el('style', null, CSS);
        document.head.appendChild(style);

        var button = el('button', 'osb-launch',
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
            'stroke-linecap="round"><path d="M12 3v9"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/></svg>');
        button.type = 'button';
        button.title = 'Boot menu';
        button.setAttribute('aria-label', 'Open boot menu');

        var overlay = el('div', 'osb-overlay');
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');

        var head = el('div', 'osb-head',
            '<div class="osb-kicker">Boot menu</div>' +
            '<div class="osb-title">Choose an operating system</div>');

        var cards = el('div', 'osb-cards');
        var cardNodes = OSES.map(function (os, index) {
            var card = el('div', 'osb-card');
            card.style.setProperty('--osb-accent', os.accent);
            card.innerHTML =
                '<div class="osb-logo">' + os.logo + '</div>' +
                '<div class="osb-name">' + os.name + '</div>' +
                '<div class="osb-sub">' + os.sub + '</div>' +
                '<div class="osb-pick">Boot</div>';
            card.addEventListener('click', function () { select(index); boot(os); });
            card.addEventListener('mouseenter', function () { select(index); });
            cards.appendChild(card);
            return card;
        });

        // Named apart from the boot() function: a `var boot` here would shadow
        // it inside every handler in this scope.
        var bootView = el('div', 'osb-boot');
        bootView.innerHTML =
            '<div class="osb-boot-name"></div>' +
            '<div class="osb-bar"><span></span></div>' +
            '<div class="osb-status"></div>';

        var foot = el('div', 'osb-foot', '\u2190 \u2192 select \u00b7 ENTER boot \u00b7 ESC cancel');

        overlay.appendChild(head);
        overlay.appendChild(cards);
        overlay.appendChild(bootView);
        overlay.appendChild(foot);

        overlay.addEventListener('click', function (event) {
            if (event.target === overlay && !state.busy) close();
        });

        document.body.appendChild(button);
        document.body.appendChild(overlay);

        button.addEventListener('click', function () {
            overlay.classList.contains('open') ? close() : open();
        });

        ui = {
            button: button,
            overlay: overlay,
            cards: cardNodes,
            head: head,
            foot: foot,
            boot: bootView,
            bootName: bootView.querySelector('.osb-boot-name'),
            bar: bootView.querySelector('.osb-bar span'),
            status: bootView.querySelector('.osb-status')
        };
    }

    function select(index) {
        if (state.busy) return;
        state.index = index;
        ui.cards.forEach(function (card, i) {
            card.classList.toggle('sel', i === index);
        });
    }

    function open() {
        state.busy = false;
        ui.overlay.classList.add('open');
        ui.head.style.display = '';
        ui.cards.forEach(function (c) { c.style.display = ''; });
        ui.foot.style.display = '';
        ui.boot.classList.remove('on');
        select(0);
    }

    function close() {
        ui.overlay.classList.remove('open');
    }

    function status(text, isError) {
        ui.status.textContent = text;
        ui.status.classList.toggle('osb-error', !!isError);
    }

    function boot(os) {
        if (state.busy) return;
        state.busy = true;

        var stale = ui.boot.querySelector('.osb-back');
        if (stale) stale.remove();
        ui.head.style.display = 'none';
        ui.cards.forEach(function (c) { c.style.display = 'none'; });
        ui.foot.style.display = 'none';
        ui.boot.classList.add('on');
        ui.bootName.textContent = 'Booting ' + os.name;
        ui.bar.style.width = '14%';
        status('looking for the signed-in session\u2026');

        waitForAuth(180000).then(function (auth) {
            ui.bar.style.width = '52%';
            status('starting ' + os.name.toLowerCase() + ' desktop\u2026');
            return findConnection(auth, os);
        }).then(function (connectionId) {
            if (!connectionId) {
                throw new Error('no ' + os.name + ' desktop is registered for this account');
            }
            ui.bar.style.width = '100%';
            status('connected');
            openConnection(connectionId);
            setTimeout(close, 900);
        }).catch(function (error) {
            ui.bar.style.width = '0%';
            status(error && error.message === 'signed out'
                ? 'sign in first, then pick an operating system again'
                : (error.message || 'could not start the desktop'), true);
            var previous = ui.boot.querySelector('.osb-back');
            if (previous) previous.remove();
            var back = el('button', 'osb-back', 'Back');
            back.type = 'button';
            back.addEventListener('click', open);
            ui.boot.appendChild(back);
            state.busy = false;
        });
    }

    document.addEventListener('keydown', function (event) {
        if (!ui || !ui.overlay.classList.contains('open') || state.busy) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault();
            select((state.index + 1) % OSES.length);
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault();
            select((state.index + OSES.length - 1) % OSES.length);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            boot(OSES[state.index]);
        }
    });

    function start() {
        if (!document.body || !document.head) {
            return setTimeout(start, 60);
        }
        build();
        ui.cards.forEach(function (card, index) {
            card.addEventListener('dblclick', function () { boot(OSES[index]); });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
