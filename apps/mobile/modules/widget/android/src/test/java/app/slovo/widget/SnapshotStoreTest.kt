package app.slovo.widget

import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private const val FILE = "widget-snapshot.json"
private const val STAGED = "widget-snapshot.staged.json"

@RunWith(RobolectricTestRunner::class)
class SnapshotStoreTest {
  @get:Rule val folder = TemporaryFolder()
  private val store by lazy { SnapshotStore(File(folder.root, "widget")) }

  @Test
  fun `a file is written, renamed over another, read and removed`() {
    assertNull(store.read(FILE))
    store.write(FILE, "старе")
    store.write(STAGED, "нове")
    store.replace(STAGED, FILE)
    assertEquals("нове", store.read(FILE))
    assertNull(store.read(STAGED))
    store.remove(FILE)
    store.remove(FILE)
    assertNull(store.read(FILE))
  }

  @Test
  fun `a rename of a missing file fails and keeps the file it was for`() {
    store.write(FILE, "старе")
    assertThrows(IOException::class.java) { store.replace(STAGED, FILE) }
    assertEquals("старе", store.read(FILE))
  }

  @Test
  fun `a name that leaves the container is refused`() {
    for (name in listOf("../x", "a/b", "..", "")) {
      assertThrows(IllegalArgumentException::class.java) { store.write(name, "x") }
    }
  }

  @Test
  fun `the latest snapshot is the Edition's own, the staged one when the other is broken`() {
    assertNull(store.latest("uk"))
    store.write(FILE, exampleText().dropLast(100))
    assertNull(store.latest("uk"))
    store.write(STAGED, exampleText())
    assertEquals("uk", store.latest("uk")?.editionId)
    assertNull(store.latest("pl"))
  }
}
