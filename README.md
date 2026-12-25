# homebridge-gruenbeck-sd21

Inoffizielles Homebridge-Plugin für die Grünbeck softliQ:SD21. Es nutzt die myGrünbeck-Cloud; die Anlage muss dort registriert sein.

## Installation
Auf dem Homebridge-Rechner (bei der offiziellen Installation im Terminal der Homebridge-Oberfläche):

    npm install -g /pfad/zu/homebridge-gruenbeck-sd21-0.1.0.tgz

Danach in der Oberfläche die Plugin-Einstellungen ausfüllen (E-Mail, Passwort) und Homebridge neu starten.

config.json alternativ:

    { "platform": "GruenbeckSoftliq", "name": "Enthärtungsanlage",
      "username": "du@example.com", "password": "..." }

## In HomeKit
- Salzvorrat (Filterwartung): Warnung ab der eingestellten Reichweite, 100 % = 90 Tage oder mehr
- Restkapazität: wird als Luftfeuchtigkeit in % angezeigt (HomeKit kennt keinen passenden Typ)
- Störung (Kontaktsensor): "offen" bei nicht erledigten Meldungen, auch Wartung
- Wasser läuft (Belegungssensor): Momentaufnahme, kurze Entnahmen können fehlen
- Regeneration (Schalter): Einschalten startet sofort eine Regeneration

Die Apple-Home-App zeigt Filterwartung teils nur in den Details an.

## Fehlersuche
Homebridge im Debug-Modus starten; dann werden die Echtzeitdaten protokolliert.
Grünbeck kann die API jederzeit ändern.

Protokoll nach https://github.com/p0l0/pygruenbeck_cloud (MIT).
