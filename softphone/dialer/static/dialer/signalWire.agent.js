// // 🔥 AGENT-ONLY SignalWire SIP (INCOMING ONLY - NO OUTGOING)
// // This file is ONLY for agent dashboard
// // NO campaign, NO makeCall, NO hardReset - PURE RECEIVER

// class SignalWireAgent {
//     constructor() {
//         this.role = 'agent';
//         this.ua = null;
//         this.session = null;
//         this.remoteAudio = null;

//         console.log('[AGENT] 🎯 Agent-only SIP instance created (INCOMING ONLY)');
//     }

//     setupAudio() {
//         this.remoteAudio = document.getElementById('remoteAudio');
//         if (!this.remoteAudio) {
//             this.remoteAudio = document.createElement('audio');
//             this.remoteAudio.id = 'remoteAudio';
//             this.remoteAudio.autoplay = true;
//             this.remoteAudio.volume = 1.0;
//             this.remoteAudio.playsInline = true;
//             document.body.appendChild(this.remoteAudio);
//         }
//     }

//     async connect(params) {
//         const username = params?.username;
//         const password = params?.password;
//         const sipAddress = params?.sipAddress;

//         if (!username || !password || !sipAddress) {
//             console.error('[AGENT] Missing SIP credentials');
//             return;
//         }

//         const domainMatch = sipAddress.match(/@(.+)/);
//         if (!domainMatch) {
//             console.error('[AGENT] Invalid SIP Address format');
//             return;
//         }

//         const domain = domainMatch[1];
//         const wsUrl = `wss://${domain}`;

//         console.log('[AGENT] Connecting to SignalWire...');

//         if (this.ua) {
//             this.ua.stop();
//             this.ua = null;
//         }

//         const socket = new JsSIP.WebSocketInterface(wsUrl);

//         const config = {
//             sockets: [socket],
//             uri: `sip:${username}@${domain}`,
//             password: password,
//             register: true,
//             session_timers: false,
//             user_agent: 'SignalWire Agent (Incoming Only)',
//             register_expires: 600,
//             ice_servers: [
//                 { urls: ['stun:stun.l.google.com:19302'] },
//                 { urls: ['stun:stun1.l.google.com:19302'] },
//                 { urls: ['stun:stun.signalwire.com:3478'] }
//             ]
//         };

//         try {
//             this.ua = new JsSIP.UA(config);

//             this.ua.on('connected', () => {
//                 console.log('[AGENT] ✓ Connected to SignalWire');
//             });

//             this.ua.on('disconnected', () => {
//                 // 🔥 PATCH 5: Don't interfere with active calls during REFER
//                 if (this.session && !this.session.isEnded()) {
//                     console.warn('[AGENT] Ignoring disconnect during active call');
//                     return;
//                 }
//                 console.log('[AGENT] UA disconnected');
//             });

//             this.ua.on('registered', () => {
//                 console.log('[AGENT] ✓ SIP registered successfully');
//                 window.agentSoftphone = this;

//                 // 🔥 CRITICAL: Verify ONLY 1 handler exists
//                 const handlerCount = this.ua._events?.newRTCSession?.length || 0;
//                 console.log(`[AGENT] 🔍 newRTCSession handlers: ${handlerCount}`);
//                 if (handlerCount !== 1) {
//                     console.error(`❌ CRITICAL: Expected 1 handler, got ${handlerCount}! REFER will fail!`);
//                 } else {
//                     console.log('[AGENT] ✅ Single handler confirmed - REFER will work');
//                 }
//             });

//             this.ua.on('registrationFailed', e => {
//                 console.error('[AGENT] ✗ Registration failed:', e.cause);
//             });

//             // 🔥 SINGLE HANDLER - INCOMING ONLY
//             this.ua.on('newRTCSession', e => {
//                 const session = e.session;

//                 // ❌ REJECT outgoing sessions (agent = receiver only)
//                 if (session.direction !== 'incoming') {
//                     console.warn('[AGENT] ⚠ Ignoring non-incoming session');
//                     return;
//                 }

//                 console.log('🎯 [AGENT] Incoming transferred call CAUGHT!');
//                 this._handleIncoming(session);
//             });

//             this.ua.start();
//         } catch (err) {
//             console.error('[AGENT] ✗ Connection error:', err.message);
//         }
//     }

//     _handleIncoming(session) {
//         const number = session.remote_identity.uri.user || 'Unknown';

//         console.log('🎯 [AGENT] Incoming transferred call CAUGHT!');
//         console.log('[AGENT] Customer number:', number);
//         console.log('[AGENT] Session ID:', session.id);

//         // Update modal content
//         const modal = document.getElementById('transferModal');
//         const numberEl = document.getElementById('transferNumber');

//         if (numberEl) numberEl.textContent = number;

//         // 🔥 PATCH 3: FORCE SHOW MODAL (robust method)
//         this._showAgentModal(modal);

//         // 🔥 PATCH 1: ANSWER ON PROGRESS (NOT IMMEDIATELY)
//         // This prevents INVALID_STATE_ERROR for REFER calls
//         let answered = false; // 🔥 CRITICAL GUARD

//         session.on('progress', async () => {
//             if (answered) return;
//             answered = true;

//             console.log('[AGENT] Answering on progress (SAFE)');

//             try {
//                 const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });

//                 session.answer({
//                     mediaConstraints: { audio: true, video: false },
//                     mediaStream: stream
//                 });

//                 // Play beep
//                 setTimeout(() => {
//                     const beep = document.getElementById('transferBeep');
//                     if (beep) {
//                         beep.play()
//                             .then(() => console.log('[AGENT] Beep played'))
//                             .catch(e => console.warn('[AGENT] Beep play failed', e));
//                     }
//                 }, 300);

//                 this._bindSession(session, modal);

//             } catch (err) {
//                 console.error('[AGENT] Mic error:', err);
//                 alert('Microphone permission denied');
//                 session.terminate();
//                 this._hideModal(modal);
//             }
//         });

//         // Handle session failures before progress
//         session.on('failed', (e) => {
//             if (!answered) {
//                 console.log('[AGENT] Call failed before answer:', e.cause);
//                 this._hideModal(modal);
//             }
//         });
//     }

//     // 🔥 PATCH 3: FORCE MODAL SHOW (MANDATORY FIX)
//     _showAgentModal(modal) {
//         if (!modal) return;

//         // Force clean state
//         modal.classList.remove('fade');
//         modal.style.display = 'block';
//         modal.removeAttribute('aria-hidden');
//         modal.setAttribute('aria-modal', 'true');
//         modal.classList.add('show');

//         document.body.classList.add('modal-open');

//         // Remove old backdrops
//         document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());

//         // Create new backdrop
//         const backdrop = document.createElement('div');
//         backdrop.className = 'modal-backdrop fade show';
//         document.body.appendChild(backdrop);

//         console.log('[AGENT] ✅ Transfer modal FORCE shown');
//     }

//     _bindSession(session, modal) {
//         // 🔥 PATCH 2: HARD BLOCK DOUBLE ANSWER (MANDATORY)
//         if (session._answeredOnce) {
//             console.warn('[AGENT] Duplicate bind blocked');
//             return;
//         }
//         session._answeredOnce = true;

//         this.session = session;

//         session.on('accepted', () => {
//             console.log('[AGENT] Call accepted');
//         });

//         session.on('confirmed', () => {
//             console.log('[AGENT] Call confirmed');
//         });

//         // 🔥 PATCH 4: FIX AUDIO (WHY AGENT CAN'T HEAR CUSTOMER)
//         session.on('peerconnection', (e) => {
//             const pc = e.peerconnection;

//             pc.ontrack = (event) => {
//                 const stream = event.streams[0];
//                 if (!this.remoteAudio) {
//                     this.setupAudio();
//                 }

//                 this.remoteAudio.srcObject = stream;
//                 this.remoteAudio.muted = false;

//                 this.remoteAudio.play()
//                     .then(() => console.log('[AGENT] 🔊 Audio playing'))
//                     .catch(() => {
//                         console.warn('[AGENT] Autoplay blocked, waiting for user interaction');
//                         document.body.addEventListener('click', () => {
//                             this.remoteAudio.play()
//                                 .then(() => console.log('[AGENT] 🔊 Audio playing after user interaction'))
//                                 .catch(e => console.error('[AGENT] Audio play failed:', e));
//                         }, { once: true });
//                     });
//             };
//         });

//         session.on('ended', () => {
//             console.log('[AGENT] Call ended');
//             this._cleanupCall(modal);
//         });

//         session.on('failed', (e) => {
//             console.log('[AGENT] Call failed:', e.cause);
//             this._cleanupCall(modal);
//         });

//         // Hangup button
//         const hangupBtn = document.getElementById('agentHangup');
//         if (hangupBtn) {
//             hangupBtn.onclick = () => {
//                 console.log('[AGENT] Hangup button clicked');
//                 try {
//                     if (session && !session.isEnded()) {
//                         session.terminate();
//                     }
//                 } catch (e) {
//                     console.error('[AGENT] Hangup error', e);
//                 }
//             };
//         }
//     }

//     _cleanupCall(modal) {
//         console.log('[AGENT] Cleaning up call...');

//         // Hide modal
//         this._hideModal(modal);

//         // Clear session reference
//         this.session = null;

//         // Notify backend that agent is free
//         this._notifyAgentFree();

//         console.log('[AGENT] ✅ Ready for next call');
//     }

//     _hideModal(modal) {
//         if (!modal) return;

//         // Remove show class and hide
//         modal.classList.remove('show');
//         modal.style.display = 'none';
//         modal.setAttribute('aria-hidden', 'true');
//         modal.removeAttribute('aria-modal');

//         // Remove modal-open from body
//         document.body.classList.remove('modal-open');

//         // Remove all backdrops
//         document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());

//         console.log('[AGENT] Modal hidden');
//     }

//     _notifyAgentFree() {
//         fetch('/api/agent-free/', {
//             method: 'POST',
//             headers: {
//                 'Content-Type': 'application/json',
//                 'X-CSRFToken': this._getCookie('csrftoken')
//             },
//             body: JSON.stringify({
//                 agent: document.querySelector('[data-agent-username]')?.dataset?.agentUsername || 'unknown'
//             })
//         }).then(r => r.json())
//             .then(data => console.log('[AGENT] Backend notified: agent free', data))
//             .catch(e => console.error('[AGENT] Failed to notify backend', e));
//     }

//     _getCookie(name) {
//         let cookieValue = null;
//         if (document.cookie && document.cookie !== '') {
//             const cookies = document.cookie.split(';');
//             for (let i = 0; i < cookies.length; i++) {
//                 const cookie = cookies[i].trim();
//                 if (cookie.substring(0, name.length + 1) === (name + '=')) {
//                     cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
//                     break;
//                 }
//             }
//         }
//         return cookieValue;
//     }

//     disconnect() {
//         if (this.ua) {
//             this.ua.stop();
//             console.log('[AGENT] Disconnected');
//         }
//     }

//     hangUp() {
//         if (this.session && !this.session.isEnded()) {
//             this.session.terminate();
//         }
//     }
// }

// // Export for agent page
// window.SignalWireAgent = SignalWireAgent;
// console.log('[AGENT] 🔥 SignalWireAgent class loaded (INCOMING ONLY)');
