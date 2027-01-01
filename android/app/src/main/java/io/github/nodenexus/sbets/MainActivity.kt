package io.github.nodenexus.sbets

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.SystemClock
import android.provider.Settings
import android.util.Base64
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewTreeObserver
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import java.io.File
import java.io.IOException
import kotlin.math.roundToInt
import org.json.JSONObject

/**
 * One window with the SBETS page in it. The page lies inside the app and gets nothing from the network;
 * this class lends it what only an app has: the files, the UPI apps, the camera, the lock, the updates.
 */
class MainActivity : Activity() {
    private lateinit var store: Store
    private lateinit var updater: Updater
    private lateinit var frame: FrameLayout
    private lateinit var page: WebView
    private lateinit var curtain: View
    private val usable get() = ::page.isInitialized

    /** Top and bottom of the screen that the bars of the phone cover, in the pixels of the page. */
    @Volatile var space = "[0,0]"; private set
    private var wish = JSONObject()
    private var picture: Uri? = null
    private var drawn = false
    private var holding = false
    private val back by lazy { OnBackInvokedCallback { call("sbetsBack") } }

    // What the updater tells this window. A new window takes over before the old one is gone, so each only takes away its own.
    private val hear = { text: String -> run("window.sbetsUpdate && sbetsUpdate($text)") }
    private val offer = { file: File -> openInstaller(file) }

    private var opened = false
    private var asking = false
    private var refused = false
    private var leftAt = 0L
    private var patience = SHORT

    private var camera: PermissionRequest? = null
    private var chosen: ValueCallback<Array<Uri>>? = null
    private var unsaved: ByteArray? = null

    // --- Start and stop ---

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        store = Store(this)
        updater = Updater.get(this)
        if (webViewVersion() < OLDEST) { askForNewWebView(); return }
        page = makePage()
        curtain = layoutInflater.inflate(R.layout.locked, null).apply { visibility = View.GONE; findViewById<View>(R.id.unlock).setOnClickListener { refused = false; askWho() } }
        frame = FrameLayout(this).apply { addView(page, MATCH, MATCH); addView(curtain, MATCH, MATCH); setOnApplyWindowInsetsListener { _, insets -> spread(insets) } }
        setContentView(frame)
        drawBehindBars()
        waitForPage()
        if (state == null) remember(intent)
        page.loadUrl("https://$HOST/index.html")
    }

    override fun onStart() {
        super.onStart()
        if (!usable) return
        updater.listener = hear
        updater.opener = offer
        guard()
    }

    override fun onResume() {
        super.onResume()
        if (!usable) return
        page.onResume()
        if (curtain.visibility == View.VISIBLE && !asking && !refused) askWho()
        if (store.wantsInstall) { store.wantsInstall = false; if (packageManager.canRequestPackageInstalls()) updater.install() else call("sbetsSay", getString(R.string.install_refused)) }
        updater.check(false)
    }

    override fun onPause() { if (usable) page.onPause(); super.onPause() }

    override fun onStop() {
        leftAt = SystemClock.elapsedRealtime()
        refused = false
        if (updater.opener === offer) updater.opener = null
        super.onStop()
    }

    override fun onDestroy() {
        if (updater.listener === hear) updater.listener = null
        if (usable) { frame.removeView(page); page.destroy() }
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        remember(intent)
        if (usable) call("sbetsWish")
    }

    override fun onConfigurationChanged(next: Configuration) {
        super.onConfigurationChanged(next)
        if (usable) { page.settings.textZoom = (next.fontScale * 100).roundToInt(); call("sbetsNight") }
    }

    // --- The page ---

    @SuppressLint("SetJavaScriptEnabled")
    private fun makePage() = WebView(this).apply {
        setBackgroundColor(getColor(R.color.page))
        overScrollMode = View.OVER_SCROLL_NEVER
        settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            setGeolocationEnabled(false)
            setSupportZoom(false)
        }
        addJavascriptInterface(Phone(this@MainActivity, store, updater), "SbetsNative")
        webViewClient = Pages()
        webChromeClient = Questions()
        WebView.setWebContentsDebuggingEnabled(applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
    }

    /** Serves the files of the page from the app. Everything else is answered with "not found", so nothing leaves the phone. */
    private inner class Pages : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
            val address = request.url
            val name = address.path.orEmpty().removePrefix("/").ifEmpty { "index.html" }
            if (address.host != HOST) return nothing()
            return try {
                val shared = picture
                if (name == PICTURE && shared != null) WebResourceResponse(contentResolver.getType(shared) ?: "image/*", null, contentResolver.openInputStream(shared))
                else WebResourceResponse(TYPES[name.substringAfterLast('.')] ?: "text/plain", if (name.endsWith("png") || name.endsWith("woff2")) null else "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), assets.open("page/$name"))
            } catch (_: IOException) { nothing() } catch (_: SecurityException) { nothing() }
        }

        private fun nothing() = WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), "".byteInputStream())

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == HOST) return false
            if (request.url.scheme == "https") leave(Intent(Intent.ACTION_VIEW, request.url))
            return true
        }

        /** The phone ran out of memory and stopped the page. The book is in a file, so starting again is enough. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { recreate(); return true }
    }

    private inner class Questions : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) = when {
            PermissionRequest.RESOURCE_VIDEO_CAPTURE !in request.resources -> request.deny()
            checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED -> request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
            else -> { camera?.deny(); camera = request; requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA) }
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) { if (camera == request) camera = null }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, wanted: FileChooserParams): Boolean {
            chosen?.onReceiveValue(null)
            chosen = callback
            val pictures = wanted.acceptTypes.any { it.startsWith("image/") }
            leave(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (pictures) "image/*" else "*/*"), CHOOSE)
            return true
        }
    }

    private fun run(script: String) = page.evaluateJavascript(script, null)
    private fun call(name: String, vararg texts: String) = run("window.$name && $name(${texts.joinToString(transform = JSONObject::quote)})")

    // --- The screen ---

    @Suppress("DEPRECATION")
    private fun drawBehindBars() {
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false)
        else frame.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }

    /** The page draws behind the bars and keeps clear of them by itself. The keyboard pushes it up instead. */
    private fun spread(insets: WindowInsets): WindowInsets {
        val left: Int; val top: Int; val right: Int; val bottom: Int; val keyboard: Int
        if (Build.VERSION.SDK_INT >= 30) {
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            left = bars.left; top = bars.top; right = bars.right; bottom = bars.bottom
            keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom
        } else @Suppress("DEPRECATION") {
            left = insets.systemWindowInsetLeft; top = insets.systemWindowInsetTop; right = insets.systemWindowInsetRight; bottom = insets.stableInsetBottom
            keyboard = if (insets.systemWindowInsetBottom > bottom) insets.systemWindowInsetBottom else 0
        }
        val typing = keyboard > bottom
        frame.setPadding(left, 0, right, if (typing) keyboard else 0)
        val density = resources.displayMetrics.density
        space = "[${(top / density).roundToInt()},${if (typing) 0 else (bottom / density).roundToInt()}]"
        run("window.sbetsSpace && sbetsSpace.apply(null, $space)")
        @Suppress("DEPRECATION") return if (Build.VERSION.SDK_INT >= 30) WindowInsets.CONSUMED else insets.consumeSystemWindowInsets()
    }

    fun colourBars(lightIcons: Boolean, dark: Boolean) {
        val paper = getColor(if (dark) R.color.page_dark else R.color.page_light)
        page.setBackgroundColor(paper)
        frame.setBackgroundColor(paper)
        if (Build.VERSION.SDK_INT >= 30) {
            val top = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS; val low = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance((if (lightIcons) 0 else top) or (if (dark) 0 else low), top or low)
        } else @Suppress("DEPRECATION") {
            val base = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            frame.systemUiVisibility = base or (if (lightIcons) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) or (if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR)
        }
    }

    fun isNight() = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    /** The start picture stays until there is a page to see, but not longer than two seconds. */
    private fun waitForPage() {
        val last = SystemClock.uptimeMillis() + 2000
        frame.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                if (!drawn && SystemClock.uptimeMillis() < last) return false
                frame.viewTreeObserver.removeOnPreDrawListener(this)
                return true
            }
        })
        frame.postDelayed(::show, 2000)
    }

    private fun show() { if (!drawn) { drawn = true; frame.invalidate() } }

    fun pageIsReady() = page.postVisualStateCallback(1, object : WebView.VisualStateCallback() { override fun onComplete(id: Long) = show() })

    /** While a sheet is open the back gesture belongs to the page. On the first page it leaves the app. */
    fun holdBack(hold: Boolean) {
        holding = hold
        if (Build.VERSION.SDK_INT < 33) return
        onBackInvokedDispatcher.unregisterOnBackInvokedCallback(back)
        if (hold && curtain.visibility != View.VISIBLE) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, back)
    }

    @Deprecated("For phones before Android 13")
    @SuppressLint("GestureBackNavigation")
    override fun onBackPressed() { if (usable && holding && curtain.visibility != View.VISIBLE) call("sbetsBack") else @Suppress("DEPRECATION") super.onBackPressed() }

    fun tick() { page.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY) }

    // --- The lock ---

    private val keyguard get() = getSystemService(KeyguardManager::class.java)
    fun canLock() = keyguard.isDeviceSecure

    fun setLock(on: Boolean) { store.lock = on && canLock(); opened = true; hideFromRecents() }

    private fun hideFromRecents() {
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(!store.lock)
        else if (store.lock) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    /** Covers the book when it was away for a while. A payment in a UPI app may take longer. */
    private fun guard() {
        if (asking) return
        val away = SystemClock.elapsedRealtime() - leftAt
        val patient = patience
        patience = SHORT
        hideFromRecents()
        if (!store.lock || !canLock() || (opened && away < patient)) { uncover(); return }
        opened = false
        curtain.visibility = View.VISIBLE
        page.visibility = View.INVISIBLE
        holdBack(holding)
        show()
    }

    private fun uncover() {
        opened = true
        if (page.visibility == View.VISIBLE) return
        curtain.visibility = View.GONE
        page.visibility = View.VISIBLE
        holdBack(holding)
    }

    private fun askWho() {
        asking = true
        if (Build.VERSION.SDK_INT >= 30) {
            BiometricPrompt.Builder(this).setTitle(getString(R.string.lock_title)).setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL).build()
                .authenticate(CancellationSignal(), mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { asking = false; uncover() }
                    override fun onAuthenticationError(code: Int, text: CharSequence) { asking = false; refused = true }
                })
        } else @Suppress("DEPRECATION") {
            val question = keyguard.createConfirmDeviceCredentialIntent(getString(R.string.lock_title), null)
            if (question == null) { asking = false; uncover() } else startActivityForResult(question, WHO)
        }
    }

    // --- Other apps ---

    @Suppress("DEPRECATION")
    private fun leave(intent: Intent, code: Int = NOTHING) {
        patience = LONG
        try { if (code == NOTHING) startActivity(intent) else startActivityForResult(intent, code) } catch (_: ActivityNotFoundException) {
            if (code != NOTHING) onActivityResult(code, RESULT_CANCELED, null)
            call("sbetsSay", getString(R.string.no_app))
        }
    }

    fun pay(link: String) {
        val payment = Intent(Intent.ACTION_VIEW, Uri.parse(link))
        if (payment.data?.scheme != "upi" || payment.resolveActivity(packageManager) == null) call("sbetsNoUpiApp")
        else leave(Intent.createChooser(payment, getString(R.string.pay_with)), PAY)
    }

    /** UPI apps answer in one text, or in separate parts. */
    private fun answerOf(data: Intent?): String {
        val parts = data?.extras ?: return ""
        return parts.getString("response") ?: listOf("txnId", "Status", "txnRef", "ApprovalRefNo").mapNotNull { name -> (parts.getString(name) ?: parts.getString(name.lowercase()))?.let { "$name=${Uri.encode(it)}" } }.joinToString("&")
    }

    fun share(text: String) = leave(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))

    fun copyText(text: String): Boolean = runCatching { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("SBETS", text)) }.isSuccess
    fun copiedText(): String? = runCatching { getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.coerceToText(this)?.toString() }.getOrNull()

    fun save(name: String, type: String, data: String) {
        unsaved = Base64.decode(data, Base64.DEFAULT)
        leave(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE)
    }

    private fun finishSaving(place: Uri?) {
        val data = unsaved
        unsaved = null
        val done = place != null && data != null && runCatching { contentResolver.openOutputStream(place, "wt")!!.use { it.write(data) } }.isSuccess
        run("window.sbetsSaved && sbetsSaved($done)")
        if (place != null && !done) call("sbetsSay", getString(R.string.not_saved))
    }

    /** What a shortcut, the tile, the widget or another app wants. The page fetches it with wish(). */
    private fun remember(intent: Intent) {
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val next = JSONObject()
        when (intent.action) {
            SCAN -> next.put("do", "scan")
            ADD -> next.put("do", "add")
            Intent.ACTION_SEND -> {
                val shared = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
                if (shared?.scheme == "content") { picture = shared; next.put("picture", "$PICTURE?${System.nanoTime()}") }
                else intent.getStringExtra(Intent.EXTRA_TEXT)?.let { next.put("text", it.take(40_000)) }
            }
        }
        synchronized(this) { wish = next }
    }

    fun takeWish(): String = synchronized(this) { wish.toString().also { wish = JSONObject() } }

    // --- Settings ---

    fun setReminders(on: Boolean) {
        if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTIFY)
        else remind(on)
    }

    private fun remind(on: Boolean) {
        store.remind = on
        Reminders.plan(this)
        run("window.sbetsSettings && sbetsSettings({ remind: $on })")
    }

    override fun onRequestPermissionsResult(code: Int, names: Array<String>, answers: IntArray) {
        val yes = answers.firstOrNull() == PackageManager.PERMISSION_GRANTED
        when (code) {
            CAMERA -> { camera?.let { if (yes) it.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else it.deny() }; camera = null }
            NOTIFY -> { remind(yes); if (!yes) call("sbetsSay", getString(R.string.notify_refused)) }
        }
    }

    fun addWidget(): Boolean {
        val manager = getSystemService(AppWidgetManager::class.java)
        return manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(ComponentName(this, BookWidget::class.java), null, null)
    }

    fun openSettings() = leave(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))

    // --- New versions ---

    /** The first time, Android asks you to allow SBETS to install its own updates. It may close the app for that, so the wish is written down. */
    private fun openInstaller(file: File) {
        if (!packageManager.canRequestPackageInstalls()) {
            store.wantsInstall = true
            call("sbetsSay", getString(R.string.install_allow))
            leave(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        } else leave(Intent(Intent.ACTION_VIEW).setDataAndType(UpdateFile.uri(this, file), UpdateFile.TYPE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }

    @Deprecated("The way of an Activity without libraries")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        val place = data?.data?.takeIf { result == RESULT_OK }
        when (code) {
            PAY -> call("sbetsPaid", answerOf(data))
            CHOOSE -> { chosen?.onReceiveValue(place?.let { arrayOf(it) }); chosen = null }
            SAVE -> finishSaving(place)
            WHO -> { asking = false; if (result == RESULT_OK) uncover() else refused = true }
        }
    }

    // --- Phones with a very old browser part ---

    private fun webViewVersion() = WebView.getCurrentWebViewPackage()?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0

    private fun askForNewWebView() {
        setContentView(R.layout.old)
        findViewById<Button>(R.id.old_button).setOnClickListener { runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${WebView.getCurrentWebViewPackage()?.packageName ?: "com.google.android.webview"}"))) } }
        findViewById<TextView>(R.id.old_text).text = getString(R.string.old_text, webViewVersion(), OLDEST)
    }

    companion object {
        const val SCAN = "io.github.nodenexus.sbets.SCAN"
        const val ADD = "io.github.nodenexus.sbets.ADD"
        /** Google keeps this name free for pages that lie inside apps. The storage of the page belongs to it, so it never changes. */
        private const val HOST = "appassets.androidplatform.net"
        private const val PICTURE = "shared-picture"
        private const val OLDEST = 114
        private const val SHORT = 30_000L
        private const val LONG = 10 * 60_000L
        private const val NOTHING = 0; private const val PAY = 1; private const val CHOOSE = 2; private const val SAVE = 3; private const val WHO = 4; private const val CAMERA = 5; private const val NOTIFY = 6
        private const val MATCH = FrameLayout.LayoutParams.MATCH_PARENT
        private val TYPES = mapOf("html" to "text/html", "css" to "text/css", "js" to "text/javascript", "svg" to "image/svg+xml", "png" to "image/png", "woff2" to "font/woff2", "webmanifest" to "application/manifest+json")
    }
}
