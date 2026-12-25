'use strict';
const { GruenbeckCloud } = require('./lib/cloud');

const PLUGIN = 'homebridge-gruenbeck-sd21';
const PLATFORM = 'GruenbeckSoftliq';

class GruenbeckPlatform {
  constructor(log, config, api) {
    Object.assign(this, { log, config: config || {}, api, cached: [], state: {} });
    if (!this.config.username || !this.config.password) {
      if (config) log.error('myGrünbeck E-Mail und Passwort fehlen in der Konfiguration.');
      return;
    }
    this.cloud = new GruenbeckCloud(this.config.username, this.config.password, log);
    this.interval = Math.max(Number(this.config.interval) || 360, 120) * 1000;
    this.warnDays = Number(this.config.saltWarnDays) || 14;
    api.on('didFinishLaunching', () => this.poll());
    api.on('shutdown', () => { this.stopped = true; clearTimeout(this.timer); this.cloud.close(); });
  }

  configureAccessory(accessory) { this.cached.push(accessory); }

  async poll() {
    try {
      if (!this.device) await this.discover();
      const info = await this.cloud.info(this.device.id);
      this.state.errors = (info.errors || []).filter((e) => !(e.isResolved ?? e.resolved));
      this.update();
      await this.cloud.realtime(this.device.id, (data) => {
        if (data.id && data.id !== this.device.serialNumber) return;
        Object.assign(this.state, data);
        this.log.debug(`Echtzeitdaten: ${JSON.stringify(data)}`);
        this.update();
      });
      this.failed = false;
    } catch (err) {
      this.log[this.failed ? 'debug' : 'warn'](`Abfrage fehlgeschlagen: ${err.message}`);
      this.failed = true;
      this.cloud.close();
    }
    if (!this.stopped) this.timer = setTimeout(() => this.poll(), this.interval);
  }

  async discover() {
    const devices = await this.cloud.devices();
    const wanted = this.config.serial?.trim();
    const device = devices.find((d) => (wanted ? d.serialNumber === wanted : /softliq/i.test(d.id)));
    if (!device) throw new Error('Keine passende softliQ im Konto gefunden');
    this.setup(device);
    this.device = device;
    this.log.info(`Gefunden: ${device.name}`);
  }

  setup(device) {
    const { Service, Characteristic: C } = this.api.hap;
    const uuid = this.api.hap.uuid.generate(device.id);
    let acc = this.cached.find((a) => a.UUID === uuid);
    if (!acc) {
      acc = new this.api.platformAccessory(this.config.name || 'Enthärtungsanlage', uuid);
      this.api.registerPlatformAccessories(PLUGIN, PLATFORM, [acc]);
    }
    acc.getService(Service.AccessoryInformation)
      .setCharacteristic(C.Manufacturer, 'Grünbeck')
      .setCharacteristic(C.Model, `softliQ ${device.name}`)
      .setCharacteristic(C.SerialNumber, device.serialNumber);

    const service = (type, name, subtype) => {
      const s = acc.getServiceById(type, subtype) || acc.addService(type, name, subtype);
      s.addOptionalCharacteristic(C.ConfiguredName);
      if (!s.testCharacteristic(C.ConfiguredName)) s.setCharacteristic(C.ConfiguredName, name);
      return s;
    };
    this.salt = service(Service.FilterMaintenance, 'Salzvorrat', 'salt');
    this.capacity = service(Service.HumiditySensor, 'Restkapazität', 'capacity');
    this.fault = service(Service.ContactSensor, 'Störung', 'fault');
    this.flow = service(Service.OccupancySensor, 'Wasser läuft', 'flow');
    this.regen = service(Service.Switch, 'Regeneration', 'regen');

    this.regen.getCharacteristic(C.On)
      .onGet(() => Number(this.state.mregstatus) > 0)
      .onSet(async (on) => {
        if (!on) {
          // Laufende Regeneration lässt sich nicht abbrechen
          setTimeout(() => this.update(), 500);
          return;
        }
        try {
          await this.cloud.action(this.device.id, 'regenerate');
          this.log.info('Regeneration gestartet');
        } catch (err) {
          this.log.error(`Regeneration fehlgeschlagen: ${err.message}`);
          throw new this.api.hap.HapStatusError(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
        }
      });
  }

  update() {
    const { Characteristic: C } = this.api.hap;
    const s = this.state;
    const num = (v) => (v === undefined || v === null || Number.isNaN(Number(v)) ? null : Number(v));
    const percent = (v) => Math.min(100, Math.max(0, v));

    const days = num(s.msaltrange);
    if (days !== null) {
      this.salt.updateCharacteristic(C.FilterChangeIndication, days <= this.warnDays ? 1 : 0);
      // 100 % entspricht 90 Tagen Reichweite oder mehr
      this.salt.updateCharacteristic(C.FilterLifeLevel, percent((days / 90) * 100));
    }
    const rest = num(s.mresidcap1);
    if (rest !== null) this.capacity.updateCharacteristic(C.CurrentRelativeHumidity, percent(rest));
    const flow = num(s.mflow1);
    if (flow !== null) this.flow.updateCharacteristic(C.OccupancyDetected, flow > 0 ? 1 : 0);
    const status = num(s.mregstatus);
    if (status !== null) this.regen.updateCharacteristic(C.On, status > 0);
    // Kontakt "offen" = Störung oder Wartung gemeldet
    if (s.errors) this.fault.updateCharacteristic(C.ContactSensorState, s.errors.length ? 1 : 0);
  }
}

module.exports = (api) => api.registerPlatform(PLUGIN, PLATFORM, GruenbeckPlatform);
