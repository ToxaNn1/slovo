package app.slovo.widget

import android.app.AlarmManager
import android.app.Application
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Looper
import android.util.SizeF
import android.view.View
import androidx.test.core.app.ApplicationProvider
import java.io.File
import java.util.TimeZone
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

private val EDITION = WidgetEdition(id = "uk", scheme = "slovo")

/** 30.12.2026, 21:31 in Kyiv. */
private val NOW = checkNotNull(WidgetClock.instant("2026-12-30T19:31:00Z"))

@RunWith(RobolectricTestRunner::class)
class WordWidgetTest {
  private val context: Application = ApplicationProvider.getApplicationContext()
  private val zone = TimeZone.getDefault()
  private val kyiv = TimeZone.getTimeZone("Europe/Kyiv")
  private val alarms get() = shadowOf(context.getSystemService(Context.ALARM_SERVICE) as AlarmManager)
  private val widgets = shadowOf(AppWidgetManager.getInstance(context))

  @Before fun inKyiv() = TimeZone.setDefault(kyiv)

  @After fun back() = TimeZone.setDefault(zone)

  private fun snapshot(change: JSONObject.() -> Unit = {}): String =
    JSONObject(exampleText()).put("linkKey", "KEY").apply { remove("pinned") }.apply(change).toString()

  private fun write(text: String) = SnapshotStore.of(context).write("widget-snapshot.json", text)

  /** Places a widget and waits for the draw the system asks for then, by the real clock. */
  private fun place(): Int {
    val widget = widgets.createWidget(WordWidgetProvider::class.java, R.layout.slovo_widget_empty)
    val drawn = CountDownLatch(1)
    WordWidget.draw(context) { drawn.countDown() }
    assertTrue(drawn.await(10, TimeUnit.SECONDS))
    return widget
  }

  private fun draw(now: Long = NOW, cadence: WidgetCadence = WordWidget.CADENCE) =
    WordWidget.drawNow(context, EDITION, cadence, now)

  private fun spoken(widget: Int): String =
    widgets.getViewFor(widget).findViewById<View>(WidgetFrame.ROOT).contentDescription.toString()

  private fun resize(widget: Int, vararg sizes: SizeF) {
    val options = Bundle()
    options.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, arrayListOf(*sizes))
    AppWidgetManager.getInstance(context).updateAppWidgetOptions(widget, options)
  }

  private fun tapped(widget: Int): Intent {
    widgets.getViewFor(widget).findViewById<View>(WidgetFrame.ROOT).performClick()
    shadowOf(Looper.getMainLooper()).idle()
    return shadowOf(context).nextStartedActivity
  }

  @Test
  fun `the widget shows the Entry of its turn, and a tap opens it by the widget's link`() {
    write(snapshot())
    val widget = place()
    draw()
    val shown = checkNotNull(WidgetSnapshot.decode(snapshot()))
    val id = WidgetDay.picks(shown.allEntries, listOf(NOW), 3_600_000, "allEntries", kyiv).single()
    val entry = shown.entries(listOf(id)).single()
    assertEquals("РІДКІСНЕ СЛОВО. ${entry.voiceOver}", spoken(widget))
    val tap = tapped(widget)
    assertEquals("slovo://entry/$id?from=widget&key=KEY&edition=uk", tap.dataString)
    assertEquals(context.packageName, tap.`package`)
  }

  @Test
  fun `with no snapshot, a broken one, another Edition's or an unfinished onboarding it asks to open the app`() {
    val widget = place()
    val texts = listOf(
      null, snapshot().dropLast(50), snapshot { put("editionId", "pl") },
      snapshot { put("onboardingFinished", false) },
    )
    for (text in texts) {
      if (text != null) write(text)
      draw()
      assertEquals("РІДКІСНЕ СЛОВО. Відкрий SLOVO", spoken(widget))
      assertEquals("slovo://?edition=uk", tapped(widget).dataString)
    }
  }

  @Test
  fun `the next draw is due at the next hour, or at midnight, and wakes no sleeping phone`() {
    write(snapshot())
    place()
    draw()
    val turn = alarms.scheduledAlarms.single()
    assertEquals(AlarmManager.RTC, turn.type)
    assertEquals(checkNotNull(WidgetClock.instant("2026-12-30T20:00:00Z")), turn.triggerAtMs)
    draw(cadence = WidgetCadence.DAY)
    assertEquals(
      checkNotNull(WidgetClock.instant("2026-12-30T22:00:00Z")), alarms.scheduledAlarms.single().triggerAtMs,
    )
  }

  @Test
  fun `a draw held back by the phone's sleep shows the Entry of its own moment`() {
    write(snapshot())
    val widget = place()
    draw()
    val late = NOW + 26 * 3_600_000L + 123_000
    draw(now = late)
    val shown = checkNotNull(WidgetSnapshot.decode(snapshot()))
    val id = WidgetDay.picks(shown.allEntries, listOf(late), 3_600_000, "allEntries", kyiv).single()
    assertEquals("РІДКІСНЕ СЛОВО. ${shown.entries(listOf(id)).single().voiceOver}", spoken(widget))
  }

  @Test
  fun `each widget takes the look of its own size, and a new one once it is resized`() {
    write(snapshot())
    val (first, second) = place() to place()
    resize(first, SizeF(150f, 170f))
    resize(second, SizeF(330f, 360f))
    draw()
    fun shows(widget: Int, id: Int) = widgets.getViewFor(widget).findViewById<View>(id) != null
    assertFalse(shows(first, R.id.slovo_widget_second_line))
    assertTrue(shows(second, R.id.slovo_widget_example))
    resize(first, SizeF(330f, 170f))
    draw()
    assertTrue(shows(first, R.id.slovo_widget_play))
  }

  @Test
  fun `the medium widget sleeps on the day its Word of the Day was Seen, and wakes on the next`() {
    write(snapshot { put("wordOfTheDaySeenOn", "2026-12-30") })
    val widget = place()
    draw()
    assertEquals("РІДКІСНЕ СЛОВО. Слово дня переглянуто", spoken(widget))
    assertEquals("slovo://?edition=uk", tapped(widget).dataString)
    draw(now = NOW + 3 * 3_600_000)
    assertTrue(checkNotNull(tapped(widget).dataString).startsWith("slovo://entry/"))
  }

  @Test
  fun `the Pinned Word of the snapshot shows until its instant, when the next draw is due`() {
    val until = NOW + 60_000
    write(snapshot { put("pinned", JSONObject(mapOf("entryId" to "w_0pdu2p", "until" to "2026-12-30T19:32:00Z"))) })
    val widget = place()
    draw()
    assertTrue(checkNotNull(tapped(widget).dataString).startsWith("slovo://entry/w_0pdu2p?"))
    assertEquals(until, alarms.scheduledAlarms.single().triggerAtMs)
  }

  @Test
  fun `with no widget on the home screen nothing is due`() {
    write(snapshot())
    draw()
    assertTrue(alarms.scheduledAlarms.isEmpty())
  }

  @Test
  fun `the last widget taken away leaves no alarm`() {
    place()
    draw()
    WordWidgetProvider().onReceive(context, Intent(AppWidgetManager.ACTION_APPWIDGET_DISABLED))
    assertTrue(alarms.scheduledAlarms.isEmpty())
  }

  @Test
  fun `a restart, an update of the app and a change of the time or the zone reach the widget`() {
    val actions = listOf(
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED, AppWidgetManager.ACTION_APPWIDGET_UPDATE,
    )
    val provider = ComponentName(context, WordWidgetProvider::class.java)
    for (action in actions) {
      val reached = context.packageManager
        .queryBroadcastReceivers(Intent(action), PackageManager.MATCH_ALL)
        .map { ComponentName(it.activityInfo.packageName, it.activityInfo.name) }
      assertTrue(action, provider in reached)
      assertTrue(action, WordWidgetProvider.redraws(action))
    }
    assertTrue(WordWidgetProvider.redraws(WordWidget.TURN))
    assertTrue(WordWidgetProvider.redraws(AppWidgetManager.ACTION_APPWIDGET_OPTIONS_CHANGED))
  }

  @Test
  fun `the widget's own manifest asks for no permission and has no service`() {
    val manifest = File("src/main/AndroidManifest.xml").readText()
    assertTrue("<receiver" in manifest)
    assertFalse("<uses-permission" in manifest)
    assertFalse("<service" in manifest)
  }
}
