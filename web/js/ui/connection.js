// -------------------------------------
// Darstellung: Bluetooth-Verbindung (Anzeige oben rechts + großer Knopf oben auf der Seite)
// -------------------------------------

import { $ } from './dom.js';

export function initConnection({ store, transport }) {
    const pill = $('connectionStatus');
    const pillText = $('outputSignalLeds');
    const box = $('bleConnectBox');
    const button = $('bleConnect');
    const hint = $('bleConnectHint');

    pill.title = 'Bluetooth-Verbindung zum ESP32';
    pill.addEventListener('click', () => { if (store.get().connection.clickable) transport.connect(); });
    button.addEventListener('click', () => transport.connect());

    if (!transport.bluetoothSupported) {
        box.classList.add('is-unsupported');
        button.hidden = true;
        hint.textContent = 'Dieser Browser kann kein Bluetooth (Web Bluetooth). Bitte Chrome oder Edge verwenden ' +
            '(Android, Windows, macOS) – nicht Firefox, Safari oder Chrome auf dem iPhone.';
    }

    function render({ connection }) {
        pill.dataset.state = connection.state;
        pillText.textContent = connection.text;
        pill.classList.toggle('is-clickable', connection.clickable);

        box.hidden = connection.state === 'ok';
        button.disabled = connection.state === 'pending';
        button.textContent = connection.state === 'pending' ? 'Verbinde …' : 'Per Bluetooth verbinden';
    }

    store.subscribe(render, ['connection']);
    render(store.get());
}
