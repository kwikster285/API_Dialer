// VERIFICATION SCRIPT - Run in Browser Console
// Copy-paste this entire script in admin or agent dashboard console

console.log('=== SIGNALWIRE TRANSFER VERIFICATION ===\n');

// 1. Check Admin Instance
console.log('1️⃣ ADMIN INSTANCE CHECK:');
console.log('  Admin exists:', !!window.adminSoftphone);
console.log('  Admin role:', window.adminSoftphone?.role);
console.log('  Admin registered:', window.adminSoftphone?.ua?.isRegistered());
console.log('  Admin session:', window.adminSoftphone?.session ? 'Active' : 'None');
console.log('');

// 2. Check Agent Instance
console.log('2️⃣ AGENT INSTANCE CHECK:');
console.log('  Agent exists:', !!window.agentSoftphone);
console.log('  Agent role:', window.agentSoftphone?.role);
console.log('  Agent registered:', window.agentSoftphone?.ua?.isRegistered());
console.log('  Agent UA events:', window.agentSoftphone?.ua?._events ? Object.keys(window.agentSoftphone.ua._events) : 'None');
console.log('');

// 3. Check Factory
console.log('3️⃣ FACTORY CHECK:');
console.log('  Factory exists:', !!window.SoftphoneFactory);
console.log('  Factory admin:', window.SoftphoneFactory?.admin === window.adminSoftphone);
console.log('  Factory agent:', window.SoftphoneFactory?.agent === window.agentSoftphone);
console.log('');

// 4. Check Campaign
console.log('4️⃣ CAMPAIGN CHECK:');
console.log('  Campaign runner:', !!window._campaignRunner);
console.log('  Campaign running:', window._campaignRunner?.running);
console.log('  Queue length:', window._campaignRunner?.queue?.length || 0);
console.log('  Current call:', window._campaignRunner?.current?.number || 'None');
console.log('');

// 5. Check Agent Queue (if on agent page)
if (typeof agentBusy !== 'undefined') {
    console.log('5️⃣ AGENT QUEUE CHECK:');
    console.log('  Agent busy:', agentBusy);
    console.log('  Transfer queue:', transferQueue?.length || 0);
    console.log('');
}

// 6. Check Audio
console.log('6️⃣ AUDIO CHECK:');
if (window.adminSoftphone) {
    console.log('  Admin audio element:', !!window.adminSoftphone.remoteAudio);
    console.log('  Admin audio source:', !!window.adminSoftphone.remoteAudio?.srcObject);
    console.log('  Admin audio tracks:', window.adminSoftphone.remoteAudio?.srcObject?.getAudioTracks()?.length || 0);
}
if (window.agentSoftphone) {
    console.log('  Agent audio element:', !!window.agentSoftphone.remoteAudio);
    console.log('  Agent audio source:', !!window.agentSoftphone.remoteAudio?.srcObject);
}
console.log('');

// 7. Check Critical Patches
console.log('7️⃣ CRITICAL PATCHES VERIFICATION:');

// Check if admin has clean release (not hardResetCall)
if (window._campaignRunner) {
    const hasReleaseAdmin = typeof window._campaignRunner._releaseAdmin === 'function';
    const hasOldDetachAdmin = typeof window._campaignRunner._detachAdmin === 'function';
    console.log('  ✅ Admin clean release:', hasReleaseAdmin ? '✓ FIXED' : '✗ MISSING');
    console.log('  ✅ Old detach removed:', !hasOldDetachAdmin ? '✓ FIXED' : '✗ STILL PRESENT');
}

// Check if agent has queue support
if (typeof transferQueue !== 'undefined') {
    console.log('  ✅ Agent queue support:', Array.isArray(transferQueue) ? '✓ FIXED' : '✗ MISSING');
    console.log('  ✅ Agent busy flag:', typeof agentBusy !== 'undefined' ? '✓ FIXED' : '✗ MISSING');
}

console.log('');

// 8. Final Status
console.log('8️⃣ FINAL STATUS:');
const adminOK = window.adminSoftphone?.ua?.isRegistered();
const agentOK = window.agentSoftphone?.ua?.isRegistered();
const factoryOK = !!window.SoftphoneFactory;

if (adminOK && agentOK && factoryOK) {
    console.log('  🎉 ALL SYSTEMS READY!');
    console.log('  ✅ Admin registered');
    console.log('  ✅ Agent registered');
    console.log('  ✅ Factory initialized');
    console.log('  ✅ Ready for transfers');
} else {
    console.log('  ⚠️ ISSUES DETECTED:');
    if (!adminOK) console.log('  ❌ Admin not registered');
    if (!agentOK) console.log('  ❌ Agent not registered');
    if (!factoryOK) console.log('  ❌ Factory not initialized');
}

console.log('\n=== END VERIFICATION ===');

// Return summary object
({
    admin: {
        exists: !!window.adminSoftphone,
        role: window.adminSoftphone?.role,
        registered: window.adminSoftphone?.ua?.isRegistered()
    },
    agent: {
        exists: !!window.agentSoftphone,
        role: window.agentSoftphone?.role,
        registered: window.agentSoftphone?.ua?.isRegistered()
    },
    factory: {
        exists: !!window.SoftphoneFactory
    },
    status: adminOK && agentOK && factoryOK ? 'READY' : 'NOT_READY'
});
