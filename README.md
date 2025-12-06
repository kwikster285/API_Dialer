# Web Softphone – User Manual

A browser-based VoIP softphone supporting multiple providers including SignalWire, Telnyx, Twilio, Vonage, and custom SIP servers.

## Quick Start

1. Open `index.html` in **Chrome** or **Edge** browser (recommended)
2. Allow microphone access when prompted
3. Select your VoIP provider
4. Enter your credentials
5. Start making calls!

---

## System Requirements

### Required
- **Browser**: Chrome 90+ or Edge 90+ (for best WebRTC support)
- **Microphone**: Working microphone/headset
- **Internet**: Stable broadband connection (minimum 1 Mbps)
- **Permissions**: Microphone access must be allowed

### Recommended
- **Headset**: Use headset to prevent echo
- **Network**: Wired connection or strong WiFi signal
- **Firewall**: Allow UDP traffic for best audio quality

---

## Technical Stack

### Frontend
- HTML5, Bootstrap 5, Font Awesome
- JavaScript (ES6+)
- No backend required – runs fully in browser

### Libraries
- **JsSIP v3.10+**: SIP over WebSocket
- **Twilio Device SDK**: Twilio WebRTC
- **Vonage Client SDK**: Vonage WebRTC

### File Structure
```
softphone/
├── index.html          # Main user interface
├── app.js              # Core logic (Telnyx, Twilio, Vonage, Custom SIP)
├── signalWire.js       # SignalWire-specific implementation
├── styles.css          # Custom styling
└── lib/
    ├── jssip.min.js    # SIP over WebSocket library
    └── twilio.min.js   # Twilio WebRTC SDK
```

---

## Supported Providers

| Provider       | Connection Type | Authentication Method | Best For |
|----------------|----------------|----------------------|----------|
| **SignalWire** | SIP over WSS   | SIP Credentials      | Modern cloud communications |
| **Telnyx**     | SIP over WSS   | SIP Credentials      | Carrier-grade voice |
| **Twilio**     | WebRTC         | Token URL            | Programmable communications |
| **Vonage**     | WebRTC         | Token URL            | Global connectivity |
| **Custom SIP** | SIP over WSS   | SIP Credentials      | Any WSS-compatible provider |

---

## Provider Setup Guides

### SignalWire Setup

**Step 1: Get Your Credentials**
1. Log into [SignalWire Dashboard](https://signalwire.com)
2. Go to **Resources** → **SIP Endpoints**
3. Create or select a SIP endpoint
4. Copy these details:
   - **Username**: The part before @ in SIP Address
   - **Password**: Click "Show Password"
   - **SIP Address**: Full address (e.g., `user@yourspace.sip.signalwire.com`)

**Step 2: Configure in Softphone**
```
Username: outbound-user
Password: [your generated password]
SIP Address: outbound-user@yourspace.sip.signalwire.com
```

**Step 3: Important Settings in SignalWire Dashboard**
- ✅ Enable **"WebRTC Ready"** on your SIP endpoint
- ✅ Enable **"Secure RTP (SRTP)"**
- ✅ Enable codecs: **PCMU** and **PCMA**
- ✅ Assign a phone number to your SIP endpoint

**Troubleshooting:**
- If registration fails: Check username/password are correct
- If calls don't connect: Verify phone number is assigned to SIP endpoint
- If no audio: Ensure "WebRTC Ready" and "SRTP" are enabled

---

### Telnyx Setup

**Step 1: Get Your Credentials**
1. Log into [Telnyx Portal](https://portal.telnyx.com)
2. Go to **SIP Connections**
3. Create a connection and note:
   - Username
   - Password

**Step 2: Configure in Softphone**
```
SIP Username: [your username]
SIP Password: [your password]
SIP Domain: sip.telnyx.com
WebSocket URL: wss://sip.telnyx.com:7443
```

---

### Twilio Setup

**Step 1: Set Up Token Server**
You need a backend server to generate access tokens. See [Twilio Voice JavaScript SDK Quickstart](https://www.twilio.com/docs/voice/sdks/javascript/get-started).

**Step 2: Configure in Softphone**
```
Token URL: https://your-backend.com/token
Identity: user1
```

---

### Vonage Setup

**Step 1: Set Up Token Server**
Similar to Twilio, you need a backend to generate JWT tokens. See [Vonage Client SDK Documentation](https://developer.vonage.com/en/vonage-client-sdk/overview).

**Step 2: Configure in Softphone**
```
Token URL: https://your-backend.com/vonage-token
User ID: user1
```

---

### Custom SIP Setup

For any SIP provider supporting WebSocket connections:
```
SIP Username: [provided by your SIP provider]
SIP Password: [provided by your SIP provider]
SIP Domain: sip.yourprovider.com
WebSocket URL: wss://sip.yourprovider.com:5061
```

---

##  Making Calls

### Outbound Calls
1. Ensure you're connected (green "Connected" badge)
2. Enter phone number with country code (e.g., `+18502903611`)
3. Click the green phone button
4. Wait for "Ringing..." then "Connected"
5. You'll see "🔊 Call Active" indicator when audio is working

### Incoming Calls
1. When a call comes in, you'll see a browser popup
2. Click "OK" to answer or "Cancel" to decline
3. Allow microphone access if prompted
4. Call will connect automatically

### During Call
- **Volume**: Use the audio player controls that appear
- **Mute**: Use your headset mute button
- **Hang Up**: Click the red "Hang Up" button

---

##  Microphone Test

Before making your first call:
1. Click **"🎤 Test Microphone"** button on the dialer screen
2. Allow microphone access when prompted
3. You should see: "✓ Microphone working: [Device Name]"
4. If test fails, follow the instructions shown

---

## Troubleshooting

### Can't Connect to Provider

**Symptoms:** "Registration failed" or "Connection failed"

**Solutions:**
- ✅ Double-check username and password (no extra spaces)
- ✅ Verify SIP Address/Domain is correct
- ✅ Check your internet connection
- ✅ Try refreshing the page (Ctrl+F5)

---

### No Audio on Calls

**Symptoms:** Call connects but can't hear the other person

**Solutions:**
1. **Check microphone permission:**
   - Click padlock icon in browser address bar
   - Ensure microphone is set to "Allow"
   - Refresh the page

2. **Check system audio:**
   - Ensure speakers/headset are not muted
   - Check Windows Sound Mixer (right-click speaker icon)
   - Verify browser volume is up

3. **Test microphone:**
   - Click "🎤 Test Microphone" button
   - Should show "✓ Microphone working"

4. **Check SignalWire settings** (if using SignalWire):
   - Dashboard → SIP Endpoint → Ensure "WebRTC Ready" is enabled
   - Dashboard → SIP Endpoint → Ensure "SRTP" is enabled

5. **Corporate network?**
   - If on corporate WiFi, firewall may block audio
   - Try mobile hotspot or home network to test
   - Contact IT department about WebRTC/UDP access

---

### Call Connects But Drops Immediately

**Symptoms:** "Call failed" or call ends within seconds

**Solutions:**
- ✅ Check SignalWire/provider account balance
- ✅ Verify phone number is in correct format (with country code)
- ✅ Ensure number is assigned to your SIP endpoint
- ✅ Check provider dashboard for error logs

---

### Session Expired

**Symptoms:** Popup saying "Your session has expired"

**What It Means:** Your registration with the provider timed out (normal after ~10 minutes of inactivity)

**Solutions:**
- ✅ Click "OK" on the popup – it will auto-reconnect
- ✅ If it doesn't reconnect, click "Switch Provider" and reconnect manually
- ✅ This is normal behavior and not an error

---

### Connection Lost

**Symptoms:** "Connection lost" and automatic reconnection attempts

**What Happens:**
- Softphone will try to reconnect 3 times automatically
- Shows: "Reconnecting... (Attempt 1/3)"
- After 3 attempts, you'll need to reconnect manually

**Solutions:**
- ✅ Check your internet connection
- ✅ Wait for automatic reconnection
- ✅ If all attempts fail, click "Switch Provider" and reconnect

---

### Browser Compatibility Issues

**Chrome/Edge (Recommended):** Full support, best performance

**Firefox:** Partial support, may have audio issues

**Safari:** Limited WebRTC support, not recommended

**Mobile Browsers:** Not officially supported

---

## Network Requirements

### Ports (for IT departments)
- **Outbound**: TCP 443 (WSS), UDP 16384-32767 (RTP audio)
- **Protocols**: WebSocket Secure (WSS), SRTP, STUN

### Firewall Configuration
If behind corporate firewall, may need:
- Allow WebSocket connections to provider domains
- Allow UDP traffic for RTP (audio streams)
- Enable STUN protocol for NAT traversal
- Or add a STUN Server credentials.

### Bandwidth
- **Minimum**: 100 kbps per call
- **Recommended**: 200+ kbps per call
- **Codec**: PCMU/PCMA (G.711) uses ~64 kbps

---

## Call Flow Diagram
```
Browser (Softphone)
    ↓ (WebSocket Secure - WSS)
VoIP Provider (SignalWire/Telnyx/etc)
    ↓ (SIP/RTP)
PSTN Network
    ↓
Destination Phone Number
```

### Outbound Calls
```
You dial +18502903611
    → Softphone sends: sip:+18502903611@provider.com
    → Provider routes to PSTN
    → Destination phone rings
```

### Inbound Calls
```
Someone dials your assigned number
    → Provider receives call from PSTN
    → Provider routes to your SIP endpoint
    → Softphone rings in browser
```

---

## Security & Privacy

- ✅ All connections use **WSS (WebSocket Secure)** – encrypted like HTTPS
- ✅ Audio streams use **SRTP (Secure RTP)** – end-to-end encryption
- ✅ Credentials stored only in browser session (not saved)
- ✅ No call recording by softphone (provider may record)

---

## Call History & Logs

### Call History Table
- **Time**: When call started
- **From**: Always "You" (your endpoint)
- **To**: Number you called or "Incoming"
- **Status**: Connected, Failed, Ended
- **Duration**: Call length in seconds

### Export Call History
Click **"Export CSV"** button to download call logs for records.

### Connection Log
Shows real-time status messages:
- Blue (Info): Connection status, call progress
- Green (Success): Connected, audio working
- Yellow (Warning): Reconnecting, session expired
- Red (Error): Failed connections, mic issues

---

## Tips for Best Call Quality

1. **Use a Headset**: Prevents echo and feedback
2. **Wired Internet**: More stable than WiFi
3. **Close Other Apps**: Free up bandwidth
4. **Allow Browser Permissions**: Enable mic access permanently
5. **Regular Network**: Avoid VPNs if possible (can cause latency)
6. **Quiet Environment**: Background noise affects call quality

---

## Getting Help

### Provider Support
- **SignalWire**: https://signalwire.com/support
- **Telnyx**: https://telnyx.com/support
- **Twilio**: https://www.twilio.com/help
- **Vonage**: https://developer.vonage.com/support

### Common Error Messages

| Message | Meaning | Solution |
|---------|---------|----------|
| "Please fill in all fields" | Missing credentials | Enter username, password, SIP address |
| "Registration failed" | Wrong credentials | Check username/password |
| "Microphone access required" | No mic permission | Allow microphone in browser |
| "Connection failed - Check network" | Network/firewall issue | Check internet, try different network |
| "Session expired" | Registration timeout | Will auto-reconnect, or reconnect manually |
| "Already in a call" | Can't make multiple calls | Hang up current call first |

---

## License & Credits

- Built with JsSIP, Twilio SDK, and Vonage SDK
- Bootstrap 5 for UI
- Font Awesome for icons

---

## Version History

**v1.0 - Production Ready**
- SignalWire, Telnyx, Twilio, Vonage, Custom SIP support
- Auto-reconnection on connection loss
- Session expiry handling
- Microphone testing
- Call history with CSV export
- User-friendly logging

---
