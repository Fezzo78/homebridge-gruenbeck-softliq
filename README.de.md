# homebridge-gruenbeck-softliq

[![verified-by-homebridge](https://img.shields.io/badge/homebridge-verified-blueviolet?color=%23491F59&style=flat)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)

[English](README.md) | **Deutsch**

Inoffizielles Homebridge-Plugin für Grünbeck softliQ SD Enthärtungsanlagen (entwickelt für die SD21) über die myGrünbeck-Cloud.

## Voraussetzungen
- Eine softliQ SD, die online und in der myGrünbeck-App registriert ist
- Homebridge ab 1.8 (auch 2.x) und Node.js 22, 24 oder 26

## Installation
In der Homebridge-Oberfläche unter **Plugins** nach `homebridge-gruenbeck-softliq` suchen und auf **Installieren** klicken. Danach die Einstellungen ausfüllen und Homebridge neu starten.

## Einstellungen

| Feld | Schlüssel | Bedeutung |
|---|---|---|
| Language / Sprache | `language` | `en` (Standard) oder `de`: Sensornamen und Logmeldungen |
| Name | `name` | Name der Plattform (Standard: Grünbeck) |
| myGrünbeck email / E-Mail | `email` | E-Mail deines myGrünbeck-Kontos |
| myGrünbeck password / Passwort | `password` | Passwort deines myGrünbeck-Kontos |
| Salt warning at (days) / Salzwarnung ab (Tagen) | `saltDays` | Warnung, wenn die Reichweite höchstens so viele Tage beträgt (Standard: 14) |

Manueller Eintrag in der `config.json`:

```json
{ "platform": "GruenbeckSoftliq", "email": "du@example.com", "password": "geheim", "saltDays": 14, "language": "de" }
```

## Anzeige in der Home-App
Jede Anlage im Konto erscheint als eigenes Gerät. Die Namen kannst du in der Home-App ändern. Ein späterer Sprachwechsel benennt vorhandene Sensoren nicht um. Die Tabelle gilt für `"language": "de"`.

| Name | Typ | Bedeutung |
|---|---|---|
| Regeneration starten | Schalter | Startet eine Regeneration |
| Salz nachfüllen | Bewegungssensor | Salz nachfüllen |
| Störung | Bewegungssensor | Die Anlage meldet eine offene Meldung oder Störung |
| Regeneriert | Bewegungssensor | Regeneration läuft |
| Salzreichweite in Tagen | Lichtsensor | Restliche Reichweite: 1 Lux = 1 Tag |

## Gut zu wissen
- Live-Werte werden alle 10 Minuten kurz abgefragt (Anlagen nacheinander), Störungen alle 5 Minuten. Eine kurze Regeneration kann daher verspätet oder gar nicht angezeigt werden.
- Die Anlage leuchtet, während auf sie zugegriffen wird.
- Die gleichzeitige Nutzung der myGrünbeck-App kann die Live-Werte stören.
- Nach einer abgelehnten Anmeldung versucht das Plugin es nicht erneut, um dein Konto zu schützen. Passwort korrigieren und Homebridge neu starten.
- Das Passwort steht in der `config.json` im Klartext.

## Unterstützen
Freiwillig: [PayPal](https://paypal.me/FrancescoFerme). Probleme: [GitHub Issues](https://github.com/Fezzo78/homebridge-gruenbeck-softliq/issues)

## Herkunft und Haftung
Protokoll nach ioBroker.gruenbeck (MIT, tombox). Keine Verbindung zu Grünbeck. Nutzung auf eigene Gefahr.
