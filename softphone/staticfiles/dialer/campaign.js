// campaign.js — robust campaign loop with 20s per-call timeout, per-call logs, AMD handling & transfer
// Dependencies: window.softphone (admin SignalWireSIP instance), getCookie for CSRF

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
    if (!window.softphone || !window.softphone.ua) {
      console.warn('Admin softphone not ready immediately - checking again...');
      for (let i = 0; i < 5; i++) {
        await new Promise(r => setTimeout(r, 500));
        if (window.softphone && window.softphone.ua && window.softphone.ua.isRegistered()) break;
      }

      if (!window.softphone || !window.softphone.ua) {
        console.error('Admin softphone still not ready. Please ensure you are connected/registered.');
        alert('Admin softphone not connected! Please connect first.');
        return;
      }
    }

    // Final check for registration
    if (!window.softphone.ua.isRegistered()) {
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

    // Use unified engine logic
    if (window.softphone) {
      window.softphone.makeCallForCampaign(num, eventHandlers)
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
          session.on('accepted', () => {
            if (this.agent) {
              this._log(callItem, 'Human detected (accepted) — transferring to agent ' + this.agent);
              this._transferToAgent(callItem, this.agent);
            } else {
              this._log(callItem, 'No agent configured, staying on admin line');
            }
          });

          // 20s timeout: if call not accepted within 20s -> terminate and move on
          callItem._timeoutTimer = setTimeout(() => {
            // Cancel timeout if call was transferred
            if (callItem._transferred) return;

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
  }


  _transferToAgent(callItem, agent) {
    // Use JsSIP REFER if server side not required: session.refer('sip:agent@domain')
    try {
      const domain = document.getElementById('swSipAddress')?.value?.split('@')[1] || window.softphone.defaultDomain;
      const target = `sip:${agent}@${domain}`;

      if (callItem.session && typeof callItem.session.refer === 'function') {
        callItem.status = 'transferring';
        callItem._transferred = true; // Flag to prevent timeout kill
        callItem.session.refer(target);
        this._log(callItem, `refered to ${target}`);
        // after refer we free admin to call next contact
        setTimeout(() => this._proceedAfterTransfer(callItem), 50);
      } else {
        // fallback: POST to your server to bridge both legs
        this._log(callItem, 'JsSIP.refer not supported — call backend /api/transfer/');
        fetch('/api/transfer/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
          body: JSON.stringify({ agent, call_id: callItem.session?.id || null, from: callItem.number })
        }).then(r => r.json()).then(j => this._log(callItem, 'transfer request sent: ' + JSON.stringify(j))).catch(e => this._log(callItem, 'transfer error ' + e.message));
        setTimeout(() => this._proceedAfterTransfer(callItem), 50);
      }
    } catch (e) {
      console.error('transferToAgent error', e);
      this._log(callItem, 'transfer error ' + e.message);
      this._finalizeCall(callItem);
    }
  }

  _proceedAfterTransfer(callItem) {
    // admin can dial next contact immediately after refer
    this._finalizeCall(callItem, true);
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
      // small delay to avoid race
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
    if (window.softphone) window.softphone.updateStatus('Ready');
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
        // Fallback: manually show if needed, or just warn
        modalEl.classList.add('show');
        modalEl.style.display = 'block';
        modalEl.setAttribute('aria-modal', 'true');
        modalEl.setAttribute('role', 'dialog');

        // Close button fallback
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