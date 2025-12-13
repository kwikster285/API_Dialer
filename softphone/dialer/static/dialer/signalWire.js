// SignalWire SIP Integration using JsSIP 
// - Don't merge with app.js, standalone file
// - Requires JsSIP library to be included in HTML


window.agentState = {
  busy: false,
  transferQueue: []
};

// ✅ PATCH 4: Agent BUSY protection
window.AGENT_BUSY = false;

window.getActiveSession = function () {
  return window.agentSoftphone?.session || window.adminSoftphone?.session || window.softphone?.session || null;
};

// HARD RESET removed - use cleanupAfterCall() for safe cleanup
// Only use hard reset on browser refresh or fatal errors, not during normal call flow

class SignalWireSIP {
  constructor() {
    this.ua = null;
    this.session = null;
    this.callStart = null;
    this.params = {};
    this.logs = [];
    this.providerName = 'SignalWire';

    // DO NOT auto-assign to window.softphone here
    // Let agent-init.js or app.js handle singleton creation
    console.log('[SignalWire] Instance created');

    this.remoteAudio = null;
    this.audioIndicator = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 3;
    this.init();
  }


  init() {
    this.setupAudio();
    this.bindUI();
    this.showScreen('providerScreen');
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

    // Reading bindUI logic to debug missing form fields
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
      el.addEventListener('click', () => this.showConfigForm());
    });

    // Connect button
    const connectBtn = document.getElementById('swConnectBtn');
    if (connectBtn) connectBtn.addEventListener('click', () => this.connect());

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
    this.showScreen('signalwireScreen');
    document.getElementById('providerTitle').textContent = 'SignalWire Setup';
  }

  connect() {
    // Get credentials from form
    const username = document.getElementById('swUsername').value.trim();
    const password = document.getElementById('swPassword').value.trim();
    const sipAddress = document.getElementById('swSipAddress').value.trim();

    if (!username || !password || !sipAddress) {
      return this.log('swRegLog', 'Please fill in all fields', 'error');
    }

    const domainMatch = sipAddress.match(/@(.+)/);
    if (!domainMatch) {
      return this.log('swRegLog', 'Invalid SIP Address format', 'error');
    }
    const domain = domainMatch[1];
    const wsUrl = `wss://${domain}`;

    this.log('swRegLog', 'Connecting to SignalWire...', 'info');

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
      user_agent: 'SignalWire WebRTC Softphone v1.0',
      register_expires: 600,
      ice_servers: [
        { urls: ['stun:stun.l.google.com:19302'] },
        { urls: ['stun:stun1.l.google.com:19302'] },
        { urls: ['stun:stun.signalwire.com:3478'] }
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
        const cp = document.getElementById('currentProvider');
        if (cp) cp.textContent = 'SignalWire';
        this.showScreen('dialerScreen');
        this.enableCallButton();
      });

      this.ua.on('unregistered', () => {
        this.log('swRegLog', 'Session expired', 'warning');
        this.handleSessionExpired();
      });

      this.ua.on('registrationFailed', e => {
        this.log('swRegLog', `✗ Registration failed: ${e.cause || 'Check credentials'}`, 'error');
        this.updateConnBadge('Failed', 'bg-danger');
      });

      this.ua.on('newRTCSession', e => {
        const sess = e.session;
        const from = sess.remote_identity.uri.user;
        this.session = sess;

        // Enhanced logging for agent debugging
        console.log(`[AGENT] ${sess.direction === 'incoming' ? 'Incoming INVITE' : 'Outgoing call'} from:`, from);
        this.log('swRegLog', `${sess.direction === 'incoming' ? 'Incoming' : 'Outgoing'} call`, 'info');

        this.session._startTime = Date.now();
        this.setupSessionEvents(this.session);

        if (sess.direction === 'incoming') {
          console.log('[AGENT] Incoming transferred call');

          if (window.agentState.busy) {
            console.log('[AGENT] Busy -> Queueing call');
            window.agentState.transferQueue.push(sess);
            return;
          }

          autoAnswerTransferredCall(sess);
          return;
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
      // ✅ PATCH 4: Set agent busy
      window.AGENT_BUSY = true;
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

      // Determine status BEFORE cleanup
      const isIncoming = (sess.direction === 'incoming');

      // AGENT SPECIFIC CLEANUP (Queue Logic)
      if (isIncoming) {
        console.log("[AGENT] Call ended");
        window.agentState.busy = false;
        window.AGENT_BUSY = false;

        if (this.remoteAudio && this.remoteAudio.srcObject) {
          this.remoteAudio.srcObject.getTracks().forEach(t => t.stop());
          this.remoteAudio.srcObject = null;
        }

        if (window.agentState.transferQueue.length > 0) {
          const next = window.agentState.transferQueue.shift();
          console.log("[AGENT] Picking up next call from queue");
          autoAnswerTransferredCall(next);
        }
      }

      // clean session reference
      try { sess = null; } catch (e) { }

      // Ensure endCall has correct start time for duration calc (if not set by makeCall)
      if (!this.callStart && started) {
        this.callStart = started;
      }

      // PATCH 7: Correct log status for Agents
      const status = isIncoming ? 'Transferred' : 'Ended';
      this.endCall(status);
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
    // Safe cleanup
    this.cleanupAfterCall();
  }

  endCall(status = 'Ended') {
    const duration = this.callStart ? Math.round((Date.now() - this.callStart) / 1000) : 0;
    this.addCallLog(status, duration);
    this.updateStatus('Ready');
    this.callStart = null;
    this.enableCallButton();

    // Hide audio indicator
    if (this.audioIndicator) this.audioIndicator.style.display = 'none';

    // Safe cleanup
    this.cleanupAfterCall();
  }

  cleanupAfterCall() {
    if (this.remoteAudio && this.remoteAudio.srcObject) {
      this.remoteAudio.srcObject.getTracks().forEach(t => t.stop());
      this.remoteAudio.srcObject = null;
    }
    this.session = null;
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

// Initialize and export
window.SignalWireSIP = SignalWireSIP;
// Removed: window.softphone = new SignalWireSIP(); - Handled by agent-init.js for Agents or inline for Admin


// Helper for Agent Auto-Answer - STATE-SAFE VERSION
// Helper for Agent Auto-Answer (PATCH 3 & 5)
// Helper for Agent Auto-Answer (PATCH 5)
function autoAnswerTransferredCall(sess) {
  if (sess._autoAnswered) return;
  sess._autoAnswered = true;

  // ✅ PATCH 5: Prevent answering if state is invalid (Terminated/Communicating)
  if (sess.isEnded() || sess.isEstablished()) {
    console.warn("Skipping auto-answer: session already ended/established");
    return;
  }

  navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => {
      sess.answer({
        mediaConstraints: { audio: true, video: false },
        mediaStream: stream
      });

      sess.connection.ontrack = e => {
        const audio = document.getElementById('remoteAudio');
        audio.srcObject = e.streams[0];
        audio.play();
      };

      // 🔔 Beep
      setTimeout(() => {
        document.getElementById('transferBeep')?.play();
      }, 300);

      // UI
      document.getElementById('dialNumber').value =
        sess.remote_identity.uri.user;
      document.getElementById('callStatus').innerText = 'Connected';
      window.agentState.busy = true;
      window.AGENT_BUSY = true;
    })
    .catch(e => {
      console.error("Auto answer failed", e);
    });
}