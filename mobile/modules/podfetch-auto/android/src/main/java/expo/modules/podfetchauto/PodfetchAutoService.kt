package expo.modules.podfetchauto

import android.app.PendingIntent
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.ListeningExecutorService
import com.google.common.util.concurrent.MoreExecutors
import java.util.concurrent.Executors

/**
 * PodFetch in the car: Android Auto browses the [Library] and plays here,
 * with its own player, reporting where the user is to the server like the
 * app does. It signs in with the API key, so it works with any login.
 */
@OptIn(UnstableApi::class)
class PodfetchAutoService : MediaLibraryService() {
  private companion object {
    const val TAG = "PodfetchAuto"
    const val REPORT_EVERY_MS = 15_000L
  }

  private lateinit var player: ExoPlayer
  private lateinit var library: Library
  private var session: MediaLibrarySession? = null
  private val network: ListeningExecutorService = MoreExecutors.listeningDecorator(Executors.newFixedThreadPool(2))
  private val main = Handler(Looper.getMainLooper())

  private val reportProgress = object : Runnable {
    override fun run() {
      report()
      if (player.isPlaying) main.postDelayed(this, REPORT_EVERY_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    library = Library(this)
    player = ExoPlayer.Builder(this)
      .setAudioAttributes(
        AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(),
        true,
      )
      .setHandleAudioBecomingNoisy(true)
      .setSeekBackIncrementMs(15_000)
      .setSeekForwardIncrementMs(30_000)
      .build()
    player.addListener(object : Player.Listener {
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        main.removeCallbacks(reportProgress)
        if (isPlaying) main.postDelayed(reportProgress, REPORT_EVERY_MS) else report()
      }

      override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
        val previous = oldPosition.mediaItem ?: return
        if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION) {
          // Played to the end.
          val duration = previous.mediaMetadata.durationMs ?: oldPosition.positionMs
          report(previous, duration)
        } else if (oldPosition.mediaItemIndex != newPosition.mediaItemIndex) {
          report(previous, oldPosition.positionMs)
        }
      }
    })

    // Podcasts want jumps, not track skips, next to play/pause.
    val buttons = ImmutableList.of(
      CommandButton.Builder(CommandButton.ICON_SKIP_BACK_15)
        .setDisplayName("-15s")
        .setPlayerCommand(Player.COMMAND_SEEK_BACK)
        .setSlots(CommandButton.SLOT_BACK)
        .build(),
      CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD_30)
        .setDisplayName("+30s")
        .setPlayerCommand(Player.COMMAND_SEEK_FORWARD)
        .setSlots(CommandButton.SLOT_FORWARD)
        .build(),
    )
    val builder = MediaLibrarySession.Builder(this, player, Callback())
      .setMediaButtonPreferences(buttons)
    packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
      builder.setSessionActivity(
        PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
      )
    }
    session = builder.build()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

  override fun onTaskRemoved(rootIntent: Intent?) {
    if (!player.playWhenReady || player.mediaItemCount == 0) stopSelf()
  }

  override fun onDestroy() {
    main.removeCallbacks(reportProgress)
    report()
    session?.release()
    session = null
    player.release()
    network.shutdown()
    super.onDestroy()
  }

  private fun report() {
    val item = player.currentMediaItem ?: return
    report(item, player.currentPosition)
  }

  private fun report(item: MediaItem, positionMs: Long) {
    val episodeId = Library.episodeId(item.mediaId) ?: return
    val connection = Connection.load(this) ?: return
    network.execute {
      try {
        PodfetchApi(connection).logProgress(episodeId, positionMs / 1000)
      } catch (error: Exception) {
        Log.w(TAG, "Could not report progress of $episodeId", error)
      }
    }
  }

  private inner class Callback : MediaLibrarySession.Callback {
    override fun onGetLibraryRoot(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      params: LibraryParams?,
    ): ListenableFuture<LibraryResult<MediaItem>> = Futures.immediateFuture(LibraryResult.ofItem(library.root(), params))

    override fun onGetChildren(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      parentId: String,
      page: Int,
      pageSize: Int,
      params: LibraryParams?,
    ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> = network.submit<LibraryResult<ImmutableList<MediaItem>>> {
      val connection = Connection.load(this@PodfetchAutoService)
        ?: return@submit LibraryResult.ofError(
          SessionError(SessionError.ERROR_SESSION_AUTHENTICATION_EXPIRED, getString(R.string.podfetch_auto_sign_in)),
        )
      try {
        val children = library.children(parentId, PodfetchApi(connection))
        val paged = if (pageSize in 1 until Int.MAX_VALUE) children.drop(page * pageSize).take(pageSize) else children
        LibraryResult.ofItemList(paged, params)
      } catch (error: AuthException) {
        LibraryResult.ofError(
          SessionError(SessionError.ERROR_SESSION_AUTHENTICATION_EXPIRED, getString(R.string.podfetch_auto_sign_in)),
        )
      } catch (error: Exception) {
        Log.w(TAG, "Could not load $parentId", error)
        LibraryResult.ofError(SessionError(SessionError.ERROR_IO, getString(R.string.podfetch_auto_unreachable)))
      }
    }

    override fun onGetItem(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      mediaId: String,
    ): ListenableFuture<LibraryResult<MediaItem>> {
      val item = library.item(mediaId)
        ?: return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
      return Futures.immediateFuture(LibraryResult.ofItem(item, null))
    }

    override fun onSetMediaItems(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      mediaItems: MutableList<MediaItem>,
      startIndex: Int,
      startPositionMs: Long,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> = network.submit<MediaSession.MediaItemsWithStartPosition> {
      // The car sends one picked episode: play it and the rest of its list.
      val picked = mediaItems.getOrNull(startIndex.coerceAtLeast(0)) ?: mediaItems.first()
      val queue = if (mediaItems.size == 1) resolveQueue(picked.mediaId) else mediaItems.mapNotNull { resolve(it.mediaId) }
      if (queue.isEmpty()) throw IllegalArgumentException("Unknown item ${picked.mediaId}")
      val start = if (mediaItems.size == 1) 0 else queue.indexOfFirst { it.mediaId == picked.mediaId }.coerceAtLeast(0)
      val position = if (startPositionMs == C.TIME_UNSET) library.startPositionMs(queue[start]) else startPositionMs
      MediaSession.MediaItemsWithStartPosition(queue, start, position)
    }

    override fun onAddMediaItems(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      mediaItems: MutableList<MediaItem>,
    ): ListenableFuture<MutableList<MediaItem>> = network.submit<MutableList<MediaItem>> {
      mediaItems.mapNotNull { resolve(it.mediaId) }.toMutableList()
    }

    /** "Resume" on the car's media screen: the episode heard last. */
    override fun onPlaybackResumption(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      isForPlayback: Boolean,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> = network.submit<MediaSession.MediaItemsWithStartPosition> {
      val connection = Connection.load(this@PodfetchAutoService) ?: throw IllegalStateException("Not signed in")
      val recent = library.children(Library.CONTINUE, PodfetchApi(connection)).filter { it.mediaMetadata.isPlayable == true }
      if (recent.isEmpty()) throw IllegalStateException("Nothing to resume")
      MediaSession.MediaItemsWithStartPosition(recent, 0, library.startPositionMs(recent.first()))
    }
  }

  private fun resolve(mediaId: String): MediaItem? = library.item(mediaId) ?: run {
    refreshRecent()
    library.item(mediaId)
  }

  private fun resolveQueue(mediaId: String): List<MediaItem> {
    if (library.item(mediaId) == null) refreshRecent()
    return library.queueFrom(mediaId)
  }

  /** After a restart nothing is cached; the car mostly replays recent episodes. */
  private fun refreshRecent() {
    val api = PodfetchApi(Connection.load(this) ?: return)
    for (list in listOf(Library.LATEST, Library.CONTINUE)) {
      try {
        library.children(list, api)
      } catch (error: Exception) {
        Log.w(TAG, "Could not load $list", error)
      }
    }
  }
}
