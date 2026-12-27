# homebridge-gruenbeck-softliq

[![verified-by-homebridge](https://img.shields.io/badge/homebridge-verified-blueviolet?color=%23491F59&style=flat)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)

**English** | [Deutsch](README.de.md)

Unofficial Homebridge plugin for Grünbeck softliQ SD water softeners (developed for the SD21), using the myGrünbeck cloud.

## Requirements
- A softliQ SD softener that is online and registered in the myGrünbeck app
- Homebridge 1.8 or newer (including 2.x) and Node.js 22, 24 or 26

## Installation
In the Homebridge UI, open **Plugins**, search for `homebridge-gruenbeck-softliq` and click **Install**. Then enter your settings and restart Homebridge.

## Settings
The settings form and log messages are in German.

| Field in the form | Key | Meaning |
|---|---|---|
| Name | `name` | Platform name (default: Grünbeck) |
| myGrünbeck E-Mail | `email` | E-mail of your myGrünbeck account |
| myGrünbeck Passwort | `password` | Password of your myGrünbeck account |
| Salzwarnung ab (Tagen) | `saltDays` | Salt warning when the remaining range is this many days or less (default: 14) |

Manual `config.json` entry:

```json
{ "platform": "GruenbeckSoftliq", "email": "you@example.com", "password": "secret", "saltDays": 14 }
```

## What you see in the Home app
Each softener in your account appears as its own accessory. Services have German default names; you can rename them in the Home app.

| Default name | Type | Meaning |
|---|---|---|
| Regeneration starten | Switch | Starts a regeneration |
| Salz nachfüllen | Motion sensor | Refill salt |
| Störung | Motion sensor | The softener reports an open message or fault |
| Regeneriert | Motion sensor | Regeneration is running |
| Salzreichweite in Tagen | Light sensor | Remaining salt range: 1 lux = 1 day |

## Good to know
- Live values are read briefly every 10 minutes, one softener after the other, and faults every 5 minutes. A short regeneration can therefore be shown late or missed.
- The softener lights up while it is being accessed.
- Using the myGrünbeck app at the same time can interfere with live values.
- After a rejected login the plugin stops trying, to protect your account. Correct the password and restart Homebridge.
- Your password is stored in plain text in `config.json`.

## Support
Voluntary: [PayPal](https://paypal.me/FrancescoFerme). Problems: [GitHub issues](https://github.com/Fezzo78/homebridge-gruenbeck-softliq/issues)

## Credits and disclaimer
Protocol based on ioBroker.gruenbeck (MIT, tombox). Not affiliated with Grünbeck. Use at your own risk.
