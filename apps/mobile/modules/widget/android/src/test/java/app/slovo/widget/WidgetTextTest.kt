package app.slovo.widget

import android.app.Application
import androidx.core.content.res.ResourcesCompat
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

private const val LONGEST = "тимчасовозобовʼя́заний"
private const val PROVERB = "ти його борони від собак, а він тобі покаже кулак"

/** The texts of the widget in the Edition's own fonts, measured by Android's own text engine. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetTextTest {
  private val context: Application = ApplicationProvider.getApplicationContext()
  private val face = checkNotNull(ResourcesCompat.getFont(context, R.font.slovo_widget_headline))

  private fun fit(text: String, width: Int, height: Int, lines: Int = 5, smallest: Float = 0.3f) =
    WidgetText.fit(text, WidgetTextStyle(face, 21f, lines, smallest), width, height, 1f)

  @Test
  fun `a short word keeps its size on one line`() {
    val text = fit("мла", 120, 80)
    assertEquals(21f, text.size, 0.01f)
    assertEquals(listOf("мла"), text.lines)
  }

  @Test
  fun `a single word shrinks onto one line and is never broken or cut, however narrow the widget`() {
    for (width in listOf(300, 110, 60, 30)) {
      val text = fit(LONGEST, width, 80)
      assertEquals(listOf(LONGEST), text.lines)
      assertFalse(text.cut)
      assertTrue("${text.width} in $width", text.width <= width)
    }
    assertEquals(listOf("вільно-відпущеник"), fit("вільно-відпущеник", 60, 80).lines)
  }

  @Test
  fun `a proverb wraps between its words alone and stays whole`() {
    for (width in listOf(110, 130, 200)) {
      val text = fit(PROVERB, width, 90)
      assertTrue(text.lines.size in 2..5)
      assertEquals(PROVERB.split(" "), text.lines.flatMap { it.split(" ") })
      assertFalse(text.cut)
      assertTrue(text.height <= 90)
    }
  }

  @Test
  fun `a text with no room left at its smallest ends in an ellipsis within its lines`() {
    val text = fit("$PROVERB ".repeat(6).trim(), 200, 40, lines = 2, smallest = 0.8f)
    assertTrue(text.cut)
    assertTrue(text.lines.size <= 2)
    assertTrue(text.height <= 40)
  }

  @Test
  fun `the letters are drawn, and the sticker leans to the right at its top`() {
    val mask = fit("мла", 120, 80).mask()
    fun drawn(row: Int) = (0 until mask.width).any { mask.getPixel(it, row) ushr 24 > 0 }
    assertTrue((0 until mask.height).any(::drawn))

    val (ground, letters) = fit("мла", 120, 80).sticker(10f, 5f)
    assertEquals(ground.width to ground.height, letters.width to letters.height)
    fun left(row: Int) = (0 until ground.width).first { ground.getPixel(it, row) ushr 24 > 128 }
    assertTrue(left(1) > left(ground.height - 2) + 2)
  }
}
