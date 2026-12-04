// -------------------------------------
// Darstellung: Karten und Abschnitte ein- und ausklappen (Klick auf die Überschrift).
// Im HTML: data-collapsible an der Karte (oder am Abschnitt) mit id und einer h2.
// Der Zustand bleibt im Browser gespeichert.
// -------------------------------------

import { $ } from './dom.js';
import { PREF_KEYS, preferences } from '../state/preferences.js';

// Muss nach initFilters() laufen, weil die Filter-Karten dann existieren
export function initCollapsible() {
    const collapsed = new Set(preferences.get(PREF_KEYS.collapsed, []));
    const elements = [...document.querySelectorAll('[data-collapsible]')];
    const filterCards = elements.filter(el => el.classList.contains('filter-card'));
    const toggleAll = $('filtersToggleAll');

    function setCollapsed(el, value) {
        el.classList.toggle('is-collapsed', value);
        el.querySelector('.collapse-btn').setAttribute('aria-expanded', String(!value));
        if (value) collapsed.add(el.id);
        else collapsed.delete(el.id);
        preferences.set(PREF_KEYS.collapsed, [...collapsed]);
        toggleAll.textContent = allFiltersCollapsed() ? 'Alle ausklappen' : 'Alle einklappen';
    }
    const allFiltersCollapsed = () => filterCards.every(card => collapsed.has(card.id));

    elements.forEach(el => {
        const heading = el.querySelector('h2');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'collapse-btn';
        button.append(...heading.childNodes);
        heading.appendChild(button);
        button.addEventListener('click', () => setCollapsed(el, !el.classList.contains('is-collapsed')));
    });
    elements.forEach(el => setCollapsed(el, collapsed.has(el.id)));

    toggleAll.addEventListener('click', () => {
        const value = !allFiltersCollapsed();
        filterCards.forEach(card => setCollapsed(card, value));
    });

    // Sprung-Chip auf eine eingeklappte Karte: vorher ausklappen (auch den Abschnitt darum herum)
    $('subnav').addEventListener('click', event => {
        const chip = event.target.closest('.chip');
        if (!chip) return;
        for (let el = document.querySelector(chip.getAttribute('href')); el; el = el.parentElement) {
            if (el.hasAttribute('data-collapsible')) setCollapsed(el, false);
        }
    });
}
