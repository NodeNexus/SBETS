package io.github.nodenexus.sbets

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.net.ssl.SSLException
import org.json.JSONException
import org.json.JSONObject

/** One published version, as update.json describes it. */
class Release(val code: Long, val version: String, val address: String, val sha256: String, val size: Long, val notes: String) {
    companion object {
        fun read(text: String): Release {
            val json = try { JSONObject(text) } catch (_: JSONException) { throw IOException("The description of the update is damaged.") }
            val release = Release(json.optLong("versionCode"), json.optString("versionName").trim(), json.optString("apkUrl").trim(), json.optString("sha256").trim().lowercase(), json.optLong("size"), json.optString("releaseNotes").trim())
            if (release.code <= 0 || release.version.isEmpty() || !release.address.startsWith("https://") || !Regex("[0-9a-f]{64}").matches(release.sha256)) throw IOException("The description of the update is not complete.")
            return release
        }
    }
}

/**
 * Brings new versions of SBETS, which is not in the Play Store.
 *
 * The description and the app come over https. Before the installer of the phone opens, the file must have the
 * published size and checksum, be this app, be newer, and carry the same signature as the installed one.
 * There is one updater for the whole app, so a download goes on while the screen is turned.
 */
class Updater private constructor(private val app: Context) {
    private val worker = Executors.newSingleThreadExecutor { task -> Thread(task, "updates").apply { isDaemon = true } }
    private val main = Handler(Looper.getMainLooper())
    private val memory = app.getSharedPreferences("updates", Context.MODE_PRIVATE)
    private val folder = UpdateFile.folder(app)
    private var release: Release? = null
    /** After a download that failed, the description may have been corrected in the meantime. */
    private var stale = false
    private var busy = false
    private var state = JSONObject().put("state", "idle")

    init {
        // What is left of an update that is installed by now, or of half a download.
        worker.execute { folder.listFiles()?.filterNot { (it.name.removePrefix("sbets-").removeSuffix(".apk").toLongOrNull() ?: 0) > installedCode() }?.forEach { it.delete() } }
    }

    /** Hears every change as JSON, on the main thread. */
    var listener: ((String) -> Unit)? = null
    /** Opens the installer. Set while the app is in front. */
    var opener: ((File) -> Unit)? = null

    fun repeat() { listener?.invoke(state.toString()) }

    /** Looks for a newer version. By itself at most twice a day, and silent when that does not work. */
    fun check(asked: Boolean) {
        if (busy) { repeat(); return }
        if (!asked && System.currentTimeMillis() - memory.getLong(CHECKED, 0) < HALF_A_DAY) { repeat(); return }
        start(if (asked) "checking" else null) {
            try {
                val found = fetch()
                memory.edit().putLong(CHECKED, System.currentTimeMillis()).apply()
                val later = found != null && memory.getLong(LATER_CODE, 0) == found.code && System.currentTimeMillis() - memory.getLong(LATER_AT, 0) < A_DAY
                when {
                    found == null || found.code <= installedCode() -> tell(if (asked) "current" else "idle")
                    later && !asked -> tell("idle")
                    else -> { release = found; stale = false; tell(if (onDisk(found) == null) "available" else "ready") }
                }
            } catch (problem: Exception) { if (asked) tell("failed", message = explain(problem)) else tell("idle") }
        }
    }

    /** Downloads what is missing, checks it, and opens the installer. Also picks up again after the phone closed the app in between. */
    fun install() {
        if (busy) return
        start("downloading") {
            try {
                val wanted = release.takeUnless { stale } ?: fetch()?.takeIf { it.code > installedCode() }.also { release = it; stale = false }
                if (wanted == null) { tell("current"); return@start }
                val file = onDisk(wanted) ?: download(wanted)
                tell("ready")
                main.post { opener?.invoke(file) }
            } catch (problem: Exception) { stale = true; tell("failed", message = explain(problem)) }
        }
    }

    /** Not now. By itself the app asks again tomorrow. */
    fun later() {
        val offered = release ?: return
        memory.edit().putLong(LATER_CODE, offered.code).putLong(LATER_AT, System.currentTimeMillis()).apply()
        if (!busy) tell("idle")
    }

    private fun start(first: String?, task: () -> Unit) {
        busy = true
        if (first != null) tell(first, percent = -1)
        worker.execute { try { task() } finally { main.post { busy = false } } }
    }

    private fun tell(name: String, percent: Int = -1, message: String = "") {
        val now = JSONObject().put("state", name).put("percent", percent).put("message", message)
        release?.let { now.put("version", it.version).put("notes", it.notes) }
        main.post { state = now; repeat() }
    }

    // --- Network ---

    /** Null when nothing is published yet. */
    private fun fetch(): Release? = connect(app.getString(R.string.update_url)) { connection ->
        when (val answer = connection.responseCode) {
            HttpURLConnection.HTTP_NOT_FOUND -> null
            HttpURLConnection.HTTP_OK -> Release.read(connection.inputStream.readNBytesCompat(64 * 1024).decodeToString())
            else -> throw IOException("The update server answered $answer. Try again later.")
        }
    }

    private fun java.io.InputStream.readNBytesCompat(most: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val part = ByteArray(8192)
        while (true) { val count = read(part); if (count < 0) return out.toByteArray(); out.write(part, 0, count); if (out.size() > most) throw IOException("The description of the update is too long.") }
    }

    private fun download(wanted: Release): File = connect(wanted.address) { connection ->
        if (connection.responseCode != HttpURLConnection.HTTP_OK) throw IOException("The download did not start (${connection.responseCode}). Try again later.")
        folder.mkdirs()
        folder.listFiles()?.forEach { it.delete() }
        val part = File(folder, "part")
        val digest = MessageDigest.getInstance("SHA-256")
        val total = if (wanted.size > 0) wanted.size else connection.contentLengthLong
        var done = 0L
        var told = -1
        try {
            connection.inputStream.use { input ->
                part.outputStream().use { out ->
                    val piece = ByteArray(64 * 1024)
                    while (true) {
                        val count = input.read(piece)
                        if (count < 0) break
                        out.write(piece, 0, count)
                        digest.update(piece, 0, count)
                        done += count
                        if (wanted.size in 1 until done) throw SecurityException("The download is larger than published. It was not installed.")
                        val percent = if (total > 0) (done * 100 / total).toInt().coerceAtMost(100) else -1
                        if (percent != told) { told = percent; tell("downloading", percent) }
                    }
                }
            }
            tell("verifying")
            if ((wanted.size > 0 && done != wanted.size) || hex(digest.digest()) != wanted.sha256) throw SecurityException("The download is not the published file. It was not installed.")
            val file = place(wanted)
            if (!part.renameTo(file)) throw IOException("The update could not be saved.")
            try { inspect(file, wanted) } catch (problem: Exception) { file.delete(); throw problem }
            file
        } finally { part.delete() }
    }

    private fun place(wanted: Release) = File(folder, "sbets-${wanted.code}.apk")

    /** The file from an earlier download, when it is still right. */
    private fun onDisk(wanted: Release): File? {
        val file = place(wanted).takeIf(File::isFile) ?: return null
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input -> val piece = ByteArray(64 * 1024); while (true) { val count = input.read(piece); if (count < 0) break; digest.update(piece, 0, count) } }
            if (hex(digest.digest()) != wanted.sha256) throw SecurityException("old")
            inspect(file, wanted)
            file
        } catch (_: Exception) { file.delete(); null }
    }

    private fun <T> connect(address: String, use: (HttpURLConnection) -> T): T {
        require(address.startsWith("https://")) { "Updates only come over https." }
        val connection = (URL(address).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000; readTimeout = 30_000
            setRequestProperty("User-Agent", "SBETS/${BuildConfig.VERSION_NAME}"); setRequestProperty("Cache-Control", "no-cache")
        }
        return try { use(connection) } finally { connection.disconnect() }
    }

    // --- The checks ---

    private fun inspect(file: File, wanted: Release) {
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
        val inside = app.packageManager.getPackageArchiveInfo(file.path, flags) ?: throw SecurityException("The download is not an app. It was not installed.")
        if (inside.packageName != app.packageName) throw SecurityException("The download is another app. It was not installed.")
        if (code(inside) != wanted.code || wanted.code <= installedCode()) throw SecurityException("The download is not the newer version. It was not installed.")
        val mine = signers(app.packageManager.getPackageInfo(app.packageName, flags))
        if (mine.isEmpty() || mine != signers(inside)) throw SecurityException("The download is signed by somebody else. It was not installed.")
    }

    private fun installedCode() = code(app.packageManager.getPackageInfo(app.packageName, 0))
    private fun code(info: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()

    private fun signers(info: PackageInfo): Set<String> {
        val all = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.run { if (hasMultipleSigners()) apkContentsSigners else signingCertificateHistory } else @Suppress("DEPRECATION") info.signatures
        return all.orEmpty().map { hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }.toSet()
    }

    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

    private fun explain(problem: Exception): String = when (problem) {
        is UnknownHostException -> "There is no connection. Try again later."
        is SocketTimeoutException -> "The update server did not answer. Try again later."
        is SSLException -> "The secure connection failed. Look at the date and the time of the phone."
        else -> problem.message ?: "The update did not work."
    }

    companion object {
        private const val CHECKED = "checked"
        private const val LATER_CODE = "later_code"
        private const val LATER_AT = "later_at"
        private const val HALF_A_DAY = 12L * 60 * 60 * 1000
        private const val A_DAY = 2 * HALF_A_DAY
        @Volatile private var only: Updater? = null

        fun get(context: Context): Updater = only ?: synchronized(this) { only ?: Updater(context.applicationContext).also { only = it } }
    }
}
