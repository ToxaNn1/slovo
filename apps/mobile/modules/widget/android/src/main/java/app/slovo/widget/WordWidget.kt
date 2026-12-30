package app.slovo.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import java.util.TimeZone
import java.util.concurrent.Executors

/** What the widget takes from the Edition and the AppConfig, which the prebuild writes into the app's strings. */
data class WidgetEdition(val id: String, val scheme: String, val openApp: String) {
  /**
   * The link that opens `entry` as the widget's, with the snapshot's `key`, or
   * without an Entry the app's root: the links of iOS's `EditionInfo.url`.
   */
  fun link(entry: WidgetEntry?, key: String?): String {
    if (entry == null) return "$scheme://?edition=$id"
    val keyParam = key?.let { "&key=$it" } ?: ""
    return "$scheme://entry/${entry.id}?from=widget$keyParam&edition=$id"
  }

  companion object {
    fun of(context: Context) = WidgetEdition(
      id = context.getString(R.string.slovo_widget_edition_id),
      scheme = context.getString(R.string.slovo_widget_scheme),
      openApp = context.getString(R.string.slovo_widget_open_app),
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
    val entry = pinned?.entry ?: entries.firstOrNull { it.id == picked.firstOrNull() }
    manager.updateAppWidget(placed, views(context, edition, entry, edition.link(entry, snapshot?.linkKey)))
  }

  private fun views(context: Context, edition: WidgetEdition, entry: WidgetEntry?, link: String) =
    RemoteViews(context.packageName, R.layout.slovo_widget).apply {
      setTextViewText(R.id.slovo_widget_headline, entry?.headline ?: edition.openApp)
      setTextViewText(R.id.slovo_widget_second_line, entry?.secondLine)
      setViewVisibility(R.id.slovo_widget_second_line, if (entry == null) View.GONE else View.VISIBLE)
      setContentDescription(R.id.slovo_widget, entry?.voiceOver ?: edition.openApp)
      val open = Intent(Intent.ACTION_VIEW, Uri.parse(link))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      setOnClickPendingIntent(
        R.id.slovo_widget,
        PendingIntent.getActivity(
          context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        ),
      )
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
