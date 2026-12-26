import AppIntents
import WidgetKit

/// The widget's heart: it appends the reader's wish to have the Entry among
/// the Favorites, or not, to the wishes file, which the app applies when it
/// next opens; the widget writes wishes, never the reader's state. WidgetKit
/// builds the timeline again once it returns, so the heart redraws at once.
struct ToggleFavorite: AppIntent {
  static let title: LocalizedStringResource = "favoriteAdd"
  static let isDiscoverable = false

  @Parameter(title: "favoriteAdd")
  var entryId: String

  @Parameter(title: "favoriteAdd")
  var favorite: Bool

  init() {}

  init(entryId: String, favorite: Bool) {
    self.entryId = entryId
    self.favorite = favorite
  }

  func perform() async throws -> some IntentResult {
    if let container = SnapshotStore.container {
      try WidgetWishes.append(
        WidgetWish(entryId: entryId, favorite: favorite, at: WidgetClock.text(Date())),
        in: container)
    }
    return .result()
  }
}

/// A tap on an option of the Widget Quiz, without opening the app: before an
/// answer it answers the question, after one it asks the next. WidgetKit
/// builds the quiz's timeline again once it returns.
struct AnswerQuiz: AppIntent {
  static let title: LocalizedStringResource = "quizGalleryName"
  static let isDiscoverable = false

  @Parameter(title: "quizGalleryName")
  var option: Int

  init() {}

  init(option: Int) {
    self.option = option
  }

  func perform() async throws -> some IntentResult {
    if let container = SnapshotStore.container {
      let stock = SnapshotStore.latest()?.quiz ?? []
      try WidgetQuiz.write(
        WidgetQuiz.tap(option, of: stock, at: WidgetQuiz.read(in: container)), in: container)
    }
    return .result()
  }
}
