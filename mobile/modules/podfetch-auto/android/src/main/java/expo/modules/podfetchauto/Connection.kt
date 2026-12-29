package expo.modules.podfetchauto

import android.content.Context

/**
 * The server and API key the app is signed in with, shared with the car. The
 * key is empty for a server without login.
 */
data class Connection(val serverUrl: String, val apiKey: String) {
  companion object {
    private const val PREFS = "podfetch_auto"
    private const val SERVER_URL = "serverUrl"
    private const val API_KEY = "apiKey"

    fun load(context: Context): Connection? {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val serverUrl = prefs.getString(SERVER_URL, null)?.trimEnd('/')
      val apiKey = prefs.getString(API_KEY, null).orEmpty()
      if (serverUrl.isNullOrBlank()) return null
      return Connection(serverUrl, apiKey)
    }

    fun save(context: Context, connection: Connection?) {
      val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      if (connection == null) {
        editor.clear()
      } else {
        editor
          .putString(SERVER_URL, connection.serverUrl.trimEnd('/'))
          .putString(API_KEY, connection.apiKey)
      }
      editor.apply()
    }
  }

  /**
   * [url] made absolute; server URLs get the API key, as streams need it
   * (the server already adds it to some).
   */
  fun mediaUrl(url: String): String {
    if (url.isBlank()) return url
    val absolute = if (url.startsWith("http://") || url.startsWith("https://")) url else serverUrl + "/" + url.trimStart('/')
    if (apiKey.isBlank() || Regex("[?&]apiKey=").containsMatchIn(absolute)) return absolute
    if (absolute != serverUrl && !absolute.startsWith("$serverUrl/")) return absolute
    val separator = if (absolute.contains('?')) '&' else '?'
    return absolute + separator + "apiKey=" + java.net.URLEncoder.encode(apiKey, "UTF-8")
  }
}
