# Terp Reactor – Defense Protocol

**Version 3.3.7** · [Im Browser spielen](https://threadcore.de/arcade/trdp/)

Verteidige den Reaktor gegen Insektenwellen. Platziere Türme entlang der
Laufwege, verbessere sie und setze Nova oder Frost ein, wenn die Gegner
durchbrechen. Das Spiel rendert die Karte in WebGL 2 und erzeugt den Ton
im Browser.

## Spieldaten entpacken

Die Grafikdateien liegen ausschließlich in [assets/sprites.uds7](assets/sprites.uds7).
Lade das [UDiSCo-Werkzeug für Windows oder Linux](https://threadcore.de/udisco/#download)
herunter. Entpacke das Archiv im Projektordner mit dem Werkzeug in den
Unterordner `assets/sprites/`. Alternativ kannst du die Befehlszeile verwenden.

```sh
udisco-uds7 verify assets/sprites.uds7
udisco-uds7 extract assets/sprites.uds7 assets/sprites
```

Danach liegen `liste.json`, `owner.json`, `boden.json`, `gegner2.json`,
`bosse.json` und 188 PNG-Dateien direkt in `assets/sprites/`.
Das Entpacken ändert die [Nutzungsbedingungen für die Assets](assets/LICENSE.txt) nicht.

## Lokal spielen

Starte im Projektordner einen lokalen Webserver mit Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Öffne [localhost:8000](http://127.0.0.1:8000/) in einem Browser mit WebGL 2.
Der Server liefert die JavaScript-Module und die Sprite-Listen aus.
Es ist kein Build erforderlich.

## Steuerung

| Taste | Aktion |
| --- | --- |
| Leertaste | Nächste Welle starten |
| Q / W | Nova / Frost einsetzen |
| U / R | Ausgewählten Turm verbessern / reparieren |
| T | Zielpriorität wechseln |
| G | Spielgeschwindigkeit wechseln |
| P | Spiel pausieren oder fortsetzen |

## Projektstruktur

- `index.html` und `js/game.js` starten das Spiel und verarbeiten Eingaben.
- `js/config.js` enthält die Version und die Spielwerte.
- `js/engine/` rendert die 3D-Szene. `js/audio/` berechnet Musik und Effekte.
- `assets/sprites.uds7` enthält die Bilder und die fünf Listen zum Laden der Sprites.

## Lizenzen

Für alle Dateien außerhalb von `assets/` gilt die [Apache License 2.0](LICENSE).

Für [assets/](assets/LICENSE.txt) gilt © ThreadCore. Alle Rechte vorbehalten.
Für eine Nutzung außerhalb des Spiels ist eine gesonderte Erlaubnis nötig.
