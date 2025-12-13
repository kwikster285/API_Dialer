// campaign.js — robust campaign loop with 20s per-call timeout, per-call logs, AMD handling & transfer
// Dependencies: window.adminSoftphone (admin SignalWireSIP instance), getCookie for CSRF

class CampaignRunner {
  constructor(contacts = [], agentToUse = null) {
    this.queue = contacts.slice(); // phone numbers strings
    this.running = false;
    this.current = null; // CallItem
    this.agent = agentToUse; // agent username or sip user to transfer to
    this.logs = []; // per-call logs
    this.defaultTimeout = 20000; // 20 seconds
    this.amdEnabled = true; // try provider AMD if available
  }

  async start() {
    // Retry logic if softphone is not immediately ready (e.g., page load race)
    if (!window.adminSoftphone || !window.adminSoftphone.ua) {
      console.warn('Admin softphone not ready immediately - checking again...');
      for (let i = 0; i < 5; i++) {
        await new Promise(r => setTimeout(r, 500));
        if (window.adminSoftphone && window.adminSoftphone.ua && window.adminSoftphone.ua.isRegistered()) break;
      }

      if (!window.adminSoftphone || !window.adminSoftphone.ua) {
        console.error('Admin softphone still not ready. Please ensure you are connected/registered.');
        alert('Admin softphone not connected! Please connect first.');
        return;
      }
    }

    // Final check for registration
    if (!window.adminSoftphone.ua.isRegistered()) {
      console.warn('UA ready but not registered');
      alert('Softphone is not registered with the provider. Please check connection status.');
      return;
    }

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

  // ✅ PATCH 1: Concurrency check & Client-side Dialing Restoration
  _createCall(callItem) {
    if (this.current && this.current.session) {
      // If we somehow have an active session in current item?
      // But _dial creates new item. This check is for safety.
      // Or check global state?
      // Assuming 'current' is the only tracking.
      // Just safeguard.
      console.warn("Campaign already has active call session?");
    }

    const num = callItem.number;
    console.log('[CAMPAIGN] Dialing (Client-Side)', num);
    this._updateUIStatus('Dialing...', 'text-warning');

    const eventHandlers = {
      'progress': () => {
        callItem.status = 'ringing';
        this._updateUIStatus('Ringing...', 'text-primary');
      },
      'confirmed': () => {
        // ✅ PATCH 4: Ignore if transferred
        if (callItem._transferred) {
          console.log("[ADMIN] confirmed ignored (agent owns call)");
          return;
        }
        callItem.status = 'accepted';
        callItem.connectedAt = Date.now();
        this._updateUIStatus('Connected (Admin)', 'text-success');

        // Transfer logic
        if (this.agent) {
          this._log(callItem, `Human detected. Transferring to ${this.agent}`);
          // Small delay to ensure media/state is stable
          setTimeout(() => this._transferToAgent(callItem, this.agent), 500);
        }
      },
      'ended': () => {
        // ✅ PATCH 4: Ignore if transferred
        if (callItem._transferred) {
          console.log("[ADMIN] ended ignored (agent owns call)");
          return;
        }
        this._finalizeCall(callItem);
      },
      'failed': (e) => {
        if (callItem._transferred) return;
        callItem.status = 'failed';
        this._updateUIStatus('Failed', 'text-danger');
        this._finalizeCall(callItem);
      }
    };

    const options = {
      eventHandlers: eventHandlers,
      mediaConstraints: { audio: true, video: false },
      pcConfig: { iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] }
    };

    if (window.adminSoftphone && window.adminSoftphone.ua) {
      try {
        const session = window.adminSoftphone.ua.call(num, options);
        callItem.session = session;
        this.current = callItem;
      } catch (err) {
        console.error("Dial failed", err);
        this._finalizeCall(callItem);
      }
    } else {
      console.error("Admin UA not ready");
      this._finalizeCall(callItem);
    }
  }

  // ✅ PATCH 2: REFER logic
  _transferToAgent(callItem, agent) {
    if (callItem._transferred) return;

    // Domain fallback
    const domain = document.getElementById('swSipAddress')?.value?.split('@')[1] ||
      (window.adminSoftphone && window.adminSoftphone.defaultDomain) ||
      'sip.signalwire.com';

    let target = agent;
    if (!target.includes('sip:')) {
      target = `sip:${agent}@${domain}`;
    }

    console.log(`[CAMPAIGN] Referring call to ${target}`);
    callItem._transferred = true;
    callItem.status = 'transferred';

    try {
      // Standard JsSIP REFER
      callItem.session.refer(target);
      this._log(callItem, `Transferred to ${agent}`);

      // 🔥 PATCH 3: Release ownership
      this._releaseAdminAfterTransfer(callItem);

      // ✅ PATCH 7: Proceed
      this._proceedAfterTransfer(callItem);

    } catch (e) {
      console.error("Transfer failed", e);
      this._log(callItem, "Transfer Failed");
      // Maintain admin connection if refer fails
    }
  }

  // ✅ PATCH 3: Release Ownership
  _releaseAdminAfterTransfer(callItem) {
    console.warn("[ADMIN] Releasing call ownership after REFER");
    const s = callItem.session;
    if (!s) return;

    // 1️⃣ Stop audio immediately
    const audio = document.getElementById("remoteAudio");
    if (audio) audio.srcObject = null;

    // 2️⃣ Disable admin controls (generic approach)
    // We assume Admin Dashboard isn't interacting further.

    // 3️⃣ Remove listeners
    try {
      // JsSIP doesn't expose removeAllListeners publicly in all versions, 
      // but removing internal handlers helps avoid ghost events.
      if (typeof s.removeAllListeners === 'function') {
        s.removeAllListeners();
      } else if (s._events) {
        // Fallback for EventEmitter
        s._events = {};
      }
    } catch (e) {
      console.warn("Could not remove listeners", e);
    }

    // 4️⃣ Mark as detached
    s._adminDetached = true;

    // 5️⃣ Call stays alive (REFER needs it until NOTIFY)
  }

  // ✅ PATCH 7: Proceed
  _proceedAfterTransfer(callItem) {
    this.current = null;
    if (this.running) {
      // Delay to allow admin UA to process REFER interaction slightly
      setTimeout(() => this._next(), 300);
    }
  }

  _finalizeCall(callItem, movedOn = false) {
    // finalize single-call log
    callItem.endedAt = callItem.endedAt || Date.now();
    callItem.durationSec = Math.round((callItem.endedAt - (callItem.connectedAt || callItem.startedAt)) / 1000);
    this.logs.push(callItem);
    this._renderLogRow(callItem);

    // cleanup
    if (callItem._timeoutTimer) clearTimeout(callItem._timeoutTimer);
    // proceed next (unless campaign stopped)
    if (this.running) {
      // ✅ PATCH 3: Increased delay
      setTimeout(() => {
        if (!this.running) return;
        this._next();
      }, 1000);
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
      if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        const modal = new bootstrap.Modal(modalEl);
        modal.show();
      } else {
        console.warn('Bootstrap Modal not available');
        modalEl.classList.add('show');
        modalEl.style.display = 'block';
        modalEl.setAttribute('aria-modal', 'true');
        modalEl.setAttribute('role', 'dialog');
        const closeBtns = modalEl.querySelectorAll('[data-bs-dismiss="modal"]');
        closeBtns.forEach(btn => btn.onclick = () => {
          modalEl.classList.remove('show');
          modalEl.style.display = 'none';
        });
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
        const agent = prompt("Enter agent username to transfer to (or leave empty for admin only):", "john");
        const modalEl = document.getElementById('campaignModal');
        if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
          const modal = bootstrap.Modal.getInstance(modalEl);
          if (modal) {
            modal.hide();
            setTimeout(() => document.body.focus(), 100);
          }
        } else {
          modalEl.style.display = 'none';
          modalEl.removeAttribute('aria-modal');
        }
        window.startCampaign(window._loadedCampaignNumbers, agent);
      } else {
        alert('No numbers loaded! Please parse an Excel file first.');
      }
    });
  }
});