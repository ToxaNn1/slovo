package app.slovo.widget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Typeface
import android.net.Uri
import android.text.format.DateFormat
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.DimenRes
import androidx.annotation.FontRes
import androidx.annotation.StringRes
import androidx.core.content.res.ResourcesCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** The looks of the one resizable widget, iOS's three families, picked by its size in dp. */
enum class WidgetFamily {
  /** 2×2 cells, or any narrow widget. */
  SMALL,

  /** 4×2 cells, or any low widget. */
  MEDIUM,

  /** 4×4 cells. */
  LARGE;

  companion object {
    private const val WIDE = 230f
    private const val HIGH = 270f

    fun of(size: SizeF): WidgetFamily = when {
      size.width < WIDE -> SMALL
      size.height < HIGH -> MEDIUM
      else -> LARGE
    }
  }
}

/** What the widget shows at one moment: iOS's `EntryMoment` in the Widget Mode Усі слова. */
data class WidgetMoment(
  val date: Long,
  /** The Entry of the turn, or the Pinned Word; none in an empty widget. */
  val entry: WidgetEntry?,
  val pinned: Boolean = false,
  val linkKey: String? = null,
  /** The Streak in days, none before one began. */
  val streak: Int? = null,
  val wordOfTheDaySeen: Boolean = false,
)

/**
 * Draws a moment of the widget in one size as iOS's `EntryView` draws it with
 * its buttons off: a tile with an ink border and a hard red shadow, the red
 * sticker over the headline and its red bar; the medium one adds the second
 * line and the play square, the large one the date or the Streak, the example
 * and the waiting Mascot. An empty widget, and the medium one once the Word of
 * the Day is Seen, draw a plain tile with a dashed edge instead.
 */
class WidgetFrame(context: Context, private val edition: WidgetEdition) {
  /** The widget's texts are the Edition's, so its dates and plurals follow its language, not the phone's. */
  private val context: Context = Locale.forLanguageTag(context.getString(R.string.slovo_widget_locale)).let {
    context.createConfigurationContext(Configuration(context.resources.configuration).apply { setLocale(it) })
  }
  private val packageName = context.packageName
  private val resources = this.context.resources
  private val density = resources.displayMetrics.density
  private val locale: Locale = resources.configuration.locales[0]

  private val headline = face(R.font.slovo_widget_headline)
  private val sticker = face(R.font.slovo_widget_sticker)
  private val label = face(R.font.slovo_widget_label)
  private val secondLine = face(R.font.slovo_widget_second_line)
  private val example = face(R.font.slovo_widget_example)

  fun views(moment: WidgetMoment, size: SizeF): RemoteViews {
    val family = WidgetFamily.of(size)
    val entry = moment.entry
    val seen = family == WidgetFamily.MEDIUM && moment.wordOfTheDaySeen && !moment.pinned
    val views = when {
      entry == null -> empty(size, family)
      seen -> seen(size)
      family == WidgetFamily.SMALL -> small(entry, stickerText(moment), size)
      family == WidgetFamily.MEDIUM -> medium(entry, moment, size)
      else -> large(entry, moment, size)
    }
    val shown = when {
      entry == null -> text(R.string.slovo_widget_open_app)
      seen -> text(R.string.slovo_widget_word_of_the_day_seen)
      else -> entry.voiceOver
    }
    views.setContentDescription(ROOT, "${stickerText(moment)}. $shown")
    // A tap on the large widget reads its Word as the Entry opens; on the medium one, only its ▶ does.
    val link = edition.link(entry.takeUnless { seen }, moment.linkKey, play = family == WidgetFamily.LARGE)
    views.setOnClickPendingIntent(ROOT, open(link))
    return views
  }

  private fun stickerText(moment: WidgetMoment): String =
    text(if (moment.pinned) R.string.slovo_widget_pinned else R.string.slovo_widget_all_entries)

  private fun small(entry: WidgetEntry, overline: String, size: SizeF): RemoteViews {
    val views = RemoteViews(packageName, R.layout.slovo_widget_small)
    val (width, height) = inside(size, R.dimen.slovo_widget_padding_small)
    // The mark beside the sticker takes 18, and 6 between them.
    val stickerHeight = views.sticker(overline, 8f, 3, 0.5f, width - px(18 + 6))
    // 8 over the headline; under it the bar's 5, and 7 between them.
    views.headline(entry, 21f, 5, width, height - maxOf(stickerHeight, px(18)) - px(8 + 7 + 5))
    return views
  }

  private fun medium(entry: WidgetEntry, moment: WidgetMoment, size: SizeF): RemoteViews {
    val views = RemoteViews(packageName, R.layout.slovo_widget_medium)
    val (whole, height) = inside(size, R.dimen.slovo_widget_padding_medium)
    // An Own Word has no sound, so no ▶.
    val width = if (entry.isOwnWord) whole else whole - px(44 + 14)
    val room = height - views.sticker(stickerText(moment), 9f, 2, 0.7f, width) - px(6 + 6)
    val second = fit(entry.secondLine, WidgetTextStyle(secondLine, 14f, 2, 0.8f), width, room / 2)
    views.setImageViewBitmap(R.id.slovo_widget_second_line, second.mask())
    views.headline(entry, 26f, 3, width, room - second.height)
    if (entry.isOwnWord) {
      views.setViewVisibility(R.id.slovo_widget_play, View.GONE)
    } else {
      views.setOnClickPendingIntent(
        R.id.slovo_widget_play, open(edition.link(entry, moment.linkKey, play = true)),
      )
    }
    return views
  }

  private fun large(entry: WidgetEntry, moment: WidgetMoment, size: SizeF): RemoteViews {
    val views = RemoteViews(packageName, R.layout.slovo_widget_large)
    val (width, height) = inside(size, R.dimen.slovo_widget_padding_large)
    val small = WidgetTextStyle(label, 12f, 1)
    val days = moment.streak?.takeIf { it > 0 }
    val corner = if (days == null) {
      R.id.slovo_widget_date to fit(day(moment.date), small, width / 2, height)
    } else {
      views.setViewVisibility(R.id.slovo_widget_streak_mark, View.VISIBLE)
      views.setViewVisibility(R.id.slovo_widget_streak, View.VISIBLE)
      R.id.slovo_widget_streak to fit(streak(days), small, width / 2, height)
    }
    views.setImageViewBitmap(corner.first, corner.second.mask())
    val cornerWidth = corner.second.width + if (days == null) 0 else px(16 + 5)
    val top = views.sticker(stickerText(moment), 10f, 2, 0.7f, width - cornerWidth - px(8))

    if (entry.isOwnWord) {
      views.setViewVisibility(R.id.slovo_widget_tap_to_listen, View.GONE)
    } else {
      val hint = fit(text(R.string.slovo_widget_tap_to_listen), small, width - px(MASCOT_WIDTH + 8), height)
      views.setImageViewBitmap(R.id.slovo_widget_tap_to_listen, hint.mask())
    }

    // Between the head and the Mascot: 14 over the headline, 12 round its bar of 6, 8 at the end.
    val mascot = ResourcesCompat.getDrawable(resources, R.drawable.slovo_widget_mascot, null)
    val foot = maxOf(mascot?.intrinsicHeight ?: 0, px(16))
    val room = height - top - foot - px(14 + 12 + 6 + 12 + 8)
    // With no example, the second line takes its lines too.
    val lines = if (entry.example == null) 5 else 4
    val second = fit(entry.secondLine, WidgetTextStyle(secondLine, 16f, lines, 0.85f), width, room / 2)
    views.setImageViewBitmap(R.id.slovo_widget_second_line, second.mask())
    val word = views.headline(entry, 38f, 3, width, room - second.height)

    // The example takes the lines left, on a small phone none.
    val left = room - second.height - word.height - px(8)
    val style = WidgetTextStyle(example, 14f, 3, slanted = true)
    val quoted = entry.example?.let {
      fit(text(R.string.slovo_widget_example).replace("{example}", it), style, width, left)
    }
    if (quoted == null || quoted.height > left) {
      views.setViewVisibility(R.id.slovo_widget_example, View.GONE)
    } else {
      views.setImageViewBitmap(R.id.slovo_widget_example, quoted.mask())
    }
    return views
  }

  private fun empty(size: SizeF, family: WidgetFamily): RemoteViews {
    val views = RemoteViews(packageName, R.layout.slovo_widget_empty)
    val (width, height) = inside(size, R.dimen.slovo_widget_padding_medium, shadow = false)
    val overline = views.overline(if (family == WidgetFamily.SMALL) 8f else 9f, 2, width)
    val style = WidgetTextStyle(label, 13f, 4, 0.8f)
    val state = fit(text(R.string.slovo_widget_open_app), style, width, height - overline.height - px(8))
    views.setImageViewBitmap(R.id.slovo_widget_empty_state, state.mask())
    return views
  }

  private fun seen(size: SizeF): RemoteViews {
    val views = RemoteViews(packageName, R.layout.slovo_widget_seen)
    val (whole, height) = inside(size, R.dimen.slovo_widget_padding_medium, shadow = false)
    val mascot = ResourcesCompat.getDrawable(resources, R.drawable.slovo_widget_mascot_sleeps, null)
    val width = whole - maxOf(mascot?.intrinsicWidth ?: 0, 0) - px(14)
    val overline = views.overline(9f, 1, width)
    val style = WidgetTextStyle(sticker, 17f, 2, 0.8f)
    val seen = fit(text(R.string.slovo_widget_word_of_the_day_seen), style, width, height - overline.height - px(6))
    views.setImageViewBitmap(R.id.slovo_widget_seen, seen.mask())
    return views
  }

  private fun RemoteViews.headline(
    entry: WidgetEntry, size: Float, lines: Int, width: Int, height: Int,
  ): WidgetText =
    fit(entry.headline, WidgetTextStyle(headline, size, lines, 0.3f), width, height)
      .also { setImageViewBitmap(R.id.slovo_widget_headline, it.mask()) }

  /** Draws the red sticker within `width` and returns its height. */
  private fun RemoteViews.sticker(text: String, size: Float, lines: Int, smallest: Float, width: Int): Int {
    val padding = size - 1
    // Its own padding, and the 4 its slant leans into.
    val room = width - px(2 * padding + 4)
    val style = WidgetTextStyle(sticker, size, lines, smallest, tracking = 1f)
    val (ground, letters) = fit(text.uppercase(locale), style, room, Int.MAX_VALUE).sticker(padding, 5f)
    setImageViewBitmap(R.id.slovo_widget_sticker, ground)
    setImageViewBitmap(R.id.slovo_widget_sticker_text, letters)
    return ground.height
  }

  /** The Widget Mode's name without the sticker, over a plain tile. */
  private fun RemoteViews.overline(size: Float, lines: Int, width: Int): WidgetText {
    val style = WidgetTextStyle(sticker, size, lines, 0.5f, tracking = 1.2f)
    return fit(text(R.string.slovo_widget_all_entries).uppercase(locale), style, width, Int.MAX_VALUE)
      .also { setImageViewBitmap(R.id.slovo_widget_overline, it.mask()) }
  }

  /** The room inside the padding, clear of the hard shadow, in pixels. */
  private fun inside(size: SizeF, @DimenRes padding: Int, shadow: Boolean = true): Pair<Int, Int> {
    val taken = 2 * resources.getDimensionPixelSize(padding) +
      if (shadow) resources.getDimensionPixelSize(R.dimen.slovo_widget_shadow) else 0
    return (px(size.width) - taken) to (px(size.height) - taken)
  }

  private fun fit(text: String, style: WidgetTextStyle, width: Int, height: Int): WidgetText =
    WidgetText.fit(text, style, width, height, density)

  /** The moment's local date in the Edition's language: «2 листопада». */
  private fun day(date: Long): String =
    SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, "dMMMM"), locale)
      .apply { timeZone = TimeZone.getDefault() }
      .format(Date(date))

  /** The Streak in the Edition's plural forms: «12 днів». */
  private fun streak(days: Int): String =
    resources.getQuantityString(R.plurals.slovo_widget_streak_days, days).replace("{count}", "$days")

  private fun open(link: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link))
      .setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun text(@StringRes id: Int): String = context.getString(id)

  private fun face(@FontRes id: Int): Typeface = ResourcesCompat.getFont(context, id) ?: Typeface.DEFAULT

  private fun px(dp: Number): Int = (dp.toFloat() * density).toInt()

  companion object {
    /** The root of every look: the id by which Android 12 and later know the widget rounds its own corners. */
    const val ROOT = android.R.id.background

    private const val MASCOT_WIDTH = 76
  }
}
