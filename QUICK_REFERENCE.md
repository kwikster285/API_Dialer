# Quick Reference: SignalWire SIP Architecture

## 🚀 Quick Start

### Admin Dashboard
```javascript
// Connect button automatically creates both instances
await SoftphoneFactory.connectBothFromForm();

// Access instances
window.adminSoftphone  // For outgoing calls and campaigns
window.agentSoftphone  // For incoming transfers
window.softphone       // Alias to adminSoftphone (backward compatibility)
```

### Making Calls

**Manual Call (Admin):**
```javascript
window.adminSoftphone.makeCall();
```

**Campaign Call (Admin ONLY):**
```javascript
const sip = window.adminSoftphone;
if (!sip || !sip.ua || !sip.ua.isRegistered()) {
  console.error('[CAMPAIGN] Admin SIP not ready');
  return;
}
sip.makeCallForCampaign(number, eventHandlers);
```

**Agent (Incoming Only):**
```javascript
// Agent auto-answers incoming transfers
// No manual dialing allowed
```

## 📋 Instance Roles

| Instance | Role | Purpose | Can Dial? | Can Receive? |
|----------|------|---------|-----------|--------------|
| `adminSoftphone` | admin | Outgoing calls, campaigns | ✅ Yes | ❌ No |
| `agentSoftphone` | agent | Incoming transfers | ❌ No | ✅ Yes (auto-answer) |

## 🔧 Common Operations

### Check if Admin is Ready
```javascript
const isReady = window.adminSoftphone?.ua?.isRegistered();
if (!isReady) {
  alert('Please connect SignalWire first');
  return;
}
```

### Transfer Call to Agent
```javascript
// Campaign.js handles this automatically
_transferToAgent(callItem, agent) {
  const sip = window.adminSoftphone;
  const target = `sip:${agent}@${domain}`;
  
  callItem.session.refer(target);
  this._detachAdmin(callItem);  // Release admin immediately
}
```

### Agent Auto-Answer Setup
```javascript
// Already configured in agent_dashboard.html
window.agentSoftphone.ua.on('newRTCSession', (e) => {
  const sess = e.session;
  if (sess.direction === 'incoming') {
    sess.answer({ mediaStream: stream });
    document.getElementById('transferBeep').play();
  }
});
```

## 🎯 Best Practices

### ✅ DO
- Use `window.adminSoftphone` for campaigns
- Check registration before making calls
- Release admin after transfer
- Let agent auto-answer transfers
- Use role parameter when creating instances

### ❌ DON'T
- Don't create SignalWireSIP without a role
- Don't use `window.softphone` in campaigns (use `adminSoftphone`)
- Don't manually answer on agent side
- Don't keep admin attached after transfer
- Don't mix UI and SIP lifecycle

## 🐛 Debugging

### Check Instance Status
```javascript
console.log('Admin exists:', !!window.adminSoftphone);
console.log('Admin role:', window.adminSoftphone?.role);
console.log('Admin registered:', window.adminSoftphone?.ua?.isRegistered());

console.log('Agent exists:', !!window.agentSoftphone);
console.log('Agent role:', window.agentSoftphone?.role);
console.log('Agent registered:', window.agentSoftphone?.ua?.isRegistered());
```

### Common Issues

**Issue: Form disappears**
- ✅ Fixed by removing `init()` from constructor
- Check: Constructor should NOT call `showScreen()`

**Issue: Campaign uses wrong instance**
- Check: Must use `window.adminSoftphone` NOT `window.softphone`
- Verify: `const sip = window.adminSoftphone;`

**Issue: Agent doesn't auto-answer**
- Check: Agent instance created with role='agent'
- Verify: UA event listener is set up
- Check: Microphone permissions granted

**Issue: Admin stuck on call after transfer**
- Check: `_detachAdmin()` is called
- Verify: `remoteAudio.srcObject = null`
- Check: Session listeners removed

## 📞 API Endpoints

### Transfer Request
```javascript
POST /api/request-transfer/
{
  "agent": "john",
  "call_id": "session-id",
  "from": "+1234567890"
}
```

### Agent Free Notification
```javascript
POST /api/agent-free/
{
  "agent": "john"
}
```

### Admin Status
```javascript
POST /api/admin/connected/
POST /api/admin/disconnected/
```

## 🔍 Console Log Prefixes

- `[FACTORY]` - SoftphoneFactory operations
- `[CAMPAIGN]` - Campaign runner
- `[AGENT]` - Agent dashboard
- `[SignalWire]` - SignalWireSIP class
- `[BIND]` - Instance binding
- `[ADMIN]` - Admin-specific operations

## 📊 Flow Diagrams

### Connection Flow
```
User clicks "Connect"
    ↓
SoftphoneFactory.connectBothFromForm()
    ↓
Create admin instance (role='admin')
    ↓
admin.init() → setupAudio() + bindUI()
    ↓
admin.connect(params)
    ↓
Create agent instance (role='agent')
    ↓
agent.setupAudio() (no full init)
    ↓
agent.connect(params)
    ↓
Show dialer screen
```

### Campaign Flow
```
Start Campaign
    ↓
Validate adminSoftphone registered
    ↓
Dial number using adminSoftphone
    ↓
Call accepted (human detected)
    ↓
Transfer to agent via REFER
    ↓
_detachAdmin() releases admin
    ↓
Campaign continues to next number
    ↓
Agent auto-answers transfer
    ↓
Agent modal shows customer number
    ↓
Beep plays
    ↓
Agent handles call
    ↓
Agent hangup → notify backend
```

### Transfer Flow
```
Admin dials customer (campaign)
    ↓
Customer answers
    ↓
Admin sends REFER to agent
    ↓
Admin releases ownership:
  - Stop audio
  - Remove listeners
  - Mark session detached
    ↓
Admin continues campaign
    ↓
Agent receives incoming session
    ↓
Agent auto-answers
    ↓
Agent modal appears
    ↓
Beep plays
    ↓
Agent talks to customer
```

## 🛠️ Customization

### Change Auto-Answer Behavior
Edit `agent_dashboard.html`:
```javascript
// To disable auto-answer (not recommended)
if (sess.direction === 'incoming') {
  // Show manual answer dialog instead
  showIncomingCallModal(customerNumber);
}
```

### Change Transfer Method
Edit `campaign.js`:
```javascript
// Use backend API instead of REFER
fetch('/api/request-transfer/', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
  body: JSON.stringify({ agent, call_id, from })
});
```

### Add Custom Event Handlers
```javascript
// In campaign.js _createCall()
const eventHandlers = {
  'accepted': () => {
    // Your custom logic
    console.log('Call accepted!');
  },
  'ended': () => {
    // Your custom logic
    console.log('Call ended!');
  }
};
```

## 📚 Further Reading

- [JsSIP Documentation](https://jssip.net/documentation/)
- [SignalWire SIP Guide](https://developer.signalwire.com/)
- [WebRTC Best Practices](https://webrtc.org/getting-started/overview)

---

**Last Updated:** 2025-12-13  
**Version:** 2.0 (Refactored Architecture)
