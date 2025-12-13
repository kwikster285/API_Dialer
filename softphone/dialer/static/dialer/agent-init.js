// agent-init.js — instantiate SignalWireSIP and ensure UI updates on UA register/unregister
document.addEventListener('DOMContentLoaded', function () {
    console.log('=== AGENT DASHBOARD INITIALIZATION START ===');
    if (!window.SignalWireSIP) {
        console.error('SignalWireSIP class not loaded; ensure signalWire.js included');
        return;
    }

    // instantiate only once
    // instantiate only once
    if (!window.agentSoftphone) {
        window.agentSoftphone = new SignalWireSIP();
    }

    // Bind safe UI updates on UA registration events
    const ensureEl = (id) => document.getElementById(id) || null;

    function setConnStatus(text, cls) {
        const conn = ensureEl('connectionStatus');
        const badge = ensureEl('connStatus');
        if (conn) conn.textContent = text;
        if (badge) { badge.textContent = text; badge.className = `badge ${cls}`; }
    }

    // Wait for UA to be created by SignalWireSIP connect()
    const pollUA = setInterval(() => {
        if (window.agentSoftphone && window.agentSoftphone.ua) {
            clearInterval(pollUA);

            // hook events
            try {
                window.agentSoftphone.ua.on('connected', () => {
                    console.log('AGENT: UA connected');
                    setConnStatus('Connected', 'bg-success');
                });
                window.agentSoftphone.ua.on('registered', () => {
                    console.log('AGENT: UA registered');
                    setConnStatus('Connected', 'bg-success');
                    // enable UI when registered
                    document.getElementById('softphoneContainer')?.classList.remove('opacity-50');
                    document.getElementById('dialNumber') && (document.getElementById('dialNumber').disabled = false);
                    document.getElementById('callBtn') && (document.getElementById('callBtn').disabled = false);
                });
                window.agentSoftphone.ua.on('disconnected', () => {
                    console.log('AGENT: UA disconnected');
                    setConnStatus('Disconnected', 'bg-secondary');
                });
                window.agentSoftphone.ua.on('registrationFailed', () => {
                    console.log('AGENT: registrationFailed');
                    setConnStatus('Registration Failed', 'bg-danger');
                });

            } catch (err) {
                console.warn('error binding UA events', err);
            }
        }
    }, 400);

    // ✅ PATCH 5: Hangup must FULLY CLEAN
    const hangupBtn = document.getElementById('hangupBtn');
    if (hangupBtn) {
        hangupBtn.onclick = () => {
            const s = window.agentSoftphone?.session;
            if (s) {
                try { s.terminate(); } catch { }
            }

            const audio = document.getElementById('remoteAudio');
            if (audio) audio.srcObject = null;

            document.getElementById('callStatus').textContent = 'Ready';
            document.getElementById('hangupBtn').disabled = true;
            document.getElementById('callBtn').disabled = false;

            // Clear busy flags
            window.agentState.busy = false;
            window.AGENT_BUSY = false;
        };
    }
});
