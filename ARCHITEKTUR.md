# Architektur und Levelgenerierung

## 1. Vom Seed zum Bild

[Levelgenerator](level.js) → geprüfte Karte in Rasterkoordinaten → `Game._createScene()` → Simulation → Canvas und Statusanzeige.

`level.js` kennt weder Canvas noch Tastatur. Es liefert Pfad, Spielerstart, Tor, Schalter, Mauern und Kristalle als Daten. Erst die [Spielimplementierung](game.js) erzeugt daraus Figuren und Hindernisse. Darstellung und Gegnerbewegung verwenden dieselbe Pfadliste: Der sichtbare Weg ist auch der Weg, dem die Gegner folgen.

| Baustein | Verantwortung |
|---|---|
| `Game` | Hält den Rundenzustand und koordiniert Eingabe, Wellen, Türme, Projektile und Ausgabe. |
| `Entity` | Speichert aktuelle und vorherige Position. Delegiert Verhalten und Darstellung an angehängte Komponenten. |
| `PlayerControl` | Übersetzt gedrückte Tasten in Bewegung, Blickrichtung und Schüsse. |
| `EnemyBrain` und `PathFollow` | Trennen Entscheidung und Bewegung: Das Gehirn wählt Marsch, Angriff oder Rückzug; die Wegkomponente bewegt die Figur zum passenden Wegpunkt. |
| `SpriteAnimation` und `TowerSprite` | Zeichnen Figuren bzw. Türme. Die Laufanimation richtet sich nach der tatsächlich zurückgelegten Strecke, nicht bloss nach einer gedrückten Taste. |
| `Grid` | Übersetzt zwischen Rasterfeldern und Weltkoordinaten. Das gesamte Feld umfasst 16 × 10 Kacheln zu je 40 Pixeln und bleibt ohne Kamerafahrt sichtbar. |

Die Trennung in `game.js` ist **funktional, nicht vollständig auf Dateien verteilt**: `Game.update()` und `Game.render()` haben verschiedene Aufgaben, gehören aber derselben Klasse an. Auch der Turmbau wird direkt im Klickhandler verarbeitet. Bei einer Erweiterung wäre das Auslagern der Canvas-Ausgabe aus `Game` der nächste sinnvolle Schnitt.

## 2. Warum Simulation und Rendering verschiedene Takte haben

`requestAnimationFrame` gibt vor, wann der Browser ein Bild zeichnen kann, nicht wie weit ein Gegner läuft. `Game._loop()` sammelt die vergangene Zeit in einem Akkumulator. Für jeden vollständigen Schritt ruft die Schleife `update(1 / 60)` auf. Pro Bild können also null, ein oder mehrere Simulationsschritte stattfinden. Nach einer langen Unterbrechung werden höchstens 0,25 Sekunden nachgeholt.

Im Update werden Positionen, Treffer, Leben und Wellen fortgeschrieben. Erst danach zeichnet `render(alpha)` das Bild. Für Figuren liegt die Zeichenposition zwischen vorheriger und aktueller Simulationsposition; `alpha = Restzeit / Schrittweite` bestimmt den Anteil. Kollisionen verwenden dagegen die Simulationsposition, nie die interpolierte Zeichenposition. Das `dt` im Debug-Fenster ist die begrenzte **Framezeit**, nicht der feste Simulationsschritt.

## 3. Bewegung, Kollision und sichtbare Rückmeldung

Die Spielerbewegung normalisiert den Richtungsvektor: Diagonal ist die Figur nicht schneller als geradeaus (150 Pixel/s). `moveWithCollisions()` zerlegt Bewegungen in höchstens vier Pixel lange Teilschritte und löst Rechtecküberschneidungen getrennt auf der X- und Y-Achse. Dadurch stoppt eine Wand die Bewegung in die Wand hinein, nicht die Bewegung an ihr entlang. `PathFollow` begrenzt jeden Schritt zusätzlich auf die verbleibende Distanz zum Wegpunkt, damit Gegner an Kurven nicht übers Ziel laufen.

Mauern, Türme und das geschlossene Tor blockieren Figuren sowie Spieler- und Gegnergeschosse. **Turmschüsse sind die bewusste Ausnahme:** Sie verfolgen ihr Ziel und ignorieren Mauern. Für Plünderer zählt dagegen die Sichtlinie. Sie wechseln bei freier Sicht unter 150 Pixeln in den Angriff und verlassen ihn bei Sichtverlust oder über 210 Pixeln Abstand. Die unterschiedlichen Schwellen verhindern ständiges Umschalten an einer einzigen Distanzgrenze.

## 4. Prozedurale Erzeugung: variieren, dann prüfen

Für Tower Defense reicht es nicht, dass Start und Ziel verbunden sind: Der Pfad muss lang genug sein, der Schalter erreichbar bleiben und Türme müssen früh sinnvoll platziert werden können. Deshalb variiert `createLevelCandidate()` die Eckpunkte eines gewundenen Pfads, statt alle Felder unabhängig zu würfeln. `mulberry32(seed)` liefert dafür eine eigene, reproduzierbare Zufallsfolge. Der Seed bestimmt das **Layout**, nicht die exakte Optik zufälliger Trefferpartikel.

`isPlayableLevel()` akzeptiert einen Kandidaten nur unter folgenden Bedingungen:

| Prüfung | Bedeutung für das Spiel |
|---|---|
| Mindestens 30 Pfadfelder, vom linken zum rechten Rand; jeder Schritt führt auf ein direktes Nachbarfeld, kein Feld kommt doppelt vor. | Gegner erhalten einen durchgehenden Weg ohne Sprünge oder Schleifen. Das Tor liegt auf dem Pfad, aber nicht an einem Ende. |
| Spielerstart mindestens vier Felder vom Gegnereintritt entfernt; reservierte Objekte überlappen nicht. | Die Runde beginnt mit Abstand zum Eintritt und ohne widersprüchliche Feldbelegung. |
| Flutsuche (`floodFill`) vom Spielerstart: bei geschlossenem Tor zum Schalter, bei offenem Tor zu allen drei Kristallen. | Geprüft wird ein tatsächlich begehbarer Weg über Nachbarfelder, nicht nur die Luftlinie. |
| Mindestens zwei freie, vor Toröffnung erreichbare Bauplätze in Turmreichweite des Pfads vor dem Tor. | Für beide mit Startgold finanzierbaren Türme gibt es eine frühe Einsatzmöglichkeit. |

Ein ungültiger Kandidat wird verworfen. Der Generator verwendet die nächste Folge **desselben** Zufallsgenerators, sodass auch Wiederholungsversuche reproduzierbar sind. Nach 20 Fehlversuchen prüft und lädt er die feste Ersatzkarte. Diese Regeln sichern strukturelle Spielbarkeit, nicht einen garantierten Sieg auf jedem Seed.

## 5. Lessons Learned mit nachvollziehbaren Beispielen

- **Ein reproduzierbarer Fehler ist wertvoller als viele zufällige Probeläufe.** Bei Seed `8827` scheitert der erste Kandidat, der zweite besteht. Der [Regressionstest](tests/level.test.cjs) hält genau diesen Fall fest. Ein separater Test erzwingt 20 Ablehnungen und prüft die Ersatzkarte.
- **Erreichbarkeit hängt vom Spielzustand ab.** Eine Prüfung nur mit offenem Tor würde einen unerreichbaren Startschalter übersehen. Deshalb unterscheiden sich die Prüfungen für Schalter und Kristalle. Vor der Toröffnung prüft auch der Bauhandler den Zugang erneut: Ein gültiges Startlayout allein reicht nicht, wenn ein Turm später den Weg versperrt.
- **Eine Spielregel lässt sich durch einen kontrollierten Vergleich belegen.** Zwei Rundentests verwenden auf Seed `42` dieselben Turmpositionen und dieselbe Spielerposition. Ohne eigene Schüsse endet diese Verteidigung in Welle drei mit einer Niederlage; mit eigenen Schüssen gewinnt sie. Der Unterschied macht die Rolle des Schildbruchs sichtbar, ohne gleichzeitig die Karte oder die Verteidigung zu ändern.
