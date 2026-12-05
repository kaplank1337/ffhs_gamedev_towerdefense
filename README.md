# Tower Defense

Verteidige das Ziel am rechten Kartenrand über drei Wellen. Du baust Türme, bewegst dich aber auch selbst auf dem Spielfeld. Das ist besonders bei den blauen Schildwachen wichtig: Erst dein eigener Treffer macht sie für Türme angreifbar.

## Start und Steuerung

Öffne `index.html` in einem aktuellen Desktop-Browser. Das Spiel läuft lokal mit Vanilla JavaScript und Canvas, ohne Installation, Build oder Server. Die erste Karte hat den Seed `42`.

| Eingabe | Aktion |
|---|---|
| WASD oder Pfeiltasten | Bewegen und Blickrichtung ändern |
| Leertaste halten | In die letzte Blickrichtung schiessen |
| Freies Feld anklicken | Turm für 10 Gold bauen |
| Turm anklicken | Turm ohne Erstattung entfernen |
| Grünen Schalter `S` betreten | Tor öffnen und erste Welle auslösen |
| `R` oder **Neustart** | Runde auf derselben Karte zurücksetzen |
| Seed eingeben und **Karte erzeugen** | Neue Runde mit dem gewählten Kartenlayout starten |
| `G` | Debug-Anzeige für Framezeit, Interpolation und FPS umschalten |

## Eine Runde spielen

Du startest mit **5 Leben und 20 Gold**. Solange du den Schalter nicht betrittst, erscheinen keine Gegner. Nutze diese Zeit, um Kristalle zu sammeln (+5 Gold pro Kristall) und Türme in Pfadnähe zu bauen. Der Gegnerweg ist kein Bauplatz; vor dem Öffnen des Tors muss auch der Zugang zum Schalter frei bleiben.

Nach dem Öffnen des Tors bleiben drei Sekunden bis zum ersten Gegner. Türme greifen automatisch den nächsten ungeschützten Gegner im Umkreis von vier Kacheln an. Besiegte Gegner bringen Gold; passives Einkommen gibt es nicht.

| Gegner | Woran du sein Verhalten erkennst | Was du tun kannst |
|---|---|---|
| Grüner Plünderer | Hält in deiner Nähe bei freier Sicht an und schiesst. | Hinter eine Mauer gehen: Sie unterbricht seine Sicht und blockiert sein Geschoss. |
| Violetter Läufer | Weicht nach einem überlebten Spielertreffer kurz auf dem Pfad zurück; `↶` markiert den Rückzug. | Mit einem gezielten Schuss Zeit für die Türme gewinnen. |
| Blaue Schildwache | Solange der blaue Rahmen sichtbar ist, ignorieren Türme die Wache. | Selbst treffen: Der Rahmen verschwindet und Türme können übernehmen. |

Jeder Gegner am Ziel kostet ein Leben, ebenso ein gegnerischer Treffer ausserhalb der kurzen Schutzzeit. Ist die dritte Welle beendet und mindestens ein Leben übrig, gewinnst du. Bei null Leben endet die Runde sofort.

## Kurzdemo zum Nachspielen

1. **Karten vergleichen:** Erzeuge `42`, dann `43`, dann wieder `42`. Vergleiche Pfad, Mauern und Kristalle: Beim zweiten Aufruf von `42` liegen sie wieder an denselben Stellen.
2. **Bewegung prüfen:** Laufe schräg gegen eine Mauer. Die Figur gleitet an der freien Achse weiter, statt hängen zu bleiben. Mit `G` siehst du die Zeit zwischen Bildern; der Simulationsschritt bleibt bei 1/60 Sekunde.
3. **Zusammenspiel zeigen:** Baue einen Turm nahe am Pfad und öffne das Tor. Beobachte den Rückzug eines Läufers nach einem einzelnen eigenen Treffer. Ab Welle zwei kannst du an einer Schildwache zeigen, warum Türme und Spieler zusammenarbeiten müssen.
4. **Neustart prüfen:** Drücke `R`. Das Layout bleibt gleich, aber Tor, Kristalle, Türme, Gold und Leben sind wieder im Ausgangszustand.

## Technik und Nachweise

- [Architektur und Levelgenerierung](ARCHITEKTUR.md): Spielschleife, Komponenten, Kollision, Seed-Verfahren, Fairnessregeln und Lessons Learned.
- [Automatisierte Tests](tests/level.test.cjs): Im Projektordner mit `node --test tests/level.test.cjs` ausführen. Die Tests verwenden einen DOM- und Canvas-Ersatz; ein Browser ist dafür nicht nötig.
- [M4-Bericht](GameDev_Meilenstein_4_Bericht.docx): Ergänzender Bericht zu Spielregeln, NPC-Reaktionen, Seed-Prüfung und Kamera.
