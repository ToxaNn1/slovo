package app.slovo.widget

import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The Edition's example snapshot, which carries the widget package's fields. */
internal fun exampleText(): String =
  File("../../../../../editions/uk/widget-snapshot.example.json").readText()

/** The mirror of `apps/widget-tests/Tests/WidgetPackageTests/SnapshotTests`. */
@RunWith(RobolectricTestRunner::class)
class WidgetSnapshotTest {
  private fun decoded(text: String) = checkNotNull(WidgetSnapshot.decode(text))

  private fun example(change: JSONObject.() -> Unit = {}) =
    decoded(JSONObject(exampleText()).apply(change).toString())

  @Test
  fun `the widget reads a snapshot written before the widget package`() {
    val old = decoded(File("../../../../widget-tests/Fixtures/widget-snapshot-1.0.1.json").readText())
    assertTrue(old.entries.isNotEmpty())
    assertNull(old.categories)
    assertNull(old.quiz)
    assertNull(old.pinned)
    assertNull(old.category("emotions-character"))
    assertNull(old.pinnedEntry(0))
  }

  @Test
  fun `the widget reads the Streak, the buttons, the Word Categories and the quiz`() {
    val snapshot = example()
    assertEquals(5, snapshot.streak?.days)
    assertTrue(snapshot.buttons)
    assertEquals(
      listOf("emotions-character", "nature-weather", "history-antiquity"),
      snapshot.categories?.map { it.id },
    )
    val question = checkNotNull(snapshot.quiz).first()
    assertEquals(4, question.options.size)
    assertEquals(1, question.answer)
    assertEquals("зажура", question.voiceOver[1])
  }

  @Test
  fun `a Word Category gives its Entries, and an unknown or unchosen one none`() {
    val snapshot = example()
    val category = checkNotNull(snapshot.category("emotions-character"))
    assertEquals(
      listOf("w_1chxjr", "w_1xfni6", "w_1zahnw"), snapshot.entries(category.entryIds).map { it.id },
    )
    assertEquals("Емоції та характер", category.name)
    assertNull(snapshot.category("gone"))
    assertNull(snapshot.category(null))
  }

  @Test
  fun `the Pinned Word shows until its instant and not from it on`() {
    val snapshot = example()
    val until = checkNotNull(WidgetClock.instant("2026-10-17T06:04:00.000Z"))
    val pinned = checkNotNull(snapshot.pinnedEntry(until - 1))
    assertEquals("w_0pdu2p", pinned.entry.id)
    assertEquals(until, pinned.until)
    assertNull(snapshot.pinnedEntry(until))
  }

  @Test
  fun `a Pinned Word whose Entry is not among the entries shows not`() {
    val pin = JSONObject(mapOf("entryId" to "w_missing", "until" to "2099-01-01T00:00:00Z"))
    assertNull(example { put("pinned", pin) }.pinnedEntry(0))
  }

  @Test
  fun `the heart of a Pinned Word outside the Mix is filled when it is a Favorite`() {
    val pin = JSONObject(mapOf("entryId" to "w_0pdu2p", "until" to "2099-01-01T00:00:00Z"))
    val favorites = JSONArray(listOf("w_1chxjr"))
    val plain = example { put("favorites", favorites).put("pinned", pin) }
    assertEquals(setOf("w_1chxjr"), plain.filledHearts)
    val favorite = example { put("favorites", favorites).put("pinned", pin.put("favorite", true)) }
    assertEquals(setOf("w_1chxjr", "w_0pdu2p"), favorite.filledHearts)
    assertEquals(listOf("w_1chxjr"), favorite.favorites)
  }

  @Test
  fun `an Own Word is told from the Entries by its id`() {
    val own = JSONObject(
      mapOf(
        "kind" to "ownWord", "id" to "own-abc", "headline" to "накастлик",
        "secondLine" to "Тумбочка.", "voiceOver" to "накастлик, Тумбочка.",
      ),
    )
    assertEquals(listOf(true), example { put("entries", JSONArray(listOf(own))) }.entries.map { it.isOwnWord })
    assertTrue(example().entries.none { it.isOwnWord })
  }

  @Test
  fun `a file cut short, no JSON, of another format or with a field of another type is no snapshot`() {
    assertNull(WidgetSnapshot.decode(exampleText().dropLast(200)))
    assertNull(WidgetSnapshot.decode(""))
    assertNull(WidgetSnapshot.decode("[]"))
    assertNull(WidgetSnapshot.decode(JSONObject(exampleText()).put("format", 2).toString()))
    assertNull(WidgetSnapshot.decode(JSONObject(exampleText()).put("editionId", 7).toString()))
    assertNull(WidgetSnapshot.decode(JSONObject(exampleText()).apply { remove("allEntries") }.toString()))
  }

  @Test
  fun `an instant reads with or without fractions of a second`() {
    assertEquals(1_798_225_861_000L, WidgetClock.instant("2026-12-25T19:11:01Z"))
    assertEquals(1_798_225_861_500L, WidgetClock.instant("2026-12-25T19:11:01.500Z"))
    assertNull(WidgetClock.instant("yesterday"))
  }
}
