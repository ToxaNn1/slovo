package app.slovo.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * Receives what changes the widget: a widget placed or resized, its own turn, and what
 * ends or shifts that turn's alarm, namely a restart of the phone, an update
 * of the app and a change of the time, the date or the time zone.
 */
class WordWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    if (!redraws(intent.action)) return super.onReceive(context, intent)
    val result = goAsync()
    WordWidget.draw(context) { result?.finish() }
  }

  /** The last widget was taken off the home screen. */
  override fun onDisabled(context: Context) = WordWidget.cancelTurn(context)

  companion object {
    private val REDRAWS = setOf(
      AppWidgetManager.ACTION_APPWIDGET_UPDATE,
      AppWidgetManager.ACTION_APPWIDGET_OPTIONS_CHANGED,
      WordWidget.TURN,
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
    )

    internal fun redraws(action: String?): Boolean = action in REDRAWS
  }
}
