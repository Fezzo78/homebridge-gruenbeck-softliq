'use strict';
const { Cloud } = require('./cloud');

const PLUGIN = 'homebridge-gruenbeck-softliq';
const PLATFORM = 'GruenbeckSoftliq';

class Platform {
  constructor(log, config, api) {
    this.log = log;
    this.config = config || {};
    this.api = api;
    this.cached = new Map();
    this.values = {};
    if (!this.config.email || !this.config.password) {
      log.warn('E-Mail und Passwort fehlen, Plugin ist inaktiv.');
      return;
    }
    this.cloud = new Cloud(this.config.email, this.config.password);
    api.on('didFinishLaunching', () => this.start());
  }

  configureAccessory(accessory) {
    this.cached.set(accessory.UUID, accessory);
  }

  async start() {
    try {
      const devices = await this.cloud.api('devices');
      const device = devices.find((d) => d.id.toLowerCase().includes('soft'));
      if (!device) throw new Error('Keine softliQ-Anlage im Konto gefunden');
      this.log.info(`Gefunden: ${device.name} (${device.id})`);
      this.setup(device);
      this.connect();
      this.poll();
      setInterval(() => this.live('refresh'), 60000);
      setInterval(() => this.live('enter'), 300000);
    } catch (err) {
      this.log.error(`${err.message} (neuer Versuch in 5 Minuten)`);
      setTimeout(() => this.start(), 300000);
    }
  }

  setup(device) {
    const { Service, Characteristic } = this.api.hap;
    this.path = `devices/${device.id}`;
    const uuid = this.api.hap.uuid.generate(device.id);
    let acc = this.cached.get(uuid);
    if (!acc) {
      acc = new this.api.platformAccessory(device.name || 'Enthärtungsanlage', uuid);
      this.api.registerPlatformAccessories(PLUGIN, PLATFORM, [acc]);
    }
    acc.getService(Service.AccessoryInformation)
      .setCharacteristic(Characteristic.Manufacturer, 'Grünbeck')
      .setCharacteristic(Characteristic.Model, 'softliQ')
      .setCharacteristic(Characteristic.SerialNumber, device.id);

    const add = (type, key, name) => {
      const service = acc.getServiceById(type, key) || acc.addService(type, name, key);
      service.addOptionalCharacteristic(Characteristic.ConfiguredName);
      service.setCharacteristic(Characteristic.ConfiguredName, name);
      return service;
    };
    const regen = add(Service.Switch, 'regen', 'Regeneration starten').getCharacteristic(Characteristic.On);
    regen.updateValue(false);
    regen.onSet(async (on) => {
      if (!on) return;
      try {
        await this.cloud.api(`${this.path}/regenerate`, 'POST');
        this.log.info('Regeneration angefordert');
      } catch (err) {
        this.log.error(err.message);
        throw new this.api.hap.HapStatusError(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
      } finally {
        setTimeout(() => regen.updateValue(false), 5000);
      }
    });
    this.services = {
      salt: add(Service.MotionSensor, 'salt', 'Salz nachfüllen'),
      fault: add(Service.MotionSensor, 'fault', 'Störung'),
      running: add(Service.MotionSensor, 'running', 'Regeneriert'),
      // HomeKit hat keinen Zahlensensor, deshalb Lux = Tage
      range: add(Service.LightSensor, 'range', 'Salzreichweite in Tagen'),
    };
  }

  async connect() {
    const retry = () => setTimeout(() => this.connect(), 30000);
    try {
      await this.cloud.stream((values) => this.update(values), retry);
      await this.live('enter');
    } catch (err) {
      this.log.warn(`Live-Verbindung: ${err.message}`);
      retry();
    }
  }

  async live(action) {
    try {
      await this.cloud.api(`${this.path}/realtime/${action}`, 'POST');
    } catch (err) {
      this.log.debug(err.message);
    }
  }

  update(values) {
    const { Characteristic } = this.api.hap;
    Object.assign(this.values, values);
    this.log.debug(JSON.stringify(values));
    const { msaltrange: days, mregstatus } = this.values;
    if (days !== undefined) {
      if (days !== this.days) this.log.info(`Salzreichweite: ${days} Tage`);
      this.days = days;
      this.services.range.updateCharacteristic(Characteristic.CurrentAmbientLightLevel, Math.max(0.0001, Number(days)));
      this.services.salt.updateCharacteristic(Characteristic.MotionDetected, Number(days) <= (this.config.saltDays || 14));
    }
    if (mregstatus !== undefined) this.services.running.updateCharacteristic(Characteristic.MotionDetected, Number(mregstatus) > 0);
  }

  async poll() {
    const { Characteristic } = this.api.hap;
    try {
      const info = await this.cloud.api(this.path);
      const open = (info.errors || []).filter((e) => !e.isResolved);
      this.services.fault.updateCharacteristic(Characteristic.MotionDetected, open.length > 0);
      const text = open.map((e) => e.message || e.type).join(', ');
      if (text && text !== this.faults) this.log.warn(`Störung: ${text}`);
      this.faults = text;
    } catch (err) {
      this.log.warn(err.message);
    }
    setTimeout(() => this.poll(), 300000);
  }
}

module.exports = (api) => api.registerPlatform(PLATFORM, Platform);
