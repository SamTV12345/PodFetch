package expo.modules.podfetchauto

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Covers for the car, which loads artwork from content:// URIs only. A URI
 * names a cover by a hash; only covers the library listed are fetched, so
 * other apps can't make the phone download anything.
 */
class ArtworkProvider : ContentProvider() {
  companion object {
    private val known = ConcurrentHashMap<String, String>()

    /** The content:// URI the car loads [url] from; null for no cover. */
    fun uriFor(context: Context, url: String): Uri? {
      if (url.isBlank()) return null
      val key = hash(url)
      known[key] = url
      return Uri.Builder()
        .scheme("content")
        .authority("${context.packageName}.podfetchauto.artwork")
        .appendPath(key)
        .build()
    }

    private fun hash(text: String): String =
      MessageDigest.getInstance("SHA-1").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
  }

  override fun onCreate() = true

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
    val key = uri.lastPathSegment?.takeIf { it.matches(Regex("[0-9a-f]{40}")) }
      ?: throw FileNotFoundException(uri.toString())
    val context = context ?: throw FileNotFoundException(uri.toString())
    val file = File(File(context.cacheDir, "podfetch-auto-artwork").apply { mkdirs() }, key)
    if (!file.exists()) {
      val url = known[key] ?: throw FileNotFoundException(uri.toString())
      download(url, file)
      trim(file.parentFile!!)
    }
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
  }

  private fun download(url: String, file: File) {
    val http = URL(url).openConnection() as HttpURLConnection
    http.connectTimeout = 10_000
    http.readTimeout = 20_000
    http.instanceFollowRedirects = true
    if (http.responseCode !in 200..299) throw FileNotFoundException("$url answered ${http.responseCode}")
    // Several lists can ask for one cover at once: each writes its own part.
    val partial = File.createTempFile(file.name, ".part", file.parentFile)
    try {
      http.inputStream.use { input -> partial.outputStream().use { input.copyTo(it) } }
      if (!partial.renameTo(file) && !file.exists()) throw FileNotFoundException(file.toString())
    } finally {
      partial.delete()
    }
  }

  /** Keeps the newest covers; the car only shows a screenful at a time. */
  private fun trim(directory: File, keep: Int = 300) {
    val files = directory.listFiles()?.filter { !it.name.endsWith(".part") } ?: return
    if (files.size <= keep) return
    files.sortedByDescending { it.lastModified() }.drop(keep).forEach { it.delete() }
  }

  override fun getType(uri: Uri) = "image/*"

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0

  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}
