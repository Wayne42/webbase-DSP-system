// Schritt 1a: Worum geht es? Überblick über den Ablauf.
import { IonIcon } from '@ionic/react';
import {
  checkmarkDoneOutline,
  earOutline,
  micOutline,
  pulseOutline,
  timeOutline,
  volumeMediumOutline,
  volumeMuteOutline,
} from 'ionicons/icons';

const PHASES = [
  { icon: volumeMuteOutline, title: 'Stille', text: 'Zuerst blenden Sie das leise Grundrauschen des Lautsprechers aus. Alles Weitere baut darauf auf.' },
  { icon: volumeMediumOutline, title: 'Rauschen', text: 'Sie stellen ein, ab wann Rauschen angenehm hörbar ist und ab wann es zu laut wird.' },
  { icon: pulseOutline, title: 'Einzelne Töne', text: 'Dasselbe für hohe, mittlere und tiefe Töne – so erkennt die App, wo Sie schlechter hören.' },
  { icon: micOutline, title: 'Mikrofon', text: 'Das Handy misst automatisch, wie laut die Töne an Ihrem Platz ankommen.' },
  { icon: checkmarkDoneOutline, title: 'Ergebnis', text: 'Daraus entsteht Ihre persönliche Klangkurve (EQ).' },
];

export default function IntroStep() {
  return (
    <div className="step">
      <div className="step-hero">
        <div className="step-hero-icon">
          <IonIcon icon={earOutline} />
        </div>
        <h1>Kalibrierung &amp; Hörtest</h1>
        <p className="step-lead">
          Wir passen den Klang Ihrer Lautsprecher an Ihr Gehör an. Sie werden Schritt für Schritt geführt und können
          jederzeit zurückgehen oder einen Schritt wiederholen.
        </p>
        <p className="step-lead">
          Oft werden Sie nach einer <strong>angenehmen</strong> Lautstärke gefragt. Angenehm heißt: Sie nehmen das
          Geräusch wahr, ohne sich stark darauf konzentrieren zu müssen.
        </p>
        <p className="step-meta">
          <IonIcon icon={timeOutline} /> ca. 10 Minuten · ruhiger Raum
        </p>
      </div>

      <ol className="phase-list">
        {PHASES.map((p, i) => (
          <li key={p.title} className="phase">
            <span className="phase-number">{i + 1}</span>
            <IonIcon icon={p.icon} className="phase-icon" />
            <div>
              <strong>{p.title}</strong>
              <p>{p.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
