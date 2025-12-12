/* ===================================================================
   campaign.js
   - Excel upload (.xlsx)
   - Bootstrap modal (open/close)
   - Auto-dial campaign (SignalWire-style softphone)
   - 20s no-answer hard hangup
   - Voicemail detection (client-side, best-effort)
   - Auto next on: hangup, ended, failed, VM detect, 20s timeout
   - Lots of console logs for debugging
   =================================================================== */
window._audioContexts = [];

(function () {
  'use strict';

  /* ========== CONFIG ========== */
  const ANSWER_TIMEOUT_MS = 20_000;     // 20 seconds no-answer timeout
  const VM_LISTEN_SECONDS = 3;          // seconds to listen after answer for VM detection
  const NEXT_DELAY_MS = 700;            // delay before next dial (ms)
  const SESSION_POLL_INTERVAL = 200;    // polling interval to detect session (ms)

  // global queue/state
  window.campaignQueue = window.campaignQueue || [];
  window.campaignRunning = false;

  // logging helpers
  function log(...args) { console.log('%c[CAMPAIGN]', 'color:#0b5;font-weight:700', ...args); }
  function warn(...args) { console.warn('%c[CAMPAIGN]', 'color:#b60;font-weight:700', ...args); }
  function error(...args) { console.error('%c[CAMPAIGN]', 'color:#b00;font-weight:700', ...args); }

  // Helper: Get Cookie
  function getCookie(name) {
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

  // PATCH 7: Admin -> Agent transfer trigger
  function onHumanAnswered(session) {
    const callId = session.id || session.call_id || (session.request ? session.request.call_id : null);
    const remoteUser = session.remote_identity ? session.remote_identity.uri.user : 'unknown';

    // Example payload - adjust agent username as needed or make dynamic
    const payload = {
      agent: 'john', // TODO: Make this dynamic if needed
      call_id: callId,
      from: remoteUser,
      to: session.local_identity ? session.local_identity.uri.user : 'admin'
    };

    log('Human answered - triggering transfer', payload);

    fetch('/api/transfer/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': getCookie('csrftoken')
      },
      body: JSON.stringify(payload)
    }).then(r => r.json()).then(resp => {
      log('Transfer request response:', resp);
    }).catch(err => {
      error('Transfer request failed:', err);
    });
  }

  // tiny DOM helper
  const $ = id => document.getElementById(id);

  // normalize numbers from excel rows
  function normalizeNumber(n) {
    if (!n) return null;
    n = String(n).trim().replace(/[\s()\-]/g, '');
    return (/^\+?\d{6,15}$/.test(n)) ? n : null;
  }

  // waitFor DOM element helper
  function waitFor(selector, cb, ms = 150) {
    const el = document.querySelector(selector);
    if (el) return cb(el);
    setTimeout(() => waitFor(selector, cb, ms), ms);
  }

  /* ========== MODAL & UI INIT ========== */
  waitFor('#campaignModal', (modalEl) => {
    waitFor('#campaignBtn', (btn) => {
      function initModal() {
        if (typeof bootstrap === 'undefined' || !bootstrap.Modal) {
          warn('Bootstrap Modal not loaded yet - retrying init in 200ms');
          return setTimeout(initModal, 200);
        }
        window.campaignModal = new bootstrap.Modal(modalEl);
        log('Bootstrap campaign modal initialized');
      }
      initModal();

      btn.addEventListener('click', () => {
        log('Campaign button clicked -> showing modal');
        if (!window.campaignModal) return setTimeout(() => window.campaignModal?.show(), 200);
        window.campaignModal.show();
      });
    });
  });

  /* ========== UI ELEMENTS & EXCEL PARSING ========== */
  waitFor('#parseCampaign', () => {
    const fileInput = $('campaignFile');
    const parseBtn = $('parseCampaign');
    const clearBtn = $('clearCampaignList');
    const listEl = $('campaignList');
    const startBtn = $('startCampaignBtn');
    const hangupBtn = $('hangupBtn');
    const callBtn = $('callBtn');
    const dialInput = $('dialNumber');

    // Parse excel into window.campaignQueue
    parseBtn.addEventListener('click', async () => {
      log('Parse & Preview clicked');
      if (!fileInput.files.length) { alert('Please choose an .xlsx file'); return; }
      try {
        const buffer = await fileInput.files[0].arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
        const numbers = rows.map(r => normalizeNumber(r[0])).filter(Boolean);
        window.campaignQueue = numbers.slice();
        listEl.innerHTML = '';

        const summary = document.createElement('li');
        summary.className = 'list-group-item list-group-item-info';
        summary.textContent = `Loaded ${numbers.length} contacts.`;
        listEl.appendChild(summary);

        numbers.slice(0, 200).forEach(n => {
          const li = document.createElement('li');
          li.className = 'list-group-item';
          li.textContent = n;
          listEl.appendChild(li);
        });

        log('Excel parsed. Contacts loaded:', numbers.length);
      } catch (e) {
        error('Excel parse error', e);
        alert('Failed to parse Excel file. See console.');
      }
    });

    clearBtn.addEventListener('click', () => {
      fileInput.value = '';
      listEl.innerHTML = '';
      window.campaignQueue = [];
      log('Campaign list cleared');
    });

    startBtn.addEventListener('click', () => {
      if (!window.campaignQueue || !window.campaignQueue.length) { alert('No contacts loaded'); return; }
      window.campaignRunning = true;
      window.campaignModal?.hide();
      log('Campaign started - dialing first contact');
      dialNext();
    });

    // If agent presses hangup during campaign -> schedule next
    hangupBtn.addEventListener('click', () => {
      if (window.campaignRunning) {
        log('Agent manual hangup detected -> scheduling next');
        setTimeout(dialNext, NEXT_DELAY_MS);
      }
    });

    // If Call button is pressed by user, ensure it triggers softphone.makeCall if available
    if (callBtn) {
      callBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.softphone && typeof window.softphone.makeCall === 'function') {
          log('User clicked Call button -> invoking softphone.makeCall()');
          window.softphone.makeCall();
        } else {
          warn('Call button pressed but window.softphone.makeCall not available');
        }
      });
    }

    /* ========== MAIN DIAL SEQUENCE ========== */

    function dialNext() {
      if (!window.campaignRunning) {
        log("Campaign not running - dialNext aborted");
        return;
      }

      if (!window.campaignQueue.length) {
        window.campaignRunning = false;
        alert("Campaign complete");
        log("Campaign complete");
        return;
      }

      // HARD RESET CALL STATE BEFORE NEW CALL
      if (window.softphone?.session) {
        log("Cleaning previous session before new call...");
        safeTerminate(window.softphone.session);
        window.softphone.session = null;
      }

      // Reset audio contexts
      if (window._audioContexts) {
        window._audioContexts.forEach(ctx => { try { ctx.close(); } catch (e) { } });
        window._audioContexts = [];
      }

      // Ensure these are local to this dialing run
      let answered = false;
      let finished = false;

      const next = window.campaignQueue.shift();
      if (dialInput) dialInput.value = next;

      log("Dialing next:", next);

      // New clean call
      try {
        if (window.softphone && typeof window.softphone.makeCall === "function") {
          window.softphone.makeCall();
        } else {
          callBtn?.click();
        }
      } catch (e) {
        warn("makeCall error, retrying via click:", e);
        callBtn?.click();
      }

      attachSessionWatcher();
    }


    let _campaign_poll_interval = null;
    function attachSessionWatcher() {
      if (_campaign_poll_interval) {
        clearInterval(_campaign_poll_interval);
        _campaign_poll_interval = null;
      }
      let tries = 0;
      _campaign_poll_interval = setInterval(() => {
        tries++;
        const session = getCurrentSession();
        if (!session) {
          if (tries % 10 === 0) log('Waiting for session object...', tries);
          if (tries > 120) {
            clearInterval(_campaign_poll_interval);
            _campaign_poll_interval = null;
            warn('No session detected after waiting -> moving to next');
            setTimeout(dialNext, NEXT_DELAY_MS);
          }
          return;
        }
        clearInterval(_campaign_poll_interval);
        _campaign_poll_interval = null;
        log('Session detected:', session);
        handleSession(session);
      }, SESSION_POLL_INTERVAL);
    }


    // get session (SignalWire-style) with fallbacks
    function getCurrentSession() {
      try {
        if (window.softphone && window.softphone.session) return window.softphone.session;
        if (window.signalwire && window.signalwire.call) return window.signalwire.call;
        if (window._signalwire_call) return window._signalwire_call;
        // last resort: find object with hangup/terminate
        for (const k of Object.keys(window)) {
          try {
            if (k === 'softphone' || k === 'signalwire' || k === '_signalwire_call') continue;
            const v = window[k];
            if (v && typeof v === 'object' && (typeof v.hangup === 'function' || typeof v.terminate === 'function')) {
              return v;
            }
          } catch (e) { }
        }
      } catch (e) { console.error('getCurrentSession error', e); }
      return null;
    }



    function safeTerminate(session) {
      try {
        log("SAFE TERMINATE: Trying all termination paths...");

        if (!session) return;

        // Hard stop all audio tracks
        try {
          const pc = session._pc || session.pc || session.peerConnection;
          if (pc) {
            pc.getReceivers().forEach(r => r.track && r.track.stop());
            pc.getSenders().forEach(s => s.track && s.track.stop());
            pc.close && pc.close();
          }
        } catch (e) {
          warn("Audio track cleanup error:", e);
        }

        // Try all known termination functions
        try { session.hangup && session.hangup(); } catch (e) { }
        try { session.terminate && session.terminate(); } catch (e) { }
        try { session.disconnect && session.disconnect(); } catch (e) { }
        try { session.end && session.end(); } catch (e) { }
        try { session.dispose && session.dispose(); } catch (e) { }

        // Kill audio contexts if any
        if (window._audioContexts) {
          window._audioContexts.forEach(ctx => { try { ctx.close(); } catch (e) { } });
          window._audioContexts = [];
        }

        log("SAFE TERMINATE COMPLETE.");
      } catch (e) {
        warn("safeTerminate exception:", e);
      }
    }

    // +++++++++++++++++++++++++++++++++++++++++++++++++++++++++

    // safer calls termination
    // function safeTerminate(session) {
    //   try {
    //     if (!session) return;
    //     (session.hangup && typeof session.hangup === 'function') && session.hangup();
    //     (session.terminate && typeof session.terminate === 'function') && session.terminate();
    //     (session.disconnect && typeof session.disconnect === 'function') && session.disconnect();
    //     (session.end && typeof session.end === 'function') && session.end();
    //     log('safeTerminate attempted');
    //   } catch (e) { warn('safeTerminate exception', e); }
    // }




    // +++++++++++++++++++++++++++++++++++++++++
    // handle a detected session (attach events, start 20s timeout, VM detect)
    function handleSession(session) {
      const tag = Math.random().toString(36).slice(2, 8);
      log(`handleSession[${tag}] starting`);

      let answered = false;
      let finished = false;
      let answerTimer = null;

      // start hard 20s no-answer timer immediately
      answerTimer = setTimeout(() => {
        if (!answered && !finished) {
          warn(`handleSession[${tag}] no-answer timeout reached -> force hangup`);
          safeTerminate(session);
          finished = true;
          setTimeout(dialNext, NEXT_DELAY_MS);
        }
      }, ANSWER_TIMEOUT_MS);
      log(`handleSession[${tag}] started hard ${ANSWER_TIMEOUT_MS}ms timer`);

      // attach events flexibly
      attachEvent(session, 'accepted', onAccepted);
      attachEvent(session, 'connected', onAccepted);
      attachEvent(session, 'active', onAccepted);
      attachEvent(session, 'progress', () => log(`handleSession[${tag}] event: progress`));
      attachEvent(session, 'ringing', () => log(`handleSession[${tag}] event: ringing`));

      // ended / failed - proceed next
      attachEvent(session, 'ended', () => {
        if (finished) return;
        finished = true;
        clearTimeout(answerTimer);
        log(`handleSession[${tag}] event: ended -> next`);
        setTimeout(dialNext, NEXT_DELAY_MS);
      });

      attachEvent(session, 'failed', () => {
        if (finished) return;
        finished = true;
        clearTimeout(answerTimer);
        log(`handleSession[${tag}] event: failed -> next`);
        setTimeout(dialNext, NEXT_DELAY_MS);
      });

      // fallback: detect remote audio stream presence -> treat as answer
      const audioPoll = setInterval(async () => {
        try {
          const rms = await computeRemoteAudioRmsForSession(session, 180);
          if (rms > 0.02 && !answered) { // threshold tuned to detect remote audio presence
            log(`handleSession[${tag}] audio-based answer detected (rms=${rms.toFixed(4)}) -> accepted`);
            onAccepted();
          }
        } catch (e) { /* ignore */ }
      }, 500);

      async function onAccepted() {
        if (answered || finished) return;
        answered = true;
        clearTimeout(answerTimer);
        clearInterval(audioPoll);
        log(`handleSession[${tag}] accepted/connected`);

        // Run voicemail detection (best-effort)
        try {
          log(`handleSession[${tag}] running voicemail detection (${VM_LISTEN_SECONDS}s)`);
          const vm = await detectVoicemail(session, { listenSeconds: VM_LISTEN_SECONDS });
          log(`handleSession[${tag}] voicemail detect =>`, vm);
          if (vm) {
            warn(`handleSession[${tag}] voicemail detected -> terminating and next`);
            safeTerminate(session);
            finished = true;
            setTimeout(dialNext, NEXT_DELAY_MS);
            return;
          } else {
            log(`handleSession[${tag}] human likely -> keeping call`);
            // do not auto-dial next; rely on ended/failed/hangup to trigger next

            // Trigger Admin Transfer
            onHumanAnswered(session);
          }
        } catch (e) {
          warn(`handleSession[${tag}] voicemail detection error`, e);
          // proceed without VM action
        }
      }

      // expose last session for debug
      window._campaign_debug = window._campaign_debug || {};
      window._campaign_debug.lastSession = session;
      window._campaign_debug.getSession = () => session;
    } // end handleSession

    // attach event in several ways depending on wrapper shape
    function attachEvent(obj, eventName, handler) {
      try {
        if (!obj) return;
        if (typeof obj.on === 'function') { obj.on(eventName, handler); log('attachEvent via .on', eventName); return; }
        if (typeof obj.addEventListener === 'function') { obj.addEventListener(eventName, handler); log('attachEvent via addEventListener', eventName); return; }
        if (typeof obj.addListener === 'function') { obj.addListener(eventName, handler); log('attachEvent via addListener', eventName); return; }
        const prop = 'on' + eventName;
        if (prop in obj) {
          try { obj[prop] = handler; log('attachEvent via prop', prop); return; } catch (e) { }
        }
      } catch (e) { console.warn('attachEvent error', e); }
    }

    /* ========== AUDIO UTILITIES ========== */

    function findRemoteAudioTrack(session) {
      try {
        // check session peerConnection shapes
        const pc = session._pc || session.pc || session.peerConnection || (session.sessionDescriptionHandler && session.sessionDescriptionHandler.peerConnection) || session.getPeerConnection?.();
        if (pc && typeof pc.getReceivers === 'function') {
          const receivers = pc.getReceivers();
          const audioReceiver = receivers.find(r => r && r.track && r.track.kind === 'audio');
          if (audioReceiver && audioReceiver.track) return audioReceiver.track;
        }

        // fallback - check remoteStream properties
        if (session.remoteStream && session.remoteStream.getAudioTracks) {
          const at = session.remoteStream.getAudioTracks();
          if (at && at.length) return at[0];
        }
        if (session._remoteStream && session._remoteStream.getAudioTracks) {
          const at = session._remoteStream.getAudioTracks();
          if (at && at.length) return at[0];
        }

        // fallback - session.media.remote
        if (session.media && session.media.remote && session.media.remote.getAudioTracks) {
          const at = session.media.remote.getAudioTracks();
          if (at && at.length) return at[0];
        }

        // older API: pc.getRemoteStreams()
        if (pc && typeof pc.getRemoteStreams === 'function') {
          const streams = pc.getRemoteStreams();
          if (streams && streams.length) {
            const tracks = streams[0].getAudioTracks();
            if (tracks && tracks.length) return tracks[0];
          }
        }
      } catch (e) {
        console.warn('findRemoteAudioTrack error', e);
      }
      return null;
    }

    // compute RMS quickly over a short period (timeoutMs)
    function computeRemoteAudioRmsForSession(session, timeoutMs = 200) {
      return new Promise((resolve) => {
        try {
          const track = findRemoteAudioTrack(session);
          if (!track) return resolve(0);
          const stream = new MediaStream([track]);
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 2048;
          src.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          let sum = 0, count = 0;
          const start = performance.now();

          function step() {
            analyser.getByteTimeDomainData(data);
            let s = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i] - 128) / 128;
              s += v * v;
            }
            const rms = Math.sqrt(s / data.length);
            sum += rms; count++;
            if (performance.now() - start < timeoutMs) requestAnimationFrame(step);
            else {
              try { src.disconnect(); analyser.disconnect(); ctx.close(); } catch (e) { }
              resolve(sum / Math.max(1, count));
            }
          }
          step();
        } catch (e) {
          resolve(0);
        }
      });
    }

    // voicemail detection: analyze rms + zero-cross for 'VM' pattern
    function detectVoicemail(session, opts = { listenSeconds: VM_LISTEN_SECONDS }) {
      const listenSeconds = opts.listenSeconds || VM_LISTEN_SECONDS;
      return new Promise(async (resolve) => {
        try {
          const track = findRemoteAudioTrack(session);
          if (!track) {
            log('detectVoicemail: no audio track found -> cannot detect');
            return resolve(false);
          }
          log('detectVoicemail: audio track found -> listening for', listenSeconds, 's');
          const stream = new MediaStream([track]);
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 2048;
          src.connect(analyser);
          const buffer = new Uint8Array(analyser.fftSize);
          const samples = [];
          const start = performance.now();

          function sampleLoop() {
            analyser.getByteTimeDomainData(buffer);
            let sum = 0, zc = 0;
            for (let i = 0; i < buffer.length; i++) {
              const v = (buffer[i] - 128) / 128;
              sum += v * v;
              if (i > 0) {
                const prev = (buffer[i - 1] - 128) / 128;
                if ((v > 0) !== (prev > 0)) zc++;
              }
            }
            const rms = Math.sqrt(sum / buffer.length);
            samples.push({ t: performance.now() - start, rms, zc });
            if (performance.now() - start < listenSeconds * 1000) requestAnimationFrame(sampleLoop);
            else {
              try { src.disconnect(); analyser.disconnect(); ctx.close(); } catch (e) { }
              const avgAll = samples.reduce((a, b) => a + b.rms, 0) / samples.length;
              const firstHalf = samples.filter(s => s.t < (listenSeconds * 1000) / 2);
              const avgFirst = firstHalf.reduce((a, b) => a + b.rms, 0) / Math.max(1, firstHalf.length);
              const zcVals = samples.map(s => s.zc);
              const zcMean = zcVals.reduce((a, b) => a + b, 0) / Math.max(1, zcVals.length);
              const zcVar = zcVals.reduce((a, b) => a + Math.abs(b - zcMean), 0) / Math.max(1, zcVals.length);

              log('VM stats -> avgFirst:', avgFirst.toFixed(4), 'avgAll:', avgAll.toFixed(4), 'zcVar:', zcVar.toFixed(2));

              // heuristics:
              const silenceThreshold = 0.02;  // quiet -> possible greeting silence
              const steadyThreshold = 0.11;   // steady/strong -> recorded voice
              const initialSilence = avgFirst < silenceThreshold && avgAll > silenceThreshold * 1.8;
              const steadyHigh = avgAll > steadyThreshold && zcVar < 20;
              const likelyVm = initialSilence || steadyHigh;
              log('VM decision ->', { initialSilence, steadyHigh, likelyVm });

              resolve(Boolean(likelyVm));
            }
          }
          sampleLoop();
        } catch (e) {
          warn('detectVoicemail error', e);
          resolve(false);
        }
      });
    }

    /* Expose debug helpers */
    window._campaign_debug = window._campaign_debug || {};
    window._campaign_debug.findRemoteAudioTrack = findRemoteAudioTrack;
    window._campaign_debug.computeRemoteAudioRms = computeRemoteAudioRmsForSession;
    window._campaign_debug.detectVoicemail = detectVoicemail;
    window._campaign_debug.getCurrentSession = getCurrentSession;
    window._campaign_debug.queue = () => window.campaignQueue;

  }); // waitFor parseCampaign end

})(); // IIFE end