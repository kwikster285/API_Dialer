# Troubleshooting Guide - SignalWire SIP Architecture

## 🔍 Common Issues and Solutions

---

## Issue 1: SignalWire Form Disappears

### Symptoms
- Form is visible on page load
- After clicking "Connect", form disappears
- Dialer screen doesn't appear

### Root Cause
SignalWireSIP constructor is calling `init()` which calls `showScreen()`, changing the UI during instance creation.

### Solution
✅ **FIXED in refactoring**

Verify the fix:
```javascript
// Check constructor - should NOT call init()
class SignalWireSIP {
  constructor(role = 'admin') {
    // ... properties
    // ✅ NO this.init() here
  }
}
```

### If Still Occurring
1. Clear browser cache
2. Hard refresh (Ctrl+F5)
3. Check console for errors
4. Verify `signalWire.js` has latest changes

---

## Issue 2: Campaign Uses Wrong SIP Instance

### Symptoms
- Campaign starts but uses `window.softphone` instead of `window.adminSoftphone`
- Console shows errors about missing admin instance
- Transfers don't work correctly

### Root Cause
Campaign code has fallback to `window.softphone`:
```javascript
const sip = window.adminSoftphone || window.softphone;  // ❌ BAD
```

### Solution
Update `campaign.js`:
```javascript
const sip = window.adminSoftphone;  // ✅ ADMIN ONLY

if (!sip || !sip.ua || !sip.ua.isRegistered()) {
  console.error('[CAMPAIGN] Admin SIP not ready');
  alert('❌ Admin SIP not connected');
  return;
}
```

### Verification
```javascript
// In console during campaign
console.log('Campaign SIP:', window._campaignRunner?.current?.session);
console.log('Admin SIP:', window.adminSoftphone?.session);
// Should be the same session
```

---

## Issue 3: Agent Doesn't Auto-Answer

### Symptoms
- Transfer happens but agent doesn't answer
- Agent sees incoming call modal but must click "Answer"
- No beep sound plays

### Root Cause
1. Agent instance not created with correct role
2. Auto-answer event listener not set up
3. Microphone permissions denied

### Solution

**Check 1: Agent Instance Role**
```javascript
console.log('Agent role:', window.agentSoftphone?.role);
// Should be: "agent"
```

**Check 2: Event Listener**
Verify in `agent_dashboard.html`:
```javascript
window.agentSoftphone.ua.on('newRTCSession', (e) => {
  const sess = e.session;
  if (sess.direction === 'incoming') {
    // Auto-answer logic here
    sess.answer({ mediaStream: stream });
  }
});
```

**Check 3: Microphone Permissions**
```javascript
navigator.mediaDevices.getUserMedia({ audio: true })
  .then(() => console.log('✅ Mic access granted'))
  .catch(err => console.error('❌ Mic access denied:', err));
```

### Fix Steps
1. Grant microphone permissions
2. Refresh agent dashboard
3. Wait for admin to connect
4. Test transfer again

---

## Issue 4: Admin Stuck on Call After Transfer

### Symptoms
- Admin transfers call to agent
- Admin audio continues playing
- Campaign doesn't move to next number
- Admin session shows as active

### Root Cause
`_detachAdmin()` not called or not working correctly

### Solution

**Verify Transfer Code:**
```javascript
_transferToAgent(callItem, agent) {
  // ... REFER logic
  this._detachAdmin(callItem);  // ✅ MUST be called
}
```

**Verify Detach Logic:**
```javascript
_detachAdmin(callItem) {
  const s = callItem.session;
  
  // Stop admin audio
  if (window.adminSoftphone.remoteAudio) {
    window.adminSoftphone.remoteAudio.srcObject = null;  // ✅ Critical
  }

  // Remove listeners
  try { s.removeAllListeners(); } catch (e) {}
  
  // Mark detached
  s._detached = true;

  // Continue campaign
  setTimeout(() => this._proceedAfterTransfer(callItem), 100);
}
```

### Verification
```javascript
// After transfer, check:
console.log('Admin audio:', window.adminSoftphone.remoteAudio.srcObject);
// Should be: null

console.log('Session detached:', window.adminSoftphone.session?._detached);
// Should be: true
```

---

## Issue 5: Both Instances Not Created

### Symptoms
- Only admin instance exists
- `window.agentSoftphone` is undefined
- Console shows only one connection

### Root Cause
`SoftphoneFactory.connectBothFromForm()` not creating both instances

### Solution

**Check Factory Implementation:**
```javascript
async connectBothFromForm() {
  const params = { /* ... */ };

  // Create ADMIN
  if (!this.admin) {
    this.admin = new SignalWireSIP('admin');  // ✅ Role specified
    this.admin.init();
    window.adminSoftphone = this.admin;
  }
  await this.admin.connect(params);

  // Create AGENT
  if (!this.agent) {
    this.agent = new SignalWireSIP('agent');  // ✅ Role specified
    this.agent.setupAudio();
    window.agentSoftphone = this.agent;
  }
  await this.agent.connect(params);
}
```

### Verification
```javascript
console.log('Admin:', !!window.adminSoftphone);
console.log('Agent:', !!window.agentSoftphone);
console.log('Factory admin:', !!window.SoftphoneFactory?.admin);
console.log('Factory agent:', !!window.SoftphoneFactory?.agent);
// All should be: true
```

---

## Issue 6: No Audio During Call

### Symptoms
- Call connects successfully
- Can't hear other party
- Other party can't hear you

### Root Cause
1. Audio element not attached
2. Audio stream not set
3. Browser autoplay policy
4. Microphone/speaker issues

### Solution

**Check 1: Remote Audio Element**
```javascript
console.log('Remote audio:', window.adminSoftphone.remoteAudio);
console.log('Audio srcObject:', window.adminSoftphone.remoteAudio?.srcObject);
// Should exist and have stream
```

**Check 2: Autoplay Policy**
```javascript
// Try manual play
window.adminSoftphone.remoteAudio.play()
  .then(() => console.log('✅ Audio playing'))
  .catch(err => console.error('❌ Autoplay blocked:', err));
```

**Check 3: Audio Tracks**
```javascript
const stream = window.adminSoftphone.remoteAudio.srcObject;
if (stream) {
  const tracks = stream.getAudioTracks();
  console.log('Audio tracks:', tracks.length);
  tracks.forEach(track => {
    console.log('Track:', track.label, 'Enabled:', track.enabled);
  });
}
```

### Fix Steps
1. Click anywhere on page to allow autoplay
2. Check browser audio settings
3. Verify microphone/speaker hardware
4. Try different browser

---

## Issue 7: Campaign Doesn't Start

### Symptoms
- Click "Start Campaign" but nothing happens
- No console logs
- No calls are made

### Root Cause
1. Admin SIP not registered
2. No numbers loaded
3. JavaScript error

### Solution

**Check 1: Admin Registration**
```javascript
const isRegistered = window.adminSoftphone?.ua?.isRegistered();
console.log('Admin registered:', isRegistered);
// Should be: true
```

**Check 2: Numbers Loaded**
```javascript
console.log('Numbers:', window._loadedCampaignNumbers);
console.log('Count:', window._loadedCampaignNumbers?.length);
// Should have numbers
```

**Check 3: Console Errors**
- Open console (F12)
- Look for red error messages
- Fix any JavaScript errors

### Fix Steps
1. Ensure admin is connected
2. Parse Excel file again
3. Check console for errors
4. Try starting campaign again

---

## Issue 8: Agent Dashboard Not Connecting

### Symptoms
- Agent dashboard shows "Waiting for admin..."
- Admin is connected but agent doesn't know
- WebSocket not connecting

### Root Cause
1. WebSocket URL incorrect
2. WebSocket server not running
3. Admin not sending connection event

### Solution

**Check 1: WebSocket Connection**
```javascript
// In agent dashboard console
console.log('WS URL:', wsUrl);
console.log('WS state:', socket.readyState);
// 0=CONNECTING, 1=OPEN, 2=CLOSING, 3=CLOSED
```

**Check 2: Admin Connection Event**
```javascript
// In admin dashboard, after connecting
fetch('/api/admin/connected/', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-CSRFToken': getCookie('csrftoken')
  }
}).then(r => r.json())
  .then(data => console.log('Admin connected:', data));
```

**Check 3: Backend WebSocket**
- Verify Django Channels is running
- Check WebSocket routing
- Verify consumer is handling messages

### Fix Steps
1. Restart Django server
2. Check WebSocket configuration
3. Verify CSRF token
4. Refresh agent dashboard

---

## Issue 9: Multiple Instances Created

### Symptoms
- Multiple admin instances exist
- Multiple agent instances exist
- Calls go to wrong instance

### Root Cause
Factory not checking if instances already exist

### Solution

**Verify Factory Logic:**
```javascript
async connectBothFromForm() {
  // ✅ Check before creating
  if (!this.admin) {
    this.admin = new SignalWireSIP('admin');
    // ...
  }
  
  if (!this.agent) {
    this.agent = new SignalWireSIP('agent');
    // ...
  }
}
```

### Verification
```javascript
console.log('Admin instances:', 
  window.adminSoftphone === window.SoftphoneFactory?.admin);
console.log('Agent instances:', 
  window.agentSoftphone === window.SoftphoneFactory?.agent);
// Both should be: true
```

---

## Issue 10: Transfer Modal Doesn't Appear

### Symptoms
- Call is transferred
- Agent auto-answers
- No modal shows customer number

### Root Cause
1. Modal element missing
2. `showTransferModal()` not called
3. Bootstrap not loaded

### Solution

**Check 1: Modal Element**
```javascript
const modal = document.getElementById('transferModal');
console.log('Modal exists:', !!modal);
// Should be: true
```

**Check 2: Function Call**
```javascript
// In auto-answer logic
showTransferModal(customerNumber);  // ✅ Must be called
```

**Check 3: Bootstrap**
```javascript
console.log('Bootstrap:', typeof bootstrap);
// Should be: "object"
```

### Fix Steps
1. Verify modal HTML exists in agent_dashboard.html
2. Check Bootstrap is loaded
3. Verify function is called
4. Check browser console for errors

---

## 🛠️ Debugging Tools

### Console Commands

**Check All Instances:**
```javascript
console.log('=== INSTANCE CHECK ===');
console.log('Admin:', window.adminSoftphone?.role, window.adminSoftphone?.ua?.isRegistered());
console.log('Agent:', window.agentSoftphone?.role, window.agentSoftphone?.ua?.isRegistered());
console.log('Softphone:', window.softphone === window.adminSoftphone);
console.log('Factory:', !!window.SoftphoneFactory);
```

**Check Campaign Status:**
```javascript
console.log('=== CAMPAIGN CHECK ===');
console.log('Runner:', !!window._campaignRunner);
console.log('Running:', window._campaignRunner?.running);
console.log('Queue:', window._campaignRunner?.queue?.length);
console.log('Current:', window._campaignRunner?.current);
```

**Check Audio:**
```javascript
console.log('=== AUDIO CHECK ===');
console.log('Remote audio:', !!window.adminSoftphone?.remoteAudio);
console.log('Source:', !!window.adminSoftphone?.remoteAudio?.srcObject);
console.log('Tracks:', window.adminSoftphone?.remoteAudio?.srcObject?.getAudioTracks());
```

**Force Admin Notification:**
```javascript
// Manually trigger admin connected event
fetch('/api/admin/connected/', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-CSRFToken': getCookie('csrftoken')
  }
}).then(r => r.json()).then(console.log);
```

---

## 📞 Support

If issues persist after trying these solutions:

1. **Check Documentation:**
   - `REFACTORING_SUMMARY.md` - Architecture overview
   - `QUICK_REFERENCE.md` - Code examples
   - `TESTING_CHECKLIST.md` - Test procedures

2. **Collect Debug Info:**
   - Browser console logs
   - Network tab (F12 → Network)
   - Browser version
   - Steps to reproduce

3. **Common Fixes:**
   - Clear cache and hard refresh
   - Try different browser
   - Check microphone permissions
   - Restart Django server
   - Check WebSocket connection

---

**Last Updated:** 2025-12-13  
**Version:** 2.0 (Refactored Architecture)
