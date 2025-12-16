// SignalWire SIP Integration using JsSIP 
// - Don't merge with app.js, standalone file
// - Requires JsSIP library to be included in HTML

window.getActiveSession = function () {
  return window.adminSoftphone?.session || window.agentSoftphone?.session || null;
};

window.hardResetCall = function () {
  const s = window.adminSoftphone?.session;

  // 🔥 ABSOLUTE BLOCK
  if (s?._transferred) {
    console.warn('🚫 HARD RESET BLOCKED — session transferred to agent');
    return;
  }

  console.warn("🔥 HARD RESET CALL triggered (ADMIN ONLY)");

  try {
    // 1) Stop audio tracks
    if (window.adminSoftphone?.remoteAudio?.srcObject) {
      window.adminSoftphone.remoteAudio.srcObject.getTracks().forEach(t => t.stop());
      window.adminSoftphone.remoteAudio.srcObject = null;
    }

    // 2) Close AudioContexts created by campaign.js
    if (window._audioContexts) {
      window._audioContexts.forEach(ctx => { try { ctx.close(); } catch (e) { } });
      window._audioContexts = [];
    }

    // 3) Destroy JsSIP session fully (admin only)
    if (s) {
      try { s.terminate(); } catch (e) { }
      try { s.hangup(); } catch (e) { }
      try { s.disconnect(); } catch (e) { }
      try { s.end(); } catch (e) { }
      try { s.dispose && s.dispose(); } catch (e) { }
    }

    // 4) Null the session reference
    if (window.adminSoftphone) window.adminSoftphone.session = null;

  } catch (e) {
    console.error("HARD RESET ERROR:", e);
  }
};

class SignalWireSIP {
  constructor(role = 'admin') {
    this.role = role; // 'admin' | 'agent'
    this.ua = null;
    this.session = null;
    this.callStart = null;
    this.params = {};
    this.logs = [];
    this.providerName = 'SignalWire';
    this.defaultDomain = null; // Store domain for campaign transfers

    this.remoteAudio = null;
    this.audioIndicator = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 3;

    // ✅ NO UI TOUCHING HERE - Pure SIP engine
    console.log(`[SignalWire] ${role} instance created (NO UI initialization)`);
  }


  init() {
    this.setupAudio();
    this.bindUI();
    // ❌ REMOVED: this.showScreen('providerScreen');
  }

  setupAudio() {
    // Create remote audio element
    this.remoteAudio = document.getElementById('remoteAudio');
    if (!this.remoteAudio) {
      this.remoteAudio = document.createElement('audio');
      this.remoteAudio.id = 'remoteAudio';
      this.remoteAudio.autoplay = true;
      this.remoteAudio.controls = true;
      this.remoteAudio.volume = 1.0;
      this.remoteAudio.playsInline = true;
      this.remoteAudio.style.cssText = 'display: block; width: 100%; max-width: 400px; margin: 10px auto;';

      const dialerScreen = document.getElementById('dialerScreen');
      const callStatusDiv = document.getElementById('callStatus');
      if (callStatusDiv && dialerScreen) {
        callStatusDiv.parentNode.insertBefore(this.remoteAudio, callStatusDiv.nextSibling);
      } else {
        document.body.appendChild(this.remoteAudio);
      }

      this.log('swRegLog', '✓ Audio player ready', 'success');
    }

    // Create audio indicator
    this.createAudioIndicator();
  }

  createAudioIndicator() {
    let indicator = document.getElementById('audioIndicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.id = 'audioIndicator';
      indicator.style.cssText = `
position: fixed;
top: 20px;
right: 20px;
padding: 15px 20px;
background: #28a745;
color: white;
border - radius: 8px;
font - weight: bold;
display: none;
z - index: 9999;
box - shadow: 0 4px 6px rgba(0, 0, 0, 0.3);
`;
      indicator.innerHTML = '🔊 Call Active';
      document.body.appendChild(indicator);
    }
    this.audioIndicator = indicator;
  }

  bindUI() {
    // Provider card
    document.querySelectorAll('[data-provider="signalwire"]').forEach(el => {
      el.addEventListener('click', () => {
        this.showConfigForm();
      });
    });

    // 🔑 CONNECT BUTTON - Handled by SoftphoneFactory
    // (Button click handler is now in HTML inline script)
    const connectBtn = document.getElementById('swConnectBtn');
    if (connectBtn && !connectBtn.hasAttribute('data-factory-bound')) {
      // Mark as bound to prevent duplicate handlers
      connectBtn.setAttribute('data-factory-bound', 'true');
    }

    // Call & Hangup
    const callBtn = document.getElementById('callBtn');
    if (callBtn) callBtn.addEventListener('click', () => this.makeCall());

    const hangupBtn = document.getElementById('hangupBtn');
    if (hangupBtn) hangupBtn.addEventListener('click', () => this.hangUp());

    // Switch provider
    const switchBtn = document.getElementById('switchProvider');
    if (switchBtn) switchBtn.addEventListener('click', () => {
      this.disconnect();
      this.showScreen('providerScreen');
    });
    //Providers button
    const providersBtn = document.getElementById('swProviders');
    if (providersBtn) providersBtn.addEventListener('click', () => {
      this.disconnect();
      this.showScreen('providerScreen');
    });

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
    if (callStatus) {
      callStatus.parentNode.insertBefore(testBtn, callStatus.nextSibling);
    }
  }

  async testMicrophone() {
    this.log('swRegLog', 'Testing microphone...', 'info');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const audioTracks = stream.getAudioTracks();

      this.log('swRegLog', `✓ Microphone working: ${audioTracks[0].label} `, 'success');
      alert('✓ Microphone is working!\n\nDevice: ' + audioTracks[0].label);

      stream.getTracks().forEach(track => track.stop());
    } catch (err) {
      this.log('swRegLog', `✗ Microphone error: ${err.name} `, 'error');

      let helpText = '';
      if (err.name === 'NotAllowedError') {
        helpText = 'Please allow microphone access in your browser settings';
      } else if (err.name === 'NotFoundError') {
        helpText = 'No microphone found. Please connect a microphone';
      } else if (err.name === 'NotReadableError') {
        helpText = 'Microphone is being used by another app';
      }

      alert('✗ Microphone Test Failed!\n\n' + helpText);
    }
  }

  showConfigForm() {
    // 🔑 PATCH: reuse 'registerScreen' like app.js
    this.showScreen('registerScreen');

    const title = document.getElementById('providerTitle');
    if (title) title.textContent = 'SignalWire Setup';

    // Show only signalwire form
    document.querySelectorAll('.provider-form').forEach(f => f.classList.add('d-none'));
    const swForm = document.getElementById('signalwireForm');
    if (swForm) swForm.classList.remove('d-none');

    // Hide generic connect button (triggering "Unknown provider")
    const genBtn = document.getElementById('connectBtn');
    if (genBtn) genBtn.classList.add('d-none');
  }

  async connect(params) {
    // Accept params or read from DOM (for backward compatibility)
    const username = params?.username || document.getElementById('swUsername')?.value?.trim();
    const password = params?.password || document.getElementById('swPassword')?.value?.trim();
    const sipAddress = params?.sipAddress || document.getElementById('swSipAddress')?.value?.trim();

    if (!username || !password || !sipAddress) {
      return this.log('swRegLog', 'Please fill in all fields', 'error');
    }

    const domainMatch = sipAddress.match(/@(.+)/);
    if (!domainMatch) {
      return this.log('swRegLog', 'Invalid SIP Address format', 'error');
    }
    const domain = domainMatch[1];
    this.defaultDomain = domain; // ✅ Store for campaign transfers
    const wsUrl = `wss://${domain}`;

    this.log('swRegLog', `Connecting ${this.role} to SignalWire...`, 'info');

    // 🔥 PATCH: Block duplicate registration attempts after a stable UA exists
    if (this.ua && typeof this.ua.isRegistered === 'function' && this.ua.isRegistered()) {
      console.warn(`[${this.role}] UA already registered – skipping reconnect`);
      return;
    }

    if (this.ua) {
      this.ua.stop();
      this.ua = null;
    }

    const socket = new JsSIP.WebSocketInterface(wsUrl);

    const config = {
      sockets: [socket],
      uri: `sip:${username}@${domain}`,
      password: password,
      register: true,
      session_timers: false,
      user_agent: `SignalWire WebRTC Softphone v1.0 (${this.role})`,
      register_expires: 600,
      ice_servers: [
        { urls: ['stun:stun.l.google.com:19302'] },
        { urls: ['stun:stun1.l.google.com:19302'] },
        { urls: 'stun:stun.signalwire.com:3478' }
        // Note: If you have TURN credentials from SignalWire, add
        //  Or if a firewall/NAT requires TURN, uncomment below and add your TURN server details:
        // { 
        //   urls: 'turn:turn.signalwire.com:3478',
        //   username: 'your-turn-username',
        //   credential: 'your-turn-password'
        // }
      ]
    };

    try {
      this.ua = new JsSIP.UA(config);

      this.ua.on('connected', () => {
        this.log('swRegLog', `✓ ${this.role} connected to SignalWire`, 'success');
        this.reconnectAttempts = 0;
      });

      this.ua.on('disconnected', () => {
        this.log('swRegLog', `⚠ ${this.role} connection lost`, 'warning');
        this.updateConnBadge('Disconnected', 'bg-warning');
        this.handleDisconnection();
      });

      this.ua.on('registered', () => {
        this.log('swRegLog', `✓ ${this.role} registration successful`, 'success');
        this.updateConnBadge('Connected', 'bg-success');
        const cp = document.getElementById('currentProvider');
        if (cp) cp.textContent = 'SignalWire';

        // ✅ PATCH 2: NO window.softphone (collision removed)
        console.log(`[SignalWire] Registered as ${this.role}`);

        if (this.role === 'admin') {
          window.adminSoftphone = this;
          console.log('[BIND] ✓ window.adminSoftphone bound');
        }

        if (this.role === 'agent') {
          window.agentSoftphone = this;
          console.log('[BIND] ✓ window.agentSoftphone bound');
          console.log('[AGENT] ✓ Waiting for incoming REFER INVITE...');

          // ✅ PATCH 4: Debug assertion - MUST be 1
          const handlerCount = this.ua._events?.newRTCSession?.length || 0;
          console.log(`[AGENT] 🔍 newRTCSession handlers: ${handlerCount}`);
          if (handlerCount !== 1) {
            console.error(`❌ CRITICAL: Expected 1 handler, got ${handlerCount}! REFER will fail!`);
          } else {
            console.log('[AGENT] ✅ Single handler confirmed - REFER will work');
          }
        }

        // ❌ REMOVED: this.showScreen('dialerScreen');
        // ❌ REMOVED: this.enableCallButton();
      });

      this.ua.on('unregistered', () => {
        this.log('swRegLog', `${this.role} session expired`, 'warning');
        this.handleSessionExpired();
      });

      this.ua.on('registrationFailed', e => {
        this.log('swRegLog', `✗ ${this.role} registration failed: ${e.cause || 'Check credentials'}`, 'error');
        this.updateConnBadge('Failed', 'bg-danger');
      });
      this.ua.on('newRTCSession', e => {
        const session = e.session;
        this.session = session;

        const isIncoming = session.direction === 'incoming';

        console.log('[SIP] newRTCSession', {
          role: this.role,
          incoming: isIncoming
        });

        if (this.role === 'agent' && isIncoming) {
          console.log('🎯🎯🎯 AGENT RECEIVED INCOMING CALL 🎯🎯🎯');
          this._handleAgentIncoming(session);
          return;
        }

        if (this.role === 'admin' && isIncoming) {
          this.handleIncomingCall(session);
        }
      });
      
      // this.ua.on('newRTCSession', e => {
      //   const session = e.session;

      //   // 🔥 PATCH 3: REMOVED ILLEGAL HARD RESET HERE

      //   this.session = session;
      //   this.log('swRegLog', `${session.direction === 'incoming' ? 'Incoming' : 'Outgoing'} call`, 'info');

      //   // ensure per-session start time is tracked
      //   session._startTime = Date.now();
      //   this.setupSessionEvents(session);

      //   // ✅ PATCH 2-3: Role-specific incoming call handling
      //   if (session.direction === 'incoming') {
      //     if (this.role === 'agent') {
      //       // Agent auto-answer with modal
      //       this._handleAgentIncoming(session);
      //     } else {
      //       // Admin manual answer
      //       this.handleIncomingCall(session);
      //     }
      //   }
      // });

      this.ua.start();
    } catch (err) {
      this.log('swRegLog', `✗ Connection error: ${err.message}`, 'error');
    }
  }

  _handleAgentRefer(session) {
    const number = session.remote_identity.uri.user || 'Unknown';
    const modal = document.getElementById('transferModal');

    if (!modal) {
      console.error('❌ transferModal NOT FOUND IN DOM');
      return;
    }

    console.log('[AGENT] Incoming transferred call from', number);

    // 🔥 SHOW MODAL
    const numberEl = document.getElementById('transferNumber');
    if (numberEl) numberEl.textContent = number;
    bootstrap.Modal.getOrCreateInstance(modal).show();
  
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(stream => {
        session.answer({
          mediaStream: stream,
          mediaConstraints: { audio: true, video: false }
        });
      });
  
    session.on('peerconnection', e => {
      e.peerconnection.ontrack = ev => {
        this.remoteAudio.srcObject = ev.streams[0];
        this.remoteAudio.muted = false;
        this.remoteAudio.play().catch(() => {
          document.body.onclick = () => this.remoteAudio.play();
        });
      };
    });
  
    session.on('ended', () => {
      bootstrap.Modal.getInstance(modal)?.hide();
    });
  }
  
  handleDisconnection() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      this.log('swRegLog', `Reconnecting... (Attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`, 'info');

      setTimeout(() => {
        if (this.ua) {
          this.ua.start();
        }
      }, 3000);
    } else {
      this.log('swRegLog', '✗ Connection failed. Please reconnect manually', 'error');
      alert('Connection lost. Please reconnect to SignalWire.');
      this.showScreen('signalwireScreen');
    }
  }

  handleSessionExpired() {
    this.log('swRegLog', '⚠ Session expired - Reconnecting...', 'warning');
    alert('Your session has expired. Reconnecting to SignalWire...');

    if (this.ua) {
      this.ua.register();
    }
  }

  handleIncomingCall(session) {
    const from = session.remote_identity.uri.user || 'Unknown';
    this.log('swRegLog', `📞 Incoming call from ${from}`, 'info');

    const ringtone = document.getElementById('ringtone');
    if (ringtone) ringtone.play();

    this.updateStatus(`Incoming call from ${from}...`);

    setTimeout(() => {
      if (ringtone) ringtone.pause();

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
            this.log('swRegLog', '✗ Cannot access microphone', 'error');
            alert('Microphone access denied. Cannot answer call.');
            session.terminate();
          });

      } else {
        session.terminate();
        this.log('swRegLog', 'Call declined', 'info');
        this.updateStatus('Ready');
      }
    }, 100);
  }

  // ✅ PATCH 3 — AGENT AUTO-ANSWER + MODAL (CENTRALIZED)
  _handleAgentIncoming(session) {
    const number = session.remote_identity.uri.user || 'Unknown';

    // ✅ PATCH 6: HARD LOGGING (PROOF OF REFER RECEPTION)
    console.log('🎯 [AGENT] Incoming transferred call CAUGHT!');
    console.log('[AGENT] Customer number:', number);
    console.log('[AGENT] Session ID:', session.id);
    this.log('swRegLog', `[AGENT] Transfer from ${number}`, 'success');

    // Show modal with customer number
    const modal = document.getElementById('transferModal');
    const numberEl = document.getElementById('transferNumber');

    if (numberEl) numberEl.textContent = number;

    if (modal) {
      // Use Bootstrap modal if available
      if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        const modalInstance = bootstrap.Modal.getOrCreateInstance(modal);
        modalInstance.show();
      } else {
        // Fallback manual show
        modal.classList.add('show');
        modal.style.display = 'block';
        modal.setAttribute('aria-modal', 'true');
        modal.removeAttribute('aria-hidden');
      }
    }

    // Auto-answer with microphone
    navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(localStream => {
        console.log('[AGENT] Auto-answering transferred call');

        session.answer({
          mediaConstraints: { audio: true, video: false },
          mediaStream: localStream
        });

        // Play beep after short delay
        setTimeout(() => {
          const beep = document.getElementById('transferBeep');
          if (beep) {
            beep.play().catch(e => console.warn('[AGENT] Beep play failed', e));
            console.log('[AGENT] Beep played');
          }
        }, 500);

        // Bind session events
        this._bindAgentSession(session, modal);
      })
      .catch(err => {
        console.error('[AGENT] Mic error', err);
        this.log('swRegLog', '✗ Microphone access denied', 'error');
        alert('Microphone access denied. Cannot answer transferred call.');
        session.terminate();
        this._hideAgentModal(modal);
      });
  }

  // ✅ PATCH 3 — AGENT SESSION EVENTS
  _bindAgentSession(session, modal) {
    console.log('[AGENT] Binding session events');

    session.on('accepted', () => {
      console.log('[AGENT] Call accepted');
      this.log('swRegLog', '[AGENT] Call active', 'success');
    });

    session.on('confirmed', () => {
      console.log('[AGENT] Call confirmed');
    });

    session.on('ended', () => {
      console.log('[AGENT] Call ended');
      this.log('swRegLog', '[AGENT] Call ended', 'info');
      this._hideAgentModal(modal);

      // Notify backend agent is free
      this._notifyAgentFree();
    });

    session.on('failed', (e) => {
      console.log('[AGENT] Call failed:', e.cause);
      this.log('swRegLog', '[AGENT] Call failed', 'error');
      this._hideAgentModal(modal);
    });

    // Hangup button
    const hangupBtn = document.getElementById('agentHangup');
    if (hangupBtn) {
      hangupBtn.onclick = () => {
        console.log('[AGENT] Hangup button clicked');
        try {
          session.terminate();
        } catch (e) {
          console.error('[AGENT] Hangup error', e);
        }
      };
    }
  }

  // ✅ PATCH 3 — HIDE AGENT MODAL
  _hideAgentModal(modal) {
    if (!modal) return;

    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
      const modalInstance = bootstrap.Modal.getInstance(modal);
      if (modalInstance) modalInstance.hide();
    } else {
      modal.classList.remove('show');
      modal.style.display = 'none';
      modal.setAttribute('aria-hidden', 'true');
      modal.removeAttribute('aria-modal');
    }

    console.log('[AGENT] Transfer modal hidden');
  }

  // ✅ PATCH 3 — NOTIFY BACKEND AGENT FREE
  _notifyAgentFree() {
    fetch('/api/agent-free/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': this._getCookie('csrftoken')
      },
      body: JSON.stringify({
        agent: document.querySelector('[data-agent-username]')?.dataset?.agentUsername || 'unknown'
      })
    }).then(r => r.json())
      .then(data => console.log('[AGENT] Backend notified: agent free', data))
      .catch(e => console.error('[AGENT] Failed to notify backend', e));
  }

  // ✅ HELPER — GET CSRF COOKIE
  _getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
      const cookies = document.cookie.split(';');
      for (let i = 0; i < cookies.length; i++) {
        const cookie = cookies[i].trim();
        if (cookie.substring(0, name.length + 1) === (name + '=')) {
          cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
          break;
        }
      }
    }
    return cookieValue;
  }

  // makeCall() {
  //   const num = document.getElementById('dialNumber').value.trim();
  //   if (!num || !this.ua) {
  //     this.log('swRegLog', 'Please enter a phone number', 'error');
  //     return;
  //   }

  //   if (this.session && !this.session.isEnded()) {
  //     this.log('swRegLog', 'Already in a call', 'warning');
  //     return;
  //   }

  //   this.callStart = Date.now();
  //   this.updateStatus(`Calling ${num}...`);
  //   this.log('swRegLog', `📞 Calling ${num}...`, 'info');

  //   navigator.mediaDevices.getUserMedia({ audio: true, video: false })
  //     .then(localStream => {
  //       const callOptions = {
  //         mediaConstraints: { audio: true, video: false },
  //         mediaStream: localStream,
  //         pcConfig: {
  //           iceServers: [
  //             { urls: 'stun:stun.l.google.com:19302' },
  //             { urls: 'stun:stun1.l.google.com:19302' },
  //             { urls: 'stun:stun2.l.google.com:19302' }
  //           ],
  //           iceCandidatePoolSize: 10,
  //           iceTransportPolicy: 'all'
  //         },
  //         rtcOfferConstraints: {
  //           offerToReceiveAudio: true,
  //           offerToReceiveVideo: false
  //         },
  //         rtcAnswerConstraints: {
  //           offerToReceiveAudio: true,
  //           offerToReceiveVideo: false
  //         },
  //         eventHandlers: {
  //           'peerconnection': (e) => this.handlePeerConnection(e),
  //           'connecting': () => {
  //             this.updateStatus('Connecting...');
  //           },
  //           'progress': () => {
  //             this.updateStatus('Ringing...');
  //             this.log('swRegLog', 'Ringing...', 'info');
  //           },
  //           'accepted': () => {
  //             this.updateStatus('Connected');
  //             this.log('swRegLog', '✓ Call connected', 'success');
  //             const connectTone = document.getElementById('connectTone');
  //             if (connectTone) connectTone.play().catch(() => {});
  //           },
  //           'confirmed': () => {
  //             // Call is fully established
  //           },
  //           'failed': (e) => {
  //             const cause = e.cause || 'Connection failed';
  //             this.log('swRegLog', `✗ Call failed: ${cause}`, 'error');
  //             this.endCall('Failed');
  //           },
  //           'ended': (e) => {
  //             this.log('swRegLog', 'Call ended', 'info');
  //             this.endCall('Ended');
  //           }
  //         }
  //       };

  //       try {
  //         const domain = document.getElementById('swSipAddress').value.split('@')[1];
  //         const sipUri = `sip:${num}@${domain}`;

  //         this.session = this.ua.call(sipUri, callOptions);

  //         if (this.session) {
  //           this.disableCallButton();
  //         } else {
  //           this.log('swRegLog', '✗ Failed to initiate call', 'error');
  //           localStream.getTracks().forEach(track => track.stop());
  //         }
  //       } catch (err) {
  //         this.log('swRegLog', `✗ Call error: ${err.message}`, 'error');
  //         this.updateStatus('Ready');
  //         localStream.getTracks().forEach(track => track.stop());
  //       }
  //     })
  //     .catch(err => {
  //       this.log('swRegLog', '✗ Microphone access required', 'error');
  //       alert('Please allow microphone access to make calls.');
  //       this.updateStatus('Ready');
  //     });
  // }

  makeCall() {

    // ---------- BULK CALL QUEUE LOGIC (INSIDE SAME FUNCTION) ----------
    if (!window.bulkQueue) window.bulkQueue = [];
    if (!window.bulkInProgress) window.bulkInProgress = false;

    let raw = document.getElementById('dialNumber').value.trim();

    // First time multi-number detected → create queue
    if (!window.bulkInProgress && raw.includes(",")) {
      window.bulkQueue = raw.split(",").map(n => n.trim()).filter(n => n);
      window.bulkInProgress = true;

      const first = window.bulkQueue.shift(); // dial 1st
      document.getElementById('dialNumber').value = first;
      raw = first;
      console.log("Bulk mode ON → calling first:", first, "Queue:", window.bulkQueue);
    }

    // Now current call number:
    const num = raw;
    // ------------------------------------------------------------------

    if (!num || !this.ua) {
      this.log('swRegLog', 'Please enter a phone number', 'error');
      return;
    }

    if (this.session && !this.session.isEnded()) {
      this.log('swRegLog', 'Already in a call', 'warning');
      return;
    }

    this.callStart = Date.now();
    this.updateStatus(`Calling ${num}...`);
    this.log('swRegLog', `📞 Calling ${num}...`, 'info');

    navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(localStream => {

        const callOptions = {
          mediaConstraints: { audio: true, video: false },
          mediaStream: localStream,
          pcConfig: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' },
              { urls: 'stun:stun2.l.google.com:19302' }
            ],
            iceCandidatePoolSize: 10,
            iceTransportPolicy: 'all'
          },
          rtcOfferConstraints: {
            offerToReceiveAudio: true,
            offerToReceiveVideo: false
          },
          rtcAnswerConstraints: {
            offerToReceiveAudio: true,
            offerToReceiveVideo: false
          },
          eventHandlers: {
            'peerconnection': (e) => this.handlePeerConnection(e),
            'connecting': () => {
              this.updateStatus('Connecting...');
            },
            'progress': () => {
              this.updateStatus('Ringing...');
              this.log('swRegLog', 'Ringing...', 'info');
            },
            'accepted': () => {
              this.updateStatus('Connected');
              this.log('swRegLog', '✓ Call connected', 'success');
              const connectTone = document.getElementById('connectTone');
              if (connectTone) connectTone.play().catch(() => { });
            },
            'confirmed': () => { },

            // ------- CALL FAILED => MOVE TO NEXT NUMBER -------
            'failed': (e) => {
              const cause = e.cause || 'Connection failed';
              this.log('swRegLog', `✗ Call failed: ${cause}`, 'error');
              this.endCall('Failed');

              // MOVE TO NEXT NUMBER IN QUEUE
              if (window.bulkInProgress && window.bulkQueue.length > 0) {
                const nextNum = window.bulkQueue.shift();
                document.getElementById('dialNumber').value = nextNum;
                console.log("Calling next after fail:", nextNum);
                setTimeout(() => this.makeCall(), 800);
              } else {
                window.bulkInProgress = false;
              }
            },

            // ------- CALL ENDED => MOVE TO NEXT NUMBER -------
            'ended': () => {
              this.log('swRegLog', 'Call ended', 'info');
              this.endCall('Ended');

              if (window.bulkInProgress && window.bulkQueue.length > 0) {
                const nextNum = window.bulkQueue.shift();
                document.getElementById('dialNumber').value = nextNum;
                console.log("Calling next:", nextNum);
                setTimeout(() => this.makeCall(), 800);
              } else {
                window.bulkInProgress = false;
              }
            }
          }
        };

        try {
          const domain = document.getElementById('swSipAddress').value.split('@')[1];
          const sipUri = `sip:${num}@${domain}`;

          this.session = this.ua.call(sipUri, callOptions);

          if (this.session) {
            this.disableCallButton();
          } else {
            this.log('swRegLog', '✗ Failed to initiate call', 'error');
            localStream.getTracks().forEach(track => track.stop());
          }
        } catch (err) {
          this.log('swRegLog', `✗ Call error: ${err.message}`, 'error');
          this.updateStatus('Ready');
          localStream.getTracks().forEach(track => track.stop());
        }
      })
      .catch(err => {
        this.log('swRegLog', '✗ Microphone access required', 'error');
        alert('Please allow microphone access to make calls.');
        this.updateStatus('Ready');
      });
  }


  // ooooooooooooooooooooooooooooooooooooo

  handlePeerConnection(e) {
    const pc = e.peerconnection;
    this.setupPeerConnectionHandlers(pc);
  }

  setupPeerConnectionHandlers(pc) {
    // Monitor ICE connection state
    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;

      if (state === 'connected' || state === 'completed') {
        // Media path established successfully
      } else if (state === 'failed') {
        this.log('swRegLog', '✗ Connection failed - Check network', 'error');
      }
    };

    // Handle incoming remote audio tracks
    pc.ontrack = (event) => {
      if (event.track.kind === 'audio' && event.streams && event.streams[0]) {
        const stream = event.streams[0];
        this.log('swRegLog', '✓ Audio stream received', 'success');

        if (this.remoteAudio) {
          // Clear old stream
          if (this.remoteAudio.srcObject) {
            this.remoteAudio.srcObject.getTracks().forEach(t => t.stop());
          }

          // Attach new stream
          this.remoteAudio.srcObject = stream;
          this.remoteAudio.muted = false;
          this.remoteAudio.volume = 1.0;

          // Try to play
          setTimeout(() => {
            this.remoteAudio.play()
              .then(() => {
                this.log('swRegLog', '🔊 Call active', 'success');
                if (this.audioIndicator) this.audioIndicator.style.display = 'block';
              })
              .catch(() => {
                // Autoplay blocked - wait for user interaction
                document.addEventListener('click', () => {
                  this.remoteAudio.play();
                  if (this.audioIndicator) this.audioIndicator.style.display = 'block';
                }, { once: true });
              });
          }, 200);
        }
      }
    };
  }

  setupSessionEvents(sess) {
    // For incoming calls, set up peerconnection handler
    if (sess.direction === 'incoming') {
      sess.on('peerconnection', (e) => {
        this.handlePeerConnection(e);
      });
    }

    sess.on('connecting', () => {
      this.updateStatus('Connecting...');
    });

    sess.on('progress', () => {
      this.updateStatus('Ringing...');
      this.log('swRegLog', 'Ringing...', 'info');
    });

    sess.on('accepted', () => {
      // per-session start
      this.log('swRegLog', '✓ Call connected', 'success');
      sess._connectedAt = Date.now();
      // play connect tone
      const connectTone = document.getElementById('connectTone');
      if (connectTone) connectTone.play().catch(() => { });
      // update UI
      this.updateStatus('Connected');
    });

    sess.on('confirmed', () => {
      // Call fully established
    });

    sess.on('failed', (e) => {
      const cause = e.cause || 'Connection failed';
      this.log('swRegLog', `✗ Call failed: ${cause}`, 'error');
      this.endCall('Failed');
    });

    sess.on('ended', (e) => {
      // per-session end
      const started = sess._connectedAt || sess._startTime;
      const ended = Date.now();
      const duration = started ? Math.round((ended - started) / 1000) : 0;
      this.log('swRegLog', `Call ended — duration ${duration}s`, 'info');
      // push to call log
      this.addCallLog('Ended', duration);
      // clean session reference
      try { sess = null; } catch (e) { }
      this.endCall('Ended');
    });

    // Support refer event (when you want to transfer)
    sess.on('refer', (e) => {
      this.log('swRegLog', 'Call referred: ' + JSON.stringify(e), 'info');
    });
  }

  hangUp() {
    if (this.session) {
      this.log('swRegLog', 'Ending call...', 'info');
      try { this.session.terminate(); } catch (e) { }
    }

    // HARD RESET state
    // setTimeout(() => window.hardResetCall(), 9000);
    if (this.role === 'admin' && (!this.session || !this.session._transferred)) {
      setTimeout(() => window.hardResetCall(), 9000);
    }

  }



  endCall(status = 'Ended') {
    const duration = this.callStart ? Math.round((Date.now() - this.callStart) / 1000) : 0;
    this.addCallLog(status, duration);
    this.updateStatus('Ready');
    this.callStart = null;
    this.enableCallButton();

    // Hide audio indicator
    if (this.audioIndicator) this.audioIndicator.style.display = 'none';

    // HARD RESET for next call
    // 
    if (this.role === 'admin' && (!this.session || !this.session._transferred)) {
      setTimeout(() => window.hardResetCall(), 9000);
    }

  }


  disconnect() {
    if (this.ua) {
      this.ua.stop();
      this.ua = null;
    }
    if (this.session) {
      this.session = null;
      this.updateConnBadge('Disconnected', 'bg-secondary');
      this.log('swRegLog', 'Disconnected', 'info');
      console.log('Problems');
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

  //———————— UI HELPERS ————————
  addCallLog(status, duration) {
    const to = document.getElementById('dialNumber').value || 'Incoming';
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

  log(id, msg, type = 'info') {
    const area = document.getElementById(id);
    //Duplicate log to registration area if exists
    const area2 = document.getElementById('regLog')
    const dailerArea = document.getElementById('dialerLog');
    if (!area) return;

    const colorMap = {
      'info': 'primary',
      'success': 'success',
      'error': 'danger',
      'warning': 'warning'
    };

    const div = document.createElement('div');
    div.innerHTML = `<small>[${new Date().toLocaleTimeString()}]</small> <span class="text-${colorMap[type] || 'info'}">${msg}</span>`;
    area.appendChild(div);
    area.scrollTop = area.scrollHeight;
    //console.log(area);
    if (area2) {
      area2.appendChild(div.cloneNode(true));
      area2.scrollTop = area2.scrollHeight;
    }
    if (dailerArea) {
      dailerArea.appendChild(div.cloneNode(true));
      dailerArea.scrollTop = dailerArea.scrollHeight;
    }
    //console.log(`[SignalWire] ${msg}`);
    console.log(`[SignalWire] ${msg}`);
  }

  makeCallForCampaign(number, eventHandlers = {}) {
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(localStream => {
        const domain = document.getElementById('swSipAddress')?.value?.split('@')[1] || this.defaultDomain || 'kwikster987-85f1d0b77e42.sip.signalwire.com';
        const sipUri = `sip:${number}@${domain}`;

        console.log('[SignalWire] Campaign dialing:', sipUri);

        const session = this.ua.call(sipUri, {
          mediaConstraints: { audio: true, video: false },
          mediaStream: localStream,
          pcConfig: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' }
            ]
          },
          eventHandlers: eventHandlers
        });

        this.session = session;
        return session;
      })
      .catch(err => {
        console.error('[SignalWire] Campaign call failed to get mic:', err);
        throw err;
      });
  }

  showScreen(id) {
    document.querySelectorAll('#providerScreen, #registerScreen, #signalwireScreen, #dialerScreen')
      .forEach(s => s.classList.add('d-none'));
    const screen = document.getElementById(id);
    if (screen) screen.classList.remove('d-none');
  }
}

// Export class only - instances managed by WebPhoneManager
window.SignalWireSIP = SignalWireSIP;
console.log('[SignalWire] Class exported - use WebPhoneManager to create instances');
