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

/// A tap on an option of the Widget Quiz's question before an answer, without
/// opening the app: it answers the question the widget drew, which the file
/// may have moved on from. WidgetKit builds the quiz's timeline again once it returns.
struct AnswerQuiz: AppIntent {
  static let title: LocalizedStringResource = "quizGalleryName"
  static let isDiscoverable = false

  @Parameter(title: "quizGalleryName")
  var option: Int

  @Parameter(title: "quizGalleryName")
  var question: Int

  @Parameter(title: "quizGalleryName")
  var entryId: String

  /// Whether the large quiz was tapped; a button drawn before the sizes parted has no size.
  @Parameter(title: "quizGalleryName", default: false)
  var large: Bool

  init() {}

  init(option: Int, on place: WidgetQuizPlace, large: Bool) {
    self.option = option
    self.question = place.question
    self.entryId = place.entryId
    self.large = large
  }

  func perform() async throws -> some IntentResult {
    if let container = SnapshotStore.container {
      try WidgetQuiz.write(
        WidgetQuiz.answering(
          option, on: WidgetQuizPlace(question: question, entryId: entryId),
          of: SnapshotStore.latest()?.quiz ?? [],
          at: WidgetQuiz.read(in: container, large: large), now: Date()),
        in: container, large: large)
    }
    return .result()
  }
}

/// A tap on «Далі →» of the Widget Quiz, or anywhere beside its options,
/// without opening the app: once the question is answered it asks the next
/// one, before that and for a moment after it changes nothing.
struct NextQuestion: AppIntent {
  static let title: LocalizedStringResource = "quizNext"
  static let isDiscoverable = false

  @Parameter(title: "quizGalleryName")
  var question: Int

  @Parameter(title: "quizGalleryName")
  var entryId: String

  /// Whether the large quiz was tapped; a button drawn before the sizes parted has no size.
  @Parameter(title: "quizGalleryName", default: false)
  var large: Bool

  init() {}

  init(after place: WidgetQuizPlace, large: Bool) {
    self.question = place.question
    self.entryId = place.entryId
    self.large = large
  }

  func perform() async throws -> some IntentResult {
    if let container = SnapshotStore.container {
      try WidgetQuiz.write(
        WidgetQuiz.moving(
          from: WidgetQuizPlace(question: question, entryId: entryId),
          of: SnapshotStore.latest()?.quiz ?? [],
          at: WidgetQuiz.read(in: container, large: large), now: Date()),
        in: container, large: large)
    }
    return .result()
  }
}
