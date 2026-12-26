package app.slovo.sharechooser

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHOOSER_REQUEST_CODE = 2842

/**
 * Opens the system chooser with one file, given as a content URI the receiving
 * app may read, and settles once the chooser closes. Android never says
 * whether the reader sent the file, so the promise only says it closed.
 */
class ShareChooserModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("SlovoShareChooser")

    AsyncFunction("open") { contentUri: String, mimeType: String, title: String?, promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val uri = Uri.parse(contentUri)
      val send = Intent(Intent.ACTION_SEND).apply {
        type = mimeType
        putExtra(Intent.EXTRA_STREAM, uri)
        clipData = ClipData.newRawUri(null, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(send, title).apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      pending?.resolve(null)
      pending = null
      // Kept only once the chooser is open: a throw rejects this promise, so it
      // must not stay behind for the next share to resolve again.
      activity.startActivityForResult(chooser, CHOOSER_REQUEST_CODE)
      pending = promise
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == CHOOSER_REQUEST_CODE) {
        pending?.resolve(null)
        pending = null
      }
    }
  }
}
