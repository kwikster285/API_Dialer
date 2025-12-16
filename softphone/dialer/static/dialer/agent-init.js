// 🔥 AGENT-INIT.JS — Use SignalWireAgent (INCOMING ONLY)
// ✅ NO SignalWireSIP (that's for admin)
// ✅ ONLY SignalWireAgent (incoming-only receiver)

document.addEventListener('DOMContentLoaded', function () {
    console.log('=== AGENT DASHBOARD INITIALIZATION START ===');

    if (!window.SignalWireAgent) {
        console.error('SignalWireAgent class not loaded; ensure signalWire.agent.js included');
        return;
    }

    // ✅ Create AGENT-ONLY instance (incoming-only receiver)
    if (!window.agentSoftphone) {
        window.agentSoftphone = new SignalWireAgent();
        window.agentSoftphone.setupAudio();
        console.log('[AGENT] ✓ Created window.agentSoftphone (INCOMING-ONLY RECEIVER)');
    }

    console.log('[AGENT] ✓ Agent instance ready');
    console.log('[AGENT] ✓ Single UA binding in signalWire.agent.js');
});
