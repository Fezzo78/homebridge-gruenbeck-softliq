'use strict';
const { Cloud } = require('./cloud');

const PLUGIN = 'homebridge-gruenbeck-softliq';
const PLATFORM = 'GruenbeckSoftliq';

const TEXT = {
  en: {
    missing: 'Email or password missing, plugin is inactive.', none: 'No softliQ softener found in this account',
    found: 'Found', fatal: 'No further login attempts. Correct your credentials and restart Homebridge.',
    retry: 'retrying in 5 minutes', live: 'Live connection', requested: 'Regeneration requested',
    range: (d) => `Salt range ${d} days`, fault: 'Fault', softener: 'Water softener',
    regen: 'Start regeneration', salt: 'Refill salt', faultName: 'Fault', running: 'Regenerating', rangeName: 'Salt range in days',
  },
  de: {
    missing: 'E-Mail oder Passwort fehlt, Plugin ist inaktiv.', none: 'Keine softliQ-Anlage im Konto gefunden',
    found: 'Gefunden', fatal: 'Keine weiteren Anmeldeversuche, bitte Zugangsdaten korrigieren und Homebridge neu starten.',
    retry: 'neuer Versuch in 5 Minuten', live: 'Live-Verbindung', requested: 'Regeneration angefordert',
    range: (d) => `Salzreichweite ${d} Tage`, fault: 'Störung', softener: 'Enthärtungsanlage',
    regen: 'Regeneration starten', salt: 'Salz nachfüllen', faultName: 'Störung', running: 'Regeneriert', rangeName: 'Salzreichweite in Tagen',
  },
};

class Platform {
  constructor(log, config, api) {
    this.log = log;
    this.config = config || {};
    this.api = api;
    this.cached = new Map();
    this.timers = new Map();
    this.stopping = false;
    const lang = TEXT[this.config.language] ? this.config.language : 'en';
    this.t = TEXT[lang];
    if (!this.config.email || !this.config.password) {
      log.warn(this.t.missing);
      return;
    }
    this.cloud = new Cloud(this.config.email, this.config.password, lang);
    api.on('didFinishLaunching', () => this.start());
    api.on('shutdown', () => {
      if (this.active) {
        void this.cloud.api(`${this.active.path}/realtime/leave`, 'POST').catch(() => {});
      }
      this.stopping = true;
      for (const [timer, resolve] of this.timers) {
        clearTimeout(timer);
        if (resolve) resolve();
      }
      this.timers.clear();
      this.ws?.close();
    });
  }

  schedule(fn, delay) {
    if (this.stopping) return null;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.stopping) void fn();
    }, delay);
    this.timers.set(timer, null);
    return timer;
  }

  wait(delay) {
    if (this.stopping) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        resolve();
      }, delay);
      this.timers.set(timer, resolve);
    });
  }

  configureAccessory(accessory) {
    this.cached.set(accessory.UUID, accessory);
  }

  async start() {
    if (this.stopping || this.starting) return;
    this.starting = true;
    try {
      const response = await this.cloud.api('devices');
      if (this.stopping) return;
      const devices = response.filter((d) => d.id.toLowerCase().includes('soft'));
      if (!devices.length) throw new Error(this.t.none);
      this.units = devices.map((device) => {
        this.log.info(`${this.t.found}: ${device.name} (${device.id})`);
        return this.setup(device);
      });
      this.units.forEach((unit) => this.poll(unit));
      void this.readLive();
    } catch (err) {
      if (err.fatal) {
        this.log.error(`${err.message}. ${this.t.fatal}`);
        return;
      }
      this.log.error(`${err.message} (${this.t.retry})`);
      this.schedule(() => this.start(), 300000);
    } finally {
      this.starting = false;
    }
  }

  // Live-Werte nur kurz abrufen und wieder abmelden, sonst leuchtet die Anlage dauerhaft.
  // Es geht immer nur eine Anlage gleichzeitig, deshalb nacheinander.
  async readLive() {
    if (this.stopping || this.liveRunning) return;
    this.liveRunning = true;
    for (const unit of this.units) {
      if (this.stopping) break;
      let ws;
      this.active = unit;
      try {
        ws = await this.cloud.stream((values) => this.update(values), () => {});
        this.ws = ws;
        if (this.stopping) break;
        await this.live('enter');
        await this.live('refresh');
        await this.wait(this.liveMs || 20000);
      } catch (err) {
        this.log.warn(`${this.t.live}: ${err.message}`);
      } finally {
        if (!this.stopping) await this.live('leave');
        ws?.close();
        if (this.ws === ws) this.ws = null;
        this.active = null;
      }
    }
    this.liveRunning = false;
    this.schedule(() => this.readLive(), 600000);
  }

  setup(device) {
    const { Service, Characteristic } = this.api.hap;
    const uuid = this.api.hap.uuid.generate(device.id);
    let acc = this.cached.get(uuid);
    if (!acc) {
      acc = new this.api.platformAccessory(device.name || this.t.softener, uuid);
      this.api.registerPlatformAccessories(PLUGIN, PLATFORM, [acc]);
    }
    acc.getService(Service.AccessoryInformation)
      .setCharacteristic(Characteristic.Manufacturer, 'Grünbeck')
      .setCharacteristic(Characteristic.Model, 'softliQ')
      .setCharacteristic(Characteristic.SerialNumber, device.id);

    const add = (type, key, name) => {
      const service = acc.getServiceById(type, key) || acc.addService(type, name, key);
      // Name nur beim ersten Anlegen setzen, sonst gehen Umbenennungen in der Home-App verloren
      if (!service.testCharacteristic(Characteristic.ConfiguredName)) {
        service.addOptionalCharacteristic(Characteristic.ConfiguredName);
        service.setCharacteristic(Characteristic.ConfiguredName, name);
      }
      return service;
    };
    const regen = add(Service.Switch, 'regen', this.t.regen).getCharacteristic(Characteristic.On);
    regen.updateValue(false);
    regen.onSet(async (on) => {
      if (!on) return;
      try {
        await this.cloud.api(`devices/${device.id}/regenerate`, 'POST');
        this.log.info(`${device.name}: ${this.t.requested}`);
      } catch (err) {
        this.log.error(err.message);
        throw new this.api.hap.HapStatusError(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
      } finally {
        this.schedule(() => regen.updateValue(false), 5000);
      }
    });
    const services = {
      salt: add(Service.MotionSensor, 'salt', this.t.salt),
      fault: add(Service.MotionSensor, 'fault', this.t.faultName),
      running: add(Service.MotionSensor, 'running', this.t.running),
      // HomeKit hat keinen Zahlensensor, deshalb Lux = Tage
      range: add(Service.LightSensor, 'range', this.t.rangeName),
    };
    return { id: device.id, name: device.name, path: `devices/${device.id}`, services, values: {} };
  }

  async live(action) {
    if (this.stopping || !this.active) return;
    try {
      await this.cloud.api(`${this.active.path}/realtime/${action}`, 'POST');
    } catch (err) {
      this.log.debug(err.message);
    }
  }

  update(values) {
    if (this.stopping) return;
    const { Characteristic } = this.api.hap;
    let unit = this.units.find((u) => u.id === values.id);
    if (!unit) unit = this.active;
    if (!unit) return;
    Object.assign(unit.values, values);
    this.log.debug(`${unit.name}: ${JSON.stringify(values)}`);
    const { msaltrange: days, mregstatus } = unit.values;
    if (days !== undefined) {
      if (days !== unit.days) this.log.info(`${unit.name}: ${this.t.range(days)}`);
      unit.days = days;
      unit.services.range.updateCharacteristic(Characteristic.CurrentAmbientLightLevel, Math.max(0.0001, Number(days)));
      unit.services.salt.updateCharacteristic(Characteristic.MotionDetected, Number(days) <= (this.config.saltDays || 14));
    }
    if (mregstatus !== undefined) unit.services.running.updateCharacteristic(Characteristic.MotionDetected, Number(mregstatus) > 0);
  }

  async poll(unit) {
    const { Characteristic } = this.api.hap;
    try {
      const info = await this.cloud.api(unit.path);
      if (this.stopping) return;
      const open = (info.errors || []).filter((e) => !e.isResolved);
      unit.services.fault.updateCharacteristic(Characteristic.MotionDetected, open.length > 0);
      const text = open.map((e) => e.message || e.type).join(', ');
      if (text && text !== unit.faults) this.log.warn(`${unit.name}: ${this.t.fault}: ${text}`);
      unit.faults = text;
    } catch (err) {
      this.log.warn(err.message);
    }
    this.schedule(() => this.poll(unit), 300000);
  }
}

module.exports = (api) => api.registerPlatform(PLATFORM, Platform);
module.exports.Platform = Platform;
