# homebridge-gruenbeck-softliq
[![verified-by-homebridge](https://img.shields.io/badge/homebridge-verified-blueviolet?color=%23491F59&style=flat)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)
Inoffizielles Homebridge-Plugin für Grünbeck softliQ SD (entwickelt für SD21) über die myGrünbeck-Cloud.

## Funktionen
- Regeneration starten
- Bewegungssensoren: Salz nachfüllen, Störung, Regeneriert
- Salzreichweite in Tagen (als Lichtsensor, 1 Lux = 1 Tag)

Mehrere Anlagen im selben Konto erscheinen als eigene Geräte. Die Live-Werte werden alle 10 Minuten nacheinander kurz abgefragt.

## Einrichtung
In der Plugin-Konfiguration E-Mail und Passwort der myGrünbeck-App eintragen, optional die Tage für die Salzwarnung (Standard 14). Voraussetzungen: Node.js 22, 24 oder 26.

## Hinweise
Frühe Version. Die myGrünbeck-App kann die Live-Werte stören. Das Passwort steht in der config.json im Klartext.

## Unterstützen
Freiwillig: [PayPal](https://paypal.me/FrancescoFerme)

## Herkunft und Haftung
Protokoll nach ioBroker.gruenbeck (MIT, tombox). Keine Verbindung zu Grünbeck. Nutzung auf eigene Gefahr.
