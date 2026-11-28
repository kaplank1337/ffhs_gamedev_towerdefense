# Tower Defense

Öffne `index.html` in einem Desktop-Browser. Das Spiel läuft lokal mit Vanilla JavaScript und Canvas. Überstehe drei Wellen, bevor du alle fünf Leben verlierst.

| Eingabe | Aktion |
|---|---|
| WASD oder Pfeiltasten | Bewegen und ausrichten |
| Leertaste | In Blickrichtung schiessen |
| Klick auf ein freies Feld | Für 10 Gold einen Turm bauen |
| Klick auf einen Turm | Turm entfernen |
| Grünen Schalter betreten | Tor öffnen und die erste Welle starten |
| R / Neustart | Dieselbe Karte neu starten |
| G | Debug-Anzeige ein- oder ausblenden |

## Demo für Meilenstein 4

1. Erzeuge die Karte mit Seed `42`, danach `43` und wieder `42`. Vergleiche den Pfad, die Mauern und die Kristalle.
2. Baue Türme, sammle Kristalle und öffne das Tor. Nähere dich einem grünen Plünderer bei freier Sicht. Er hält an und schiesst. Mit Abstand geht er wieder auf den Pfad.
3. Triff einen violetten Läufer mit einem einzelnen Schuss. Wenn er den Treffer überlebt, läuft er kurz zurück. Der Pfeil über ihm zeigt den Rückzug. Bei einer blauen Schildwache bricht dein erster Treffer den Schild für Turmschüsse.
4. Zeige einen Durchbruch am Ziel oder das Ende der dritten Welle. Starte dieselbe Karte danach mit `R` neu.

## Umsetzung und Tests

- `game.js` enthält den festen Simulationsschritt, die Komponenten, Kollisions- und Spielregeln sowie die Canvas-Darstellung.
- `level.js` erzeugt die Karte deterministisch mit `mulberry32` und prüft Pfad, Erreichbarkeit und Bauplätze. Seed `8827` zeigt in den Tests, dass ein ungültiger Kandidat verworfen wird.
- `node --test tests/level.test.cjs` führt die automatisierten Tests mit einem DOM- und Canvas-Ersatz aus.
- Der [M4-Bericht](GameDev_Meilenstein_4_Bericht.docx) beschreibt die gewählten Regeln, die NPC-Reaktionen, die Seed-Prüfung und die Kamerafrage.
