package io.github.nodenexus.sbets

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException

/** The files of the book. A new text is written next to the old one first, so an empty battery never leaves half a book. */
class Store(context: Context) {
    private val folder = File(context.filesDir, "book")
    private val copies = File(context.filesDir, "copies")
    private val choices = context.getSharedPreferences("choices", Context.MODE_PRIVATE)

    /** Ask for the fingerprint or the PIN before the book opens. */
    var lock: Boolean
        get() = choices.getBoolean("lock", false)
        set(on) = choices.edit().putBoolean("lock", on).apply()

    var remind: Boolean
        get() = choices.getBoolean("remind", false)
        set(on) = choices.edit().putBoolean("remind", on).apply()

    /** You pressed "Update", and Android first wants to hear that SBETS may install apps. */
    var wantsInstall: Boolean
        get() = choices.getBoolean("install", false)
        set(on) { choices.edit().putBoolean("install", on).commit() }

    /** The numbers for the widget and the reminders, as the page sent them last. */
    var published: String
        get() = choices.getString("published", null) ?: "{}"
        set(text) = choices.edit().putString("published", text).apply()

    fun read(name: String): String? = take(file(name))
    fun write(name: String, text: String): Boolean = put(file(name), text)
    fun erase(name: String) = AtomicFile(file(name)).delete()

    /** One copy for each day on which something was written in, the last 14 of them. */
    fun keepCopy(day: String, text: String) {
        if (DAY.matches(day) && put(File(copies, "$day.json"), text)) copyDays().drop(KEEP).forEach { File(copies, "$it.json").delete() }
    }

    fun copyDays(): List<String> = copies.list().orEmpty().map { it.removeSuffix(".json") }.filter(DAY::matches).sortedDescending()
    fun copy(day: String): String? = if (DAY.matches(day)) take(File(copies, "$day.json")) else null

    private fun file(name: String): File {
        require(NAME.matches(name)) { "Not a name for a file: $name" }
        return File(folder, "$name.json")
    }

    private fun take(file: File): String? = try { AtomicFile(file).readFully().decodeToString() } catch (_: IOException) { null }

    private fun put(file: File, text: String): Boolean {
        file.parentFile?.mkdirs()
        val safe = AtomicFile(file)
        val out = try { safe.startWrite() } catch (_: IOException) { return false }
        return try { out.write(text.encodeToByteArray()); safe.finishWrite(out); true } catch (_: IOException) { safe.failWrite(out); false }
    }

    private companion object {
        const val KEEP = 14
        val NAME = Regex("[a-z][a-z-]{0,39}")
        val DAY = Regex("\\d{4}-\\d{2}-\\d{2}")
    }
}
