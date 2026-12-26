import Foundation

/// Where the Widget Quiz is: the question it asks and, once the reader
/// tapped an option, that option. The widget keeps it in the App Group;
/// the app never reads it.
struct WidgetQuizProgress: Codable, Hashable {
  /// The index of the question in the snapshot's stock.
  let question: Int
  /// The Word that question asked, so a stock drawn again forgets a tap on another question.
  let entryId: String?
  /// The option tapped on it, or nil before a tap.
  let chosen: Int?

  static let start = WidgetQuizProgress(question: 0, entryId: nil, chosen: nil)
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

/// The Widget Quiz's steps: a tap on an option answers the question, the
/// next tap asks the next one. Only Foundation, so its tests run without WidgetKit.
enum WidgetQuiz {
  static let fileName = "widget-quiz.json"

  /// The question to ask from `stock` and the option tapped on it, or nil with no question.
  static func current(of stock: [WidgetQuizQuestion], at progress: WidgetQuizProgress)
    -> (index: Int, chosen: Int?)?
  {
    guard !stock.isEmpty else { return nil }
    let index = ((progress.question % stock.count) + stock.count) % stock.count
    return (index, progress.entryId == stock[index].entryId ? progress.chosen : nil)
  }

  /// Where a tap on `option` leads: before an answer it answers the
  /// question, after one it moves to the next question, round the stock.
  static func tap(_ option: Int, of stock: [WidgetQuizQuestion], at progress: WidgetQuizProgress)
    -> WidgetQuizProgress
  {
    guard let (index, chosen) = current(of: stock, at: progress) else { return .start }
    if chosen == nil, stock[index].options.indices.contains(option) {
      return WidgetQuizProgress(question: index, entryId: stock[index].entryId, chosen: option)
    }
    let next = (index + 1) % stock.count
    return WidgetQuizProgress(question: next, entryId: stock[next].entryId, chosen: nil)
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
