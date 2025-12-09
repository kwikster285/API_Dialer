// ======= Control WebSocket (must be top-level, before Softphone instance) =======
const agentId = 'agent1';  // Match this with the agent id you will call via API
const wsScheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
const wsUrl = `${wsScheme}://${window.location.host}/ws/call-control/${agentId}/`;

let controlSocket = null;

function initControlSocket() {
  if (controlSocket && (controlSocket.readyState === 0 || controlSocket.readyState === 1)) return;
  controlSocket = new WebSocket(wsUrl);

  controlSocket.onopen = () => {
    console.log('Call-control WebSocket connected', controlSocket);
  };

  controlSocket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      console.log('Control message:', data);

      if (data.action === 'make_call' && data.to) {
        // ensure startCall function is available globally
        if (typeof startCall === 'function') {
          startCall(data.to);
        } else {
          console.error('startCall() not defined');
        }
      }
    } catch (e) {
      console.error('Invalid control message', e);
    }
  };

  controlSocket.onclose = () => {
    console.log('Call-control WebSocket closed, reconnecting in 3s...');
    controlSocket = null;
    setTimeout(initControlSocket, 3000);
  };

  controlSocket.onerror = (err) => {
    console.error('Call-control WebSocket error', err);
  };
}

// init after DOM ready to be safe
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initControlSocket);
} else {
  initControlSocket();
}


// Page load par call karo
initControlSocket();

class Softphone {
  constructor() {
    this.provider = null;
    this.device = null;        // for Twilio
    this.ua = null;            // JsSIP (Telnyx, and Custom)
    this.vonageClient = null;  // Vonage
    this.session = null;
    this.callStart = null;
    this.logs = [];
    this.init();
  }

  init() {
    this.bindEvents();
    this.showScreen('providerScreen');
    window.addEventListener('beforeunload', e => {
      if (this.device || this.ua || this.vonageClient) {
        e.preventDefault();
        e.returnValue = 'You are connected. Refreshing will disconnect you.';
      }
    });
  }

  bindEvents() {
    document.querySelectorAll('.provider-card').forEach(card => {
      card.addEventListener('click', () => this.selectProvider(card.dataset.provider));
    });
    document.getElementById('connectBtn').addEventListener('click', () => this.connect());
    document.getElementById('callBtn').addEventListener('click', () => this.makeCall());
    document.getElementById('hangupBtn').addEventListener('click', () => this.hangUp());
    document.getElementById('switchProvider').addEventListener('click', () => this.switchProvider());
    document.getElementById('exportCsv').addEventListener('click', () => this.exportCSV());
    document.querySelectorAll('.clear-button')
            .forEach(btn =>
              btn.addEventListener('click', () => this.clearLog('regLog'))
            );
    document.getElementById('providers').addEventListener('click', () => this.switchProvider());
    document.getElementById('clearDialerLog')?.addEventListener('click', () => this.clearLog('dialerLog'));
  }
  selectProvider(provider) {
    this.provider = provider;
    const title = provider === 'custom' ? 'Custom SIP' : provider.charAt(0).toUpperCase() + provider.slice(1);
    document.getElementById('providerTitle').textContent = `${title} Setup`;
    document.querySelectorAll('.provider-form').forEach(f => f.classList.add('d-none'));
    const formId = provider === 'custom' ? 'customForm' : `${provider}Form`;
    document.getElementById(formId)?.classList.remove('d-none');
    this.showScreen('registerScreen');
  }

  async connect() {
    this.log('regLog', 'Connecting...', 'info');
    try {
      if (this.provider === 'twilio') await this.connectTwilio();
      else if (this.provider === 'telnyx') await this.connectTelnyx();
      else if (this.provider === 'vonage') await this.connectVonage();
      else if (this.provider === 'custom') await this.connectCustomSIP();
      else throw new Error('Unknown provider');

      this.showScreen('dialerScreen');
      document.getElementById('currentProvider').textContent = this.provider;
      this.log('regLog', `${this.provider.charAt(0).toUpperCase() + this.provider.slice(1)} connected successfully`, 'success');
      this.updateConnBadge('Connected', 'bg-success');
    } catch (err) {
      this.log('regLog', `Failed: ${err.message}`, 'error');
    }
  }

  // ———————— TWILIO ————————
  async connectTwilio() {
    const url = document.getElementById('twilioTokenUrl').value.trim();
    const identity = document.getElementById('twilioIdentity').value.trim() || 'user1';
    if (!url) throw new Error('Token URL required');
    const res = await fetch(`${url}?identity=${identity}`);
    if (!res.ok) throw new Error('Token fetch failed');
    const { accessToken } = await res.json();
    if (this.device) this.device.destroy();
    this.device = new Twilio.Device(accessToken, { debug: true });
    this.device.on('ready', () => {
      this.log('regLog', 'Twilio Ready', 'success');
      this.updateConnBadge('Connected', 'bg-success');
    });
    this.device.on('error', err => {
      if (err.message.includes('31005')) this.log('regLog', 'Call ended normally', 'info');
      else this.log('regLog', `Error: ${err.message}`, 'error');
    });
    this.device.on('incoming', call => this.handleIncoming(call));
    this.device.on('connect', () => { this.callStart = Date.now(); this.updateStatus('Connected'); });
    this.device.on('disconnect', () => this.endCall('Ended'));
  }

  // ———————— TELNYX ————————
  async connectTelnyx() {
    const username = document.getElementById('telnyxUsername').value.trim();
    const password = document.getElementById('telnyxPassword').value.trim();
    if (!username || !password) throw new Error('Credentials required');
    await this.connectJsSIP('wss://sip.telnyx.com:7443', username, password, 'sip.telnyx.com', 'Telnyx');
  }

  // ———————— CUSTOM SIP ————————
  async connectCustomSIP() {
    const username = document.getElementById('customUsername').value.trim();
    const password = document.getElementById('customPassword').value.trim();
    const domain = document.getElementById('customDomain').value.trim();
    const ws = document.getElementById('customWs').value.trim();
    if (!username || !password || !domain || !ws) throw new Error('All fields required');
    if (!ws.startsWith('wss://')) throw new Error('WebSocket must use wss://');
    await this.connectJsSIP(ws, username, password, domain, 'Custom SIP');
  }

  // ———————— REUSABLE JsSIP CONNECTOR ————————
  async connectJsSIP(wsUrl, username, password, domain, providerName) {
    if (this.ua) this.ua.stop();
    const socket = new JsSIP.WebSocketInterface(wsUrl);
    const config = {
      sockets: [socket],
      uri: `sip:${username}@${domain}`,
      password: password,
      register: true,
      session_timers: false,
      user_agent: `Softphone/${providerName}`
    };
    this.ua = new JsSIP.UA(config);
    this.ua.on('connected', () => this.log('regLog', 'WebSocket connected', 'info'));
    this.ua.on('registered', () => {
      this.log('regLog', `${providerName} Registered`, 'success');
      this.updateConnBadge('Connected', 'bg-success');
    });
    this.ua.on('registrationFailed', e => this.log('regLog', `Registration failed: ${e.cause}`, 'error'));
    this.ua.on('newRTCSession', e => {
      this.session = e.session;
      if (this.session.direction === 'incoming') {
        const from = this.session.remote_identity.uri.user;
        if (confirm(`Incoming from ${from}`)) {
          this.session.answer({ mediaConstraints: { audio: true, video: false } });
        } else {
          this.session.terminate();
          return;
        }
      }
      this.setupSessionEvents(this.session);
    });
    this.ua.start();
  }

  // ———————— VONAGE ————————
  async connectVonage() {
    const url = document.getElementById('vonageTokenUrl').value.trim();
    const userId = document.getElementById('vonageUserId').value.trim() || 'user1';
    if (!url) throw new Error('Token URL required');
    const res = await fetch(`${url}?identity=${userId}`);
    if (!res.ok) throw new Error('Token fetch failed');
    const { token } = await res.json();
    if (this.vonageClient) await this.vonageClient.logout();
    this.vonageClient = new Vonage.Client({ token });
    await this.vonageClient.login();
    this.log('regLog', 'Vonage Connected', 'success');
    this.updateConnBadge('Connected', 'bg-success');
    this.vonageClient.on('session:error', err => this.log('regLog', `Vonage Error: ${err.message}`, 'error'));
    this.vonageClient.on('call:status', status => this.updateStatus(status));
  }

  // ———————— MAKE CALL ————————
  makeCall() {
    const num = document.getElementById('dialNumber').value.trim();
    if (!num) return;
    this.callStart = Date.now();
    this.updateStatus('Calling...');

    if (this.provider === 'twilio' && this.device) {
      this.device.connect({ params: { To: num } });
    } else if (['telnyx', 'custom'].includes(this.provider) && this.ua) {
      const domain = this.getSIPDomain();
      this.session = this.ua.call(`sip:${num}@${domain}`, {
        mediaConstraints: { audio: true, video: false }
      });
      this.setupSessionEvents(this.session);
    } else if (this.provider === 'vonage' && this.vonageClient) {
      this.vonageClient.callPhoneNumber(num);
    }
  }

  getSIPDomain() {
    if (this.provider === 'telnyx') return 'sip.telnyx.com';
    if (this.provider === 'custom') return document.getElementById('customDomain').value.trim();
    return 'unknown';
  }

  handleIncoming(call) {
    if (confirm(`Incoming from ${call.parameters.From}`)) call.accept();
    else call.reject();
  }

  setupSessionEvents(sess) {
    sess.on('progress', () => this.updateStatus('Ringing...'));
    sess.on('accepted', () => this.updateStatus('Connected'));
    sess.on('failed', () => this.endCall('Failed'));
    sess.on('ended', () => this.endCall('Ended'));
  }

  hangUp() {
    if (this.provider === 'twilio') this.device?.disconnectAll();
    else if (this.session) this.session.terminate();
    else if (this.vonageClient) this.vonageClient.hangUp();
  }

  endCall(status = 'Ended') {
    const duration = this.callStart ? Math.round((Date.now() - this.callStart) / 1000) : 0;
    this.addCallLog(status, duration);
    this.updateStatus('Ready');
    this.callStart = null;
  }

  switchProvider() {
    if (this.device || this.ua || this.vonageClient) {
      if (!confirm('Switching will disconnect. Continue?')) return;
    }
    if (this.device) { this.device.destroy(); this.log('regLog', 'Twilio disconnected', 'info'); }
    if (this.ua) { this.ua.stop(); this.log('regLog', 'JsSIP disconnected', 'info'); }
    if (this.vonageClient) { this.vonageClient.logout(); this.log('regLog', 'Vonage disconnected', 'info'); }
    this.device = this.ua = this.vonageClient = this.session = null;
    this.updateConnBadge('Disconnected', 'bg-secondary');
    this.showScreen('providerScreen');
  }

  // ———————— LOGGING & CSV ————————
  addCallLog(status, duration) {
    const to = document.getElementById('dialNumber').value || 'Incoming';
    const row = document.createElement('tr');
    row.innerHTML = `<td>${new Date().toLocaleTimeString()}</td><td>You</td><td>${to}</td><td>${status}</td><td>${duration}s</td>`;
    document.getElementById('callLogTable').prepend(row);
    this.logs.push({ time: new Date().toLocaleString(), from: 'You', to, status, duration });
  }

  updateStatus(txt) { document.getElementById('callStatus').textContent = txt; }
  updateConnBadge(txt, cls) { 
    const el = document.getElementById('connStatus'); 
    el.textContent = txt; 
    el.className = `badge ${cls}`; 
  }

  log(id, msg, type = 'info') {
    const area = document.getElementById(id);
    const dialerArea = document.getElementById('dialerLog');
    const area2 = document.getElementById('swRegLog');

    const div = document.createElement('div');
    div.className = 'log-entry ${type}';
    div.innerHTML = `<small class="timestamp">[${new Date().toLocaleTimeString()}]</small> <span class="text-${type}">${msg}</span>`;

    if (area) {
      area.appendChild(div.cloneNode(true));
      area.scrollTop = area.scrollHeight;
    }

    //Also append to dialer log when it exists (only on dialer screen)
    if (dialerArea) {
      dialerArea.appendChild(div.cloneNode(true));
      dialerArea.scrollTop = dialerArea.scrollHeight;
    }

    // Keep existing SignalWire duplicate behavior
    if (area2) {
      area2.appendChild(div.cloneNode(true));
      area2.scrollTop = area2.scrollHeight;
    }
  }
  clearLog(id) {
    const main = document.getElementById(id);
    const dialer = document.getElementById('dialerLog');
    const sw = document.getElementById('sw' + id.charAt(0).toUpperCase() + id.slice(1));

    if (main) main.innerHTML = '';
    if (dialer) dialer.innerHTML = '';
    if (sw) sw.innerHTML = '';
  }

  exportCSV() {
    if (!this.logs.length) return alert('No logs');
    const csv = ['Time,From,To,Status,Duration(s)', ...this.logs.map(l => `${l.time},${l.from},${l.to},${l.status},${l.duration}`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); 
    a.href = url; 
    a.download = `call-log-${new Date().toISOString().slice(0,10)}.csv`; 
    a.click();
    URL.revokeObjectURL(url);
  }

  showScreen(id) {
    document.querySelectorAll('#providerScreen, #registerScreen, #dialerScreen')
      .forEach(s => s.classList.add('d-none'));
    document.getElementById(id).classList.remove('d-none');
  }
}

new Softphone();