# homebridge-gruenbeck-softliq

[![certified-by-homebridge](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/homebridge/plugins/latest/assets/badges/homebridge-gruenbeck-softliq.json&style=flat&logo=homebridge&logoColor=white&label=)](https://github.com/homebridge/homebridge/wiki/Certified-Plugins)

**English** | [Deutsch](README.de.md)

Unofficial Homebridge plugin for Grünbeck softliQ SD water softeners (developed for the SD21), using the myGrünbeck cloud.

## Requirements
- A softliQ SD softener that is online and registered in the myGrünbeck app
- Homebridge 1.8 or newer (including 2.x) and Node.js 22, 24 or 26

## Installation
In the Homebridge UI, open **Plugins**, search for `homebridge-gruenbeck-softliq` and click **Install**. Then enter your settings and restart Homebridge.

## Settings
The settings form is bilingual. Choose English or German for sensor names and logs.

| Field in the form | Key | Meaning |
|---|---|---|
| Language / Sprache | `language` | `en` (default) or `de`: sensor names and log messages |
| Name | `name` | Platform name (default: Grünbeck) |
| myGrünbeck email / E-Mail | `email` | E-mail of your myGrünbeck account |
| myGrünbeck password / Passwort | `password` | Password of your myGrünbeck account |
| Salt warning at (days) / Salzwarnung ab (Tagen) | `saltDays` | Salt warning when the remaining range is this many days or less (default: 14) |

Manual `config.json` entry:

```json
{ "platform": "GruenbeckSoftliq", "email": "you@example.com", "password": "secret", "saltDays": 14, "language": "en" }
```

## What you see in the Home app
Each softener in your account appears as its own accessory. You can rename services in the Home app. Changing the language later does not rename existing ones.

| Default name | Type | Meaning |
|---|---|---|
| Start regeneration | Switch | Starts a regeneration |
| Refill salt | Motion sensor | Refill salt |
| Fault | Motion sensor | The softener reports an open message or fault |
| Regenerating | Motion sensor | Regeneration is running |
| Salt range in days | Light sensor | Remaining salt range: 1 lux = 1 day |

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
