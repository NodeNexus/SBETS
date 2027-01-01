package io.github.nodenexus.sbets

import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject

/** What the page may ask the phone. The page knows it as window.SbetsNative, see ui/native.js. Calls come from a thread of their own. */
@Suppress("unused")
class Phone(private val home: MainActivity, private val store: Store, private val updater: Updater) {
    // The book
    @JavascriptInterface fun info(): String = JSONObject().put("version", BuildConfig.VERSION_NAME).put("lock", store.lock).put("remind", store.remind).toString()
    @JavascriptInterface fun read(name: String): String? = store.read(name)
    @JavascriptInterface fun write(name: String, text: String): Boolean = store.write(name, text)
    @JavascriptInterface fun erase(name: String) = store.erase(name)
    @JavascriptInterface fun keepCopy(day: String, text: String) = store.keepCopy(day, text)
    @JavascriptInterface fun copies(): String = JSONArray(store.copyDays()).toString()
    @JavascriptInterface fun copy(day: String): String? = store.copy(day)

    /** New numbers for the widget and the reminders. */
    @JavascriptInterface fun publish(text: String) {
        if (text == store.published) return
        store.published = text
        home.runOnUiThread { BookWidget.redraw(home); Reminders.plan(home) }
    }

    // The screen
    @JavascriptInterface fun night(): Boolean = home.isNight()
    @JavascriptInterface fun space(): String = home.space
    @JavascriptInterface fun ready() = home.runOnUiThread(home::pageIsReady)
    @JavascriptInterface fun bars(lightIcons: Boolean, dark: Boolean) = home.runOnUiThread { home.colourBars(lightIcons, dark) }
    @JavascriptInterface fun holdBack(hold: Boolean) = home.runOnUiThread { home.holdBack(hold) }
    @JavascriptInterface fun tick() = home.runOnUiThread(home::tick)

    // Other apps
    @JavascriptInterface fun pay(link: String) = home.runOnUiThread { home.pay(link) }
    @JavascriptInterface fun save(name: String, type: String, data: String) = home.runOnUiThread { home.save(name, type, data) }
    @JavascriptInterface fun share(text: String) = home.runOnUiThread { home.share(text) }
    @JavascriptInterface fun copyText(text: String): Boolean = home.copyText(text)
    @JavascriptInterface fun copiedText(): String? = home.copiedText()
    @JavascriptInterface fun wish(): String = home.takeWish()

    // Settings
    @JavascriptInterface fun canLock(): Boolean = home.canLock()
    @JavascriptInterface fun setLock(on: Boolean) = home.runOnUiThread { home.setLock(on) }
    @JavascriptInterface fun setReminders(on: Boolean) = home.runOnUiThread { home.setReminders(on) }
    @JavascriptInterface fun addWidget(): Boolean = home.addWidget()
    @JavascriptInterface fun openSettings() = home.runOnUiThread(home::openSettings)

    // New versions
    @JavascriptInterface fun checkForUpdate(asked: Boolean) = home.runOnUiThread { updater.check(asked) }
    @JavascriptInterface fun installUpdate() = home.runOnUiThread(updater::install)
    @JavascriptInterface fun laterUpdate() = home.runOnUiThread(updater::later)
}
