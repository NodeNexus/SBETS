package io.github.nodenexus.sbets

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/** Lends the checked update to the installer of the phone. It knows one folder, and it only reads. */
class UpdateFile : ContentProvider() {
    override fun onCreate() = true
    override fun getType(uri: Uri) = TYPE
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY)
    override fun query(uri: Uri, columns: Array<String>?, where: String?, values: Array<String>?, order: String?): Cursor =
        file(uri).let { MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)).apply { addRow(arrayOf<Any>(it.name, it.length())) } }

    private fun file(uri: Uri): File {
        val name = uri.lastPathSegment.orEmpty()
        if (!NAME.matches(name)) throw FileNotFoundException(name)
        return File(folder(context!!), name)
    }

    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun update(uri: Uri, values: ContentValues?, where: String?, arguments: Array<String>?) = 0
    override fun delete(uri: Uri, where: String?, arguments: Array<String>?) = 0

    companion object {
        const val TYPE = "application/vnd.android.package-archive"
        private val NAME = Regex("sbets-\\d+\\.apk")
        fun folder(context: Context) = File(context.cacheDir, "updates")
        fun uri(context: Context, file: File): Uri = Uri.parse("content://${context.packageName}.update/${file.name}")
    }
}
