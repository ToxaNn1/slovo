package app.slovo.widget

import java.io.File
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Kyiv, so a midnight falls where the reader's phone puts it. */
private val kyiv: TimeZone = TimeZone.getTimeZone("Europe/Kyiv")

/** The instant of a Kyiv wall time in December 2026, which is two hours ahead of UTC. */
private fun at(day: Int, hour: Int, minute: Int = 0): Long =
  utc("2026-12-%02dT%02d:%02d:00Z".format(day, hour, minute)) - 2 * 3_600_000L

private fun utc(text: String): Long = checkNotNull(WidgetClock.instant(text))

private val FIVE_MINUTES = WidgetCadence.FIVE_MINUTES.step

/** A Streak of 7 days the Core wrote on 18.12, which 19.12 keeps as 7. */
private val streak = WidgetStreak(on = "2026-12-18", days = 7, tomorrow = 7)

/** The mirror of `apps/widget-tests/Tests/WidgetDayTests`. */
@RunWith(RobolectricTestRunner::class)
class WidgetDayTest {
  private val ids = (0 until 20).map { "w_$it" }

  private fun moments(start: Long, entries: Int, step: Long, until: Long? = null) =
    WidgetDay.schedule(start, entries, step, until, kyiv)

  private fun picks(ids: List<String>, dates: List<Long>, step: Long, key: String = "allEntries") =
    WidgetDay.picks(ids, dates, step, key, kyiv)

  @Test
  fun `an empty mode shows now and midnight`() {
    assertEquals(listOf(at(18, 21, 30), at(19, 0)), moments(at(18, 21, 30), 0, FIVE_MINUTES))
  }

  @Test
  fun `a mode with Entries steps every five minutes to midnight`() {
    assertEquals(
      listOf(at(18, 23, 50), at(18, 23, 55), at(19, 0)), moments(at(18, 23, 50), 3, FIVE_MINUTES),
    )
  }

  @Test
  fun `the Streak shows its days on its own day, what the next day keeps, and none later`() {
    assertEquals(7, WidgetDay.streakDays(streak, at(18, 21), kyiv))
    assertEquals(7, WidgetDay.streakDays(streak, at(19, 0), kyiv))
    assertEquals(0, WidgetDay.streakDays(streak.copy(tomorrow = 0), at(19, 0), kyiv))
    assertNull(WidgetDay.streakDays(streak, at(20, 0), kyiv))
    assertNull(WidgetDay.streakDays(null, at(18, 12), kyiv))
  }

  @Test
  fun `the local date is the Kyiv day, not the UTC one`() {
    assertEquals("2026-12-18", WidgetDay.localDate(at(18, 0, 30), kyiv))
  }

  @Test
  fun `a schedule from mid-turn steps on the turns of the local day, not from its start`() {
    assertEquals(
      listOf(at(18, 23, 47), at(18, 23, 50), at(18, 23, 55), at(19, 0)),
      moments(at(18, 23, 47), 3, FIVE_MINUTES),
    )
  }

  @Test
  fun `each cadence turns at its own step, once a day only at midnight`() {
    assertEquals(
      listOf(at(18, 22, 10), at(18, 23), at(19, 0)),
      moments(at(18, 22, 10), 3, WidgetCadence.HOUR.step),
    )
    assertEquals(
      listOf(at(18, 23, 20), at(18, 23, 30), at(18, 23, 45), at(19, 0)),
      moments(at(18, 23, 20), 3, WidgetCadence.FIFTEEN_MINUTES.step),
    )
    assertEquals(listOf(at(18, 9), at(19, 0)), moments(at(18, 9), 3, WidgetCadence.DAY.step))
    assertEquals(300_000L, FIVE_MINUTES)
  }

  @Test
  fun `the Pinned Word's end within the day is a moment`() {
    assertEquals(
      listOf(at(18, 9), at(18, 15, 2), at(19, 0)),
      moments(at(18, 9), 3, WidgetCadence.DAY.step, until = at(18, 15, 2)),
    )
    assertEquals(
      listOf(at(18, 9), at(19, 0)), moments(at(18, 9), 0, FIVE_MINUTES, until = at(19, 9)),
    )
  }

  @Test
  fun `a draw again within a turn shows the Entry it showed`() {
    assertEquals(
      picks(ids, listOf(at(18, 21, 31)), FIVE_MINUTES),
      picks(ids, listOf(at(18, 21, 34)), FIVE_MINUTES),
    )
  }

  @Test
  fun `once a day keeps its Entry when the app writes the Entries in another order, or without another one`() {
    val step = WidgetCadence.DAY.step
    val shown = picks(ids, listOf(at(18, 9)), step).single()
    val written = ids.reversed() - ids.first { it != shown }
    assertEquals(listOf(shown), picks(written, listOf(at(18, 15)), step))
  }

  @Test
  fun `in a day no Entry comes back before every one has shown`() {
    val turns = (0 until 20).map { at(18, 10) + it * FIVE_MINUTES }
    assertEquals(ids.toSet(), picks(ids, turns, FIVE_MINUTES).toSet())
  }

  @Test
  fun `each day and each Widget Mode has its own shuffle`() {
    val order = WidgetDay.shuffle(ids, "2026-12-18|a")
    assertEquals(order, WidgetDay.shuffle(ids, "2026-12-18|a"))
    assertNotEquals(order, WidgetDay.shuffle(ids, "2026-12-19|a"))
    assertNotEquals(order, WidgetDay.shuffle(ids, "2026-12-18|b"))
  }

  @Test
  fun `once a day shows one Entry all day`() {
    val dates = listOf(at(18, 0), at(18, 12), at(18, 23, 59))
    assertEquals(1, picks(ids, dates, WidgetCadence.DAY.step).toSet().size)
  }

  @Test
  fun `the shared picks - the same day, key and ids give the same Entry on iOS and Android`() {
    val shared = JSONObject(File("../../../../widget-tests/Fixtures/widget-day-picks.json").readText())
    val zone = TimeZone.getTimeZone(shared.getString("timeZone"))
    val sharedIds = shared.getJSONArray("ids").strings()
    val shuffle = shared.getJSONObject("shuffle")
    assertEquals(
      shuffle.getJSONArray("ids").strings(), WidgetDay.shuffle(sharedIds, shuffle.getString("seed")),
    )
    val cases = shared.getJSONArray("picks")
    for (index in 0 until cases.length()) {
      val case = cases.getJSONObject(index)
      val shown = WidgetDay.picks(
        sharedIds, listOf(utc(case.getString("at"))), case.getLong("step") * 1000,
        case.getString("key"), zone,
      )
      assertEquals("$case", listOf(case.getString("id")), shown)
    }
  }

  @Test
  fun `a day is as long as its clock says when the time changes`() {
    // Kyiv turns its clock back on 25.10.2026 and forward on 28.03.2027.
    assertEquals(
      25 * 3_600_000L, WidgetDay.nextMidnight(utc("2026-10-24T21:00:00Z"), kyiv) - utc("2026-10-24T21:00:00Z"),
    )
    assertEquals(
      23 * 3_600_000L, WidgetDay.nextMidnight(utc("2027-03-27T22:00:00Z"), kyiv) - utc("2027-03-27T22:00:00Z"),
    )
  }

  @Test
  fun `a day whose midnight the clock skips or repeats starts at its first instant`() {
    // Cairo skips 00:00–01:00 on 24.04.2026; Havana repeats it on 01.11.2026.
    val cairo = TimeZone.getTimeZone("Africa/Cairo")
    assertEquals(utc("2026-04-23T22:00:00Z"), WidgetDay.nextMidnight(utc("2026-04-23T12:00:00Z"), cairo))
    assertEquals(utc("2026-04-24T21:00:00Z"), WidgetDay.nextMidnight(utc("2026-04-24T12:00:00Z"), cairo))
    val havana = TimeZone.getTimeZone("America/Havana")
    assertEquals(utc("2026-11-01T04:00:00Z"), WidgetDay.startOfDay(utc("2026-11-01T04:30:00Z"), havana))
    assertEquals(6, WidgetDay.slot(utc("2026-11-01T04:30:00Z"), FIVE_MINUTES, havana))
  }
}

private fun JSONArray.strings(): List<String> = (0 until length()).map(::getString)
