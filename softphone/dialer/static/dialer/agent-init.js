document.addEventListener('DOMContentLoaded', () => {
  console.log('🔥 AGENT INIT v1 — single, stable SIP registration');

  if (!window.SignalWireSIP) {
    console.error('❌ SignalWireSIP class not loaded');
    return;
  }

  // Prevent duplicate instantiation/registration loops
  if (window.agentSoftphone) {
    console.warn('Agent softphone already exists – skipping');
    return;
  }

  const creds = window.AGENT_SIP_PARAMS || {};
  if (!creds.username || !creds.password || !creds.sipAddress) {
    console.error('❌ Missing agent SIP params, cannot connect');
    return;
  }

  window.agentSoftphone = new SignalWireSIP('agent');
  window.agentSoftphone.setupAudio();

  window.agentSoftphone.connect({
    username: creds.username,
    password: creds.password,
    sipAddress: creds.sipAddress
  });

  console.log('[AGENT] SIP CONNECTED ONCE – waiting for REFER');
});