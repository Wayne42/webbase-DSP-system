// Bildschirm "Diagnose": nachsehen, was der DSP gerade macht – nichts hier ändert die gespeicherten Einstellungen.
//   Oben in der Leiste: Live-Messwerte an/aus (Standard aus: die laufende Abfrage kann ein Störgeräusch verursachen) + Anhalten
//   1 Ausgangspegel L/R
//   2 Pegel je Band vorher/nachher (Kanal, Einheit Rohwert/dBFS/dB am Hörplatz), Tabelle aller Rohwerte
//   3 Zum Vergleich umgehen (EQ, Kompressor, Expander, Limiter – vorübergehend, wird nicht gespeichert)
//   4 Testsignale aus diesem Gerät
//   5 Messtabelle vom Einmessen
// Messwerte: diagnosis/live.ts – verbunden echt vom ESP32, sonst Demo (diagnosis/demo.ts). Stil teilt sich Klassen mit AdvancedPage.css.
import { useRef } from 'react';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonIcon,
} from '@ionic/react';
import { flaskOutline, gitCompareOutline, pause, play, pulseOutline, warningOutline } from 'ionicons/icons';

import { dbfs, hz, num } from '../components/advanced/format';
import BandChart from '../components/diagnosis/BandChart';
import CalTable from '../components/diagnosis/CalTable';
import OutputMeter from '../components/diagnosis/OutputMeter';
import SignalPanel from '../components/diagnosis/SignalPanel';
import PageLayout from '../components/PageLayout';
import PillGroup from '../components/PillGroup';
import { DIAGNOSIS } from '../config';
import { calibration } from '../calibration/store';
import { DEMO_SPL_OFFSET } from '../diagnosis/demo';
import { useLevels } from '../diagnosis/live';
import { useBleStatus } from '../services/ble';
import { dbfsToRaw } from '../diagnosis/levels';
import { diagnosis, setAllBypass, setBypass, setLive, updateDiagnosis, type BypassKey, type Channel, type Unit } from '../diagnosis/store';
import { useStore } from '../services/store';
import './AdvancedPage.css';
import './DiagnosisPage.css';

const SECTIONS = [
  { id: 'pegel', label: 'Ausgang' },
  { id: 'baender', label: 'Bänder' },
  { id: 'vergleich', label: 'Vergleich' },
  { id: 'signale', label: 'Testsignale' },
  { id: 'messtabelle', label: 'Messtabelle' },
] as const;

const BYPASS: { key: BypassKey; label: string }[] = [
  { key: 'eq', label: 'EQ' },
  { key: 'comp', label: 'Kompressor' },
  { key: 'exp', label: 'Expander' },
  { key: 'limiter', label: 'Limiter' },
];

export default function DiagnosisPage() {
  const d = useStore(diagnosis);
  const cal = useStore(calibration);
  const connected = useBleStatus().state === 'connected';
  const levels = useLevels(d.live, d.frozen, connected);
  const content = useRef<HTMLIonContentElement>(null);

  // "dB am Hörplatz" erst nach dem Einmessen (Demo: fester Versatz)
  const calibrated = Object.values(cal.mic).some((m) => Object.values(m).some((v) => v !== undefined));
  const splOffset = calibrated ? DEMO_SPL_OFFSET : null;
  const unit: Unit = d.unit === 'spl' && !calibrated ? 'dbfs' : d.unit;

  const bypassed = BYPASS.filter((b) => d.bypass[b.key]);
  const pre = levels?.pre[d.channel] ?? [];
  const post = levels?.post[d.channel] ?? [];
  const tooLoud = levels ? (['L', 'R'] as Channel[]).some((ch) => levels.post[ch].some((v) => v > DIAGNOSIS.maxValidDb)) : false;

  async function jump(id: string) {
    const el = document.getElementById(`diag-${id}`);
    if (!el || !content.current) return;
    await content.current.scrollToPoint(0, el.offsetTop - 8, 300);
  }

  const actions = (
    <>
      {d.live && (
        <IonButton onClick={() => updateDiagnosis({ frozen: !d.frozen })} aria-label={d.frozen ? 'Anzeige fortsetzen' : 'Anzeige anhalten'}>
          <IonIcon slot="icon-only" icon={d.frozen ? play : pause} />
        </IonButton>
      )}
      <IonButton className={`live-button ${d.live ? 'on' : ''}`} onClick={() => setLive(!d.live)} aria-pressed={d.live}>
        <IonIcon slot="start" icon={pulseOutline} />
        Live
      </IonButton>
    </>
  );

  const subheader = (
    <nav className="adv-jump" aria-label="Abschnitte">
      {SECTIONS.map((s) => (
        <button key={s.id} type="button" onClick={() => void jump(s.id)}>
          {s.label}
        </button>
      ))}
    </nav>
  );

  const offHint = !d.live && (
    <p className="muted small">Live-Messwerte sind aus{levels ? ' – angezeigt werden die letzten Werte' : ''}.</p>
  );

  return (
    <PageLayout title="Diagnose" actions={actions} subheader={subheader} contentRef={content}>
      <div className="adv diag">
        {!connected && (
          <div className="banner banner-info">
            <IonIcon icon={flaskOutline} />
            <span>Nicht verbunden – angezeigt werden Demo-Werte. Sie reagieren auf Ihre Einstellungen. Nach dem Verbinden kommen die echten Messwerte.</span>
          </div>
        )}

        {!d.live && (
          <div className="banner banner-info">
            <IonIcon icon={pulseOutline} />
            <span>Live-Messwerte sind aus. Die laufende Abfrage kann ein leises Störgeräusch verursachen – nur einschalten, wenn nötig.</span>
            <IonButton size="small" fill="clear" onClick={() => setLive(true)}>
              Einschalten
            </IonButton>
          </div>
        )}
        {d.live && d.frozen && (
          <div className="banner banner-info">
            <IonIcon icon={pause} />
            <span>Anzeige angehalten.</span>
            <IonButton size="small" fill="clear" onClick={() => updateDiagnosis({ frozen: false })}>
              Fortsetzen
            </IonButton>
          </div>
        )}
        {bypassed.length > 0 && (
          <div className="banner banner-warning">
            <IonIcon icon={gitCompareOutline} />
            <span>
              Zum Vergleich umgangen: <strong>{bypassed.map((b) => b.label).join(', ')}</strong>. Nur vorübergehend.
            </span>
            <IonButton size="small" fill="clear" color="dark" onClick={() => setAllBypass(false)}>
              Alles aktiv
            </IonButton>
          </div>
        )}
        {tooLoud && (
          <div className="banner banner-danger">
            <IonIcon icon={warningOutline} />
            <span>Ein Band liegt über +{DIAGNOSIS.maxValidDb} dBFS – Übersteuerung oder falsche Umrechnung.</span>
          </div>
        )}

        {/* ---------------- 1 Ausgangspegel ---------------- */}
        <section id="diag-pegel">
          <h2 className="adv-section">
            <span>1</span>Ausgangspegel
          </h2>
          <IonCard>
            <IonCardContent>
              <OutputMeter out={levels?.out ?? null} unit={unit} splOffset={splOffset} />
              {offHint}
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- 2 Pegel je Band ---------------- */}
        <section id="diag-baender">
          <h2 className="adv-section">
            <span>2</span>Pegel je Band
          </h2>
          <IonCard>
            <IonCardHeader>
              <IonCardSubtitle>Vorher = Eingang, nachher = Ausgang (nach allen Einstellungen)</IonCardSubtitle>
            </IonCardHeader>
            <IonCardContent>
              <div className="diag-controls">
                <PillGroup
                  className="diag-channel"
                  label="Kanal"
                  value={d.channel}
                  onChange={(v) => updateDiagnosis({ channel: v })}
                  options={[
                    { value: 'L', label: 'L' },
                    { value: 'R', label: 'R' },
                  ]}
                />
                <PillGroup
                  className="diag-unit"
                  label="Einheit"
                  value={unit}
                  onChange={(v) => updateDiagnosis({ unit: v })}
                  options={[
                    { value: 'raw', label: 'Rohwert' },
                    { value: 'dbfs', label: 'dBFS' },
                    { value: 'spl', label: 'am Hörplatz', disabled: !calibrated },
                  ]}
                />
              </div>
              {!calibrated && <p className="muted small">„am Hörplatz“ (dB) gibt es nach dem Einmessen unter „Kalibrierung“.</p>}

              {levels ? (
                <BandChart pre={pre} post={post} unit={unit} splOffset={splOffset} />
              ) : (
                <div className="diag-empty">
                  <IonIcon icon={pulseOutline} />
                  <span>Noch keine Messwerte. „Live“ oben rechts einschalten.</span>
                </div>
              )}
              {offHint}

              <details className="diag-details">
                <summary>Alle Rohwerte aus dem DSP</summary>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Band</th>
                        <th>vorher<small>L</small></th>
                        <th>vorher<small>R</small></th>
                        <th>nachher<small>L</small></th>
                        <th>nachher<small>R</small></th>
                      </tr>
                    </thead>
                    <tbody>
                      {DIAGNOSIS.bands.map((f, i) => (
                        <tr key={f}>
                          <th>{hz(f)}</th>
                          {levels
                            ? [levels.pre.L, levels.pre.R, levels.post.L, levels.post.R].map((arr, k) => <td key={k}>{num(dbfsToRaw(arr[i]), 2)}</td>)
                            : [0, 1, 2, 3].map((k) => (
                                <td key={k} className="muted">–
                                </td>
                              ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="muted small">Rohwert = log2(Leistung) + 30, also {dbfs(0)} = 30 und je 3 dB ein Schritt weniger.</p>
                </div>
              </details>

              {unit === 'spl' && (
                <div className="diag-benefit">
                  <h3 className="adv-sub">Was bringt die Hörhilfe gerade?</h3>
                  <dl>
                    <div><dd>–</dd><dt>hörbar ohne</dt></div>
                    <div><dd>–</dd><dt>hörbar mit</dt></div>
                    <div><dd>–</dd><dt>leiser stellen möglich</dt></div>
                  </dl>
                  <p className="muted small">Vorschau – die Berechnung (an SII angelehnt) folgt mit dem Hörtest.</p>
                </div>
              )}
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- 3 Zum Vergleich umgehen ---------------- */}
        <section id="diag-vergleich">
          <h2 className="adv-section">
            <span>3</span>Zum Vergleich umgehen
          </h2>
          <IonCard>
            <IonCardContent>
              <p className="muted small diag-lead">
                Schaltet einen Teil vorübergehend neutral, um den Unterschied zu hören und zu sehen. Die Einstellungen bleiben, nach einem
                Neustart ist alles wieder aktiv.
              </p>
              <div className="bypass-chips" role="group" aria-label="Teile umgehen">
                {BYPASS.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    className={`bypass-chip ${d.bypass[b.key] ? 'on' : ''}`}
                    aria-pressed={d.bypass[b.key]}
                    onClick={() => setBypass(b.key, !d.bypass[b.key])}
                  >
                    <span className="bypass-name">{b.label}</span>
                    <small>{d.bypass[b.key] ? 'umgangen' : 'aktiv'}</small>
                  </button>
                ))}
              </div>
              <div className="bypass-all">
                <IonButton fill="clear" size="small" color="medium" onClick={() => setAllBypass(true)} disabled={bypassed.length === BYPASS.length}>
                  Alles umgehen
                </IonButton>
                <IonButton fill="clear" size="small" onClick={() => setAllBypass(false)} disabled={bypassed.length === 0}>
                  Alles aktiv
                </IonButton>
              </div>
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- 4 Testsignale ---------------- */}
        <section id="diag-signale">
          <h2 className="adv-section">
            <span>4</span>Testsignale
          </h2>
          <IonCard>
            <IonCardContent>
              <SignalPanel signals={d.signals} channel={d.signalChannel} />
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- 5 Messtabelle ---------------- */}
        <section id="diag-messtabelle">
          <h2 className="adv-section">
            <span>5</span>Messtabelle vom Einmessen
          </h2>
          <IonCard>
            <IonCardHeader>
              <IonCardTitle>Mikrofon</IonCardTitle>
              <IonCardSubtitle>Aus dem Schritt „Mikrofon“ der Kalibrierung</IonCardSubtitle>
            </IonCardHeader>
            <IonCardContent>
              <CalTable cal={cal} />
            </IonCardContent>
          </IonCard>
        </section>
      </div>
    </PageLayout>
  );
}
