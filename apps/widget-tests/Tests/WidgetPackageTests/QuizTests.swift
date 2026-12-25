import Foundation
import Testing

@testable import WidgetDay

private func question(_ id: String, answer: Int = 1) -> WidgetQuizQuestion {
  WidgetQuizQuestion(
    definition: "Журба, смуток.", options: ["а", "б", "в", "г"], answer: answer,
    voiceOver: ["а", "б", "в", "г"], entryId: id)
}

private let stock = [question("w_1"), question("w_2"), question("w_3")]

struct QuizTests {
  @Test("no question without a stock")
  func noStock() {
    #expect(WidgetQuiz.current(of: [], at: .start) == nil)
    #expect(WidgetQuiz.tap(0, of: [], at: .start) == .start)
  }

  @Test("a tap answers the question and the next tap asks the next one")
  func tapThenNext() throws {
    let answered = WidgetQuiz.tap(2, of: stock, at: .start)
    let current = try #require(WidgetQuiz.current(of: stock, at: answered))
    #expect(current.index == 0)
    #expect(current.chosen == 2)

    let next = WidgetQuiz.tap(0, of: stock, at: answered)
    let asked = try #require(WidgetQuiz.current(of: stock, at: next))
    #expect(asked.index == 1)
    #expect(asked.chosen == nil)
  }

  @Test("after the last question the quiz asks the first again")
  func roundTheStock() throws {
    let last = WidgetQuizProgress(question: 2, entryId: "w_3", chosen: 0)
    let next = try #require(WidgetQuiz.current(of: stock, at: WidgetQuiz.tap(1, of: stock, at: last)))
    #expect(next.index == 0)
    #expect(next.chosen == nil)
  }

  @Test("a stock drawn again keeps the place and forgets a tap on another question")
  func newStock() throws {
    let answered = WidgetQuizProgress(question: 1, entryId: "w_2", chosen: 3)
    let drawn = [question("w_9"), question("w_8")]
    let current = try #require(WidgetQuiz.current(of: drawn, at: answered))
    #expect(current.index == 1)
    #expect(current.chosen == nil)
    // A shorter stock wraps the place round it.
    #expect(WidgetQuiz.current(of: [question("w_9")], at: answered)?.index == 0)
  }

  @Test("once tapped the Word is right, a tapped other option wrong, the rest open")
  func answers() {
    let asked = question("w_1", answer: 1)
    #expect((0..<4).map { WidgetQuiz.answer($0, of: asked, chosen: nil) } == [.open, .open, .open, .open])
    #expect((0..<4).map { WidgetQuiz.answer($0, of: asked, chosen: 3) } == [.open, .right, .open, .wrong])
    #expect((0..<4).map { WidgetQuiz.answer($0, of: asked, chosen: 1) } == [.open, .right, .open, .open])
  }

  @Test("the progress is kept in the App Group and read back, the start without a file")
  func files() throws {
    let container = FileManager.default.temporaryDirectory
      .appendingPathComponent("widget-quiz-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: container, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: container) }
    #expect(WidgetQuiz.read(in: container) == .start)
    let answered = WidgetQuizProgress(question: 1, entryId: "w_2", chosen: 3)
    try WidgetQuiz.write(answered, in: container)
    #expect(WidgetQuiz.read(in: container) == answered)
  }
}
