package app.slovo.widget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.tan

/** How a text of the widget is set: its face, its size and tracking in dp, and how far it may shrink. */
class WidgetTextStyle(
  val face: Typeface,
  val size: Float,
  val lines: Int,
  /** The smallest part of `size` it shrinks to before it ends in «…»; a single long word shrinks on. */
  val smallest: Float = 1f,
  val tracking: Float = 0f,
  val slanted: Boolean = false,
)

/**
 * A text fitted into a box, drawn as a mask the layout colours. A launcher
 * loads no font of the app's, so the widget's process draws the letters.
 */
class WidgetText private constructor(private val layout: StaticLayout, private val density: Float) {
  /** Its size in the Edition's dp, after it shrank. */
  val size: Float get() = layout.paint.textSize / density
  val lines: List<String>
    get() = (0 until layout.lineCount).map {
      layout.text.substring(layout.getLineStart(it), layout.getLineEnd(it)).trim()
    }
  val cut: Boolean get() = (0 until layout.lineCount).any { layout.getEllipsisCount(it) > 0 }
  val height: Int get() = layout.height

  /** The widest line, with the room a slanted letter leans into. */
  val width: Int
    get() {
      val widest = (0 until layout.lineCount).maxOf(layout::getLineWidth)
      val lean = -layout.paint.textSkewX * layout.paint.textSize
      return min(ceil(widest + lean).toInt(), layout.width + ceil(lean).toInt()).coerceAtLeast(1)
    }

  /** The letters as a mask. */
  fun mask(): Bitmap = mask(width, height, density) { layout.draw(it) }

  /** The slanted sticker round the text, and the text slanted with it: two masks of one size. */
  fun sticker(horizontal: Float, vertical: Float): Pair<Bitmap, Bitmap> {
    val boxWidth = width + 2 * horizontal * density
    val boxHeight = height + 2 * vertical * density
    val lean = tan(Math.toRadians(STICKER_SLANT)).toFloat() * boxHeight
    val (wide, high) = ceil(boxWidth + lean).toInt() to ceil(boxHeight).toInt()
    val shape = Path().apply {
      moveTo(lean, 0f)
      lineTo(lean + boxWidth, 0f)
      lineTo(boxWidth, boxHeight)
      lineTo(0f, boxHeight)
      close()
    }
    val ground = mask(wide, high, density) { it.drawPath(shape, Paint(Paint.ANTI_ALIAS_FLAG)) }
    val letters = mask(wide, high, density) {
      it.translate(lean, 0f)
      it.skew(-lean / boxHeight, 0f)
      it.translate(horizontal * density, vertical * density)
      layout.draw(it)
    }
    return ground to letters
  }

  companion object {
    /** The sticker's slant, the board's `skewX(-8deg)`. */
    private const val STICKER_SLANT = 8.0

    /** How much a text shrinks at each try. */
    private const val STEP = 0.02f

    /** The slant of a face with no italic of its own. */
    private const val SLANT = -0.2f

    /**
     * `text` in `style` within `width` × `height` pixels: it shrinks until its
     * longest word fits a line and its lines the height, so it wraps only
     * between words. A single word stays on one line at any size.
     */
    fun fit(text: String, style: WidgetTextStyle, width: Int, height: Int, density: Float): WidgetText {
      val room = width.coerceAtLeast(1)
      val words = text.split(Regex("\\s+")).filter { it.isNotEmpty() }
      val lines = if (words.size > 1) style.lines else 1

      fun paint(scale: Float) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = style.face
        textSize = style.size * scale * density
        letterSpacing = style.tracking / (style.size * scale)
        if (style.slanted) textSkewX = SLANT
      }

      /** The part of the box's width the longest word takes at `scale`. */
      fun longest(scale: Float) = paint(scale).let { paint ->
        (words.maxOfOrNull { ceil(paint.measureText(it)) } ?: 0f) / room
      }

      fun layout(scale: Float, maxLines: Int = Int.MAX_VALUE) =
        StaticLayout.Builder.obtain(text, 0, text.length, paint(scale), room)
          .setAlignment(Layout.Alignment.ALIGN_NORMAL)
          .setIncludePad(false)
          .setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE)
          .setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE)
          .setMaxLines(maxLines)
          .setEllipsize(TextUtils.TruncateAt.END)
          .build()

      var scale = 1f
      while (scale >= style.smallest - STEP / 2) {
        if (longest(scale) <= 1f) {
          val whole = layout(scale)
          if (whole.lineCount <= lines && whole.height <= height) return WidgetText(whole, density)
        }
        scale -= STEP
      }
      // Smaller still for a word too long even so; then the lines that fit, the last ending in «…».
      scale = style.smallest
      while (longest(scale) > 1f) scale *= min(0.99f, 1 / longest(scale))
      val line = layout(scale, 1).height
      return WidgetText(layout(scale, (height / max(line, 1)).coerceIn(1, lines)), density)
    }

    private fun mask(width: Int, height: Int, density: Float, draw: (Canvas) -> Unit): Bitmap =
      Bitmap.createBitmap(width, height, Bitmap.Config.ALPHA_8).apply {
        this.density = (density * 160).roundToInt()
        draw(Canvas(this))
      }
  }
}
