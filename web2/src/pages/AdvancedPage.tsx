// Bildschirm "Erweiterte Einstellungen": alle Einstellungen des DSP, in der Reihenfolge der Signalkette.
//   Eingang (Pre Gain) → Dynamik (Kompressor/Expander, 4 Bänder) → Equalizer (8 Filter) → Ausgang (Post Gain, Limiter, Ton aus)
//   Schwebender Knopf unten rechts: Ton aus, Original hören (Schalter) + Alle senden, Zurücksetzen
// Oben eine Sprungleiste zu den Abschnitten. Diagnose (Pegel, Testsignale, Umgehen zum Vergleich) kommt auf den eigenen Bildschirm.
// Werte: settings/dsp-store.ts (PLATZHALTER: vorerst nur im Browser, noch keine Befehle an den ESP32).
import { useRef, useState } from 'react';
import {
  IonButton,
  IonFab,
  IonFabButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonIcon,
  IonToggle,
  useIonAlert,
  useIonToast,
} from '@ionic/react';
import {
  cloudUploadOutline,
  earOutline,
  ellipsisVertical,
  copyOutline,
  refreshOutline,
  volumeMute,
  volumeMuteOutline,
} from 'ionicons/icons';

import CompressorChart from '../components/advanced/CompressorChart';
import FilterChart from '../components/advanced/FilterChart';
import FilterRow from '../components/advanced/FilterRow';
import { dbfs, hz, num, signedDb } from '../components/advanced/format';
import ConnectionBanner from '../components/ConnectionBanner';
import PageLayout from '../components/PageLayout';
import PillGroup from '../components/PillGroup';
import SettingSlider from '../components/SettingSlider';
import ToggleTile from '../components/ToggleTile';
import { ADVANCED } from '../config';
import { useBleStatus } from '../services/ble';
import { applyAllToDsp, resetEverything } from '../services/dsp-sync';
import { useStore } from '../services/store';
import {
  copyCompBandToAll,
  dspSettings,
  resetAll,
  setCompBand,
  setCompSwitch,
  setLimiter,
  setMuted,
  setPostGain,
  setPreGain,
} from '../settings/dsp-store';
import { simpleSettings, updateSimple } from '../settings/simple-store';
import './AdvancedPage.css';

const SECTIONS = [
  { id: 'eingang', label: 'Eingang' },
  { id: 'dynamik', label: 'Dynamik' },
  { id: 'eq', label: 'Equalizer' },
  { id: 'ausgang', label: 'Ausgang' },

] as const;

const C = ADVANCED.comp;

export default function AdvancedPage() {
  const s = useStore(dspSettings);
  // "Original hören" = derselbe Schalter wie auf "Einfach"
  const bypass = useStore(simpleSettings, (x) => x.bypass);
  const connected = useBleStatus().state === 'connected';
  const content = useRef<HTMLIonContentElement>(null);
  const [band, setBand] = useState(0);
  const [openFilters, setOpenFilters] = useState<Set<number>>(new Set());
  const [focusFilter, setFocusFilter] = useState<number | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [showAlert] = useIonAlert();
  const [showToast] = useIonToast();

  const b = s.comp.bands[band];
  const { compEnabled, expEnabled } = s.comp;

  async function jump(id: string) {
    const el = document.getElementById(`adv-${id}`);
    if (!el || !content.current) return;
    await content.current.scrollToPoint(0, el.offsetTop - 8, 300);
  }

  function toggleFilter(i: number, open: boolean) {
    setOpenFilters((prev) => {
      const next = new Set(prev);
      if (open) next.add(i);
      else next.delete(i);
      return next;
    });
    // zuletzt geöffneter Filter wird im Graphen hervorgehoben
    if (open) setFocusFilter(i);
    else if (focusFilter === i) setFocusFilter(null);
  }

  /** Punkt im Graphen angetippt: Filter öffnen und in Sicht bringen */
  function selectFilter(i: number) {
    toggleFilter(i, true);
    setTimeout(() => document.getElementById(`filter-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  }

  const allOpen = openFilters.size === ADVANCED.filter.count;

  const subheader = (
    <nav className="adv-jump" aria-label="Abschnitte">
      {SECTIONS.map((sec) => (
        <button key={sec.id} type="button" onClick={() => void jump(sec.id)}>
          {sec.label}
        </button>
      ))}
    </nav>
  );

  return (
    <PageLayout title="Erweiterte Einstellungen" subheader={subheader} contentRef={content}>
      <div className="adv">
        <ConnectionBanner />
        {s.muted && (
          <div className="banner banner-danger">
            <IonIcon icon={volumeMute} />
            <span>Ton aus – der Lautsprecher ist stumm.</span>
            <IonButton size="small" fill="clear" color="danger" onClick={() => setMuted(false)}>
              Ton an
            </IonButton>
          </div>
        )}
        {bypass && (
          <div className="banner banner-warning">
            <IonIcon icon={earOutline} />
            <span>Sie hören das Original. Die Einstellungen hier wirken erst wieder, wenn „Original hören“ aus ist.</span>
            <IonButton size="small" fill="clear" color="dark" onClick={() => updateSimple({ bypass: false })}>
              Aus
            </IonButton>
          </div>
        )}

        {/* ---------------- Eingang ---------------- */}
        <section id="adv-eingang">
          <h2 className="adv-section">
            <span>1</span>Eingang
          </h2>
          <IonCard>
            <IonCardContent>
              <SettingSlider
                title="Pre Gain"
                description="Anpassung an die Quelle, vor allem anderen. "
                value={s.preGainDb}
                min={ADVANCED.gain.min}
                max={ADVANCED.gain.max}
                step={ADVANCED.gain.step}
                format={(v) => signedDb(v)}
                onChange={setPreGain}
                editable
                unit="dB"
              />
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- Dynamik ---------------- */}
        <section id="adv-dynamik">
          <h2 className="adv-section">
            <span>2</span>Dynamik
          </h2>
          <IonCard>
            <IonCardHeader>
              <IonCardTitle>Kompressor & Expander</IonCardTitle>
              <IonCardSubtitle>4 Bänder, L und R gleich. Nimmt nur Lautstärke weg – anheben macht der Equalizer.</IonCardSubtitle>
            </IonCardHeader>
            <IonCardContent>
              <div className="adv-switches">
                <div className="adv-switch">
                  <div>
                    <strong>Expander</strong>
                    <span className="muted">Rauschen in Pausen leiser</span>
                  </div>
                  <IonToggle checked={expEnabled} onIonChange={(e) => setCompSwitch({ expEnabled: e.detail.checked })} aria-label="Expander" />
                </div>
                <div className="adv-switch">
                  <div>
                    <strong>Kompressor</strong>
                    <span className="muted">Laute Stellen leiser</span>
                  </div>
                  <IonToggle checked={compEnabled} onIonChange={(e) => setCompSwitch({ compEnabled: e.detail.checked })} aria-label="Kompressor" />
                </div>
              </div>

              {/* Bandwahl: 4 Bänder nach Frequenzbereich ("k" = kHz) */}
              <PillGroup
                label="Band wählen"
                value={String(band)}
                onChange={(v) => setBand(Number(v))}
                options={ADVANCED.compBands.map((b, i) => ({ value: String(i), label: b.short }))}
              />
              <p className="band-range muted">
                Band {band + 1}: {ADVANCED.compBands[band].range} · Hörtest {ADVANCED.compBands[band].tests.map(hz).join(", ")}
              </p>

              <SettingSlider
                title="Expander-Schwelle"
                description="Darunter wird leiser (1:2, höchstens 40 dB). Liegt nie über der Kompressor-Schwelle."
                value={b.expThreshold}
                min={C.expMin}
                max={b.threshold}
                format={(v) => dbfs(v)}
                onChange={(v) => setCompBand(band, { expThreshold: v })}
                editable
                inputMin={C.expMin}
                inputMax={b.threshold}
                unit="dBFS"
                disabled={!expEnabled}
              />
              <SettingSlider
                title="Kompressor-Schwelle"
                description="Darüber wird verdichtet"
                value={b.threshold}
                min={C.thrMin}
                max={C.thrMax}
                format={(v) => dbfs(v)}
                onChange={(v) => setCompBand(band, { threshold: v })}
                editable
                unit="dBFS"
                disabled={!compEnabled}
              />
              <SettingSlider
                title="Ratio"
                description="2:1 = über der Schwelle wird aus 10 dB mehr nur 5 dB mehr"
                value={b.ratio}
                min={C.ratioMin}
                max={C.ratioMax}
                step={C.ratioStep}
                format={(v) => `${num(v, 1)} : 1`}
                onChange={(v) => setCompBand(band, { ratio: v })}
                editable
                disabled={!compEnabled}
              />

              <div className="adv-row-end">
                <IonButton
                  fill="clear"
                  size="small"
                  onClick={() => {
                    copyCompBandToAll(band);
                    void showToast({ message: `Werte von Band ${band + 1} auf alle Bänder übernommen`, duration: 1800, position: 'bottom' });
                  }}
                >
                  <IonIcon slot="start" icon={copyOutline} />
                  Auf alle Bänder übernehmen
                </IonButton>
              </div>

              <h3 className="adv-sub">Kennlinien</h3>
              <p className="muted small">
                Ausgang über Eingang. Gestrichelt = unverändert; darunter = leiser. Über das Diagramm fahren oder tippen zeigt die Werte.
              </p>
              <CompressorChart bands={s.comp.bands} compOn={compEnabled} expOn={expEnabled} selected={band} />
              {!compEnabled && !expEnabled && <p className="muted small">Beide aus – alle Linien liegen auf der gestrichelten.</p>}
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- Equalizer ---------------- */}
        <section id="adv-eq">
          <h2 className="adv-section">
            <span>3</span>Equalizer
          </h2>
          <IonCard>
            <IonCardHeader>
              <div className="adv-card-head">
                <div>
                  <IonCardTitle>8 Filter</IonCardTitle>
                  <IonCardSubtitle>L und R gleich. Schalter = Filter an / umgehen.</IonCardSubtitle>
                </div>
                <IonButton
                  fill="clear"
                  size="small"
                  onClick={() => {
                    setOpenFilters(allOpen ? new Set() : new Set(s.filters.map((_, i) => i)));
                    if (allOpen) setFocusFilter(null);
                  }}
                >
                  {allOpen ? 'Alle zuklappen' : 'Alle aufklappen'}
                </IonButton>
              </div>
            </IonCardHeader>
            <IonCardContent>
              <FilterChart filters={s.filters} selected={focusFilter} onSelect={selectFilter} />
            </IonCardContent>
            <IonCardContent className="filter-list">
              {s.filters.map((f, i) => (
                <FilterRow key={i} index={i} filter={f} open={openFilters.has(i)} onOpen={(o) => toggleFilter(i, o)} />
              ))}
            </IonCardContent>
          </IonCard>
        </section>

        {/* ---------------- Ausgang ---------------- */}
        <section id="adv-ausgang">
          <h2 className="adv-section">
            <span>4</span>Ausgang
          </h2>
          <IonCard>
            <IonCardContent>
              <SettingSlider
                title="Post Gain"
                description="Gesamtlautstärke, vor dem Limiter"
                value={s.postGainDb}
                min={ADVANCED.gain.min}
                max={ADVANCED.gain.max}
                step={ADVANCED.gain.step}
                format={(v) => signedDb(v)}
                onChange={setPostGain}
                editable
                unit="dB"
              />
            </IonCardContent>
          </IonCard>

          <IonCard>
            <IonCardContent>
              <div className="adv-switch">
                <div>
                  <strong>Limiter</strong>
                  <span className="muted">Schützt Ohren und Lautsprecher: nichts wird lauter als die Grenze</span>
                </div>
                <IonToggle checked={s.limiter.enabled} onIonChange={(e) => setLimiter({ enabled: e.detail.checked })} aria-label="Limiter" />
              </div>
              {!s.limiter.enabled && (
                <div className="banner banner-warning">
                  <IonIcon icon={volumeMuteOutline} />
                  <span>Limiter aus – Spitzen werden nicht begrenzt.</span>
                </div>
              )}
              <SettingSlider
                title="Grenze"
                description="Digitaler Pegel (dBFS), nicht Schalldruck"
                value={s.limiter.thresholdDb}
                min={ADVANCED.limiter.min}
                max={ADVANCED.limiter.max}
                step={ADVANCED.limiter.step}
                format={(v) => dbfs(v, 1)}
                onChange={(v) => setLimiter({ thresholdDb: v })}
                editable
                unit="dBFS"
                disabled={!s.limiter.enabled}
              />
            </IonCardContent>
          </IonCard>

          <div className="adv-mute">
            <ToggleTile
              active={s.muted}
              onToggle={() => setMuted(!s.muted)}
              title="Ton aus"
              offText="Ton läuft"
              onText="Stumm"
              icon={volumeMuteOutline}
              activeIcon={volumeMute}
              color="danger"
            />
          </div>
        </section>

      </div>

      {/* System-Aktionen: schwebender Knopf unten rechts. Antippen dunkelt ab und zeigt die Aktionen mit Text darüber. */}
      {fabOpen && <div slot="fixed" className="fab-backdrop" onClick={() => setFabOpen(false)} />}
      <IonFab slot="fixed" vertical="bottom" horizontal="end" className="adv-fab">
        {fabOpen && (
          <div className="fab-actions">
            {/* Schalter: Menü bleibt offen, damit man den neuen Zustand sieht */}
            <button
              type="button"
              role="switch"
              aria-checked={s.muted}
              className={`fab-action fab-switch ${s.muted ? 'on danger' : ''}`}
              onClick={() => setMuted(!s.muted)}
            >
              <IonIcon icon={s.muted ? volumeMute : volumeMuteOutline} />
              <span>
                <strong>Ton aus</strong>
                <small>{s.muted ? 'Stumm' : 'Ton läuft'}</small>
              </span>
              <IonToggle checked={s.muted} color="danger" aria-hidden="true" tabIndex={-1} />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={bypass}
              className={`fab-action fab-switch ${bypass ? 'on warning' : ''}`}
              onClick={() => updateSimple({ bypass: !bypass })}
            >
              <IonIcon icon={earOutline} />
              <span>
                <strong>Original hören</strong>
                <small>{bypass ? 'Ohne Anpassung' : 'Angepasst'}</small>
              </span>
              <IonToggle checked={bypass} color="warning" aria-hidden="true" tabIndex={-1} />
            </button>
            <div className="fab-divider" />
            <button
              type="button"
              className="fab-action"
              onClick={() => {
                setFabOpen(false);
                if (!connected) {
                  void showToast({ message: 'Nicht verbunden – erst mit dem Lautsprecher verbinden.', duration: 2500, position: 'top' });
                  return;
                }
                applyAllToDsp()
                  .then(() => showToast({ message: 'Alle Einstellungen an den DSP übertragen.', duration: 2000, position: 'top', color: 'success' }))
                  .catch((e: Error) => showToast({ message: `Fehler: ${e.message}`, duration: 4000, position: 'top', color: 'danger' }));
              }}
            >
              <IonIcon icon={cloudUploadOutline} />
              <span>
                <strong>Alle an DSP senden</strong>
                <small>Alle Werte erneut schreiben, z. B. nach DSP-Neustart</small>
              </span>
            </button>
            <button
              type="button"
              className="fab-action danger"
              onClick={() => {
                setFabOpen(false);
                void showAlert({
                  header: 'Alles zurücksetzen?',
                  message: 'Gains 0 dB, Filter neutral, Kompressor und Expander aus, Limiter an bei −3 dBFS. Kalibrierung und Hörtest bleiben.',
                  buttons: [
                    { text: 'Abbrechen', role: 'cancel' },
                    {
                      text: 'Zurücksetzen',
                      role: 'destructive',
                      handler: () => {
                        // verbunden: auf dem ESP32 zurücksetzen und neu laden; sonst nur die Vorschau im Browser
                        if (!connected) return resetAll();
                        resetEverything().catch((e: Error) => showToast({ message: `Fehler: ${e.message}`, duration: 4000, position: 'top', color: 'danger' }));
                      },
                    },
                  ],
                });
              }}
            >
              <IonIcon icon={refreshOutline} />
              <span>
                <strong>Alles zurücksetzen</strong>
                <small>Kalibrierung und Hörtest bleiben</small>
              </span>
            </button>
          </div>
        )}
        <IonFabButton activated={fabOpen} onClick={() => setFabOpen(!fabOpen)} aria-label="System-Aktionen" aria-expanded={fabOpen}>
          <IonIcon icon={ellipsisVertical} />
        </IonFabButton>
        {/* Punkt am Knopf, solange Ton aus oder Original hören an ist (sonst leicht übersehen) */}
        {!fabOpen && (s.muted || bypass) && <span className={`fab-badge ${s.muted ? 'danger' : 'warning'}`} aria-hidden="true" />}
      </IonFab>
    </PageLayout>
  );
}
