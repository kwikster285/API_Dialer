/* ===================================================================
   signalwire_softphone.js
   - SignalWire / JsSIP wrapper
   - Exposes window.softphone
   - Robust session lifecycle, audio cleanup, call logging
   - Compatible with campaign.js provided earlier
   =================================================================== */

class SignalWireSIP {
  constructor() {
    // Public API fields
    this.ua = null;                 // JsSIP UA
    this.session = null;            // current JsSIP session object
    this.callStart = null;          // timestamp (ms) of when call started
    this.logs = [];                 // call logs
    this.remoteAudio = null;        // audio element used to play remote audio
    this.audioIndicator = null;     // UI indicator for active call
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 3;
    this.bulkQueue = [];            // for inline bulk call support (comma separated)
    this.bulkInProgress = false;

    // create global "softphone" reference so campaign.js can access it
    window.softphone = this;

    // keep a list of audio contexts we create so they can be closed
    window._audioContexts = window._audioContexts || [];

    this.providerName = 'SignalWire';
    this.init();
  }

  init() {
    // Setup DOM elements and UI hooks
    this.setupAudioElement();
    this.createAudioIndicator();
    this.bindUI();
    this.showScreen('providerScreen');

    // expose debug helpers
    window.softphone = window.softphone || this;
    window.softphone._debug = window.softphone._debug || {};
    window.softphone._debug.getSession = () => this.session;
    window.softphone._debug.getLogs = () => this.logs;
  }

  /* ======================
     Audio / UI setup
     ====================== */
  setupAudioElement() {
    this.remoteAudio = document.getElementById('remoteAudio');
    if (!this.remoteAudio) {
      this.remoteAudio = document.createElement('audio');
      this.remoteAudio.id = 'remoteAudio';
      this.remoteAudio.autoplay = true;
      this.remoteAudio.playsInline = true;
      this.remoteAudio.controls = true;
      this.remoteAudio.volume = 1.0;
      this.remoteAudio.style.cssText = 'display:block; width:100%; max-width:420px; margin:10px auto;';
      const callStatusDiv = document.getElementById('callStatus');
      const dialerScreen = document.getElementById('dialerScreen');
      if (callStatusDiv && dialerScreen) {
        callStatusDiv.parentNode.insertBefore(this.remoteAudio, callStatusDiv.nextSibling);
      } else {
        document.body.appendChild(this.remoteAudio);
      }
      this.log('swRegLog', '✓ Audio player ready', 'success');
    }
  }

  createAudioIndicator() {
    let indicator = document.getElementById('audioIndicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.id = 'audioIndicator';
      indicator.style.cssText = `
        position: fixed;
        top: 16px;
        right: 16px;
        background: #28a745;
        color: white;
        padding: 10px 14px;
        border-radius: 8px;
        box-shadow: 0 6px 20px rgba(0,0,0,0.2);
        font-weight: 600;
        z-index: 9999;
        display: none;
      `;
      indicator.textContent = '🔊 Call Active';
      document.body.appendChild(indicator);
    }
    this.audioIndicator = indicator;
  }

  bindUI() {
    // Connect button
    const connectBtn = document.getElementById('swConnectBtn');
    if (connectBtn) connectBtn.addEventListener('click', () => this.connect());

    // Call & Hangup
    const callBtn = document.getElementById('callBtn');
    if (callBtn) callBtn.addEventListener('click', () => this.makeCall());

    const hangupBtn = document.getElementById('hangupBtn');
    if (hangupBtn) hangupBtn.addEventListener('click', () => this.hangUp());

    // Test microphone
    this.addMicTestButton();
  }

  addMicTestButton() {
    const dialerScreen = document.getElementById('dialerScreen');
    if (!dialerScreen || document.getElementById('testMicBtn')) return;
    const testBtn = document.createElement('button');
    testBtn.id = 'testMicBtn';
    testBtn.className = 'btn btn-info btn-sm mt-2';
    testBtn.innerHTML = '🎤 Test Microphone';
    testBtn.onclick = () => this.testMicrophone();
    const callStatus = document.getElementById('callStatus');
    if (callStatus) callStatus.parentNode.insertBefore(testBtn, callStatus.nextSibling);
  }

  async testMicrophone() {
    this.log('swRegLog', 'Testing microphone...', 'info');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const t = stream.getAudioTracks()[0];
      this.log('swRegLog', `✓ Microphone: ${t.label}`, 'success');
      alert('Microphone working: ' + t.label);
      stream.getTracks().forEach(track => track.stop());
    } catch (e) {
      this.log('swRegLog', `✗ Microphone error: ${e.name}`, 'error');
      alert('Microphone test failed. Check browser permission.');
    }
  }

  /* ======================
     Connect to SignalWire via JsSIP UA
     (expects swSipAddress like "john@domain.signalwire.com")
     ====================== */
  async connect() {
    const username = (document.getElementById('swUsername')?.value || '').trim();
    const password = (document.getElementById('swPassword')?.value || '').trim();
    const sipAddress = (document.getElementById('swSipAddress')?.value || '').trim();

    if (!username || !password || !sipAddress) {
      return this.log('swRegLog', 'Please fill in SignalWire fields', 'error');
    }

    const domainMatch = sipAddress.match(/@(.+)/);
    if (!domainMatch) {
      return this.log('swRegLog', 'Invalid SIP Address', 'error');
    }
    const domain = domainMatch[1];
    const wsUrl = `wss://${domain}`;

    this.log('swRegLog', 'Connecting to SignalWire...', 'info');

    // cleanup existing UA if present
    if (this.ua) {
      try { this.ua.stop(); } catch (e) {}
      this.ua = null;
    }

    try {
      const socket = new JsSIP.WebSocketInterface(wsUrl);
      const config = {
        sockets: [socket],
        uri: `sip:${username}@${domain}`,
        password,
        register: true,
        session_timers: false,
        user_agent: 'SignalWire WebRTC Softphone',
        register_expires: 600,
        ice_servers: [
          { urls: ['stun:stun.l.google.com:19302'] },
          { urls: ['stun:stun1.l.google.com:19302'] }
        ]
      };

      this.ua = new JsSIP.UA(config);

      this.ua.on('connected', () => {
        this.log('swRegLog', '✓ Connected to SignalWire', 'success');
        this.reconnectAttempts = 0;
      });

      this.ua.on('disconnected', () => {
        this.log('swRegLog', '⚠ Connection lost', 'warning');
        this.updateConnBadge('Disconnected', 'bg-warning');
        this.handleDisconnection();
      });

      this.ua.on('registered', () => {
        this.log('swRegLog', '✓ Registration successful', 'success');
        this.updateConnBadge('Connected', 'bg-success');
        document.getElementById('currentProvider') && (document.getElementById('currentProvider').textContent = 'SignalWire');
        this.showScreen('dialerScreen');
        this.enableCallButton();
      });

      this.ua.on('unregistered', () => {
        this.log('swRegLog', 'Session expired', 'warning');
        this.handleSessionExpired();
      });

      this.ua.on('registrationFailed', e => {
        this.log('swRegLog', `✗ Registration failed: ${e.cause || 'credentials'}`, 'error');
        this.updateConnBadge('Failed', 'bg-danger');
      });

      // new RTC session incoming or outgoing
      this.ua.on('newRTCSession', (e) => {
        // if there's an active session, terminate the new one to avoid conflicts
        if (this.session && !this.session.isEnded && !this.session.isEnded()) {
          this.log('swRegLog', 'Active session exists - rejecting incoming new session', 'warning');
          try { e.session.terminate(); } catch (ex) {}
          return;
        }

        this.session = e.session;
        // also make it accessible to external code via window.softphone.session
        window.softphone = window.softphone || this;
        window.softphone.session = this.session;

        this.log('swRegLog', `${this.session.direction === 'incoming' ? 'Incoming' : 'Outgoing'} call`, 'info');

        // Setup handlers for this session
        this.setupSessionEvents(this.session);

        // For incoming, prompt agent
        if (this.session.direction === 'incoming') {
          this.handleIncomingCall(this.session);
        }
      });

      this.ua.start();
    } catch (err) {
      this.log('swRegLog', `✗ Connection error: ${err.message}`, 'error');
    }
  }

  handleDisconnection() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      this.log('swRegLog', `Reconnecting... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`, 'info');
      setTimeout(() => { if (this.ua) this.ua.start(); }, 3000);
    } else {
      this.log('swRegLog', '✗ Connection failed - reconnect manually', 'error');
      alert('Connection lost. Please reconnect.');
      this.showScreen('signalwireScreen');
    }
  }

  handleSessionExpired() {
    this.log('swRegLog', 'Session expired - attempting re-register', 'warning');
    if (this.ua) this.ua.register();
  }

  handleIncomingCall(session) {
    const from = session.remote_identity && (session.remote_identity.uri && session.remote_identity.uri.user) || 'Unknown';
    this.log('swRegLog', `📞 Incoming call from ${from}`, 'info');
    const ringtone = document.getElementById('ringtone');
    if (ringtone) try { ringtone.play(); } catch(e) {}

    this.updateStatus(`Incoming call from ${from}...`);
    setTimeout(() => {
      if (ringtone) try { ringtone.pause(); } catch(e) {}
      if (confirm(`Incoming call from ${from}. Answer?`)) {
        this.callStart = Date.now();
        navigator.mediaDevices.getUserMedia({ audio: true, video: false })
          .then(localStream => {
            session.answer({
              mediaConstraints: { audio: true, video: false },
              mediaStream: localStream,
              pcConfig: {
                iceServers: [
                  { urls: 'stun:stun.l.google.com:19302' },
                  { urls: 'stun:stun1.l.google.com:19302' }
                ],
                iceCandidatePoolSize: 10
              }
            });
            this.log('swRegLog', '✓ Call answered', 'success');
          })
          .catch(err => {
            this.log('swRegLog', '✗ Microphone denied', 'error');
            alert('Cannot access microphone; cannot answer.');
            try { session.terminate(); } catch(e){}
          });
      } else {
        try { session.terminate(); } catch(e){}
        this.log('swRegLog', 'Incoming call declined', 'info');
        this.updateStatus('Ready');
      }
    }, 100);
  }

  /* ======================
     makeCall: Initiate outgoing call
     - Reads #dialNumber
     - Supports bulk comma-separated queue inline
     - Exposes session to window.softphone.session
     ====================== */
  makeCall() {
    // Bulk queue logic (simple)
    if (!this.bulkQueue) this.bulkQueue = [];
    if (typeof this.bulkInProgress === 'undefined') this.bulkInProgress = false;

    let raw = (document.getElementById('dialNumber')?.value || '').trim();

    // detect inline comma-separated list and setup bulkQueue
    if (!this.bulkInProgress && raw.includes(',')) {
      this.bulkQueue = raw.split(',').map(s => s.trim()).filter(Boolean);
      this.bulkInProgress = true;
      const first = this.bulkQueue.shift();
      document.getElementById('dialNumber').value = first;
      raw = first;
      console.log('Bulk mode ON -> dialing first:', first, 'queue len:', this.bulkQueue.length);
    }

    const num = raw;
    if (!num) { this.log('swRegLog', 'Please enter phone number', 'error'); return; }
    if (!this.ua) { this.log('swRegLog', 'Not connected - connect first', 'error'); return; }
    if (this.session && !this.session.isEnded && !this.session.isEnded()) {
      this.log('swRegLog', 'Already in a call', 'warning'); return;
    }

    this.callStart = Date.now();
    this.updateStatus(`Calling ${num}...`);
    this.log('swRegLog', `📞 Calling ${num}...`, 'info');

    // Get microphone and place the call
    navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(localStream => {
        const domain = (document.getElementById('swSipAddress')?.value || '').split('@')[1] || '';
        const sipUri = `sip:${num}@${domain}`;

        const callOptions = {
          mediaConstraints: { audio: true, video: false },
          mediaStream: localStream,
          pcConfig: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' }
            ],
            iceCandidatePoolSize: 10,
            iceTransportPolicy: 'all'
          },
          rtcOfferConstraints: { offerToReceiveAudio: true, offerToReceiveVideo: false },
          eventHandlers: {
            'peerconnection': (e) => this.handlePeerConnection(e),
            'connecting': () => { this.updateStatus('Connecting...'); },
            'progress': () => { this.updateStatus('Ringing...'); this.log('swRegLog','Ringing...','info'); },
            'accepted': () => {
              this.updateStatus('Connected');
              this.log('swRegLog','✓ Call connected','success');
              const connectTone = document.getElementById('connectTone');
              if (connectTone) try { connectTone.play().catch(()=>{}); } catch(e){}
            },
            'confirmed': () => {
              // fully established
            },
            'failed': (e) => {
              const cause = e && e.cause ? e.cause : 'Connection failed';
              this.log('swRegLog', `✗ Call failed: ${cause}`, 'error');
              this.endCall('Failed');
              // move to next number in inline bulk queue if present
              if (this.bulkInProgress && this.bulkQueue.length > 0) {
                const nextNum = this.bulkQueue.shift();
                document.getElementById('dialNumber').value = nextNum;
                console.log('Calling next after fail:', nextNum);
                setTimeout(() => this.makeCall(), 800);
              } else {
                this.bulkInProgress = false;
              }
            },
            'ended': (e) => {
              this.log('swRegLog','Call ended','info');
              this.endCall('Ended');
              if (this.bulkInProgress && this.bulkQueue.length > 0) {
                const nextNum = this.bulkQueue.shift();
                document.getElementById('dialNumber').value = nextNum;
                console.log('Calling next:', nextNum);
                setTimeout(() => this.makeCall(), 800);
              } else {
                this.bulkInProgress = false;
              }
            }
          }
        };

        try {
          this.session = this.ua.call(sipUri, callOptions);
          window.softphone = window.softphone || this;
          window.softphone.session = this.session;
          if (this.session) {
            this.disableCallButton();
          } else {
            this.log('swRegLog','✗ Failed to initiate call','error');
            localStream.getTracks().forEach(t => t.stop());
          }
        } catch (err) {
          this.log('swRegLog', `✗ Call error: ${err.message}`, 'error');
          this.updateStatus('Ready');
          localStream.getTracks().forEach(t => t.stop());
        }
      })
      .catch(err => {
        this.log('swRegLog', '✗ Microphone access required', 'error');
        alert('Please allow microphone access to make calls.');
        this.updateStatus('Ready');
      });
  }

  /* ======================
     PeerConnection / remote audio handling
     ====================== */
  handlePeerConnection(e) {
    const pc = e.peerconnection;
    this.setupPeerConnectionHandlers(pc);
  }

  setupPeerConnectionHandlers(pc) {
    // monitor ICE state
    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        // ok
      } else if (state === 'failed') {
        this.log('swRegLog','✗ ICE failed','error');
      }
    };

    // ontrack: attach remote audio stream
    pc.ontrack = (event) => {
      if (!event || !event.track || event.track.kind !== 'audio') return;
      const streams = event.streams || [];
      const stream = streams[0] || new MediaStream([event.track]);

      this.log('swRegLog','✓ Audio stream received','success');

      // stop previous audio stream tracks (avoid accumulating streams)
      try {
        if (this.remoteAudio && this.remoteAudio.srcObject) {
          this.remoteAudio.srcObject.getTracks().forEach(t => {
            try { t.stop(); } catch(e){}
          });
        }
      } catch (e) { /* ignore */ }

      // attach stream
      try {
        this.remoteAudio.srcObject = stream;
        this.remoteAudio.muted = false;
        this.remoteAudio.volume = 1.0;
      } catch (e) { this.log('swRegLog','error attaching stream', 'error'); }

      // attempt to play
      setTimeout(() => {
        try {
          this.remoteAudio.play()
            .then(() => {
              this.log('swRegLog','🔊 Playing remote audio','success');
              if (this.audioIndicator) this.audioIndicator.style.display = 'block';
            })
            .catch(() => {
              // autoplay blocked - wait for user click
              document.addEventListener('click', () => {
                try { this.remoteAudio.play(); } catch(e){}
                if (this.audioIndicator) this.audioIndicator.style.display = 'block';
              }, { once: true });
            });
        } catch (e) {}
      }, 200);
    };
  }

  /* ======================
     Setup session event handlers (accepted, failed, ended)
     ====================== */
  setupSessionEvents(sess) {
    // attach peerconnection for incoming
    if (sess.direction === 'incoming') {
      sess.on('peerconnection', (e) => this.handlePeerConnection(e));
    }

    sess.on('connecting', () => { this.updateStatus('Connecting...'); });
    sess.on('progress', () => { this.updateStatus('Ringing...'); this.log('swRegLog','Ringing...','info'); });

    sess.on('accepted', () => {
      this.updateStatus('Connected');
      this.log('swRegLog','✓ Call connected','success');
      this.callStart = Date.now();
      // optionally play connectTone
      const connectTone = document.getElementById('connectTone');
      if (connectTone) try { connectTone.play().catch(()=>{}); } catch(e){}
    });

    sess.on('confirmed', () => {
      // fully established
    });

    // failed -> cleanup
    sess.on('failed', (e) => {
      const cause = e && e.cause ? e.cause : 'Failed';
      this.log('swRegLog', `✗ Call failed: ${cause}`, 'error');
      this.endCall('Failed');
    });

    // ended -> cleanup
    sess.on('ended', (e) => {
      this.log('swRegLog','Call ended','info');
      this.endCall('Ended');
    });

    // also attempt to handle peerconnection events for remote stream if peerconnection later emits ontrack
    sess.on('peerconnection', (e) => this.handlePeerConnection(e));
  }

  /* ======================
     Hang up (manual from UI)
     ====================== */
  hangUp() {
    if (this.session) {
      this.log('swRegLog','Ending call...', 'info');
      try { this.session.terminate(); } catch (e) { try { this.session.hangup && this.session.hangup(); } catch(_){} }
    }
    // Hard reset local state
    window.hardResetCall && window.hardResetCall();
  }

  /* ======================
     endCall: compute duration, add to call log and cleanup resources
     - ensures callStart reset so next call duration is new
     ====================== */
  endCall(status = 'Ended') {
    const duration = this.callStart ? Math.round((Date.now() - this.callStart) / 1000) : 0;

    // add to UI table
    this.addCallLog(status, duration);

    // Reset UI
    this.updateStatus('Ready');
    this.callStart = null;

    // Hide audio indicator
    if (this.audioIndicator) this.audioIndicator.style.display = 'none';

    // Stop + clear remote audio element
    try {
      if (this.remoteAudio && this.remoteAudio.srcObject) {
        try { this.remoteAudio.srcObject.getTracks().forEach(t => t.stop()); } catch(e){}
        try { this.remoteAudio.pause(); } catch(e){}
        this.remoteAudio.srcObject = null;
      }
    } catch (e) { /* ignore */ }

    // Attempt to terminate/cleanup session object thoroughly
    try {
      if (this.session) {
        try { this.session.terminate && this.session.terminate(); } catch(e){}
        try { this.session.hangup && this.session.hangup(); } catch(e){}
        try { this.session.disconnect && this.session.disconnect(); } catch(e){}
        try { this.session.dispose && this.session.dispose(); } catch(e){}
      }
    } catch (e) {}

    // Null session reference and global pointer so campaign.js sees "no session"
    try {
      this.session = null;
      if (window.softphone) window.softphone.session = null;
      if (window._signalwire_call) window._signalwire_call = null;
    } catch (e) {}

    // close audio contexts created by campaign.js or this file
    try {
      if (window._audioContexts && window._audioContexts.length) {
        window._audioContexts.forEach(ctx => { try { ctx.close(); } catch(e){} });
        window._audioContexts = [];
      }
    } catch (e) {}

    // HARD RESET helper if available
    try {
      if (window.hardResetCall) window.hardResetCall();
    } catch (e) {}

    // Re-enable call button
    this.enableCallButton();
  }

  /* ======================
     Helpers: UI logs, status, connection badge
     ====================== */
  addCallLog(status, duration) {
    const to = (document.getElementById('dialNumber')?.value) || 'Unknown';
    const row = document.createElement('tr');
    row.innerHTML = `<td>${new Date().toLocaleTimeString()}</td><td>You</td><td>${to}</td><td>${status}</td><td>${duration}s</td>`;
    const table = document.getElementById('callLogTable');
    if (table) table.prepend(row);
    this.logs.push({ time: new Date().toLocaleString(), from: 'You', to, status, duration });
  }

  updateStatus(txt) {
    const el = document.getElementById('callStatus');
    if (el) el.textContent = txt;
  }

  updateConnBadge(txt, cls) {
    const el = document.getElementById('connStatus');
    if (el) {
      el.textContent = txt;
      el.className = `badge ${cls}`;
    }
  }

  enableCallButton() {
    const callBtn = document.getElementById('callBtn');
    const hangupBtn = document.getElementById('hangupBtn');
    if (callBtn) callBtn.disabled = false;
    if (hangupBtn) hangupBtn.disabled = true;
  }

  disableCallButton() {
    const callBtn = document.getElementById('callBtn');
    const hangupBtn = document.getElementById('hangupBtn');
    if (callBtn) callBtn.disabled = true;
    if (hangupBtn) hangupBtn.disabled = false;
  }

  log(id, msg, type = 'info') {
    // id is the element id for logs (swRegLog, dialerLog etc.)
    const area = document.getElementById(id);
    const area2 = document.getElementById('regLog');
    const dialerArea = document.getElementById('dialerLog');

    const colorMap = { 'info': 'primary', 'success': 'success', 'error': 'danger', 'warning': 'warning' };

    const div = document.createElement('div');
    div.innerHTML = `<small>[${new Date().toLocaleTimeString()}]</small> <span class="text-${colorMap[type] || 'info'}">${msg}</span>`;
    if (area) { area.appendChild(div); area.scrollTop = area.scrollHeight; }
    if (area2) { area2.appendChild(div.cloneNode(true)); area2.scrollTop = area2.scrollHeight; }
    if (dialerArea) { dialerArea.appendChild(div.cloneNode(true)); dialerArea.scrollTop = dialerArea.scrollHeight; }
    console.log(`[SignalWire] ${msg}`);
  }

  showScreen(id) {
    document.querySelectorAll('#providerScreen, #registerScreen, #signalwireScreen, #dialerScreen')
      .forEach(s => s.classList && s.classList.add('d-none'));
    const screen = document.getElementById(id);
    if (screen) screen.classList.remove('d-none');
  }

  disconnect() {
    if (this.ua) {
      try { this.ua.stop(); } catch (e) {}
      this.ua = null;
    }
    if (this.session) {
      this.session = null;
      this.updateConnBadge('Disconnected', 'bg-secondary');
      this.log('swRegLog', 'Disconnected', 'info');
    }
  }
}

// create global hardResetCall if not present (campaign.js uses it)
window.hardResetCall = window.hardResetCall || function() {
  console.warn('🔥 global hardResetCall triggered');
  try {
    // stop audio elements
    const audioEls = document.querySelectorAll('audio');
    audioEls.forEach(a => {
      try { if (a.srcObject) { a.srcObject.getTracks().forEach(t => t.stop()); } } catch(e){}
      try { a.pause(); a.srcObject = null; } catch(e){}
    });

    // close audio contexts
    if (window._audioContexts && window._audioContexts.length) {
      window._audioContexts.forEach(ctx => { try { ctx.close(); } catch(e){} });
      window._audioContexts = [];
    }

    // terminate JsSIP session object if present on softphone
    try {
      const s = window.softphone && window.softphone.session;
      if (s) {
        try { s.terminate && s.terminate(); } catch(e){}
        try { s.hangup && s.hangup(); } catch(e){}
        try { s.disconnect && s.disconnect(); } catch(e){}
        try { s.dispose && s.dispose(); } catch(e){}
      }
    } catch (e) { console.warn('hardResetCall: error terminating session', e); }

    // clear softphone references
    try {
      if (window.softphone) window.softphone.session = null;
      if (window._signalwire_call) window._signalwire_call = null;
    } catch (e) {}
  } catch (e) {
    console.error('hardResetCall error', e);
  }
};

// Initialize
window.addEventListener('load', () => {
  try {
    // Only initialize once
    if (!window._signalwire_softphone_instance) {
      window._signalwire_softphone_instance = new SignalWireSIP();
      console.log('SignalWireSIP initialized and available as window.softphone');
    }
  } catch (e) {
    console.error('Failed to initialize SignalWireSIP', e);
  }
});
