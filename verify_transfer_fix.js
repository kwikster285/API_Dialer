// 🔥 COMPLETE TRANSFER FIX VERIFICATION SCRIPT
// Run this in browser console on AGENT page after hard refresh

console.log('=== 🔥 TRANSFER FIX VERIFICATION (COMPLETE) ===\n');

let allPassed = true;

// 1. Check SignalWireAgent class
if (typeof SignalWireAgent !== 'undefined') {
    console.log('✅ 1. SignalWireAgent class loaded');
} else {
    console.error('❌ 1. SignalWireAgent class NOT loaded');
    allPassed = false;
}

// 2. Check agent instance
if (window.agentSoftphone) {
    console.log('✅ 2. window.agentSoftphone instance exists');
    console.log('   Role:', window.agentSoftphone.role);
} else {
    console.error('❌ 2. window.agentSoftphone NOT found');
    allPassed = false;
}

// 3. Check UA handler count
if (window.agentSoftphone && window.agentSoftphone.ua) {
    const handlerCount = window.agentSoftphone.ua._events?.newRTCSession?.length || 0;
    console.log(`✅ 3. UA Handler Count: ${handlerCount}`);
    if (handlerCount === 1) {
        console.log('   ✅ Single handler confirmed (CORRECT)');
    } else {
        console.error(`   ❌ Expected 1 handler, got ${handlerCount}`);
        allPassed = false;
    }
} else {
    console.warn('⚠ 3. UA not initialized yet (wait for admin connection)');
}

// 4. Check PATCH 1: _handleIncoming uses progress event
if (window.agentSoftphone) {
    const handleIncomingStr = window.agentSoftphone._handleIncoming.toString();
    if (handleIncomingStr.includes('progress') && handleIncomingStr.includes('answered')) {
        console.log('✅ 4. PATCH 1 applied: Answer on progress event');
    } else {
        console.error('❌ 4. PATCH 1 MISSING: Still answering immediately');
        allPassed = false;
    }
}

// 5. Check PATCH 2: _bindSession has duplicate guard
if (window.agentSoftphone) {
    const bindSessionStr = window.agentSoftphone._bindSession.toString();
    if (bindSessionStr.includes('_answeredOnce')) {
        console.log('✅ 5. PATCH 2 applied: Duplicate bind guard exists');
    } else {
        console.error('❌ 5. PATCH 2 MISSING: No duplicate bind protection');
        allPassed = false;
    }
}

// 6. Check PATCH 3: _showAgentModal exists
if (window.agentSoftphone && typeof window.agentSoftphone._showAgentModal === 'function') {
    console.log('✅ 6. PATCH 3 applied: _showAgentModal method exists');
} else {
    console.error('❌ 6. PATCH 3 MISSING: _showAgentModal NOT found');
    allPassed = false;
}

// 7. Check PATCH 6: _cleanupCall exists
if (window.agentSoftphone && typeof window.agentSoftphone._cleanupCall === 'function') {
    console.log('✅ 7. PATCH 6 applied: _cleanupCall method exists');
} else {
    console.error('❌ 7. PATCH 6 MISSING: _cleanupCall NOT found');
    allPassed = false;
}

// 8. Check modal element
const modal = document.getElementById('transferModal');
if (modal) {
    console.log('✅ 8. transferModal element exists');
} else {
    console.error('❌ 8. transferModal element NOT found');
    allPassed = false;
}

// 9. Check beep audio
const beep = document.getElementById('transferBeep');
if (beep) {
    console.log('✅ 9. transferBeep audio element exists');
} else {
    console.error('❌ 9. transferBeep audio element NOT found');
    allPassed = false;
}

// 10. Check remoteAudio
const remoteAudio = document.getElementById('remoteAudio');
if (remoteAudio) {
    console.log('✅ 10. remoteAudio element exists');
} else {
    console.error('❌ 10. remoteAudio element NOT found');
    allPassed = false;
}

// 11. Check hangup button
const hangupBtn = document.getElementById('agentHangup');
if (hangupBtn) {
    console.log('✅ 11. agentHangup button exists');
} else {
    console.error('❌ 11. agentHangup button NOT found');
    allPassed = false;
}

// 12. Test modal show/hide (SAFE - doesn't affect calls)
console.log('\n🧪 Testing modal force show/hide...');
if (window.agentSoftphone && modal) {
    try {
        // Show modal
        window.agentSoftphone._showAgentModal(modal);

        setTimeout(() => {
            if (modal.classList.contains('show') && modal.style.display === 'block') {
                console.log('✅ 12. Modal force show works');

                // Test cleanup
                setTimeout(() => {
                    window.agentSoftphone._hideModal(modal);

                    setTimeout(() => {
                        const backdrops = document.querySelectorAll('.modal-backdrop');
                        const bodyHasModalOpen = document.body.classList.contains('modal-open');

                        if (backdrops.length === 0 && !bodyHasModalOpen) {
                            console.log('✅ 13. Modal cleanup works (no leftover backdrops)');
                        } else {
                            console.error('❌ 13. Modal cleanup FAILED (backdrops or body class remain)');
                            allPassed = false;
                        }

                        // Final summary
                        console.log('\n' + '='.repeat(50));
                        if (allPassed) {
                            console.log('🎉 ALL CHECKS PASSED! Ready for testing.');
                            console.log('✅ All patches correctly applied');
                            console.log('✅ System ready for call transfers');
                            console.log('\n📋 Next Steps:');
                            console.log('1. Test actual call transfer from admin');
                            console.log('2. Verify modal appears and audio works');
                            console.log('3. Test hangup button');
                            console.log('4. Test receiving second call');
                        } else {
                            console.error('❌ SOME CHECKS FAILED!');
                            console.error('⚠ Please review errors above');
                            console.error('⚠ Hard refresh (Ctrl+Shift+R) and try again');
                        }
                        console.log('='.repeat(50));
                    }, 500);
                }, 500);
            } else {
                console.error('❌ 12. Modal NOT visible after force show');
                allPassed = false;
            }
        }, 500);
    } catch (e) {
        console.error('❌ Modal test failed:', e);
        allPassed = false;
    }
}

// Session state check
console.log('\n📊 Current Session State:');
if (window.agentSoftphone) {
    console.log('   Session:', window.agentSoftphone.session || 'null (ready for calls)');
    console.log('   UA:', window.agentSoftphone.ua ? 'initialized' : 'not initialized');
}
