// -------------------------------------
// Texte zum Ergebnis: was eingestellt wurde und warum (aus den berechneten Werten erzeugt)
// -------------------------------------

import { COMP_BANDS, COMP_EXP_RATIO, FITTING, TEST_BANDS } from '../config.js';
import { formatCompact, formatFreq } from '../logic/numbers.js';

const db = value => `${formatCompact(Math.round(value * 2) / 2)} dB`;
const round = value => `${Math.round(value)} dB`.replace('-', '−');
const dbfs = value => `${formatCompact(value).replace('-', '−')} dBFS`;

function whyPreGain({ level, notHeard }, preGain) {
    if (notHeard) return 'Auch das lauteste Rauschen hast du nicht gehört. Dreh den Verstärker weiter auf und fang neu an.';
    if (preGain === 0) return `Das Rauschen hast du schon bei ${dbfs(Math.round(level))} gehört. Leise Stellen sind für dich laut genug, es ist keine Anhebung nötig.`;
    return `Das Rauschen hast du ab ${dbfs(Math.round(level))} gehört. Damit leise Stellen der Musik (${dbfs(FITTING.quietInputDb)}) bei dir gerade ` +
        `hörbar ankommen, wird alles um ${db(preGain)} lauter.` + (preGain === FITTING.maxPreGainDb ? ` Mehr als ${FITTING.maxPreGainDb} dB hebt die App nicht an.` : '');
}

function whyEq({ min, extra, boost }, { thresholdSpl, loss, masked, notHeard }, speechSpl, preGain) {
    const limit = min + extra > FITTING.maxBoostDb ? ` Mehr als ${FITTING.maxBoostDb} dB hebt die App nicht an.` : '';
    if (notHeard) return `Auch den lautesten Ton hast du hier nicht gehört.${limit}`;
    if (masked) {
        return 'Im Raum war es hier lauter als der leiseste Ton, den du hören könntest. Dein Gehör ließ sich nicht genau messen, ' +
            (boost > 0 ? 'deshalb wird nur so viel angehoben, dass Sprache über dem Raumgeräusch liegt.' : 'deshalb bleibt der Bereich unverändert.');
    }
    if (boost === 0) {
        return loss <= FITTING.lossIgnoredDb
            ? `Du hörst hier ungefähr normal (Abweichung ${round(loss)}).`
            : `Du hörst hier ${round(loss)} schlechter als normal. Das gleicht der PreGain schon aus.`;
    }

    const reasons = [];
    if (min >= 0.25) {
        reasons.push(`Normale Sprache hat hier${preGain > 0 ? ' mit PreGain' : ''} etwa ${round(speechSpl + preGain)}, du hörst ab ${round(thresholdSpl)}. ` +
            `Damit sie gut darüber liegt, sind ${db(min)} nötig.`);
    }
    if (extra >= 0.25) {
        reasons.push(reasons.length
            ? `Dazu kommen ${db(extra)}, weil du hier ${round(loss)} schlechter hörst als normal.`
            : `Du hörst hier ${round(loss)} schlechter als normal. Sprache ist noch hörbar, wird aber deutlicher gemacht.`);
    }
    return reasons.join(' ') + limit;
}

// Was das Verhältnis bedeutet, z. B. 2:1 -> "Was 10 dB über der Grenze liegt, ist danach nur noch 5 dB darüber."
const dynamicsStrength = ratio => `Was 10 dB über der Grenze liegt, ist danach nur noch ${formatCompact(10 / ratio)} dB darüber.`;

// Liefert [{ title, purpose, rows: [{ name, value, why, neutral }] }]
export function explainFitting({ hearing, eq, dynamics, preGain, noise }) {
    const compRow = (b, value, why) => ({ name: COMP_BANDS[b].range, value: value || 'aus', why, neutral: !value });
    return [
        {
            title: 'PreGain (Mindest-Boost)',
            purpose: 'Macht alles gleichmäßig lauter, damit du leise Stellen überhaupt hörst.',
            rows: [{
                name: 'alle Frequenzen', value: preGain > 0 ? `+${db(preGain)}` : '0 dB',
                why: whyPreGain(noise, preGain), neutral: preGain === 0
            }]
        },
        {
            title: 'Equalizer',
            purpose: 'Hebt zusätzlich die Bereiche an, die du schlechter hörst. Der Wert ist fest und hängt nicht von der Lautstärke ab.',
            rows: eq.map((band, i) => ({
                name: formatFreq(band.freq),
                value: band.boost > 0 ? `+${db(band.boost)}` : '0 dB',
                why: whyEq(band, hearing[i], TEST_BANDS[i].speechSpl, preGain),
                neutral: band.boost === 0
            }))
        },
        {
            title: 'Kompressor',
            purpose: 'Macht nur laute Stellen leiser, damit sie durch die Anhebung nicht unangenehm laut werden. Laute Töne wirken trotz ' +
                'Hörverlust fast so laut wie sonst: Je größer der Verlust, desto stärker wird gebremst. Normale Sprache liegt darunter und bleibt unverändert.',
            rows: dynamics.bands.map(({ ratio, threshold, loss }, b) => (ratio > 1
                ? compRow(b, `${formatCompact(ratio)}:1 ab ${dbfs(threshold)}`,
                    `Du hörst hier im Schnitt ${round(loss)} schlechter. ${dynamicsStrength(ratio)}`)
                : compRow(b, null, `Du hörst hier im Schnitt nur ${round(loss)} schlechter. Unter ${FITTING.ratios[0].loss} dB ist keine Bremse nötig.`)))
        },
        {
            title: 'Expander',
            purpose: 'Macht sehr leises Rauschen noch leiser, damit die Anhebung es nicht hörbar macht. ' +
                'Die Grenze liegt unter leisen Silben und unter den leisen Stellen, die der PreGain hörbar macht. Die bleiben also erhalten.',
            rows: dynamics.bands.map(({ expThreshold, boost }, b) => (boost > 0
                ? compRow(b, `1:${COMP_EXP_RATIO} unter ${dbfs(expThreshold)}`,
                    `PreGain und Equalizer heben hier zusammen bis zu ${db(boost)} an, also auch leises Rauschen.`)
                : compRow(b, null, 'Hier wird nichts angehoben, also auch kein Rauschen.')))
        }
    ];
}
