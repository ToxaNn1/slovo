package app.slovo.widget

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.Gravity
import android.widget.FrameLayout

/**
 * A launcher of one widget, for the emulator's screenshots: it places the
 * widget through the system, as a home screen does, in the size in dp of its
 * extras `width` and `height`. The system lets it once `appwidget grantbind`
 * named the app.
 */
class WidgetBoardActivity : Activity() {
  private val host by lazy { AppWidgetHost(applicationContext, HOST) }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val (width, height) = intent.getIntExtra("width", 328) to intent.getIntExtra("height", 170)
    host.deleteHost()
    val id = host.allocateAppWidgetId()
    val manager = AppWidgetManager.getInstance(this)
    val options = Bundle().apply {
      putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, width)
      putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, width)
      putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, height)
      putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, height)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val sizes = arrayListOf(SizeF(width.toFloat(), height.toFloat()))
        putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, sizes)
      }
    }
    check(manager.bindAppWidgetIdIfAllowed(id, ComponentName(this, WordWidgetProvider::class.java), options)) {
      "Run `appwidget grantbind --package $packageName --user 0` first"
    }
    val widget = host.createView(applicationContext, id, manager.getAppWidgetInfo(id))
    widget.setPadding(0, 0, 0, 0)
    val density = resources.displayMetrics.density
    val board = FrameLayout(this)
    board.setBackgroundColor(Color.rgb(125, 151, 168))
    board.addView(
      widget,
      FrameLayout.LayoutParams((width * density).toInt(), (height * density).toInt(), Gravity.CENTER),
    )
    setContentView(board)
  }

  override fun onStart() {
    super.onStart()
    host.startListening()
  }

  override fun onStop() {
    host.stopListening()
    super.onStop()
  }

  override fun onDestroy() {
    if (isFinishing) host.deleteHost()
    super.onDestroy()
  }

  private companion object {
    const val HOST = 2834
  }
}
