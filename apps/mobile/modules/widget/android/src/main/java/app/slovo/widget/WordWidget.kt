package app.slovo.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.widget.RemoteViews
import java.util.TimeZone
import java.util.concurrent.Executors

/** What the widget takes from the Edition and the AppConfig, which the prebuild writes into its resources. */
data class WidgetEdition(val id: String, val scheme: String) {
  /**
   * The link that opens `entry` as the widget's, with the snapshot's `key`, or
   * without an Entry the app's root: the links of iOS's `EditionInfo.url`.
   * With `play`, the app also reads the Entry's Word once as it opens.
   */
  fun link(entry: WidgetEntry?, key: String?, play: Boolean = false): String {
    if (entry == null) return "$scheme://?edition=$id"
    val keyParam = key?.let { "&key=$it" } ?: ""
    val playParam = if (play) "&play=1" else ""
    return "$scheme://entry/${entry.id}?from=widget$keyParam$playParam&edition=$id"
  }

  companion object {
    fun of(context: Context) = WidgetEdition(
      id = context.getString(R.string.slovo_widget_edition_id),
      scheme = context.getString(R.string.slovo_widget_scheme),
    )
  }
}

/**
 * The Word widget in the Widget Mode Усі слова. Each draw works out from the
 * Widget Snapshot and the phone's clock what this moment shows, so a draw held
 * back by Doze or battery saving is still right, and sets the next one.
 */
object WordWidget {
  /** The widget's own alarm: the next turn, the next local midnight or the end of the Pinned Word. */
  const val TURN = "app.slovo.widget.TURN"

  /** The key of the shuffle of Усі слова, the mode's name on iOS. */
  private const val SHUFFLE_KEY = "allEntries"

  /** A new Word every hour, and one at midnight. */
  internal val CADENCE = WidgetCadence.HOUR

  /** The shortest window Android lets an inexact alarm have. */
  private const val SHORTEST_WINDOW = 10 * 60 * 1000L

  /** The size of a launcher that names none: the one the widget is placed in, 4×2. */
  private val PLACED = SizeF(250f, 110f)

  private val drawing = Executors.newSingleThreadExecutor()

  /** Draws the widget off the main thread, one draw after the other, then calls `done`. */
  fun draw(context: Context, done: () -> Unit = {}) {
    val app = context.applicationContext
    drawing.execute {
      try {
        drawNow(app, WidgetEdition.of(app), CADENCE, System.currentTimeMillis())
      } catch (error: Exception) {
        Log.w("SlovoWidget", "Could not draw the widget", error)
      } finally {
        done()
      }
    }
  }

  /** Draws every placed widget as it is at `now` and sets the next draw; with none placed, takes it away. */
  internal fun drawNow(context: Context, edition: WidgetEdition, cadence: WidgetCadence, now: Long) {
    // Null on a device with no home-screen widgets.
    val manager: AppWidgetManager = AppWidgetManager.getInstance(context) ?: return
    val widget = ComponentName(context, WordWidgetProvider::class.java)
    val placed = manager.getAppWidgetIds(widget)
    if (placed.isEmpty()) return cancelTurn(context)

    val zone = TimeZone.getDefault()
    val snapshot = SnapshotStore.of(context).latest(edition.id)?.takeIf { it.onboardingFinished }
    val entries = snapshot?.run { entries(allEntries) }.orEmpty()
    val pinned = snapshot?.pinnedEntry(now)
    val moments = WidgetDay.schedule(now, entries.size, cadence.step, pinned?.until, zone)
    setTurn(context, now, moments[1])

    val picked = WidgetDay.picks(entries.map { it.id }, listOf(now), cadence.step, SHUFFLE_KEY, zone)
    val moment = WidgetMoment(
      date = now,
      entry = pinned?.entry ?: entries.firstOrNull { it.id == picked.firstOrNull() },
      pinned = pinned != null,
      linkKey = snapshot?.linkKey,
      streak = WidgetDay.streakDays(snapshot?.streak, now, zone),
      wordOfTheDaySeen = snapshot?.wordOfTheDaySeenOn == WidgetDay.localDate(now, zone),
    )
    val frame = WidgetFrame(context, edition)
    for (id in placed) {
      manager.updateAppWidget(id, views(frame, moment, manager.getAppWidgetOptions(id)))
    }
  }

  /** The widget in each size its launcher may show it in, which then picks one by itself. */
  private fun views(frame: WidgetFrame, moment: WidgetMoment, options: Bundle): RemoteViews {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION") // The typed getter is Android 13's.
      val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES).orEmpty()
      if (sizes.isNotEmpty()) return RemoteViews(sizes.distinct().associateWith { frame.views(moment, it) })
    }
    fun size(width: String, height: String) =
      SizeF(options.getInt(width).toFloat(), options.getInt(height).toFloat())
        .takeIf { it.width > 0 && it.height > 0 } ?: PLACED
    val portrait = size(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
    val landscape = size(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
    if (portrait == landscape) return frame.views(moment, portrait)
    return RemoteViews(frame.views(moment, landscape), frame.views(moment, portrait))
  }

  /**
   * Sets the next draw for `next` by the wall clock, without waking the phone:
   * asleep, it draws when it next wakes. Android may hold `set` back by three
   * quarters of the wait, so a longer wait takes the shortest window instead.
   */
  private fun setTurn(context: Context, now: Long, next: Long) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val turn = turn(context, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
    if ((next - now) * 3 / 4 <= SHORTEST_WINDOW) alarms.set(AlarmManager.RTC, next, turn)
    else alarms.setWindow(AlarmManager.RTC, next, SHORTEST_WINDOW, turn)
  }

  fun cancelTurn(context: Context) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    turn(context, PendingIntent.FLAG_NO_CREATE)?.let(alarms::cancel)
  }

  private fun turn(context: Context, flag: Int): PendingIntent? =
    PendingIntent.getBroadcast(
      context, 0, Intent(TURN).setClass(context, WordWidgetProvider::class.java),
      flag or PendingIntent.FLAG_IMMUTABLE,
    )
}
