package expo.modules.podfetchauto

import android.content.Context
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import java.util.concurrent.ConcurrentHashMap

/**
 * The tree the car browses: four tabs (continue, latest, podcasts,
 * playlists), podcasts and playlists open to their episodes. Every list it
 * hands out is remembered, so a tapped episode plays on into the rest.
 */
class Library(private val context: Context) {
  companion object {
    const val ROOT = "root"
    const val CONTINUE = "continue"
    const val LATEST = "latest"
    const val PODCASTS = "podcasts"
    const val PLAYLISTS = "playlists"
    private const val PODCAST = "podcast:"
    private const val PLAYLIST = "playlist:"
    private const val EPISODE = "episode:"

    // Content style hints Android Auto reads from a folder's extras.
    private const val BROWSABLE_HINT = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT"
    private const val PLAYABLE_HINT = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT"
    private const val STYLE_LIST = 1
    private const val STYLE_GRID = 2
    private const val COMPLETION_STATUS = "android.media.extra.PLAYBACK_STATUS"
    private const val COMPLETION_PERCENTAGE = "androidx.media.MediaItem.Extras.COMPLETION_PERCENTAGE"

    fun episodeId(mediaId: String): String? = mediaId.removePrefix(EPISODE).takeIf { mediaId.startsWith(EPISODE) }
  }

  private val items = ConcurrentHashMap<String, MediaItem>()
  private val lists = ConcurrentHashMap<String, List<String>>()
  private val listOf = ConcurrentHashMap<String, String>()
  private val podcasts = ConcurrentHashMap<String, Podcast>()

  fun root(): MediaItem = folder(ROOT, context.getString(R.string.podfetch_auto_name), STYLE_LIST)

  /** The children of [parentId], fetched from the server. */
  fun children(parentId: String, api: PodfetchApi): List<MediaItem> {
    val children = when {
      parentId == ROOT -> listOf(
        folder(CONTINUE, context.getString(R.string.podfetch_auto_continue), STYLE_LIST),
        folder(LATEST, context.getString(R.string.podfetch_auto_latest), STYLE_LIST),
        folder(PODCASTS, context.getString(R.string.podfetch_auto_podcasts), STYLE_GRID),
        folder(PLAYLISTS, context.getString(R.string.podfetch_auto_playlists), STYLE_LIST),
      )
      parentId == CONTINUE -> api.continueListening().map(::episode)
      parentId == LATEST -> api.latest().map(::episode)
      parentId == PODCASTS -> loadPodcasts(api).map { podcast ->
        folder(PODCAST + podcast.id, podcast.name, STYLE_LIST, podcast.imageUrl)
      }
      parentId == PLAYLISTS -> api.playlists().map { folder(PLAYLIST + it.id, it.name, STYLE_LIST) }
      parentId.startsWith(PODCAST) -> {
        val podcast = podcasts[parentId.removePrefix(PODCAST)]
          ?: loadPodcasts(api).first { it.id == parentId.removePrefix(PODCAST) }
        api.episodes(podcast).map(::episode)
      }
      parentId.startsWith(PLAYLIST) -> {
        if (podcasts.isEmpty()) loadPodcasts(api)
        api.playlist(parentId.removePrefix(PLAYLIST), podcasts).map(::episode)
      }
      else -> emptyList()
    }
    remember(parentId, children)
    return children
  }

  fun item(mediaId: String): MediaItem? = items[mediaId]

  /**
   * What to play when the car asks for [mediaId]: it and the episodes after
   * it in the list it was picked from.
   */
  fun queueFrom(mediaId: String): List<MediaItem> {
    val list = listOf[mediaId]?.let { lists[it] } ?: return listOfNotNull(items[mediaId])
    val start = list.indexOf(mediaId).coerceAtLeast(0)
    return list.drop(start).mapNotNull { items[it] }.filter { it.mediaMetadata.isPlayable == true }
  }

  /** Where to start [item]: where the user left off, unless it was finished. */
  fun startPositionMs(item: MediaItem): Long {
    val extras = item.mediaMetadata.extras ?: return 0
    val position = extras.getLong("positionSeconds")
    val total = extras.getLong("totalSeconds")
    if (position <= 0 || (total > 0 && position >= total - 5)) return 0
    return position * 1000
  }

  private fun loadPodcasts(api: PodfetchApi): List<Podcast> {
    val loaded = api.podcasts()
    loaded.forEach { podcasts[it.id] = it }
    return loaded
  }

  private fun remember(parentId: String, children: List<MediaItem>) {
    children.forEach {
      items[it.mediaId] = it
      // An episode in several lists plays on in the one it was last listed in.
      listOf[it.mediaId] = parentId
    }
    lists[parentId] = children.map { it.mediaId }
  }

  private fun folder(id: String, title: String, childStyle: Int, imageUrl: String = ""): MediaItem {
    val extras = Bundle().apply {
      putInt(BROWSABLE_HINT, childStyle)
      putInt(PLAYABLE_HINT, childStyle)
    }
    val metadata = MediaMetadata.Builder()
      .setTitle(title)
      .setIsBrowsable(true)
      .setIsPlayable(false)
      .setMediaType(if (id.startsWith(PODCAST)) MediaMetadata.MEDIA_TYPE_PODCAST else MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
      .setArtworkUri(ArtworkProvider.uriFor(context, imageUrl))
      .setExtras(extras)
      .build()
    return MediaItem.Builder().setMediaId(id).setMediaMetadata(metadata).build()
  }

  private fun episode(episode: Episode): MediaItem {
    val extras = Bundle().apply {
      putLong("positionSeconds", episode.positionSeconds)
      putLong("totalSeconds", episode.totalSeconds)
      when {
        episode.totalSeconds > 0 && episode.positionSeconds >= episode.totalSeconds - 5 -> putInt(COMPLETION_STATUS, 2)
        episode.positionSeconds > 0 -> {
          putInt(COMPLETION_STATUS, 1)
          if (episode.totalSeconds > 0) {
            putDouble(COMPLETION_PERCENTAGE, episode.positionSeconds.toDouble() / episode.totalSeconds)
          }
        }
        else -> putInt(COMPLETION_STATUS, 0)
      }
    }
    val metadata = MediaMetadata.Builder()
      .setTitle(episode.name)
      .setArtist(episode.podcastName)
      .setAlbumTitle(episode.podcastName)
      .setIsBrowsable(false)
      // Video episodes play as audio in the car.
      .setIsPlayable(episode.mediaUrl.isNotBlank())
      .setMediaType(MediaMetadata.MEDIA_TYPE_PODCAST_EPISODE)
      .setArtworkUri(ArtworkProvider.uriFor(context, episode.imageUrl))
      .setDurationMs(if (episode.totalSeconds > 0) episode.totalSeconds * 1000 else null)
      .setExtras(extras)
      .build()
    return MediaItem.Builder()
      .setMediaId(EPISODE + episode.episodeId)
      .setUri(episode.mediaUrl)
      .setMediaMetadata(metadata)
      .build()
  }
}
