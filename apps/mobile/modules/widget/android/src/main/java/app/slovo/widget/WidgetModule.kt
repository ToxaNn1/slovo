package app.slovo.widget

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The widget's private folder and its redraw, for the app: Android's side of
 * `WidgetDevice` (`src/widget/device-widget.ts`), which on iOS is the App
 * Group's container and WidgetKit.
 */
class WidgetModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SlovoWidget")

    AsyncFunction("write") { name: String, text: String -> SnapshotStore.of(context).write(name, text) }

    AsyncFunction("replace") { from: String, to: String -> SnapshotStore.of(context).replace(from, to) }

    AsyncFunction("read") { name: String -> SnapshotStore.of(context).read(name) }

    AsyncFunction("remove") { name: String -> SnapshotStore.of(context).remove(name) }

    Function("reload") { WordWidget.draw(context) }
  }
}
