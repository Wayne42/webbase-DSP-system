// -------------------------------------
// Darstellung: Reiter (Equalizer / Kalibrierung & Hörtest) und Sprung-Chips im Equalizer.
// Alle Ansichten liegen auf EINER Seite, damit die Bluetooth-Verbindung beim Wechsel bleibt.
// -------------------------------------

import { $ } from './dom.js';

const VIEW_HASHES = { viewFitting: '#hoertest' };

// Muss nach initFilters() laufen, weil die Filter-Chips dann existieren
export function initNavigation({ store, actions }) {
    const tabs = [...document.querySelectorAll('.tabs [data-view]')];
    const subnav = $('subnav');

    function showView(viewId) {
        tabs.forEach(tab => {
            const active = tab.dataset.view === viewId;
            tab.classList.toggle('active', active);
            if (active) tab.setAttribute('aria-current', 'page');
            else tab.removeAttribute('aria-current');
            $(tab.dataset.view).hidden = !active;
        });
        subnav.hidden = viewId !== 'viewEq'; // Sprung-Chips gibt es nur im Equalizer
        history.replaceState(null, '', VIEW_HASHES[viewId] || location.pathname + location.search);
        window.scrollTo(0, 0);
        store.set({ view: viewId });
        // Der Hörtest stellt Filter, Kompressor und PostGain ein -> im Equalizer den aktuellen Stand zeigen
        if (viewId === 'viewEq') actions.reloadSettingsIfConnected();
    }

    tabs.forEach(tab => tab.addEventListener('click', event => {
        event.preventDefault();
        showView(tab.dataset.view);
    }));
    const startView = Object.keys(VIEW_HASHES).find(id => VIEW_HASHES[id] === location.hash);
    if (startView) showView(startView);

    initScrollSpy(subnav);
}

// Beim Scrollen den Chip des sichtbaren Abschnitts markieren
function initScrollSpy(subnav) {
    const chips = [...subnav.querySelectorAll('.chip')];
    const targets = chips.map(chip => document.querySelector(chip.getAttribute('href')));

    function setActive(index) {
        chips.forEach((chip, i) => chip.classList.toggle('active', i === index));
        // aktiven Chip in der (horizontal scrollbaren) Leiste sichtbar halten
        const chip = chips[index];
        subnav.scrollTo({ left: chip.offsetLeft - (subnav.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
    }

    function update() {
        const offset = subnav.getBoundingClientRect().bottom + 40;
        // Karten in derselben Zeile (gleiche Oberkante) -> die erste der Zeile markieren
        let active = 0;
        let activeTop = -Infinity;
        targets.forEach((el, i) => {
            if (!el.offsetParent) return; // eingeklappter Abschnitt
            const top = el.getBoundingClientRect().top;
            if (top <= offset && top > activeTop + 1) {
                active = i;
                activeTop = top;
            }
        });
        // ganz unten angekommen -> letzten Abschnitt markieren
        if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 2) active = targets.length - 1;
        if (!chips[active].classList.contains('active')) setActive(active);
    }

    let ticking = false;
    window.addEventListener('scroll', () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => { update(); ticking = false; });
    }, { passive: true });
    update();
}
