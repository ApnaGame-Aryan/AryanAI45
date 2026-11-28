# ARYAN AI – Offline Edition (Android)

बिना server के चलने वाला Android ऐप। सारी logic फोन के अंदर है।

## बिना इंटरनेट क्या-क्या चलता है
- समय, तारीख, दिन
- हिसाब: "25 गुणा 4", "(2+3)*4", "20% of 500"
- नोट्स: "नोट करो दूध लाना है", "नोट्स दिखाओ", "नोट 1 हटाओ", Notes टैब
- अलार्म: "सुबह 7 बजे अलार्म", "alarm at 6:30 pm", "5 बजे याद दिलाओ चाय" (फोन के Clock ऐप में सेट होता है, ऐप बंद होने पर भी बजता है)
- टाइमर: "10 मिनट का टाइमर", "timer 30 seconds"
- वेब: "YouTube खोलो", "youtube पर arijit songs सर्च करो", "search python tutorial" (ये खोलने के लिए इंटरनेट चाहिए)
- सिक्का / पासा, हिंदी + English दोनों में, voice input और बोलकर जवाब

## Optional: Online AI
Settings → Provider चुनिए → API key डालिए → Save। फिर जो सवाल ऑफलाइन commands से नहीं समझ आएगा, वो AI को जाएगा।
- Gemini की free key: aistudio.google.com
- Key सिर्फ आपके फोन में रहती है, इसलिए ऐप सिर्फ निजी इस्तेमाल करें।

## फोन से APK बनाना (GitHub Actions)
1. github.com पर नया repository बनाइए (जैसे `ARYAN-AI`)।
2. इस ZIP को extract करके **सारी files और folders** upload कीजिए। `.github` folder भी होना चाहिए (hidden folder है, ध्यान रखिए)।
3. Actions टैब → `Build ARYAN AI APK` → `Run workflow`।
4. 5-8 मिनट बाद run खोलिए → Artifacts → `ARYAN-AI-debug-apk` डाउनलोड कीजिए।
5. ZIP extract करके `app-debug.apk` install कीजिए ("Unknown sources" allow करना पड़ेगा)।

अगर build fail हो तो Actions में लाल run खोलकर error का आखिरी हिस्सा भेज दीजिए, मैं ठीक कर दूँगा।

## Limits
- Debug-signed APK है, Play Store के लिए अलग signing चाहिए।
- Voice input Google speech service पर निर्भर है, कुछ फोन पर इंटरनेट चाहिए।
- Offline commands fixed patterns पर चलते हैं, फ्री-फॉर्म सवालों के लिए AI key चाहिए।
