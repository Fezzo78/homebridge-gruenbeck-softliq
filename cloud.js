'use strict';
// Inoffizielle myGrünbeck-Cloud-API, abgeleitet aus pygruenbeck_cloud (MIT)
const crypto = require('crypto');
const WebSocket = require('ws');

const LOGIN = 'https://gruenbeckb2c.b2clogin.com';
const API = 'https://prod-eu-gruenbeck-api.azurewebsites.net';
const SIGNALR = 'prod-eu-gruenbeck-signalr.service.signalr.net';
const VERSION = '2024-05-02';
const CLIENT_ID = '5a83cc16-ffb1-42e9-9859-9fbf07f36df8';
const REDIRECT = `msal${CLIENT_ID}://auth`;
const SCOPE = 'https://gruenbeckb2c.onmicrosoft.com/iot/user_impersonation openid profile offline_access';
const UA = 'Gruenbeck/354 CFNetwork/1209 Darwin/20.2.0';
const RS = '\x1e';

async function request(url, options = {}) {
  const res = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(30000),
    ...options,
    headers: { 'User-Agent': UA, 'Accept-Language': 'de-de', ...options.headers },
  });
  const text = await res.text();
  if (res.status >= 400) {
    const err = new Error(`HTTP ${res.status} bei ${new URL(url).pathname}`);
    err.status = res.status;
    throw err;
  }
  let json;
  try { json = JSON.parse(text); } catch { /* HTML oder leer */ }
  return { res, text, json };
}

class GruenbeckCloud {
  constructor(username, password, log) {
    Object.assign(this, { username, password, log, token: null, ws: null });
  }

  async login() {
    const jar = new Map();
    const step = async (url, options = {}) => {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      const out = await request(url, { ...options, headers: { ...options.headers, ...(cookie && { Cookie: cookie }) } });
      for (const c of out.res.headers.getSetCookie()) {
        const pair = c.split(';')[0];
        const i = pair.indexOf('=');
        jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
      return out;
    };

    const verifier = crypto.randomBytes(48).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const query = new URLSearchParams({
      response_type: 'code', client_id: CLIENT_ID, redirect_uri: REDIRECT, scope: SCOPE,
      code_challenge: challenge, code_challenge_method: 'S256', client_info: '1',
    });
    const page = await step(`${LOGIN}/a50d35c1-202f-4da7-aa87-76e51a3098c6/b2c_1a_signinup/oauth2/v2.0/authorize?${query}`);
    const pick = (key) => {
      const m = page.text.match(new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`));
      if (!m) throw new Error(`Login-Seite unerwartet: "${key}" fehlt`);
      return m[1];
    };
    const csrf = pick('csrf');
    const tenant = pick('tenant');
    const tx = new URLSearchParams({ tx: pick('transId'), p: pick('policy') });

    const check = await step(`${LOGIN}${tenant}/SelfAsserted?${tx}`, {
      method: 'POST',
      headers: { 'X-CSRF-TOKEN': csrf, 'X-Requested-With': 'XMLHttpRequest', Origin: LOGIN },
      body: new URLSearchParams({ request_type: 'RESPONSE', signInName: this.username, password: this.password }),
    });
    if (String(check.json?.status) !== '200') throw new Error('Login abgelehnt: E-Mail/Passwort prüfen');

    tx.set('csrf_token', csrf);
    const done = await step(`${LOGIN}${tenant}/api/CombinedSigninAndSignup/confirmed?${tx}`);
    const code = (done.res.headers.get('location') || '').match(/[?&]code=([^&]+)/)?.[1];
    if (!code) throw new Error('Login: kein Autorisierungscode erhalten');

    this.tenant = tenant;
    await this.fetchToken({ grant_type: 'authorization_code', code: decodeURIComponent(code), code_verifier: verifier, redirect_uri: REDIRECT });
  }

  async fetchToken(params) {
    const { json } = await request(`${LOGIN}${this.tenant}/oauth2/v2.0/token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE, client_info: '1', ...params }),
    });
    if (!json?.access_token) throw new Error('Kein Zugriffstoken erhalten');
    this.token = {
      access: json.access_token,
      refresh: json.refresh_token,
      expires: Date.now() + (Number(json.expires_in) - 600) * 1000,
    };
  }

  async accessToken() {
    if (this.token && Date.now() < this.token.expires) return this.token.access;
    if (this.token) {
      try {
        await this.fetchToken({ grant_type: 'refresh_token', refresh_token: this.token.refresh });
        return this.token.access;
      } catch (err) {
        this.log.debug(`Token-Refresh fehlgeschlagen: ${err.message}`);
      }
    }
    await this.login();
    return this.token.access;
  }

  async api(path, method = 'GET') {
    const access = await this.accessToken();
    try {
      const { json } = await request(`${API}${path}?api-version=${VERSION}`, {
        method, headers: { Authorization: `Bearer ${access}`, Accept: 'application/json' },
      });
      return json;
    } catch (err) {
      if (err.status === 401) this.token = null;
      throw err;
    }
  }

  devices() { return this.api('/api/devices'); }
  info(id) { return this.api(`/api/devices/${id}/`); }
  action(id, name) { return this.api(`/api/devices/${id}/${name}`, 'POST'); }

  // Echtzeitwerte kommen per SignalR-Websocket
  async realtime(id, onData) {
    if (!this.ws) await this.connect(onData);
    await this.action(id, 'realtime/enter');
    await this.action(id, 'realtime/refresh');
  }

  async connect(onData) {
    const access = await this.accessToken();
    const negotiate = await request(`${API}/api/realtime/negotiate`, { headers: { Authorization: `Bearer ${access}` } });
    const wsToken = negotiate.json.accessToken;
    const conn = await request(`https://${SIGNALR}/client/negotiate?hub=gruenbeck`, {
      method: 'POST', headers: { Authorization: `Bearer ${wsToken}` },
    });
    const query = new URLSearchParams({ hub: 'gruenbeck', id: conn.json.connectionId, access_token: wsToken });
    const ws = new WebSocket(`wss://${SIGNALR}/client/?${query}`, { headers: { Origin: 'null' }, handshakeTimeout: 30000 });
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });

    ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + RS);
    const ping = setInterval(() => ws.send(JSON.stringify({ type: 6 }) + RS), 15000);
    ws.on('message', (raw) => {
      for (const part of raw.toString().split(RS).filter(Boolean)) {
        try {
          const msg = JSON.parse(part);
          if (msg.type === 1) (msg.arguments || []).forEach(onData);
        } catch (err) {
          this.log.debug(`Websocket-Nachricht ignoriert: ${err.message}`);
        }
      }
    });
    ws.on('error', (err) => this.log.debug(`Websocket: ${err.message}`));
    ws.on('close', () => { clearInterval(ping); if (this.ws === ws) this.ws = null; });
    this.ws = ws;
  }

  close() { this.ws?.close(); }
}

module.exports = { GruenbeckCloud };
