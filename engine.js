/* ARYAN AI offline engine: pure logic, no DOM, no network.
   handle(text, ctx) -> { reply, lang, action?, changed? }
   ctx = { notes: string[] (mutated in place), now: Date } */
(function (root) {
  'use strict';

  var DEV = '०१२३४५६७८९';
  var DAYS_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
  var DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MON_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
  var MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var SITES = [
    { keys: ['youtube', 'यूट्यूब', 'यूटयूब'], name: 'YouTube', url: 'https://www.youtube.com', search: 'https://www.youtube.com/results?search_query=' },
    { keys: ['google maps', 'maps', 'मैप', 'नक्शा'], name: 'Google Maps', url: 'https://maps.google.com', search: 'https://www.google.com/maps/search/' },
    { keys: ['gmail', 'जीमेल'], name: 'Gmail', url: 'https://mail.google.com' },
    { keys: ['whatsapp', 'व्हाट्सऐप', 'व्हाट्सएप', 'वॉट्सऐप'], name: 'WhatsApp', url: 'https://web.whatsapp.com' },
    { keys: ['instagram', 'इंस्टाग्राम'], name: 'Instagram', url: 'https://www.instagram.com' },
    { keys: ['facebook', 'फेसबुक'], name: 'Facebook', url: 'https://www.facebook.com' },
    { keys: ['google', 'गूगल'], name: 'Google', url: 'https://www.google.com', search: 'https://www.google.com/search?q=' }
  ];

  function norm(s) {
    return String(s == null ? '' : s).replace(/[०-९]/g, function (d) { return DEV.indexOf(d); }).replace(/\s+/g, ' ').trim();
  }
  function isHindi(s) { return /[ऀ-ॿ]/.test(s); }
  function has(t, list) { for (var i = 0; i < list.length; i++) if (t.indexOf(list[i]) !== -1) return true; return false; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- safe calculator (no eval) ---------- */
  function calc(expr) {
    var tokens = expr.match(/\d+(?:\.\d+)?|[+\-*\/()^%]/g);
    if (!tokens) throw new Error('syntax');
    var i = 0;
    function peek() { return tokens[i]; }
    function E() { var v = T(); while (peek() === '+' || peek() === '-') { var o = tokens[i++]; var r = T(); v = o === '+' ? v + r : v - r; } return v; }
    function T() {
      var v = P();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        var o = tokens[i++]; var r = P();
        if (o === '*') v *= r; else { if (r === 0) throw new Error('div0'); v = o === '/' ? v / r : v % r; }
      }
      return v;
    }
    function P() { var v = F(); if (peek() === '^') { i++; v = Math.pow(v, P()); } return v; }
    function F() {
      var t = tokens[i++];
      if (t === undefined) throw new Error('syntax');
      if (t === '-') return -F();
      if (t === '+') return F();
      if (t === '(') { var v = E(); if (tokens[i++] !== ')') throw new Error('syntax'); return v; }
      if (/^\d/.test(t)) return parseFloat(t);
      throw new Error('syntax');
    }
    var out = E();
    if (i !== tokens.length) throw new Error('syntax');
    if (!isFinite(out)) throw new Error('range');
    return out;
  }
  function fmtNum(n) { return String(+n.toFixed(6)); }

  /* ---------- time helpers ---------- */
  function fmtTime(h, m) {
    var ap = h >= 12 ? 'PM' : 'AM';
    var hh = h % 12 === 0 ? 12 : h % 12;
    return hh + ':' + pad(m) + ' ' + ap;
  }

  function parseClock(t, now) {
    // returns {h,m} in 24h or null
    var m = t.match(/(\d{1,2})(?:\s*[:.]\s*(\d{2}))?(?!\d)/);
    if (!m) return null;
    var h = parseInt(m[1], 10), min = m[2] ? parseInt(m[2], 10) : 0;
    if (h > 24 || min > 59) return null;
    if (h === 24) h = 0;
    var am = /\bam\b|a\.m|सुबह|सवेरे|subah|subha|morning|savere/.test(t);
    var pm = /\bpm\b|p\.m/.test(t);
    var shaam = /शाम|sham|shaam|evening/.test(t);
    var raat = /रात|raat|night/.test(t);
    var dopahar = /दोपहर|dopahar|afternoon|noon/.test(t);
    if (am) { if (h === 12) h = 0; }
    else if (pm || shaam) { if (h < 12) h += 12; }
    else if (raat) { if (h === 12) h = 0; else if (h >= 6 && h < 12) h += 12; }
    else if (dopahar) { if (h >= 1 && h <= 6) h += 12; }
    else if (h <= 12) {
      // ambiguous 12-hour time: choose the next upcoming occurrence
      if (h < 12) {
        var a = new Date(now.getTime()); a.setHours(h, min, 0, 0);
        var b = new Date(now.getTime()); b.setHours(h + 12, min, 0, 0);
        var nextA = a > now ? a - now : a - now + 864e5;
        var nextB = b > now ? b - now : b - now + 864e5;
        if (nextB < nextA) h += 12;
      }
    }
    return { h: h, m: min, match: m[0] };
  }

  function fmtDuration(sec, hi) {
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60, p = [];
    if (h) p.push(h + (hi ? ' घंटे' : ' hr'));
    if (m) p.push(m + (hi ? ' मिनट' : ' min'));
    if (s) p.push(s + (hi ? ' सेकंड' : ' sec'));
    return p.join(' ');
  }

  var KEYWORD_NOISE = /alarm|अलार्म|लगा(?:ओ|दो|दे|ना)?|laga(?:o|do|na)?|jaga(?:o|na|do)?|जगा(?:ओ|ना|दो)?|yaad dila(?:o|na|do)?|याद दिला(?:ओ|ना|दो)?|remind me to|remind me|remind|\bat\b|रिमाइंड|set|सेट|kar do|कर दो|karo|करो|please|plz|मुझे|mujhe|to|के लिए|ke liye|ka|का|की|बजे|baje|सुबह|subah|शाम|shaam|sham|रात|raat|दोपहर|dopahar|\bam\b|\bpm\b|timer|टाइमर|बाद|baad|\bin\b|later/gi;

  function cleanLabel(t, extra) {
    var s = t;
    if (extra) s = s.replace(extra, ' ');
    s = s.replace(KEYWORD_NOISE, ' ').replace(/\d+(?:\.\d+)?/g, ' ').replace(/[:.,]/g, ' ').replace(/\b(sec(?:ond)?s?|min(?:ute)?s?|hours?|hrs?|ghante|ghanta|मिनट|घंटे|घंटा|सेकंड|सेकेंड)\b/gi, ' ').replace(/मिनट|घंटे|घंटा|सेकंड|सेकेंड/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  /* ---------- main ---------- */
  function handle(raw, ctx) {
    var original = norm(raw);
    var t = original.toLowerCase();
    var hi = isHindi(original);
    var now = (ctx && ctx.now) || new Date();
    var notes = (ctx && ctx.notes) || [];
    function R(h, e, extra) {
      var o = { reply: hi ? h : e, lang: hi ? 'hi' : 'en' };
      if (extra) for (var k in extra) o[k] = extra[k];
      return o;
    }
    if (!t) return R('मुझे कोई कमांड नहीं मिली। दोबारा बोलिए।', "I didn't catch that. Please try again.");

    var noteWord = /\bnotes?\b|नोट/.test(t);

    /* --- notes --- */
    if (noteWord) {
      var delWord = /delete|remove|hatao|hata|clear|मिटा|हटा|डिलीट|delete karo/.test(t);
      var allWord = /\ball\b|saare|sare|sab|सारे|सभी|सब/.test(t);
      var num = t.match(/(\d+)/);
      if (delWord && allWord) {
        var n = notes.length; notes.length = 0;
        return R('सारे नोट्स हटा दिए (' + n + ')।', 'All notes deleted (' + n + ').', { changed: true, view: 'notes' });
      }
      if (delWord && num) {
        var idx = parseInt(num[1], 10);
        if (idx >= 1 && idx <= notes.length) {
          var gone = notes.splice(idx - 1, 1)[0];
          return R('नोट ' + idx + ' हटा दिया: ' + gone, 'Deleted note ' + idx + ': ' + gone, { changed: true, view: 'notes' });
        }
        return R('नोट नंबर ' + idx + ' नहीं मिला।', 'Note number ' + idx + ' not found.');
      }
      if (/dikha|dikhao|show|list|padh|padho|read|sunao|सुना|दिखा|पढ़|पढ|खोल|open|kholo|my notes|mere notes|मेरे नोट/.test(t) || /^(my )?notes?$|^नोट्स?$/.test(t)) {
        if (!notes.length) return R('अभी कोई नोट नहीं है।', 'You have no notes yet.', { view: 'notes' });
        var listed = notes.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n');
        return R('आपके नोट्स:\n' + listed, 'Your notes:\n' + listed, { view: 'notes' });
      }
      var body = null, mm;
      if ((mm = original.match(/^(?:ek\s+|एक\s+)?(?:note|नोट)\s*(?:karo|kar do|kar lo|kar|करो|कर दो|कर लो|कर|likho|likh lo|लिखो|लिख लो|add karo|add|save karo|save|:|-)?\s*[:\-]?\s*(.+)$/i))) body = mm[1];
      else if ((mm = original.match(/^(.+?)\s+(?:note|नोट)\s*(?:kar|कर|karo|करो|likh|लिख|save)/i))) body = mm[1];
      if (body && body.trim()) {
        body = body.trim();
        notes.push(body);
        return R('नोट कर लिया: ' + body, 'Noted: ' + body, { changed: true });
      }
      return R('नोट में क्या लिखना है? जैसे "नोट करो दूध लाना है"।', 'What should I note? Try "note buy milk".');
    }

    /* --- timer (X minute/ghante/second) --- */
    var tm = t.match(/(\d+(?:\.\d+)?)\s*(sec(?:ond)?s?|सेकंड|सेकेंड|min(?:ute)?s?|मिनट|घंटे|घंटा|ghante|ghanta|hours?|hrs?)/);
    var timerCue = /timer|टाइमर|baad|बाद|later|\bin\s+\d|के लिए|ke liye|remind|याद|yaad/.test(t);
    if (tm && timerCue && !/youtube|यूट्यूब/.test(t)) {
      var val = parseFloat(tm[1]), unit = tm[2];
      var secs = /^(sec|सेक)/.test(unit) ? val : /^(min|मिन)/.test(unit) ? val * 60 : val * 3600;
      secs = Math.round(secs);
      if (secs < 1 || secs > 86400) return R('टाइमर 1 सेकंड से 24 घंटे के बीच होना चाहिए।', 'Timer must be between 1 second and 24 hours.');
      var tlabel = cleanLabel(t, tm[0]);
      return R(fmtDuration(secs, true) + ' का टाइमर लगा रहा हूँ।', 'Setting a ' + fmtDuration(secs, false) + ' timer.',
        { action: { type: 'timer', seconds: secs, message: tlabel || 'ARYAN AI' } });
    }

    /* --- alarm / reminder --- */
    if (/alarm|अलार्म|jaga|जगा|yaad dila|याद दिला|remind|रिमाइंड/.test(t)) {
      var clock = parseClock(t, now);
      if (!clock) return R('कितने बजे का अलार्म लगाना है? जैसे "सुबह 7 बजे अलार्म"।', 'What time? For example "alarm at 7:30 am".');
      var label = cleanLabel(t, clock.match);
      return R(fmtTime(clock.h, clock.m) + ' का अलार्म सेट कर रहा हूँ' + (label ? ' (' + label + ')' : '') + '।',
        'Setting an alarm for ' + fmtTime(clock.h, clock.m) + (label ? ' (' + label + ')' : '') + '.',
        { action: { type: 'alarm', hour: clock.h, minute: clock.m, message: label || 'ARYAN AI' } });
    }

    /* --- percent --- */
    var pc = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|prtishat|pratishat|प्रतिशत|परसेंट|पर्सेंट)\s*(?:of|ka|ki|का|की|के)\s*(\d+(?:\.\d+)?)/);
    if (pc) {
      var pr = parseFloat(pc[1]) * parseFloat(pc[2]) / 100;
      return R(pc[1] + '% of ' + pc[2] + ' = ' + fmtNum(pr), pc[1] + '% of ' + pc[2] + ' = ' + fmtNum(pr));
    }

    /* --- calculator --- */
    var s = t
      .replace(/multiplied by|multiply|times|गुणा|गुना|\binto\b|इनटू/g, '*')
      .replace(/divided by|divide|भाग|\bby\b/g, '/')
      .replace(/\bplus\b|जोड़ो|जोड़|jod(?:o)?\b|प्लस/g, '+')
      .replace(/\bminus\b|घटाओ|घटा|ghata(?:o)?\b|माइनस/g, '-')
      .replace(/×/g, '*').replace(/÷/g, '/')
      .replace(/(\d)\s*x\s*(?=[\d(])/g, '$1*');
    var chunks = s.match(/[\d.()+\-*\/^%\s]+/g) || [];
    var best = null;
    for (var ci = 0; ci < chunks.length; ci++) {
      var c = chunks[ci].trim();
      if (/\d/.test(c) && /[\d)]\s*[+\-*\/^%]\s*[\d(\-]/.test(c) && (!best || c.length > best.length)) best = c;
    }
    var calcCue = /calc|hisab|हिसाब|कैलकुलेट|कितना होगा|kitna|equals|=|कितने/.test(t);
    if (best) {
      try { var v = calc(best); return R(best.replace(/\s+/g, ' ') + ' = ' + fmtNum(v), best.replace(/\s+/g, ' ') + ' = ' + fmtNum(v)); }
      catch (e) {
        if (e.message === 'div0') return R('शून्य से भाग नहीं दिया जा सकता।', 'Cannot divide by zero.');
        if (calcCue) return R('यह हिसाब मैं समझ नहीं पाया।', "I couldn't understand that calculation.");
      }
    }

    /* --- web: open / search --- */
    var openCue = /open|kholo|khol|खोलो|खोल|chalao|चलाओ|chala|चला|play|लगाओ|go to|जाओ/.test(t);
    var searchCue = /search|सर्च|खोजो|खोज|dhundo|dhoondo|ढूँढो|ढूंढो|ढूंढ|google karo|गूगल करो/.test(t);
    var site = null;
    for (var si = 0; si < SITES.length && !site; si++) if (has(t, SITES[si].keys)) site = SITES[si];
    var stop = /\b(open|kholo|khol|search|karo|kar|do|par|pe|me|mein|on|in|for|ke|liye|ko|ka|ki|the|a|play|chalao|chala|go|to|please|plz|mujhe|dhundo|dhoondo)\b|खोलो|खोल|सर्च|खोजो|खोज|करो|कर|पर|पे|में|को|का|की|के लिए|के|चलाओ|चला|लगाओ|ढूँढो|ढूंढो|ढूंढ|मुझे/g;
    function queryFrom(txt, keys) {
      var q = txt;
      keys.forEach(function (k) { q = q.split(k).join(' '); });
      return q.replace(stop, ' ').replace(/\s+/g, ' ').trim();
    }
    if (site && (openCue || searchCue || t === site.keys[0])) {
      var q = queryFrom(original.toLowerCase(), site.keys);
      if (q && site.search) return R(site.name + ' पर "' + q + '" खोज रहा हूँ।', 'Searching ' + site.name + ' for "' + q + '".', { action: { type: 'url', url: site.search + encodeURIComponent(q) } });
      return R(site.name + ' खोल रहा हूँ।', 'Opening ' + site.name + '.', { action: { type: 'url', url: site.url } });
    }
    if (searchCue) {
      var gq = queryFrom(original.toLowerCase(), []);
      if (!gq) return R('क्या सर्च करना है? जैसे "search Python tutorial"।', 'What should I search for?');
      return R('"' + gq + '" Google पर खोज रहा हूँ।', 'Searching Google for "' + gq + '".', { action: { type: 'url', url: 'https://www.google.com/search?q=' + encodeURIComponent(gq) } });
    }

    /* --- time / date --- */
    if (/\btime\b|\bsamay\b|\bwaqt\b|kitne baje|kitna baja|समय|टाइम|कितने बजे|कितना बजा|वक्त|वक़्त/.test(t)) {
      return R('अभी समय है ' + fmtTime(now.getHours(), now.getMinutes()) + '।', 'The time is ' + fmtTime(now.getHours(), now.getMinutes()) + '.');
    }
    if (/\bdate\b|tareekh|tarikh|aaj kya din|kaun sa din|which day|what day|today|तारीख|तारिख|तिथि|कौन सा दिन|कौनसा दिन|आज कौन|आज क्या दिन|दिनांक/.test(t)) {
      var d = now.getDate(), mo = now.getMonth(), y = now.getFullYear(), wd = now.getDay();
      return R('आज ' + DAYS_HI[wd] + ', ' + d + ' ' + MON_HI[mo] + ' ' + y + ' है।', 'Today is ' + DAYS_EN[wd] + ', ' + d + ' ' + MON_EN[mo] + ' ' + y + '.');
    }

    /* --- small talk / fun --- */
    if (/^(hi|hello|hey|hii+|namaste|namaskar|नमस्ते|हेलो|हैलो|हाय|नमस्कार|good (morning|evening|night|afternoon)|suprabhat|सुप्रभात|शुभ)/.test(t)) {
      var hr = now.getHours();
      var gh = hr < 12 ? 'सुप्रभात' : hr < 17 ? 'नमस्ते' : 'शुभ संध्या';
      var ge = hr < 12 ? 'Good morning' : hr < 17 ? 'Hello' : 'Good evening';
      return R(gh + '! मैं ARYAN AI हूँ। बताइए, क्या मदद करूँ?', ge + "! I'm ARYAN AI. How can I help?");
    }
    if (/thank|shukriya|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया|थैंक/.test(t)) return R('आपका स्वागत है!', "You're welcome!");
    if (/who are you|tum kaun|aap kaun|tumhara naam|aapka naam|your name|तुम कौन|आप कौन|तुम्हारा नाम|आपका नाम/.test(t)) {
      return R('मैं ARYAN AI हूँ, आपका पर्सनल असिस्टेंट। मैं बिना इंटरनेट के भी काम करता हूँ।', "I'm ARYAN AI, your personal assistant. I work offline too.");
    }
    if (/\bcoin\b|\bsikka\b|\btoss\b|सिक्का|टॉस/.test(t)) {
      var head = Math.random() < 0.5;
      return R(head ? 'चित (Heads)!' : 'पट (Tails)!', head ? 'Heads!' : 'Tails!');
    }
    if (/\bdice\b|\bdie\b|\bpasa\b|\bpaasa\b|पासा|डाइस/.test(t)) {
      var r6 = 1 + Math.floor(Math.random() * 6);
      return R('पासे पर आया: ' + r6, 'You rolled: ' + r6);
    }
    if (/help|madad|मदद|क्या कर सकते|kya kar sakte|commands|कमांड/.test(t)) {
      return R(
        'मैं ये कर सकता हूँ:\n• समय / तारीख बताना\n• "25 गुणा 4" जैसा हिसाब\n• "नोट करो दूध लाना है", "नोट्स दिखाओ"\n• "सुबह 7 बजे अलार्म", "10 मिनट का टाइमर"\n• "YouTube खोलो", "search Python tutorial"\n• सिक्का / पासा\nSettings में AI key डालने पर हर सवाल का जवाब भी दूँगा।',
        'I can:\n• Tell time / date\n• Calculate: "25 times 4", "20% of 500"\n• Notes: "note buy milk", "show notes"\n• "alarm at 7 am", "10 minute timer"\n• "open YouTube", "search Python tutorial"\n• Coin / dice\nAdd an AI key in Settings and I will answer anything.');
    }

    return { reply: null, lang: hi ? 'hi' : 'en', unknown: true };
  }

  var api = { handle: handle, calc: calc, norm: norm, isHindi: isHindi };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AryanEngine = api;
})(typeof window !== 'undefined' ? window : this);
