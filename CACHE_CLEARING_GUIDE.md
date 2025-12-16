# 🔥 CACHE CLEARING GUIDE - MANDATORY STEPS

## ❌ PROBLEM: Browser is Loading OLD Cached Code

Your console shows:
```
[AGENT] UA registered - binding incoming handler  ← This code doesn't exist anymore!
[AGENT] Binding UA newRTCSession handler          ← This code doesn't exist anymore!
UA handlers: 2                                     ← Should be 1
```

**This means your browser is using CACHED JavaScript files!**

---

## ✅ SOLUTION: Clear ALL Caches (Follow EXACTLY)

### Step 1: Stop the Django Server

In your terminal where Django is running:
```
Ctrl + C
```

### Step 2: Clear Django Template Cache (if using cache)

```powershell
cd c:\Users\ashwa\Downloads\SoftPhoneX (2) (1)\SoftPhoneX\softphone
python manage.py clear_cache
```

If that command doesn't exist, manually delete cache:
```powershell
Remove-Item -Recurse -Force __pycache__
```

### Step 3: Restart Django Server

```powershell
python -m daphne -p 8000 softphone.asgi:application
```

### Step 4: Clear Browser Cache (CRITICAL!)

#### Option A: Hard Refresh (Try this first)
1. Open agent dashboard page
2. Press **Ctrl + Shift + R** (Windows)
3. Or **Ctrl + F5**

#### Option B: Clear All Cache (If Option A doesn't work)
1. Press **Ctrl + Shift + Delete**
2. Select:
   - ✅ Cached images and files
   - ✅ Cookies and other site data (optional)
3. Time range: **All time**
4. Click **Clear data**

#### Option C: Incognito/Private Window (Guaranteed fresh)
1. Press **Ctrl + Shift + N** (Chrome) or **Ctrl + Shift + P** (Firefox)
2. Open: `http://127.0.0.1:8000/agent/dashboard/`
3. Login and test

### Step 5: Verify New Code is Loaded

Open browser console and look for this message:
```
🔥 AGENT DASHBOARD v20251215-FIX - DOUBLE BINDING REMOVED
✅ This version has NO ua.on() binding in agent_dashboard.html
```

**If you DON'T see this message:** The old code is still cached!
**If you DO see this message:** New code is loaded! ✅

### Step 6: Run Verification Script

After connecting agent SIP, run in console:
```javascript
window.agentSoftphone.ua._events.newRTCSession.length
```

**Expected:** `1` ✅
**If you get `2`:** Cache not cleared, repeat steps above ❌

---

## 🔍 WHAT WE FIXED

### ✅ FIX 1: Added Cache-Busting Version Parameters

**File:** `agent_dashboard.html`

```html
<!-- OLD (cached forever) -->
<script src="{% static 'dialer/signalWire.js' %}"></script>

<!-- NEW (forces reload) -->
<script src="{% static 'dialer/signalWire.js' %}?v=20251215"></script>
```

### ✅ FIX 2: Added Version Check Console Log

```javascript
// This will appear in console if NEW code is loaded
console.log('🔥 AGENT DASHBOARD v20251215-FIX - DOUBLE BINDING REMOVED');
```

---

## 🧪 FINAL VERIFICATION CHECKLIST

After clearing cache and reloading:

- [ ] Console shows: `🔥 AGENT DASHBOARD v20251215-FIX`
- [ ] Console does NOT show: `UA registered - binding incoming handler`
- [ ] Console does NOT show: `Binding UA newRTCSession handler`
- [ ] `window.agentSoftphone.ua._events.newRTCSession.length === 1`
- [ ] No `app.js` errors in console
- [ ] Run full verification script - all tests pass

---

## 🚨 IF CACHE STILL NOT CLEARED

### Nuclear Option: Disable Cache in DevTools

1. Open DevTools (F12)
2. Go to **Network** tab
3. Check ✅ **Disable cache**
4. Keep DevTools OPEN
5. Refresh page (F5)

This forces browser to NEVER use cache while DevTools is open.

---

## 📞 AFTER CACHE IS CLEARED

You should see in console:
```
🔥 AGENT DASHBOARD v20251215-FIX - DOUBLE BINDING REMOVED
✅ This version has NO ua.on() binding in agent_dashboard.html
=== AGENT DASHBOARD INITIALIZATION START ===
[AGENT] ✓ Agent instance managed by agent-init.js
[AGENT] ✓ Waiting for admin connection...
[SignalWire] agent instance created (NO UI initialization)
[AGENT] ✓ Created window.agentSoftphone (ISOLATED, NO window.softphone)
[AGENT] ✓ Agent instance ready
[AGENT] ✓ UA events handled in SignalWireSIP.connect()
[AGENT] Auto-connecting to SIP...
[SignalWire] Registered as agent
[BIND] ✓ window.agentSoftphone bound
[AGENT] ✓ Waiting for incoming REFER INVITE...
[AGENT] 🔍 newRTCSession handlers: 1  ← MUST BE 1!
[AGENT] ✅ Single handler confirmed - REFER will work
```

**Notice:** NO MORE `UA registered - binding incoming handler` messages!

---

## 🎯 EXPECTED RESULT

After cache is cleared:
- ✅ Handler count: 1 (not 2)
- ✅ Transferred calls will appear in agent panel
- ✅ Auto-answer modal will show
- ✅ Beep will play
- ✅ Audio will connect

---

**Status:** Cache-busting version parameters added
**Next Step:** Clear browser cache and restart Django server
