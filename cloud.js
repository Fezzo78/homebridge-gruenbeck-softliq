'use strict';
// Protokoll nach ioBroker.gruenbeck (MIT, tombox)
const crypto = require('crypto');

const B2C = 'https://gruenbeckb2c.b2clogin.com';
const TENANT = '/a50d35c1-202f-4da7-aa87-76e51a3098c6/b2c_1a_signinup';
const CLIENT = '5a83cc16-ffb1-42e9-9859-9fbf07f36df8';
const SCOPE = 'https://gruenbeckb2c.onmicrosoft.com/iot/user_impersonation openid profile offline_access';
const REDIRECT = `msal${CLIENT}://auth`;
const API = 'https://prod-eu-gruenbeck-api.azurewebsites.net/api';
const HUB = 'prod-eu-gruenbeck-signalr.service.signalr.net/client';
const VERSION = 'api-version=2024-05-02';

class Cloud {
  constructor(user, password, lang = 'en') {
    this.tr = (en, de) => (lang === 'de' ? de : en);
    this.user = user;
    this.password = password;
    this.expires = 0;
    this.cookies = {};
  }

  async http(url, options = {}) {
    const headers = { 'User-Agent': 'Gruenbeck/354 CFNetwork/1209 Darwin/20.2.0', ...options.headers };
    if (url.startsWith(B2C)) headers.Cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(url, { ...options, headers, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      this.cookies[pair.slice(0, i)] = pair.slice(i + 1);
    }
    if (res.status >= 400) {
      throw Object.assign(new Error(`HTTP ${res.status} ${this.tr('at', 'bei')} ${new URL(url).pathname}`), { status: res.status });
    }
    return res;
  }

  async token(params) {
    const res = await this.http(`${B2C}${TENANT}/oauth2/v2.0/token`, {
      method: 'POST', body: new URLSearchParams({ client_id: CLIENT, scope: SCOPE, client_info: '1', ...params }) });
    const data = await res.json();
    this.access = data.access_token;
    this.refresh = data.refresh_token;
    this.expires = Date.now() + 50 * 60 * 1000;
  }

  async login() {
    this.cookies = {};
    const verifier = crypto.randomBytes(32).toString('base64url');
    const query = new URLSearchParams({ client_id: CLIENT, redirect_uri: REDIRECT, response_type: 'code', scope: SCOPE,
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
    const page = await (await this.http(`${B2C}${TENANT}/oauth2/v2.0/authorize?${query}`)).text();
    const csrf = (page.match(/"csrf":"([^"]+)"/) || [])[1];
    const tx = (page.match(/"transId":"([^"]+)"/) || [])[1];
    if (!csrf || !tx) throw new Error(this.tr('Login page not recognised', 'Anmeldeseite nicht erkannt'));
    const flow = `tx=${tx}&p=B2C_1A_SignInUp`;
    const answer = await (await this.http(`${B2C}${TENANT}/SelfAsserted?${flow}`, {
      method: 'POST',
      headers: { 'X-CSRF-TOKEN': csrf, 'X-Requested-With': 'XMLHttpRequest' },
      body: new URLSearchParams({ request_type: 'RESPONSE', signInName: this.user, password: this.password }) })).text();
    if (!/"status":\s*"200"/.test(answer)) {
      // Nicht erneut versuchen, damit das Konto nicht gesperrt wird
      this.rejected = Object.assign(new Error(this.tr('Login failed, check email and password', 'Login fehlgeschlagen, E-Mail oder Passwort prüfen')), { fatal: true });
      throw this.rejected;
    }
    const done = await this.http(`${B2C}${TENANT}/api/CombinedSigninAndSignup/confirmed?csrf_token=${csrf}&${flow}`);
    const location = done.headers.get('location') || '';
    const code = (location.match(/[?&]code=([^&]+)/) || [])[1];
    if (!code) throw new Error(this.tr('Login failed (no code)', 'Login fehlgeschlagen (kein Code)'));
    await this.token({ grant_type: 'authorization_code', code: decodeURIComponent(code), code_verifier: verifier, redirect_uri: REDIRECT });
  }

  // Gleichzeitige Abfragen teilen sich eine Anmeldung
  auth() {
    this.pending ||= this.authorize().finally(() => { this.pending = null; });
    return this.pending;
  }

  async authorize() {
    if (this.rejected) throw this.rejected;
    if (Date.now() < this.expires) return;
    if (this.refresh) {
      try {
        await this.token({ grant_type: 'refresh_token', refresh_token: this.refresh });
        return;
      } catch {
        this.refresh = null;
      }
    }
    await this.login();
  }

  async api(path, method = 'GET', retry = true) {
    await this.auth();
    const token = this.access;
    let res;
    try {
      res = await this.http(`${API}/${path}?${VERSION}`, { method, headers: { Authorization: `Bearer ${token}` } });
    } catch (err) {
      if (err.status !== 401 || !retry) throw err;
      if (this.access === token) this.expires = 0;
      return this.api(path, method, false);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  // Live-Werte über SignalR
  async stream(onValues, onClose) {
    await this.auth();
    const hub = await (await this.http(`${API}/realtime/negotiate`, { headers: { Authorization: `Bearer ${this.access}` } })).json();
    const conn = await (await this.http(`https://${HUB}/negotiate?hub=gruenbeck`, {
      method: 'POST', headers: { Authorization: `Bearer ${hub.accessToken}` } })).json();
    const ws = new WebSocket(`wss://${HUB}/?hub=gruenbeck&id=${conn.connectionId}&access_token=${hub.accessToken}`);
    ws.onopen = () => ws.send('{"protocol":"json","version":1}\u001e');
    ws.onmessage = (event) => {
      for (const part of String(event.data).split('\u001e').filter(Boolean)) {
        try {
          for (const values of JSON.parse(part).arguments || []) onValues(values);
        } catch {
          // unbekannte Nachricht ignorieren
        }
      }
    };
    // Erst zurückkehren, wenn die Verbindung steht
    await new Promise((resolve, reject) => {
      const fail = () => { clearTimeout(timer); ws.close(); reject(new Error(this.tr('WebSocket connection failed', 'WebSocket-Verbindung fehlgeschlagen'))); };
      const timer = setTimeout(fail, 15000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener('error', fail, { once: true });
    });
    ws.onerror = () => {};
    ws.onclose = onClose;
    return ws;
  }
}

module.exports = { Cloud };
