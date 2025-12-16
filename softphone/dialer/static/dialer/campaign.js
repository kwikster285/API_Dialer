// campaign.js — robust campaign loop with 20s per-call timeout, per-call logs, AMD handling & transfer
// ✅ PATCH 2: Dependencies: window.adminSoftphone (ISOLATED admin SignalWireSIP instance), getCookie for CSRF

// Helper function for CSRF token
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

class CampaignRunner {
  constructor(contacts = [], agentToUse = null) {
    this.queue = contacts.slice(); // phone numbers strings
    this.running = false;
    this.current = null; // CallItem
    this.agent = agentToUse; // agent username or sip user to transfer to
    this.logs = []; // per-call logs
    this.defaultTimeout = 20000; // 20 seconds
    this.amdEnabled = true; // try provider AMD if available
    console.log('[CAMPAIGN] Campaign runner created');
  }

  async start() {
    // 🚀 HARD PATCH 4: Campaign Safety - ADMIN ONLY
    const sip = window.adminSoftphone;

    if (!sip || !sip.ua || !sip.ua.isRegistered()) {
      console.error('[CAMPAIGN] Admin SIP not ready');
      alert('❌ Admin SIP not connected or not registered.\n\nPlease connect SignalWire first.');
      return;
    }

    console.log('[CAMPAIGN] ✓ Admin SIP verified and registered');
    console.log('[CAMPAIGN] Starting campaign with', this.queue.length, 'contacts');
    this.running = true;
    this._next();
  }

  stop() {
    this.running = false;
    if (this.current && this.current.session) {
      try { this.current.session.terminate(); } catch (e) { }
    }
  }

  _next() {
    if (!this.running) return;
    if (this.queue.length === 0) {
      console.log('Campaign finished — queue empty');
      this.running = false;
      this._resetUI();
      alert('Campaign Finished!');
      return;
    }

    const num = this.queue.shift();
    this._dial(num);
  }

  _dial(number) {
    // Update Admin UI to show we are dialing
    const dialInput = document.getElementById('dialNumber');
    if (dialInput) dialInput.value = number;

    const statusEl = document.getElementById('callStatus');
    if (statusEl) {
      statusEl.textContent = `Dialing ${number}... (Campaign)`;
      statusEl.className = 'text-primary fw-bold fs-5';
    }

    const callItem = {
      number,
      startedAt: Date.now(),
      connectedAt: null,
      endedAt: null,
      durationSec: 0,
      session: null,
      status: 'dialing'
    };

    this.current = callItem;
    this._createCall(callItem);
  }

  _createCall(callItem) {
    const num = callItem.number;
    console.log('[CAMPAIGN] Dialing', num);

    // Prepare event handlers
    const eventHandlers = {
      'connecting': () => {
        callItem.status = 'connecting';
        this._log(callItem, 'connecting');
        this._updateUIStatus('Connecting...', 'text-warning');
      },
      'progress': () => {
        callItem.status = 'ringing';
        this._log(callItem, 'ringing');
        this._updateUIStatus('Ringing...', 'text-primary');
      },
      'accepted': () => {
        callItem.status = 'accepted';
        callItem.connectedAt = Date.now();
        this._log(callItem, 'accepted');
        this._updateUIStatus('Connected (Campaign)', 'text-success');
        // stop 20s timeout timer if connected
        if (callItem._timeoutTimer) clearTimeout(callItem._timeoutTimer);
      },
      'confirmed': () => {
        // fully established
        this._log(callItem, 'confirmed');
      },
      'failed': (e) => {
        callItem.status = 'failed';
        callItem.endedAt = Date.now();
        callItem.durationSec = Math.round((callItem.endedAt - (callItem.connectedAt || callItem.startedAt)) / 1000);
        this._log(callItem, `failed: ${e?.cause || 'unknown'}`);
        this._updateUIStatus(`Failed: ${e?.cause || 'Call Failed'}`, 'text-danger');
        this._finalizeCall(callItem);
      },
      'ended': (e) => {
        callItem.status = callItem.status === 'accepted' ? 'ended' : callItem.status;
        callItem.endedAt = Date.now();
        callItem.durationSec = Math.round((callItem.endedAt - (callItem.connectedAt || callItem.startedAt)) / 1000);
        this._log(callItem, `ended`);
        this._updateUIStatus('Call Ended', 'text-secondary');
        this._finalizeCall(callItem);
      }
    };

    // ✅ PATCH 2: Use window.adminSoftphone
    const sip = window.adminSoftphone;
    if (!sip || !sip.ua) {
      console.error('[CAMPAIGN] Admin SIP not ready');
      this._log(callItem, 'ERROR: Admin SIP not ready');
      return;
    }

    sip.makeCallForCampaign(num, eventHandlers)
      .then(session => {
        callItem.session = session;

        // Provider AMD
        if (this.amdEnabled) {
          session.on('machine', (ev) => {
            this._log(callItem, 'AMD detected: machine/voicemail');
            callItem.status = 'voicemail';
            try { session.terminate(); } catch (e) { }
          });
        }
        // Fallback SDP analysis for voicemail
        session.on('sdp', (ev) => {
          const sdp = ev.sdp || '';
          if (/answering-machine|voicemail|auto-attendant/i.test(sdp)) {
            this._log(callItem, 'AMD (SDP) detected');
            callItem.status = 'voicemail';
            setTimeout(() => { try { session.terminate(); } catch (e) { } }, 1000);
          }
        });

        // When accepted by a HUMAN — transfer to agent
        session.on('confirmed', () => {
          if (this.agent) {
            this._log(callItem, 'Human confirmed — transferring');
            this._transferToAgent(callItem, this.agent);



            // 🔥 STOP ALL ADMIN LIFECYCLE HERE
            return;
          } else {
            this._log(callItem, 'No agent configured, staying on admin line');
          }
        });

        // 20s timeout: if call not accepted within 20s -> terminate and move on
        callItem._timeoutTimer = setTimeout(() => {
          if (!callItem.connectedAt && callItem.status !== 'accepted' && callItem.status !== 'connected') {
            this._log(callItem, 'Timeout (20s) — hanging up');
            callItem.status = 'timedout';
            try { session.terminate(); } catch (e) { }
          }
        }, this.defaultTimeout);

        // Add basic logging
        this._log(callItem, 'initiated ' + num);

      })
      .catch(err => {
        this._log(callItem, `Mic error or dial fail: ${err}`);
        // manually fail
        eventHandlers['failed']({ cause: 'Mic/System Error' });
      });
  }

















  // ++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
  // ✅ PATCH 1 — ADMIN CLEAN TRANSFER (NO HARD RESET)
  // _transferToAgent(callItem, agent) {
  //   try {
  //     const sip = window.adminSoftphone;
  //     const domain = sip.defaultDomain || document.getElementById('swSipAddress')?.value?.split('@')[1];
  //     // const target = `sip:${agent}@${domain}`; // Logic moved to backend

  //     // callItem.status = 'transferred'; // ❌ REMOVED: Don't lie to UI

  //     const payload = {
  //       agent,
  //       from: callItem.number,
  //       admin_call_id: callItem.session?.id || null,
  //       sip_domain: domain  // ✅ Pass domain to backend
  //     };

  //     this._log(callItem, 'Requesting backend transfer...');

  //     fetch('/api/request-transfer/', {
  //       method: 'POST',
  //       headers: {
  //         'Content-Type': 'application/json',
  //         'X-CSRFToken': getCookie('csrftoken')
  //       },
  //       body: JSON.stringify(payload)
  //     })
  //       .then(async r => {
  //         if (!r.ok) {
  //           throw new Error(`Backend error ${r.status}`);
  //         }
  //         return r.json();
  //       })
  //       .then(data => {
  //         this._log(callItem, 'Backend transfer started');
  //         callItem.status = 'transferring';
  //       })
  //       .catch(err => {
  //         this._log(callItem, 'TRANSFER FAILED: ' + err.message);
  //         callItem.status = 'failed';
  //         // IMPORTANT: hang up admin leg if backend fails
  //         try { callItem.session.terminate(); } catch { }
  //       });




  // ++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
  // ✅ PATCH 3: SIP REFER TRANSFER (CORRECT WAY)
  _transferToAgent(callItem, agent) {
    const sip = window.adminSoftphone;
    if (!sip || !sip.session) {
      this._log(callItem, 'ERROR: No active session to transfer');
      return;
    }

    const domain = sip.defaultDomain || 'kwikster987.signalwire.com';
    const target = `sip:${agent}@${domain}`;

    this._log(callItem, `📨 Sending SIP REFER to: ${target}`);

    try {
      callItem.status = 'transferred';
      callItem._transferred = true; // Block hard reset logic if any
      sip.session.refer(target);
      this._log(callItem, 'SIP REFER sent successfully');

      // We can assume success or wait for event, but for now we consider it handed off
      // The session will likely end on admin side or be replaced
    } catch (e) {
      console.error('[CAMPAIGN] REFER failed', e);
      this._log(callItem, 'REFER Error: ' + e.message);
    }
  }

  // ✅ PATCH 4 — Admin leg is ended by backend (no early release from browser)
  // _releaseAdmin(callItem) {
  //   this._log(callItem, '[ADMIN] Release skipped — backend controls end of leg');
  //   console.warn('[ADMIN] Manual release is disabled; waiting for server transfer flow');
  //   // Intentionally no-op: backend bridges agent + customer and will end admin leg.
  // }


  // Finalize a single call and advance campaign queue
  _finalizeCall(callItem) {
    // Ensure we have proper end info
    callItem.endedAt = callItem.endedAt || Date.now();
    callItem.durationSec = Math.round((callItem.endedAt - (callItem.connectedAt || callItem.startedAt)) / 1000);

    // Persist in logs + table
    this.logs.push(callItem);
    this._renderLogRow(callItem);

    // Clear any running timeout
    if (callItem._timeoutTimer) {
      clearTimeout(callItem._timeoutTimer);
      callItem._timeoutTimer = null;
    }

    // Move to next number if campaign still running
    if (this.running) {
      setTimeout(() => this._next(), 250);
    }
  }

  _resetUI() {
    const dialInput = document.getElementById('dialNumber');
    if (dialInput) dialInput.value = '';
    const statusEl = document.getElementById('callStatus');
    if (statusEl) {
      statusEl.textContent = 'Ready';
      statusEl.className = 'fw-bold text-center fs-5';
    }
    if (window.adminSoftphone) window.adminSoftphone.updateStatus('Ready');
  }

  _updateUIStatus(text, colorClass = 'text-info') {
    const statusEl = document.getElementById('callStatus');
    if (statusEl) {
      statusEl.textContent = text;
      statusEl.className = `${colorClass} fw-bold fs-5`;
    }
  }

  _log(callItem, msg) {
    console.log(`[CAMPAIGN ${callItem.number}] ${msg}`);
    // Optionally append to UI log area dedicated for campaign
    const el = document.getElementById('campaignLog');
    if (el) {
      const div = document.createElement('div');
      div.innerHTML = `<small>[${new Date().toLocaleTimeString()}]</small> <b>${callItem.number}</b> — ${msg}`;
      el.appendChild(div);
      el.scrollTop = el.scrollHeight;
    }
  }

  _renderLogRow(callItem) {
    // append row to call history table (per-call independent)
    const table = document.getElementById('callLogTable');
    if (!table) return;
    const row = document.createElement('tr');
    const time = new Date(callItem.startedAt).toLocaleTimeString();
    row.innerHTML = `<td>${time}</td><td>Admin</td><td>${callItem.number}</td><td>${callItem.status}</td><td>${callItem.durationSec}s</td>`;
    table.prepend(row);
  }
}

// Export a helper function to start from UI
window.startCampaign = function (contacts, agent) {
  if (!window._campaignRunner) {
    window._campaignRunner = new CampaignRunner(contacts, agent);
  } else {
    window._campaignRunner.queue = contacts.slice();
    window._campaignRunner.agent = agent;
  }
  window._campaignRunner.start();
};

window.stopCampaign = function () {
  if (window._campaignRunner) window._campaignRunner.stop();
};

/* ===================================================================
   UI & Excel Parsing Logic (Restored)
   =================================================================== */
document.addEventListener('DOMContentLoaded', function () {
  // Only run on admin dashboard where campaign modal exists
  if (!document.getElementById('campaignModal')) return;

  console.log('Campaign UI initialized');

  // modal trigger
  const campaignBtn = document.getElementById('campaignBtn');
  if (campaignBtn) {
    campaignBtn.addEventListener('click', () => {
      const modalEl = document.getElementById('campaignModal');
      if (modalEl && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        console.log('[CAMPAIGN] Opening modal via getOrCreateInstance');
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
      } else {
        console.warn('[CAMPAIGN] Bootstrap Modal not available or modal element not found');
      }
    });
  }

  // Parse Excel
  const parseBtn = document.getElementById('parseCampaign');
  if (parseBtn) {
    parseBtn.addEventListener('click', async () => {
      const fileInput = document.getElementById('campaignFile');
      if (!fileInput || !fileInput.files.length) {
        alert('Please select a file');
        return;
      }

      try {
        const buffer = await fileInput.files[0].arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });

        // Extract numbers (column 0)
        const numbers = rows.map(r => r[0]).filter(n => n && String(n).trim().length > 5);

        const listEl = document.getElementById('campaignList');
        if (listEl) {
          listEl.innerHTML = '';
          numbers.slice(0, 100).forEach(n => {
            const li = document.createElement('li');
            li.className = 'list-group-item';
            li.textContent = n;
            listEl.appendChild(li);
          });
          if (numbers.length > 100) {
            const li = document.createElement('li');
            li.className = 'list-group-item text-muted';
            li.textContent = `...and ${numbers.length - 100} more`;
            listEl.appendChild(li);
          }
        }

        // Store for start
        window._loadedCampaignNumbers = numbers;
        alert(`Loaded ${numbers.length} numbers`);

      } catch (e) {
        console.error('Excel parse failed', e);
        alert('Failed to parse Excel file: ' + e.message);
      }
    });
  }

  // Start Button
  const startBtn = document.getElementById('startCampaignBtn');
  if (startBtn) {
    startBtn.addEventListener('click', () => {
      if (window._loadedCampaignNumbers && window._loadedCampaignNumbers.length) {
        // Get agent to transfer to (optional input in modal or hardcoded for now)
        const agent = prompt("Enter agent username to transfer to (or leave empty for admin only):", "john");

        // Hide Modal
        // Hide Modal Safely
        const modalEl = document.getElementById('campaignModal');
        if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
          const modal = bootstrap.Modal.getInstance(modalEl);
          if (modal) {
            modal.hide();
            // Ensure focus returns to main page to avoid accessibility errors
            setTimeout(() => document.body.focus(), 100);
          }
        } else {
          modalEl.style.display = 'none';
          modalEl.removeAttribute('aria-modal');
          modalEl.removeAttribute('role');
          modalEl.setAttribute('aria-hidden', 'true');
        }

        // Start
        window.startCampaign(window._loadedCampaignNumbers, agent);
      } else {
        alert('No numbers loaded! Please parse an Excel file first.');
      }
    });
  }
});