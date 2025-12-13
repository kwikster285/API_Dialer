# Testing Checklist - SignalWire SIP Refactoring

## 🎯 Pre-Testing Setup

- [ ] Clear browser cache and cookies
- [ ] Open browser console (F12)
- [ ] Ensure microphone permissions are granted
- [ ] Have test phone numbers ready
- [ ] Have agent credentials ready

---

## 1️⃣ Admin Dashboard - Initial Load

### Page Load
- [ ] Navigate to admin dashboard
- [ ] SignalWire form is visible
- [ ] Form shows username, password, and SIP address fields
- [ ] "Connect to SignalWire" button is visible
- [ ] No JavaScript errors in console

### Console Checks
Expected logs:
```
[SignalWire] admin instance created (NO UI initialization)
```

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 2️⃣ Admin Dashboard - Connection

### Connect Button Click
- [ ] Click "Connect to SignalWire" button
- [ ] Form does NOT disappear
- [ ] Connection process starts
- [ ] Both admin and agent instances are created

### Console Checks
Expected logs:
```
[FACTORY] Connecting admin + agent...
[SignalWire] admin connected to SignalWire
[SignalWire] admin registration successful
[BIND] adminSoftphone bound on registration
[SignalWire] agent connected to SignalWire
[SignalWire] agent registration successful
[BIND] agentSoftphone bound on registration
[FACTORY] Admin + Agent connected
```

### UI Checks
- [ ] Dialer screen appears
- [ ] Call button is enabled
- [ ] Connection status shows "Connected"
- [ ] Provider shows "SignalWire"

### Instance Verification
Open console and run:
```javascript
console.log('Admin:', !!window.adminSoftphone, window.adminSoftphone?.role);
console.log('Agent:', !!window.agentSoftphone, window.agentSoftphone?.role);
console.log('Softphone:', !!window.softphone, window.softphone === window.adminSoftphone);
```

Expected output:
```
Admin: true "admin"
Agent: true "agent"
Softphone: true true
```

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 3️⃣ Manual Call (Admin)

### Make a Call
- [ ] Enter a test phone number
- [ ] Click call button
- [ ] Call initiates successfully
- [ ] Ringing status appears
- [ ] Call connects
- [ ] Audio is working (can hear other party)
- [ ] Hangup button works

### Console Checks
Expected logs:
```
[SignalWire] Outgoing call
[SignalWire] Ringing...
[SignalWire] ✓ Call connected
🔊 Call active
```

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 4️⃣ Campaign Setup

### Open Campaign Modal
- [ ] Click "Campaign" button
- [ ] Modal opens successfully
- [ ] File upload input is visible
- [ ] Parse button is visible

### Upload Excel File
- [ ] Select an Excel file with phone numbers
- [ ] Click "Parse & Preview"
- [ ] Numbers are displayed in preview list
- [ ] Count is correct

### Console Checks
Expected logs:
```
[CAMPAIGN] Opening modal via getOrCreateInstance
Loaded X numbers
```

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 5️⃣ Campaign Execution

### Start Campaign
- [ ] Click "Start Campaign" button
- [ ] Enter agent username when prompted
- [ ] Modal closes
- [ ] Campaign starts

### Console Checks
Expected logs:
```
[CAMPAIGN] ✓ Admin SIP verified and registered
[CAMPAIGN] Starting campaign with X contacts
[CAMPAIGN] Dialing +1234567890
[SignalWire] Campaign dialing: sip:+1234567890@domain
```

### Verify Admin Instance Usage
Open console and run:
```javascript
console.log('Campaign using:', window._campaignRunner?.current?.session);
console.log('Admin session:', window.adminSoftphone?.session);
```

- [ ] Campaign is using adminSoftphone
- [ ] No errors about missing SIP instance

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 6️⃣ Call Transfer

### During Campaign Call
- [ ] Campaign dials a number
- [ ] Call is accepted
- [ ] Transfer is initiated automatically

### Console Checks
Expected logs:
```
[CAMPAIGN +1234567890] Human detected (accepted) — transferring to agent john
[CAMPAIGN] REFER sent to sip:john@domain
[ADMIN] Releasing call ownership after transfer
[ADMIN] Ownership released
```

### Verify Admin Release
- [ ] Admin audio stops
- [ ] Campaign moves to next number immediately
- [ ] No delay waiting for agent

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 7️⃣ Agent Dashboard - Initial Load

### Page Load
- [ ] Navigate to agent dashboard (as agent user)
- [ ] "Waiting for admin..." message appears
- [ ] Softphone UI is disabled/grayed out
- [ ] No JavaScript errors in console

### Console Checks
Expected logs:
```
=== AGENT DASHBOARD INITIALIZATION START ===
[AGENT] Creating agent softphone instance
[SignalWire] agent instance created (NO UI initialization)
[AGENT] Agent softphone initialized
```

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 8️⃣ Agent Dashboard - Admin Connection

### When Admin Connects
- [ ] Admin status changes to "Admin Connected - Active"
- [ ] Green alert appears
- [ ] Softphone UI becomes enabled
- [ ] Agent auto-connects to SIP

### Console Checks
Expected logs:
```
Agent WS received message: {type: 'admin_connected'}
[AGENT] Auto-connecting to SIP...
[SignalWire] Connecting agent to SignalWire...
[SignalWire] ✓ agent registration successful
[BIND] agentSoftphone bound on registration
```

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 9️⃣ Agent Dashboard - Auto-Answer Transfer

### Incoming Transfer
- [ ] Campaign transfers a call to agent
- [ ] Agent receives incoming session
- [ ] Call is auto-answered (no manual action needed)
- [ ] Transfer modal appears
- [ ] Customer number is displayed in modal
- [ ] Beep sound plays

### Console Checks
Expected logs:
```
[AGENT] Incoming transferred call detected
[AGENT] Auto-answering transferred call
[AGENT] Transfer modal shown for: +1234567890
[AGENT] Beep played
[AGENT] Binding session events
```

### Audio Verification
- [ ] Can hear customer on the line
- [ ] Customer can hear agent
- [ ] Audio quality is good
- [ ] No echo or feedback

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 🔟 Agent Dashboard - Call End

### Hangup
- [ ] Click "Hangup" button in modal
- [ ] Call terminates
- [ ] Modal closes
- [ ] Backend is notified

### Console Checks
Expected logs:
```
[AGENT] Hangup button clicked
[AGENT] Call ended
[AGENT] Transfer modal hidden
[AGENT] Backend notified: agent free
```

### Backend Verification
- [ ] `/api/agent-free/` endpoint receives POST request
- [ ] Agent status is updated in database

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 1️⃣1️⃣ Edge Cases

### Multiple Campaigns
- [ ] Start campaign
- [ ] Stop campaign mid-way
- [ ] Start new campaign
- [ ] No instance conflicts
- [ ] Admin SIP still registered

### Admin Disconnect/Reconnect
- [ ] Disconnect admin
- [ ] Agent receives disconnect notification
- [ ] Agent UI becomes disabled
- [ ] Reconnect admin
- [ ] Agent receives connect notification
- [ ] Agent auto-connects again

### Browser Refresh
- [ ] Refresh admin dashboard
- [ ] Form reappears (doesn't disappear)
- [ ] Can reconnect successfully
- [ ] Refresh agent dashboard
- [ ] Agent waits for admin again

### Microphone Permissions
- [ ] Deny microphone permission
- [ ] Call fails gracefully
- [ ] Error message is clear
- [ ] Grant permission
- [ ] Call works

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 1️⃣2️⃣ Performance Checks

### Memory Leaks
- [ ] Run campaign with 10+ calls
- [ ] Check browser memory usage
- [ ] No significant memory increase
- [ ] No orphaned sessions

### Audio Quality
- [ ] Make 5+ consecutive calls
- [ ] Audio quality remains consistent
- [ ] No degradation over time
- [ ] No audio artifacts

### UI Responsiveness
- [ ] UI remains responsive during calls
- [ ] No freezing or lag
- [ ] Buttons respond immediately
- [ ] Logs update in real-time

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 1️⃣3️⃣ Cross-Browser Testing

### Chrome
- [ ] All features work
- [ ] Audio works
- [ ] No console errors

### Firefox
- [ ] All features work
- [ ] Audio works
- [ ] No console errors

### Edge
- [ ] All features work
- [ ] Audio works
- [ ] No console errors

### Safari (if applicable)
- [ ] All features work
- [ ] Audio works
- [ ] No console errors

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 🎯 Final Verification

### Architecture Validation
Run in console:
```javascript
// Check instances
console.log('Admin instance:', window.adminSoftphone?.role);
console.log('Agent instance:', window.agentSoftphone?.role);
console.log('Softphone alias:', window.softphone === window.adminSoftphone);

// Check registration
console.log('Admin registered:', window.adminSoftphone?.ua?.isRegistered());
console.log('Agent registered:', window.agentSoftphone?.ua?.isRegistered());

// Check factory
console.log('Factory exists:', !!window.SoftphoneFactory);
console.log('Factory admin:', window.SoftphoneFactory?.admin === window.adminSoftphone);
console.log('Factory agent:', window.SoftphoneFactory?.agent === window.agentSoftphone);
```

All should return expected values:
- [ ] Admin role is 'admin'
- [ ] Agent role is 'agent'
- [ ] Softphone is aliased to admin
- [ ] Both are registered
- [ ] Factory references are correct

**Status:** ⬜ Pass | ⬜ Fail  
**Notes:** _______________________________________________

---

## 📊 Test Results Summary

| Test Section | Status | Notes |
|-------------|--------|-------|
| 1. Admin Initial Load | ⬜ Pass / ⬜ Fail | |
| 2. Admin Connection | ⬜ Pass / ⬜ Fail | |
| 3. Manual Call | ⬜ Pass / ⬜ Fail | |
| 4. Campaign Setup | ⬜ Pass / ⬜ Fail | |
| 5. Campaign Execution | ⬜ Pass / ⬜ Fail | |
| 6. Call Transfer | ⬜ Pass / ⬜ Fail | |
| 7. Agent Initial Load | ⬜ Pass / ⬜ Fail | |
| 8. Agent Connection | ⬜ Pass / ⬜ Fail | |
| 9. Agent Auto-Answer | ⬜ Pass / ⬜ Fail | |
| 10. Agent Call End | ⬜ Pass / ⬜ Fail | |
| 11. Edge Cases | ⬜ Pass / ⬜ Fail | |
| 12. Performance | ⬜ Pass / ⬜ Fail | |
| 13. Cross-Browser | ⬜ Pass / ⬜ Fail | |

---

## 🐛 Issues Found

| Issue # | Description | Severity | Status |
|---------|-------------|----------|--------|
| 1 | | ⬜ Critical / ⬜ High / ⬜ Medium / ⬜ Low | ⬜ Open / ⬜ Fixed |
| 2 | | ⬜ Critical / ⬜ High / ⬜ Medium / ⬜ Low | ⬜ Open / ⬜ Fixed |
| 3 | | ⬜ Critical / ⬜ High / ⬜ Medium / ⬜ Low | ⬜ Open / ⬜ Fixed |

---

## ✅ Sign-Off

**Tester Name:** _____________________  
**Date:** _____________________  
**Overall Status:** ⬜ Pass | ⬜ Fail | ⬜ Pass with Issues  

**Comments:**
_________________________________________________________________
_________________________________________________________________
_________________________________________________________________

---

**Version:** 2.0 (Refactored Architecture)  
**Last Updated:** 2025-12-13
