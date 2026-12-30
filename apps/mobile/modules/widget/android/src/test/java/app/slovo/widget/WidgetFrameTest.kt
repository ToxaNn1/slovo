package app.slovo.widget

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.BitmapDrawable
import android.os.Looper
import android.util.SizeF
import android.view.View
import android.view.View.MeasureSpec.EXACTLY
import android.view.View.MeasureSpec.makeMeasureSpec
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.core.view.children
import java.io.File
import java.util.TimeZone
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.GraphicsMode

private val NOW = checkNotNull(WidgetClock.instant("2026-12-30T19:31:00Z"))
private val SMALL = SizeF(150f, 170f)
private val MEDIUM = SizeF(328f, 170f)
private val LARGE = SizeF(328f, 360f)

/** Every size of a phone's 2×2, 4×2 and 4×4, from the narrowest to the largest. */
private val SIZES = listOf(
  SizeF(136f, 136f), SMALL, SizeF(200f, 220f), SizeF(280f, 120f), MEDIUM, SizeF(416f, 220f), SizeF(280f, 280f),
  LARGE, SizeF(416f, 460f),
)

private val WORD = WidgetEntry(
  "w_1", "за́гра́ва", "Відсвічування, відблиск (перев. на небі) яскравого світла, пожежі, вогнів і т. ін.",
  "заграва, відсвічування", "За Десною горіло. І червона заграва пожежі якось по-новому освітила мою душу.",
)
private val LONGEST = WORD.copy(
  id = "w_2", headline = "тимчасовозобовʼя́заний", secondLine = "Який має обовʼязки лише на певний час, до викупу наділу.",
)
private val PROVERB = WidgetEntry(
  "i_1", "ти його борони від собак, а він тобі покаже кулак",
  "Є багато підступних людей, яким допомагають, співчувають, а коли вони виходять зі складних ситуацій, можуть нашкодити.",
  "ти його борони від собак, а він тобі покаже кулак", null,
)

/** The looks of the widget as a launcher lays them out, in the Edition's own fonts and colours. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetFrameTest {
  private val zone = TimeZone.getDefault()

  @Before fun inKyiv() = TimeZone.setDefault(TimeZone.getTimeZone("Europe/Kyiv"))

  @After fun back() = TimeZone.setDefault(zone)

  private fun moment(entry: WidgetEntry?) = WidgetMoment(date = NOW, entry = entry, linkKey = "KEY")

  /** The widget laid out at its size in dp, as a launcher in the phone's appearance does it. */
  private fun show(moment: WidgetMoment, size: SizeF, qualifiers: String = "notnight-xhdpi"): View {
    RuntimeEnvironment.setQualifiers(qualifiers)
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    val frame = WidgetFrame(activity, WidgetEdition(id = "uk", scheme = "slovo"))
    val parent = FrameLayout(activity)
    val view = frame.views(moment, size).apply(activity, parent)
    parent.addView(view)
    val density = activity.resources.displayMetrics.density
    val (width, height) = (size.width * density).toInt() to (size.height * density).toInt()
    parent.measure(makeMeasureSpec(width, EXACTLY), makeMeasureSpec(height, EXACTLY))
    parent.layout(0, 0, width, height)
    return view
  }

  private fun picture(view: View): Bitmap =
    Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }

  private fun tap(view: View): String? {
    view.performClick()
    shadowOf(Looper.getMainLooper()).idle()
    return shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity?.dataString
  }

  private fun images(view: View): List<ImageView> = when (view) {
    is ImageView -> listOf(view)
    is ViewGroup -> view.children.flatMap(::images).toList()
    else -> emptyList()
  }

  private fun drawn(view: View, id: Int): Boolean = view.findViewById<View>(id)?.visibility == View.VISIBLE

  @Test
  fun `a size takes the look of its cells`() {
    val families = SIZES.map(WidgetFamily::of)
    assertEquals(WidgetFamily.entries.flatMap { listOf(it, it, it) }, families)
  }

  @Test
  fun `each look keeps every part whole inside its tile, and no part over another`() {
    for (entry in listOf(WORD, LONGEST, PROVERB, null)) for (size in SIZES) {
      val view = show(moment(entry), size)
      val where = "${entry?.headline} at $size"
      for (image in images(view)) {
        if (image.visibility != View.VISIBLE) continue
        val picture = (image.drawable as? BitmapDrawable)?.bitmap ?: continue
        val name = view.resources.getResourceEntryName(image.id)
        assertEquals("$name of $where", picture.width to picture.height, image.width to image.height)
        val at = android.graphics.Rect(0, 0, image.width, image.height)
        (view as ViewGroup).offsetDescendantRectToMyCoords(image, at)
        assertTrue("$name of $where at $at", at.left >= 0 && at.top >= 0)
        assertTrue("$name of $where at $at", at.right <= view.width && at.bottom <= view.height)
        val parent = image.parent as View
        assertTrue("$name of $where in its row", image.top >= 0 && image.bottom <= parent.height)
      }
    }
  }

  @Test
  fun `a tap opens the Entry, with its sound from the play square and from the large widget`() {
    val link = "slovo://entry/w_1?from=widget&key=KEY"
    assertEquals("$link&edition=uk", tap(show(moment(WORD), SMALL)))
    val medium = show(moment(WORD), MEDIUM)
    assertEquals("$link&edition=uk", tap(medium))
    assertEquals("$link&play=1&edition=uk", tap(medium.findViewById(R.id.slovo_widget_play)))
    assertEquals("$link&play=1&edition=uk", tap(show(moment(WORD), LARGE)))
    for (size in SIZES) assertEquals("slovo://?edition=uk", tap(show(moment(null), size)))
  }

  @Test
  fun `a screen reader reads the Entry's own text, and the play square by its name`() {
    val medium = show(moment(WORD), MEDIUM)
    assertEquals("РІДКІСНЕ СЛОВО. заграва, відсвічування", medium.contentDescription)
    assertEquals("Послухати", medium.findViewById<View>(R.id.slovo_widget_play).contentDescription)
    assertTrue(images(medium).all { it.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO })
    assertEquals(
      "МОЄ СЛОВО. заграва, відсвічування", show(moment(WORD).copy(pinned = true), SMALL).contentDescription,
    )
  }

  @Test
  fun `the large widget shows the Streak once there is one, in place of the date`() {
    val dated = show(moment(WORD), LARGE)
    assertTrue(drawn(dated, R.id.slovo_widget_date))
    assertTrue(!drawn(dated, R.id.slovo_widget_streak))
    val streak = show(moment(WORD).copy(streak = 5), LARGE)
    assertTrue(drawn(streak, R.id.slovo_widget_streak))
    assertNull(streak.findViewById<ImageView>(R.id.slovo_widget_date).drawable)
  }

  @Test
  fun `the medium widget alone sleeps once the Word of the Day is Seen, but not over a Pinned Word`() {
    val seen = moment(WORD).copy(wordOfTheDaySeen = true)
    assertTrue(drawn(show(seen, MEDIUM), R.id.slovo_widget_seen))
    for ((moment, size) in listOf(seen to SMALL, seen to LARGE, seen.copy(pinned = true) to MEDIUM)) {
      assertTrue(drawn(show(moment, size), R.id.slovo_widget_headline))
    }
  }

  @Test
  fun `an Own Word has no sound, so no play square and no line about it`() {
    val own = WORD.copy(id = "own-1")
    assertTrue(!drawn(show(moment(own), MEDIUM), R.id.slovo_widget_play))
    assertTrue(!drawn(show(moment(own), LARGE), R.id.slovo_widget_tap_to_listen))
  }

  @Test
  fun `the tile takes the phone's appearance, with the red shadow at its right and bottom`() {
    for ((qualifiers, ground) in listOf("notnight-xhdpi" to "#FFFBF5", "night-xhdpi" to "#221714")) {
      val picture = picture(show(moment(WORD), SMALL, qualifiers))
      val (width, height) = picture.width to picture.height
      assertEquals(Color.parseColor(ground), picture.getPixel(width / 2, 12))
      assertEquals(Color.parseColor("#FF3B2F"), picture.getPixel(width - 3, height / 2))
      assertEquals(Color.parseColor("#FF3B2F"), picture.getPixel(width / 2, height - 3))
    }
  }

  /**
   * Every look as a picture under `build/widget-look`, to look at. `preview-light.png` and
   * `preview-dark.png` are the pictures the list of widgets shows, kept in the Edition's
   * `assets/widget-preview`: copy them there when the look changes.
   */
  @Test
  fun `each look is drawn for the eye`() {
    val folder = File("build/widget-look").apply { mkdirs() }
    val entries = mapOf(
      "word" to moment(WORD), "longest" to moment(LONGEST), "proverb" to moment(PROVERB), "empty" to moment(null),
      "seen" to moment(WORD).copy(wordOfTheDaySeen = true, streak = 5),
    )
    fun save(name: String, view: View) {
      val file = File(folder, "$name.png")
      file.outputStream().use { picture(view).compress(Bitmap.CompressFormat.PNG, 100, it) }
      assertTrue(file.length() > 0)
    }
    for (night in listOf("notnight", "night")) for ((name, moment) in entries) for (size in SIZES) {
      save("$night-$name-${size.width.toInt()}x${size.height.toInt()}", show(moment, size, "$night-xhdpi"))
    }
    val example = moment(checkNotNull(WidgetSnapshot.decode(exampleText())).entries.first())
    save("preview-light", show(example, MEDIUM, "notnight-xxhdpi"))
    save("preview-dark", show(example, MEDIUM, "night-xxhdpi"))
  }
}
