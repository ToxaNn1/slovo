package app.slovo.widget

import java.text.ParseException
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * The Widget Snapshot the app writes into the widget's folder: the parts a
 * widget reads, as `apps/widget/WidgetSnapshot.swift` reads them on iOS. The
 * contracts' `WidgetSnapshotSchema` is the source of truth; the Core decided
 * every Entry and its text already.
 */
data class WidgetSnapshot(
  /** The Edition the app wrote it in; the widget reads only its own Edition's. */
  val editionId: String,
  /** Whether the reader finished the onboarding; until then the widget invites them to open the app. */
  val onboardingFinished: Boolean,
  val entries: List<WidgetEntry>,
  /** Усі слова: the ids of every Eligible Entry. */
  val allEntries: List<String>,
  /** Улюблене: the ids of the Favorites that are Eligible Entries, newest first. */
  val favorites: List<String>,
  /** The Collections, newest first, empty ones included. */
  val collections: List<WidgetCollection>,
  /** The key the widget's links to an Entry carry, so the app opens only those as the widget's. */
  val linkKey: String?,
  /** The local date, as `yyyy-MM-dd`, on which the Word of the Day was last Seen. */
  val wordOfTheDaySeenOn: String?,
  val streak: WidgetStreak?,
  val dailyGoal: WidgetDailyGoal?,
  /** Whether the lock-screen widget is on. */
  val lockScreenWidget: Boolean,
  /** Whether the widget's buttons are on. */
  val buttons: Boolean,
  /** Category mode's Word Categories; none while it is off. */
  val categories: List<WidgetCategory>?,
  /** The Widget Quiz's stock of questions; none while it is off. */
  val quiz: List<WidgetQuizQuestion>?,
  /** The Pinned Word, which every home-screen widget but the quiz shows until `until`. */
  val pinned: WidgetPin?,
) {
  /** The Entries whose heart is filled: the Favorites, and the Pinned Word when it is one outside the Mix. */
  val filledHearts: Set<String>
    get() = if (pinned?.favorite == true) favorites.toSet() + pinned.entryId else favorites.toSet()

  /** The Entries of `ids`, in that order. */
  fun entries(ids: List<String>): List<WidgetEntry> {
    val byId = entries.associateBy { it.id }
    return ids.mapNotNull(byId::get)
  }

  /** The Collection with `id`, or null once it was deleted. */
  fun collection(id: String): WidgetCollection? = collections.firstOrNull { it.id == id }

  /** The Word Category with `id`, or null while Category mode is off, before one is chosen or once it is gone. */
  fun category(id: String?): WidgetCategory? = categories?.firstOrNull { it.id == id }

  /** The Pinned Word and the instant it stops showing, while it shows at `date`. */
  fun pinnedEntry(date: Long): PinnedEntry? {
    val until = pinned?.let { WidgetClock.instant(it.until) } ?: return null
    if (date >= until) return null
    return entries(listOf(pinned.entryId)).firstOrNull()?.let { PinnedEntry(it, until) }
  }

  companion object {
    /** The format this widget reads; a snapshot of another format is not read. */
    private const val READABLE_FORMAT = 1

    /** The snapshot in `text`, or null for a broken one or one of another format. */
    fun decode(text: String): WidgetSnapshot? =
      try {
        val json = JSONObject(text)
        if (json.required<Int>("format") == READABLE_FORMAT) snapshot(json) else null
      } catch (_: JSONException) {
        null
      }

    private fun snapshot(json: JSONObject) = WidgetSnapshot(
      editionId = json.required("editionId"),
      onboardingFinished = json.required("onboardingFinished"),
      entries = json.required<JSONArray>("entries").all<JSONObject, _> {
        WidgetEntry(
          id = it.required("id"),
          headline = it.required("headline"),
          secondLine = it.required("secondLine"),
          voiceOver = it.required("voiceOver"),
          example = it.optional("example"),
        )
      },
      allEntries = json.strings("allEntries"),
      favorites = json.strings("favorites"),
      collections = json.required<JSONArray>("collections").all<JSONObject, _> {
        WidgetCollection(it.required("id"), it.required("name"), it.strings("entryIds"))
      },
      linkKey = json.optional("linkKey"),
      wordOfTheDaySeenOn = json.optional("wordOfTheDaySeenOn"),
      streak = json.optional<JSONObject>("streak")?.let {
        WidgetStreak(it.required("on"), it.required("days"), it.required("tomorrow"))
      },
      dailyGoal = json.optional<JSONObject>("dailyGoal")?.let {
        WidgetDailyGoal(it.required("on"), it.required("seen"), it.required("goal"))
      },
      lockScreenWidget = json.optional<Boolean>("lockScreenWidget") ?: false,
      buttons = json.optional<Boolean>("buttons") ?: false,
      categories = json.optional<JSONArray>("categories")?.all<JSONObject, _> {
        WidgetCategory(it.required("id"), it.required("name"), it.strings("entryIds"))
      },
      quiz = json.optional<JSONArray>("quiz")?.all<JSONObject, _> {
        WidgetQuizQuestion(
          definition = it.required("definition"),
          options = it.strings("options"),
          answer = it.required("answer"),
          voiceOver = it.strings("voiceOver"),
          entryId = it.required("entryId"),
        )
      },
      pinned = json.optional<JSONObject>("pinned")?.let {
        WidgetPin(it.required("entryId"), it.required("until"), it.optional<Boolean>("favorite") ?: false)
      },
    )
  }
}

/** An Entry as the widget shows it, its text ready to draw. */
data class WidgetEntry(
  val id: String,
  /** A Word's Lemma with its Stress marks, or a Correction's main standard equivalent. */
  val headline: String,
  /** A Word's primary Definition, or the non-standard form a Correction replaces. */
  val secondLine: String,
  /** The headline, then the second line, as a screen reader reads them: with no Stress mark. */
  val voiceOver: String,
  /** A Word's first example; none for another kind. */
  val example: String?,
) {
  /** Whether it is one of the reader's Own Words, by its id as the Core makes it. */
  val isOwnWord: Boolean get() = id.startsWith("own-")
}

/** A Collection as its Widget Mode shows it; its Eligible Entries, newest first, may be none. */
data class WidgetCollection(val id: String, val name: String, val entryIds: List<String>)

/** A Word Category as Category mode shows it; its drawn Eligible Words are never none. */
data class WidgetCategory(val id: String, val name: String, val entryIds: List<String>)

/** The Streak as the Core derived it on its local date `on`, and the one the next local day keeps (ADR 0066). */
data class WidgetStreak(val on: String, val days: Int, val tomorrow: Int)

/** The Daily Goal in Words, and the Words Seen on the local date `on`. */
data class WidgetDailyGoal(val on: String, val seen: Int, val goal: Int)

/** One question of the Widget Quiz: `answer` is the place of the Word `entryId` among the options. */
data class WidgetQuizQuestion(
  val definition: String,
  val options: List<String>,
  val answer: Int,
  val voiceOver: List<String>,
  val entryId: String,
)

/** The Pinned Word: its Entry, the instant, in ISO 8601, it stops showing, and whether it is a Favorite. */
data class WidgetPin(val entryId: String, val until: String, val favorite: Boolean)

/** The Pinned Word while it shows. */
data class PinnedEntry(val entry: WidgetEntry, val until: Long)

/** The ISO 8601 instants the snapshot carries, in UTC as the contracts' `z.iso.datetime()` has them. */
object WidgetClock {
  private val format = Regex("""(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z""")

  /** The instant of an ISO 8601 text, with or without fractions of a second. */
  fun instant(text: String): Long? {
    val (seconds, fraction) = format.matchEntire(text)?.destructured ?: return null
    val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT)
    parser.timeZone = TimeZone.getTimeZone("UTC")
    parser.isLenient = false
    return try {
      parser.parse(seconds)?.let { it.time + fraction.padEnd(3, '0').take(3).toInt() }
    } catch (_: ParseException) {
      null
    }
  }
}

/** The field `name`; a missing one or one of another type breaks the snapshot, as it does Swift's decoder. */
private inline fun <reified T> JSONObject.required(name: String): T =
  optional<T>(name) ?: throw JSONException("No $name")

/** The field `name`, or null without one; one of another type breaks the snapshot. */
private inline fun <reified T> JSONObject.optional(name: String): T? {
  if (isNull(name)) return null
  return get(name) as? T ?: throw JSONException("$name is of another type")
}

private fun JSONObject.strings(name: String): List<String> =
  required<JSONArray>(name).all<String, _> { it }

private inline fun <reified T, R> JSONArray.all(read: (T) -> R): List<R> =
  (0 until length()).map { read(get(it) as? T ?: throw JSONException("$it is of another type")) }
