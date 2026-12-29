package expo.modules.podfetchauto

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

data class Podcast(val id: String, val name: String, val imageUrl: String)

data class Episode(
  val episodeId: String,
  val podcastId: String,
  val name: String,
  val podcastName: String?,
  val imageUrl: String,
  val mediaUrl: String,
  val totalSeconds: Long,
  val positionSeconds: Long,
  val isVideo: Boolean,
)

data class Playlist(val id: String, val name: String)

/** The few calls the car needs, authenticated with the user's API key. */
class PodfetchApi(private val connection: Connection) {
  fun continueListening(): List<Episode> = array(get("/api/v1/podcasts/episode/lastwatched")).objects().map {
    episode(it.getJSONObject("podcastEpisode"), it.optJSONObject("podcast"), it.optJSONObject("episode"))
  }

  fun latest(): List<Episode> =
    JSONObject(get("/api/v1/podcasts/timeline?notListened=false&favoredEpisodes=false"))
      .getJSONArray("data")
      .objects()
      .map { episode(it.getJSONObject("podcast_episode"), it.optJSONObject("podcast"), it.optJSONObject("history")) }

  fun podcasts(): List<Podcast> = array(get("/api/v1/podcasts")).objects().map {
    Podcast(it.getString("id"), it.getString("name"), it.optString("image_url"))
  }

  fun episodes(podcast: Podcast): List<Episode> =
    array(get("/api/v1/podcasts/${encode(podcast.id)}/episodes")).objects().map {
      episode(it.getJSONObject("podcastEpisode"), null, it.optJSONObject("podcastHistoryItem"), podcast)
    }

  fun playlists(): List<Playlist> = array(get("/api/v1/playlist")).objects().map {
    Playlist(it.getString("id"), it.getString("name"))
  }

  fun playlist(id: String, podcastsById: Map<String, Podcast>): List<Episode> =
    JSONObject(get("/api/v1/playlist/${encode(id)}")).getJSONArray("items").objects().map {
      val episode = it.getJSONObject("podcastEpisode")
      episode(episode, null, it.optJSONObject("podcastHistoryItem"), podcastsById[episode.optString("podcast_id")])
    }

  /** Where the user is in an episode, in seconds, as the app reports it. */
  fun logProgress(episodeId: String, seconds: Long) {
    val body = JSONObject().put("podcastEpisodeId", episodeId).put("time", seconds).toString()
    request("POST", "/api/v1/podcasts/episode", body).close()
  }

  private fun episode(json: JSONObject, podcastJson: JSONObject?, history: JSONObject?, podcast: Podcast? = null): Episode {
    val localUrl = json.optString("local_url")
    val image = listOf(json.optString("local_image_url"), json.optString("image_url"), podcastJson?.optString("image_url"), podcast?.imageUrl)
      .firstOrNull { !it.isNullOrBlank() }
      .orEmpty()
    return Episode(
      episodeId = json.getString("episode_id"),
      podcastId = json.optString("podcast_id"),
      name = json.optString("name"),
      podcastName = podcastJson?.optString("name")?.takeIf { it.isNotBlank() } ?: podcast?.name,
      imageUrl = connection.mediaUrl(image),
      // The server's copy when it has one, the feed's file otherwise, as in the app.
      mediaUrl = if (localUrl.isNotBlank()) connection.mediaUrl(localUrl) else json.optString("url"),
      totalSeconds = json.optLong("total_time"),
      positionSeconds = history?.takeUnless { it.isNull("position") }?.optLong("position") ?: 0,
      isVideo = json.optBoolean("is_video"),
    )
  }

  private fun get(path: String): String = request("GET", path, null).use { it.bufferedReader().readText() }

  private fun request(method: String, path: String, body: String?): java.io.InputStream {
    val http = URL(connection.serverUrl + path).openConnection() as HttpURLConnection
    http.requestMethod = method
    http.connectTimeout = 10_000
    http.readTimeout = 20_000
    if (connection.apiKey.isNotBlank()) http.setRequestProperty("X-API-Key", connection.apiKey)
    http.setRequestProperty("Accept", "application/json")
    if (body != null) {
      http.doOutput = true
      http.setRequestProperty("Content-Type", "application/json")
      http.outputStream.use { it.write(body.toByteArray()) }
    }
    val status = http.responseCode
    if (status == 401 || status == 403) throw AuthException(status)
    if (status !in 200..299) throw IOException("$method $path answered $status")
    return http.inputStream
  }

  private fun array(text: String) = JSONArray(text)

  private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }

  private fun encode(value: String) = URLEncoder.encode(value, "UTF-8")
}

/** The server refused the API key: it was changed, or the user is gone. */
class AuthException(status: Int) : IOException("Server answered $status")
