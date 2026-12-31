package app.slovo.widget

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/**
 * The widget's private folder, which the app writes the Widget Snapshot into
 * and the widget reads: Android's side of iOS's App Group container. It stays
 * out of the phone's backup, as the snapshot carries the key of the widget's links.
 */
class SnapshotStore(private val folder: File) {
  /** Writes `text` into the named file, whole on the disk when it returns. */
  fun write(name: String, text: String) {
    val file = file(name)
    if (!folder.isDirectory && !folder.mkdirs()) throw IOException("Could not make $folder")
    FileOutputStream(file).use {
      it.write(text.toByteArray())
      it.fd.sync()
    }
  }

  /** Renames the file `from` over the file `to`, which may exist. */
  fun replace(from: String, to: String) {
    if (!file(from).renameTo(file(to))) throw IOException("Could not rename $from over $to")
  }

  /** The text of the named file, or null when there is no such file. */
  fun read(name: String): String? = file(name).takeIf(File::exists)?.readText()

  /** Deletes the named file; nothing happens when there is no such file. */
  fun remove(name: String) {
    val file = file(name)
    if (!file.delete() && file.exists()) throw IOException("Could not delete $name")
  }

  /**
   * The snapshot the app wrote last, or null before it has written one in
   * `editionId`; looked for as iOS's widget looks for it: the staged file when
   * the other is missing or broken, then the first again.
   */
  fun latest(editionId: String): WidgetSnapshot? =
    listOf(FILE, STAGED_FILE, FILE)
      .firstNotNullOfOrNull(::decode)
      ?.takeIf { it.editionId == editionId }

  private fun decode(name: String): WidgetSnapshot? =
    try {
      read(name)?.let(WidgetSnapshot::decode)
    } catch (_: IOException) {
      null
    }

  private fun file(name: String): File {
    require(name.isNotEmpty() && name != ".." && name != "." && '/' !in name) { "Not a file name: $name" }
    return File(folder, name)
  }

  companion object {
    /** The app's `WIDGET_SNAPSHOT_FILE` and `STAGED_WIDGET_SNAPSHOT_FILE`. */
    private const val FILE = "widget-snapshot.json"
    private const val STAGED_FILE = "widget-snapshot.staged.json"

    fun of(context: Context) = SnapshotStore(File(context.noBackupFilesDir, "widget"))
  }
}
