package com.aryan.ai

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.AlarmClock
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.concurrent.thread

class MainActivity : ComponentActivity(), TextToSpeech.OnInitListener {
    private lateinit var webView: WebView
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    private val speechLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val spoken = if (result.resultCode == RESULT_OK) {
            result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull().orEmpty()
        } else ""
        webView.evaluateJavascript("window.onNativeSpeechResult(${JSONObject.quote(spoken)})", null)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)

        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowContentAccess = false
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = WebChromeClient()
        webView.addJavascriptInterface(NativeBridge(), "AndroidBridge")
        setContentView(webView)
        webView.loadUrl("file:///android_asset/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.handleBack && window.handleBack()", null)
            }
        })
    }

    override fun onInit(status: Int) {
        ttsReady = status == TextToSpeech.SUCCESS
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_LONG).show()

    private fun extractError(body: String): String {
        return try {
            val msg = JSONObject(body).optJSONObject("error")?.optString("message").orEmpty()
            if (msg.isNotBlank()) ": " + msg.take(200) else ""
        } catch (e: Exception) {
            ""
        }
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun speak(text: String, lang: String) {
            runOnUiThread {
                if (!ttsReady) return@runOnUiThread
                val wanted = if (lang == "hi") Locale("hi", "IN") else Locale("en", "IN")
                val r = tts?.setLanguage(wanted)
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
                    tts?.setLanguage(Locale.getDefault())
                }
                tts?.speak(text.take(2000), TextToSpeech.QUEUE_FLUSH, null, "aryan-ai-utterance")
            }
        }

        @JavascriptInterface
        fun stopSpeaking() {
            runOnUiThread { tts?.stop() }
        }

        @JavascriptInterface
        fun startListening(langTag: String) {
            runOnUiThread {
                try {
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, langTag)
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "ARYAN AI")
                    }
                    speechLauncher.launch(intent)
                } catch (e: Exception) {
                    toast("Speech recognition इस फोन पर उपलब्ध नहीं है।")
                    webView.evaluateJavascript("window.onNativeSpeechResult('')", null)
                }
            }
        }

        @JavascriptInterface
        fun openUrl(url: String) {
            runOnUiThread {
                if (!(url.startsWith("https://") || url.startsWith("http://"))) return@runOnUiThread
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (e: ActivityNotFoundException) {
                    toast("Link खोलने के लिए कोई ऐप नहीं मिला।")
                }
            }
        }

        @JavascriptInterface
        fun setAlarm(hour: Int, minute: Int, message: String) {
            runOnUiThread {
                try {
                    val i = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                        putExtra(AlarmClock.EXTRA_HOUR, hour)
                        putExtra(AlarmClock.EXTRA_MINUTES, minute)
                        putExtra(AlarmClock.EXTRA_MESSAGE, message)
                        putExtra(AlarmClock.EXTRA_SKIP_UI, true)
                    }
                    startActivity(i)
                } catch (e: Exception) {
                    toast("अलार्म सेट नहीं हो पाया। फोन के Clock ऐप में खुद सेट करें।")
                }
            }
        }

        @JavascriptInterface
        fun setTimer(seconds: Int, message: String) {
            runOnUiThread {
                try {
                    val i = Intent(AlarmClock.ACTION_SET_TIMER).apply {
                        putExtra(AlarmClock.EXTRA_LENGTH, seconds)
                        putExtra(AlarmClock.EXTRA_MESSAGE, message)
                        putExtra(AlarmClock.EXTRA_SKIP_UI, true)
                    }
                    startActivity(i)
                } catch (e: Exception) {
                    toast("टाइमर सेट नहीं हो पाया। फोन के Clock ऐप में खुद सेट करें।")
                }
            }
        }

        @JavascriptInterface
        fun exitApp() {
            runOnUiThread { finish() }
        }

        /** Optional online AI: OpenAI-compatible /chat/completions, called natively (no CORS issues). */
        @JavascriptInterface
        fun askAI(id: Int, baseUrl: String, apiKey: String, model: String, messagesJson: String) {
            thread {
                var ok = false
                var out: String
                try {
                    if (!baseUrl.startsWith("https://")) throw IllegalArgumentException("Base URL https:// से शुरू होना चाहिए")
                    val body = JSONObject()
                        .put("model", model)
                        .put("messages", JSONArray(messagesJson))
                        .put("temperature", 0.7)
                    val conn = (URL(baseUrl.trimEnd('/') + "/chat/completions").openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 15000
                        readTimeout = 60000
                        doOutput = true
                        setRequestProperty("Authorization", "Bearer $apiKey")
                        setRequestProperty("Content-Type", "application/json")
                    }
                    conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    val code = conn.responseCode
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                    if (code in 200..299) {
                        out = JSONObject(text).getJSONArray("choices").getJSONObject(0)
                            .getJSONObject("message").getString("content").trim()
                        ok = true
                    } else {
                        out = "AI error (HTTP $code)" + extractError(text)
                    }
                } catch (e: Exception) {
                    out = "Connection error: " + (e.message ?: e.javaClass.simpleName)
                }
                val js = "window.onNativeAI($id,$ok,${JSONObject.quote(out)})"
                runOnUiThread { webView.evaluateJavascript(js, null) }
            }
        }
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        webView.destroy()
        super.onDestroy()
    }
}
