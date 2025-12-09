/* ===================================================================
   Campaign (Excel upload) → Auto dial one-by-one
   - Requires XLSX lib loaded
   - Requires Bootstrap JS loaded
   - Requires window.softphone to exist (or will retry until available)
   =================================================================== */

(function () {
  // STATE
  window.campaignQueue = [];
  window.campaignRunning = false;
  window.currentCampaignContactId = null;

  // Helpers
  function log(...args){ console.log(...args); }
  function normalizeNumber(n){
    if(!n) return null;
    n = String(n).trim().replace(/[\s()\-\s]/g,'');
    return (/^\+?\d{6,15}$/.test(n)) ? n : null;
  }

  // Wait for DOM + bootstrap
  function waitFor(selector, cb, interval = 200){
    const el = document.querySelector(selector);
    if(el) return cb(el);
    setTimeout(()=> waitFor(selector, cb, interval), interval);
  }

  // Init modal + button
  waitFor('#campaignModal', (modalEl) => {
    waitFor('#campaignBtn', (btn) => {
      // init bootstrap modal (retry if bootstrap not ready)
      function initModal(){
        if(typeof bootstrap === 'undefined' || !bootstrap.Modal){
          console.warn('Bootstrap not ready, retrying modal init...');
          return setTimeout(initModal, 200);
        }
        window.campaignModal = new bootstrap.Modal(modalEl);
        log('✔ Campaign Modal Initialized');
      }
      initModal();

      btn.addEventListener('click', () => {
        log('Campaign Button Clicked → Opening Modal');
        if(!window.campaignModal){
          setTimeout(()=> window.campaignModal?.show(), 200);
          return;
        }
        window.campaignModal.show();
      });
    });
  });

  // UI elements (may not exist immediately)
  const getEl = id => document.getElementById(id);

  waitFor('#parseCampaign', () => {
    const fileInput = getEl('campaignFile');
    const parseBtn  = getEl('parseCampaign');
    const clearBtn  = getEl('clearCampaignList');
    const listEl    = getEl('campaignList');
    const startBtn  = getEl('startCampaignBtn');
    const hangupBtn = getEl('hangupBtn');

    // Parse Excel
    parseBtn.addEventListener('click', async () => {
      if(!fileInput.files.length){ alert('Please choose an Excel (.xlsx) file'); return; }
      const f = fileInput.files[0];

      try {
        const data = await f.arrayBuffer();
        const workbook = XLSX.read(data, {type:'array'});
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

        const numbers = rows.map(r => normalizeNumber(r[0])).filter(Boolean);
        window.campaignQueue = numbers.slice(); // clone

        // render preview
        listEl.innerHTML = '';
        const summary = document.createElement('li');
        summary.className = 'list-group-item list-group-item-info';
        summary.textContent = `Loaded ${numbers.length} contacts`;
        listEl.appendChild(summary);

        numbers.slice(0,200).forEach(n => {
          const li = document.createElement('li');
          li.className = 'list-group-item';
          li.textContent = n;
          listEl.appendChild(li);
        });

        log('✔ Excel Parsed', numbers);
      } catch(err){
        console.error('Excel parse error', err);
        alert('Failed to parse Excel file.');
      }
    });

    clearBtn.addEventListener('click', () => {
      listEl.innerHTML = '';
      fileInput.value = '';
      window.campaignQueue = [];
    });

    // START CAMPAIGN
    startBtn.addEventListener('click', () => {
      if(!window.campaignQueue || !window.campaignQueue.length){
        alert('No contacts loaded');
        return;
      }
      window.campaignRunning = true;
      // hide modal
      window.campaignModal?.hide();
      // start dialing loop
      dialNext();
    });

    // HANGUP handler: when user clicks hangup, move to next contact
    hangupBtn.addEventListener('click', () => {
      if(window.campaignRunning){
        log('User pressed Hangup during campaign → dialing next in 600ms');
        setTimeout(dialNext, 600);
      }
    });

    // Make sure call button triggers window.softphone.makeCall safely
    const callBtn = getEl('callBtn');
    if(callBtn){
      callBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        if(window.softphone && typeof window.softphone.makeCall === 'function'){
          window.softphone.makeCall();
        } else {
          console.warn('softphone.makeCall not available — performing fallback (no-op)');
        }
      });
    }

    // DIAL logic
    function dialNext(){
      if(!window.campaignRunning) return;
      if(!window.campaignQueue.length){
        log('Campaign finished: no more numbers');
        window.campaignRunning = false;
        return;
      }

      const next = window.campaignQueue.shift();
      // set in input
      const dialInput = getEl('dialNumber');
      if(dialInput) dialInput.value = next;

      log('Auto-dialing', next);

      // If softphone available and has makeCall(), call it.
      if(window.softphone && typeof window.softphone.makeCall === 'function'){
        try {
          window.softphone.makeCall();
        } catch(err){
          console.error('softphone.makeCall threw', err);
          // fallback to triggering call button (if any)
          getEl('callBtn')?.click();
        }
      } else {
        // softphone not ready yet: trigger callBtn click (may still call nothing) but also retry
        getEl('callBtn')?.click();
        // try to wait for softphone and call again
        waitForSoftphoneThen(() => {
          if(window.softphone && typeof window.softphone.makeCall === 'function'){
            window.softphone.makeCall();
          }
        });
      }

      // then attach watcher to call end/fail to auto-call next
      attachCallEndWatcher();
    }

    function waitForSoftphoneThen(cb, attempts=0){
      if(window.softphone && typeof window.softphone.makeCall === 'function'){
        return cb();
      }
      if(attempts > 20) return console.warn('softphone not available after waiting');
      setTimeout(() => waitForSoftphoneThen(cb, attempts+1), 300);
    }

    // Watches current window.softphone.session for ended/failed events
    function attachCallEndWatcher(){
      let interval = setInterval(() => {
        const s = window.softphone?.session;
        if(s){
          clearInterval(interval);

          const handler = () => {
            try {
              s.removeListener?.('ended', handler);
              s.removeListener?.('failed', handler);
            } catch(e){}
            log('Call ended or failed → dialing next after 700ms');
            if(window.campaignRunning) setTimeout(dialNext, 700);
          };

          // attach both events
          try {
            s.on?.('ended', handler);
            s.on?.('failed', handler);
          } catch(e){
            console.warn('Failed to attach listeners on session', e);
            // fallback: poll session state
            const fallbackCheck = setInterval(() => {
              if(!window.softphone?.session || window.softphone.session.isEnded?.()){
                clearInterval(fallbackCheck);
                if(window.campaignRunning) setTimeout(dialNext, 700);
              }
            }, 500);
          }
        }
      }, 200);
    }

  }); // end waitFor parse button
})(); // end IIFE
