import Foundation

/// Where the Widget Quiz is: the question it asks and, once the reader
/// tapped an option, that option and when. The widget keeps it in the App
/// Group; the app never reads it.
struct WidgetQuizProgress: Codable, Hashable {
  /// The index of the question in the snapshot's stock.
  let question: Int
  /// The Word that question asked, so a stock drawn again forgets a tap on another question.
  let entryId: String?
  /// The option tapped on it, or nil before a tap.
  let chosen: Int?
  /// When it was tapped, or nil before a tap and in a file from before the quiz moved on by itself.
  let answeredAt: Date?

  static let start = WidgetQuizProgress(question: 0, entryId: nil, chosen: nil, answeredAt: nil)
}

/// The question a tap was made on, as the widget drew it: the file may have moved on since.
struct WidgetQuizPlace: Hashable {
  let question: Int
  let entryId: String
}

/// What the Widget Quiz shows: the question at `index` of the stock and the option tapped on it.
struct WidgetQuizStep: Hashable {
  let index: Int
  let chosen: Int?
}

/// What the Widget Quiz shows from `date` on.
struct WidgetQuizMove: Hashable {
  let date: Date
  let step: WidgetQuizStep
}

/// How an option of the Widget Quiz is drawn.
enum WidgetQuizAnswer: Equatable {
  /// Before a tap, and every option but the Word and the tapped one after it.
  case open
  /// The Word, once an option is tapped: green.
  case right
  /// The option tapped that is not the Word: outlined red and struck.
  case wrong
}

/// The Widget Quiz's steps: a tap on an option answers the question, and the
/// next one comes with «Далі →» or by itself a few seconds later. Only
/// Foundation, so its tests run without WidgetKit.
enum WidgetQuiz {
  static let fileName = "widget-quiz.json"

  /// How long an answer shows before the quiz asks the next question by itself.
  static let answerShows: TimeInterval = 3

  /// The question to show from `stock` at `now` and the option tapped on it, or nil with no question.
  static func current(of stock: [WidgetQuizQuestion], at progress: WidgetQuizProgress, now: Date)
    -> WidgetQuizStep?
  {
    guard !stock.isEmpty else { return nil }
    let index = wrapped(progress.question, in: stock)
    guard progress.entryId == stock[index].entryId, let chosen = progress.chosen else {
      return WidgetQuizStep(index: index, chosen: nil)
    }
    // A clock set back past the answer ends it too, so no answer stays for hours.
    if let answeredAt = progress.answeredAt, now >= answeredAt,
      now < answeredAt.addingTimeInterval(answerShows)
    {
      return WidgetQuizStep(index: index, chosen: chosen)
    }
    return WidgetQuizStep(index: wrapped(index + 1, in: stock), chosen: nil)
  }

  /// What the widget shows from `now` on: the current question and, while an
  /// answer shows, the next question once its time is up.
  static func steps(of stock: [WidgetQuizQuestion], at progress: WidgetQuizProgress, now: Date)
    -> [WidgetQuizMove]
  {
    guard let step = current(of: stock, at: progress, now: now) else { return [] }
    let shown = WidgetQuizMove(date: now, step: step)
    guard step.chosen != nil, let answeredAt = progress.answeredAt else { return [shown] }
    let end = answeredAt.addingTimeInterval(answerShows)
    return [shown]
      + (current(of: stock, at: progress, now: end).map { [WidgetQuizMove(date: end, step: $0)] }
        ?? [])
  }

  /// Where a tap on `option` of the question drawn at `place` leads: it
  /// answers the question, unless it is answered already, as on a double tap,
  /// or the stock no longer has it there.
  static func answering(
    _ option: Int, on place: WidgetQuizPlace, of stock: [WidgetQuizQuestion],
    at progress: WidgetQuizProgress, now: Date
  ) -> WidgetQuizProgress {
    guard has(place, in: stock), stock[place.question].options.indices.contains(option),
      let current = current(of: stock, at: progress, now: now),
      current.index != place.question || current.chosen == nil
    else { return progress }
    return WidgetQuizProgress(
      question: place.question, entryId: place.entryId, chosen: option, answeredAt: now)
  }

  /// Where a tap on «Далі →», or beside the options, leads from the question
  /// drawn at `place`: to the next one, round the stock, once it is answered
  /// and the quiz has not left it yet; else nowhere.
  static func moving(
    from place: WidgetQuizPlace, of stock: [WidgetQuizQuestion], at progress: WidgetQuizProgress
  ) -> WidgetQuizProgress {
    guard has(place, in: stock), wrapped(progress.question, in: stock) == place.question,
      progress.entryId == place.entryId, progress.chosen != nil
    else { return progress }
    let next = wrapped(place.question + 1, in: stock)
    return WidgetQuizProgress(
      question: next, entryId: stock[next].entryId, chosen: nil, answeredAt: nil)
  }

  /// The option whose place «Далі →» takes once `chosen` is tapped: the last
  /// that is neither the Word nor the one tapped; none before a tap.
  static func nextCell(of question: WidgetQuizQuestion, chosen: Int?) -> Int? {
    guard let chosen else { return nil }
    return question.options.indices.last { $0 != question.answer && $0 != chosen }
  }

  private static func has(_ place: WidgetQuizPlace, in stock: [WidgetQuizQuestion]) -> Bool {
    stock.indices.contains(place.question) && stock[place.question].entryId == place.entryId
  }

  private static func wrapped(_ index: Int, in stock: [WidgetQuizQuestion]) -> Int {
    ((index % stock.count) + stock.count) % stock.count
  }

  /// How `option` of `question` is drawn with `chosen` tapped.
  static func answer(_ option: Int, of question: WidgetQuizQuestion, chosen: Int?)
    -> WidgetQuizAnswer
  {
    guard let chosen else { return .open }
    if option == question.answer { return .right }
    return option == chosen ? .wrong : .open
  }

  /// The progress kept in `container`, or the start without one.
  static func read(in container: URL) -> WidgetQuizProgress {
    (try? Data(contentsOf: container.appendingPathComponent(fileName)))
      .flatMap { try? JSONDecoder().decode(WidgetQuizProgress.self, from: $0) } ?? .start
  }

  static func write(_ progress: WidgetQuizProgress, in container: URL) throws {
    try JSONEncoder().encode(progress)
      .write(to: container.appendingPathComponent(fileName), options: .atomic)
  }
}
