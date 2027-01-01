package app.slovo.widget

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * When the widget's moments fall and what each local day shows of the Widget
 * Snapshot: the port of `apps/widget/WidgetDay.swift`, instants and steps in
 * milliseconds. The same day, key and ids give the same Entry on iOS
 * (`apps/widget-tests/Fixtures/widget-day-picks.json`).
 */
object WidgetDay {
  /** A day of 24 hours; a step this long or longer turns only at midnight. */
  const val SPAN = 24 * 60 * 60 * 1000L

  /**
   * The moments from `start`: with Entries, `start` and each turn of `step`
   * after it, counted from the local day's start, up to the next local
   * midnight and one at it; without, `start` and midnight. A Pinned Word's
   * `until` within the day is a moment too.
   */
  fun schedule(start: Long, entries: Int, step: Long, until: Long?, zone: TimeZone): List<Long> {
    val midnight = nextMidnight(start, zone)
    val turns =
      if (entries == 0 || step >= SPAN) emptyList()
      else (startOfDay(start, zone) until midnight step step).filter { it > start }
    val unpinned = listOfNotNull(until).filter { it > start && it < midnight }
    return (listOf(start) + turns + unpinned).distinct().sorted() + midnight
  }

  /** Which turn of `step` of its local day `date` falls in; with a step of a day or more, 0. */
  fun slot(date: Long, step: Long, zone: TimeZone): Int =
    if (step in 1 until SPAN) ((date - startOfDay(date, zone)) / step).toInt() else 0

  /**
   * Which of `ids` each of `dates` shows: each local day takes the Entries in
   * an order of its own, one per turn of `step`, so none comes back before
   * every one has shown. The order follows from the day, `key` and each id alone.
   */
  fun picks(ids: List<String>, dates: List<Long>, step: Long, key: String, zone: TimeZone): List<String> {
    if (ids.isEmpty()) return emptyList()
    val orders = mutableMapOf<String, List<String>>()
    return dates.map { date ->
      val day = localDate(date, zone)
      val order = orders.getOrPut(day) { shuffle(ids, "$day|$key") }
      order[slot(date, step, zone) % order.size]
    }
  }

  /** The ids in an order that `seed` and each id alone decide, so the ids that stay keep theirs. */
  fun shuffle(ids: List<String>, seed: String): List<String> =
    ids.map { it to rank("$seed|$it") }
      .sortedWith(compareBy({ it.second }, { it.first }))
      .map { it.first }

  /** A text's place in a shuffle: its FNV-1a hash, its bits mixed as SplitMix64 does. */
  private fun rank(text: String): ULong {
    var hash = 0xcbf29ce484222325uL
    for (byte in text.toByteArray()) {
      hash = (hash xor byte.toUByte().toULong()) * 0x100000001b3uL
    }
    hash = (hash xor (hash shr 30)) * 0xbf58476d1ce4e5b9uL
    hash = (hash xor (hash shr 27)) * 0x94d049bb133111ebuL
    return hash xor (hash shr 31)
  }

  /** The Streak at `date`: the snapshot's on its own day, on the next the one it keeps (ADR 0066), none later. */
  fun streakDays(streak: WidgetStreak?, date: Long, zone: TimeZone): Int? {
    val today = localDay(date, zone)
    return when (streak?.on) {
      dateOf(today) -> streak.days
      dateOf(today - 1) -> streak.tomorrow
      else -> null
    }
  }

  /** The first instant of the local day after the one of `date`. */
  fun nextMidnight(date: Long, zone: TimeZone): Long = startOf(localDay(date, zone) + 1, zone)

  /** The first instant of the local day of `date`. */
  fun startOfDay(date: Long, zone: TimeZone): Long = startOf(localDay(date, zone), zone)

  /** The local date of `date` as the Widget Snapshot writes it: `yyyy-MM-dd`. */
  fun localDate(date: Long, zone: TimeZone): String = dateOf(localDay(date, zone))

  /** The local day of `date`, in days since 1970; no `java.time`, which Android 7 lacks. */
  private fun localDay(date: Long, zone: TimeZone): Long =
    Math.floorDiv(date + zone.getOffset(date), SPAN)

  /**
   * The first instant of a local day: its midnight, the first of the two when
   * the clock repeats it, or the instant the clock skips it at.
   */
  private fun startOf(day: Long, zone: TimeZone): Long {
    val midnight = day * SPAN
    val before = midnight - zone.getOffset(midnight - SPAN)
    val after = midnight - zone.getOffset(midnight + SPAN)
    return listOf(before, after).firstOrNull { it + zone.getOffset(it) == midnight } ?: before
  }

  private fun dateOf(day: Long): String {
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT)
    format.timeZone = TimeZone.getTimeZone("UTC")
    return format.format(Date(day * SPAN))
  }
}

/** Cadence of «Нове слово»: how long each Entry stays on the home screen. */
enum class WidgetCadence(val step: Long) {
  FIVE_MINUTES(5 * 60 * 1000L),
  FIFTEEN_MINUTES(15 * 60 * 1000L),
  HOUR(60 * 60 * 1000L),
  DAY(WidgetDay.SPAN),
}
