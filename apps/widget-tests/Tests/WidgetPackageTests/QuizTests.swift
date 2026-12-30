import Foundation
import Testing

@testable import WidgetDay

private func question(_ id: String, answer: Int = 1) -> WidgetQuizQuestion {
  WidgetQuizQuestion(
    definition: "Журба, смуток.", options: ["а", "б", "в", "г"], answer: answer,
    voiceOver: ["а", "б", "в", "г"], entryId: id)
}

private let stock = [question("w_1"), question("w_2"), question("w_3")]

/// When the reader taps in the tests, and the moments after it.
private let tapped = Date(timeIntervalSince1970: 1_798_000_000)
private func after(_ seconds: TimeInterval) -> Date { tapped.addingTimeInterval(seconds) }

/// The progress once `option` is tapped on the question at `index` of the stock.
private func answered(
  _ option: Int, on index: Int = 0, of questions: [WidgetQuizQuestion] = stock
) -> WidgetQuizProgress {
  WidgetQuiz.answering(
    option, on: WidgetQuizPlace(question: index, entryId: questions[index].entryId), of: questions,
    at: .start, now: tapped)
}

private func place(_ index: Int) -> WidgetQuizPlace {
  WidgetQuizPlace(question: index, entryId: stock[index].entryId)
}

struct QuizTests {
  @Test("no question without a stock")
  func noStock() {
    #expect(WidgetQuiz.current(of: [], at: .start, now: tapped) == nil)
    #expect(WidgetQuiz.steps(of: [], at: .start, now: tapped).isEmpty)
    #expect(WidgetQuiz.answering(0, on: place(0), of: [], at: .start, now: tapped) == .start)
    #expect(WidgetQuiz.moving(from: place(0), of: [], at: .start, now: tapped) == .start)
  }

  @Test("a tap answers the question, which asks the next one by itself 3 seconds later")
  func answerThenNext() {
    let progress = answered(2)
    #expect(
      WidgetQuiz.current(of: stock, at: progress, now: tapped) == WidgetQuizStep(index: 0, chosen: 2))
    #expect(
      WidgetQuiz.current(of: stock, at: progress, now: after(2.9))
        == WidgetQuizStep(index: 0, chosen: 2))
    #expect(
      WidgetQuiz.current(of: stock, at: progress, now: after(3))
        == WidgetQuizStep(index: 1, chosen: nil))
  }

  @Test("the timeline of an answer holds the answer and then the next question, of a question itself alone")
  func steps() {
    #expect(
      WidgetQuiz.steps(of: stock, at: answered(2), now: after(1)) == [
        WidgetQuizMove(date: after(1), step: WidgetQuizStep(index: 0, chosen: 2)),
        WidgetQuizMove(date: after(3), step: WidgetQuizStep(index: 1, chosen: nil)),
      ])
    #expect(
      WidgetQuiz.steps(of: stock, at: answered(2), now: after(60)) == [
        WidgetQuizMove(date: after(60), step: WidgetQuizStep(index: 1, chosen: nil))
      ])
  }

  @Test("«Далі →» asks the next question at once, and a second tap on it skips none")
  func next() {
    let moved = WidgetQuiz.moving(from: place(0), of: stock, at: answered(2), now: after(1))
    #expect(
      WidgetQuiz.current(of: stock, at: moved, now: after(1))
        == WidgetQuizStep(index: 1, chosen: nil))
    #expect(WidgetQuiz.moving(from: place(0), of: stock, at: moved, now: after(1.2)) == moved)
  }

  @Test("a tap in a gap before an answer changes nothing")
  func gapBeforeAnswer() {
    #expect(WidgetQuiz.moving(from: place(0), of: stock, at: .start, now: tapped) == .start)
  }

  @Test("a second tap on an option never changes the answer")
  func doubleTap() {
    let progress = answered(2)
    #expect(
      WidgetQuiz.answering(1, on: place(0), of: stock, at: progress, now: after(0.3)) == progress)
  }

  @Test("a second tap that lands on the answer just drawn leaves it to be read")
  func doubleTapAfterRedraw() {
    let progress = answered(2)
    #expect(WidgetQuiz.moving(from: place(0), of: stock, at: progress, now: after(0.3)) == progress)
    #expect(
      WidgetQuiz.moving(from: place(0), of: stock, at: progress, now: after(0.5)).question == 1)
    // A clock set back past the answer holds nothing.
    #expect(
      WidgetQuiz.moving(from: place(0), of: stock, at: progress, now: after(-60)).question == 1)
  }

  @Test("a second tap on «Далі →» that lands on the next question does not answer it")
  func doubleTapOnNext() throws {
    let moved = WidgetQuiz.moving(from: place(0), of: stock, at: answered(2), now: after(1))
    #expect(WidgetQuiz.answering(3, on: place(1), of: stock, at: moved, now: after(1.4)) == moved)
    #expect(
      WidgetQuiz.answering(3, on: place(1), of: stock, at: moved, now: after(1.5)).chosen == 3)
    // A clock set back past the move holds nothing.
    #expect(
      WidgetQuiz.answering(3, on: place(1), of: stock, at: moved, now: after(-60)).chosen == 3)
    // Each tap reads the file the one before it wrote.
    try inContainer { container in
      try WidgetQuiz.write(moved, in: container, large: false)
      let kept = WidgetQuiz.read(in: container, large: false)
      #expect(WidgetQuiz.answering(3, on: place(1), of: stock, at: kept, now: after(1.4)) == kept)
    }
  }

  @Test("a tap meant for «Далі →» as the quiz moves on by itself does not answer the next question")
  func tapAsItMovesAlone() {
    let progress = answered(2)
    #expect(
      WidgetQuiz.answering(3, on: place(1), of: stock, at: progress, now: after(3.4)) == progress)
    #expect(
      WidgetQuiz.answering(3, on: place(1), of: stock, at: progress, now: after(3.5)).question == 1)
  }

  @Test("the question the widget moved to by itself takes its own answer")
  func answerAfterMovingAlone() {
    let progress = WidgetQuiz.answering(
      3, on: place(1), of: stock, at: answered(2), now: after(10))
    #expect(
      WidgetQuiz.current(of: stock, at: progress, now: after(11))
        == WidgetQuizStep(index: 1, chosen: 3))
  }

  @Test("a tap on a question the stock no longer has, or an option it has not, changes nothing")
  func tapOnOldStock() {
    let gone = WidgetQuizPlace(question: 0, entryId: "w_9")
    #expect(WidgetQuiz.answering(0, on: gone, of: stock, at: .start, now: tapped) == .start)
    #expect(WidgetQuiz.moving(from: gone, of: stock, at: answered(2), now: after(1)) == answered(2))
    #expect(WidgetQuiz.answering(7, on: place(0), of: stock, at: .start, now: tapped) == .start)
  }

  @Test("after the last question the quiz asks the first again")
  func roundTheStock() {
    #expect(
      WidgetQuiz.current(of: stock, at: answered(0, on: 2), now: after(3))
        == WidgetQuizStep(index: 0, chosen: nil))
    // A stock of one question asks it again.
    let one = [question("w_1")]
    #expect(
      WidgetQuiz.current(of: one, at: answered(0, of: one), now: after(3))
        == WidgetQuizStep(index: 0, chosen: nil))
  }

  @Test("a stock drawn again keeps the place and forgets a tap on another question")
  func newStock() {
    let progress = answered(3, on: 1)
    let drawn = [question("w_9"), question("w_8")]
    #expect(
      WidgetQuiz.current(of: drawn, at: progress, now: after(1))
        == WidgetQuizStep(index: 1, chosen: nil))
    // A shorter stock wraps the place round it.
    #expect(WidgetQuiz.current(of: [question("w_9")], at: progress, now: after(1))?.index == 0)
  }

  @Test("«Далі →» takes the place of the last option that is neither the Word nor the one tapped")
  func nextCell() {
    let asked = question("w_1", answer: 1)
    #expect(WidgetQuiz.nextCell(of: asked, chosen: nil) == nil)
    #expect(WidgetQuiz.nextCell(of: asked, chosen: 0) == 3)
    #expect(WidgetQuiz.nextCell(of: asked, chosen: 1) == 3)
    #expect(WidgetQuiz.nextCell(of: asked, chosen: 3) == 2)
    #expect(WidgetQuiz.nextCell(of: question("w_1", answer: 3), chosen: 2) == 1)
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
    try inContainer { container in
      #expect(WidgetQuiz.read(in: container, large: false) == .start)
      #expect(WidgetQuiz.read(in: container, large: true) == .start)
      try WidgetQuiz.write(answered(3, on: 1), in: container, large: false)
      #expect(WidgetQuiz.read(in: container, large: false) == answered(3, on: 1))
    }
  }

  @Test("an answer in the medium quiz leaves the large one free to answer, and the other way round")
  func twoSizes() throws {
    try inContainer { container in
      try WidgetQuiz.write(answered(2), in: container, large: false)
      let large = WidgetQuiz.answering(
        1, on: place(0), of: stock, at: WidgetQuiz.read(in: container, large: true), now: after(1))
      #expect(
        WidgetQuiz.current(of: stock, at: large, now: after(1)) == WidgetQuizStep(index: 0, chosen: 1))
      try WidgetQuiz.write(large, in: container, large: true)
      #expect(WidgetQuiz.read(in: container, large: true) == large)
      #expect(WidgetQuiz.read(in: container, large: false) == answered(2))
    }
  }

  @Test("the large quiz goes on from the file both sizes shared before, past an answered question")
  func largeAfterUpdate() throws {
    try inContainer { container in
      let shown = {
        WidgetQuiz.current(
          of: stock, at: WidgetQuiz.read(in: container, large: true), now: after(60))
      }
      try write(#"{"question":1,"entryId":"w_2","chosen":2,"answeredAt":0}"#, in: container)
      #expect(shown() == WidgetQuizStep(index: 2, chosen: nil))
      try write(#"{"question":1,"entryId":"w_2"}"#, in: container)
      #expect(shown() == WidgetQuizStep(index: 1, chosen: nil))
    }
  }

  @Test("an answer kept by a version before the 3 seconds has already moved on")
  func oldFile() throws {
    try inContainer { container in
      try write(#"{"question":0,"entryId":"w_1","chosen":2}"#, in: container)
      #expect(
        WidgetQuiz.current(of: stock, at: WidgetQuiz.read(in: container, large: false), now: tapped)
          == WidgetQuizStep(index: 1, chosen: nil))
    }
  }

  @Test("a question kept by a version that did not say when it was asked takes an answer at once")
  func oldFileOfQuestion() throws {
    try inContainer { container in
      try write(#"{"question":1,"entryId":"w_2"}"#, in: container)
      let kept = WidgetQuiz.read(in: container, large: false)
      #expect(WidgetQuiz.answering(3, on: place(1), of: stock, at: kept, now: tapped).chosen == 3)
    }
  }

  /// Runs `body` over an empty App Group container of its own.
  private func inContainer(_ body: (URL) throws -> Void) throws {
    let container = FileManager.default.temporaryDirectory
      .appendingPathComponent("widget-quiz-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: container, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: container) }
    try body(container)
  }

  /// The file as the versions before a file per size wrote it.
  private func write(_ json: String, in container: URL) throws {
    try Data(json.utf8).write(to: container.appendingPathComponent("widget-quiz.json"))
  }
}
