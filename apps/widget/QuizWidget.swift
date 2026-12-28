import SwiftUI
import WidgetKit

/// The Widget Quiz: a Word's meaning over four Words, two by two. A tap
/// answers without opening the app: the Word turns green, a wrong tap is
/// outlined red and struck, and «Далі →» takes the place of an option that is
/// neither. It, or a few seconds, asks the next question; only the meaning opens
/// the app. Medium and large; the large one adds the sticker «ЯКЕ ЦЕ СЛОВО?».
struct SlovoQuizWidget: Widget {
  let kind = "SlovoQuizWidget"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: ChooseBackground.self, provider: QuizTimeline()) {
      moment in
      QuizView(moment: moment)
    }
    .configurationDisplayName(Text("quizGalleryName"))
    .description(Text("quizGalleryDescription"))
    .supportedFamilies(EditionInfo.widgetQuiz ? [.systemMedium, .systemLarge] : [])
    .contentMarginsDisabled()
  }
}

/// One moment of the Widget Quiz: the question it asks and the option tapped on it.
struct QuizMoment: TimelineEntry {
  let date: Date
  /// The question, or nil before the app wrote a stock or while the quiz is off.
  let question: WidgetQuizQuestion?
  /// Where the question is in the stock, which a tap on it names.
  let index: Int
  let chosen: Int?
  let linkKey: String?
  let background: BackgroundChoice
}

/// The Widget Quiz's timeline: the current question now and, after an answer,
/// the next one a few seconds later. WidgetKit may draw that entry late: it
/// promises no such short step. A tap, or the app's next write, builds the
/// timeline again; midnight too, so a day-old stock is read anew.
struct QuizTimeline: AppIntentTimelineProvider {
  /// The moments from now on, the first of which is now; with no question, one that says so.
  static func moments(
    of snapshot: WidgetSnapshot?, at progress: WidgetQuizProgress, on background: BackgroundChoice
  ) -> (now: QuizMoment, later: [QuizMoment]) {
    let stock = snapshot.flatMap { $0.onboardingFinished ? $0.quiz : nil } ?? []
    let now = Date()
    let moments = WidgetQuiz.steps(of: stock, at: progress, now: now).map { move in
      QuizMoment(
        date: move.date, question: stock[move.step.index], index: move.step.index,
        chosen: move.step.chosen, linkKey: snapshot?.linkKey, background: background)
    }
    guard let first = moments.first else {
      return (
        QuizMoment(
          date: now, question: nil, index: 0, chosen: nil, linkKey: snapshot?.linkKey,
          background: background), []
      )
    }
    return (first, Array(moments.dropFirst()))
  }

  func placeholder(in context: Context) -> QuizMoment {
    Self.moments(of: SnapshotStore.example(), at: .start, on: .auto).now
  }

  func snapshot(for configuration: ChooseBackground, in context: Context) async -> QuizMoment {
    if context.isPreview {
      return Self.moments(of: SnapshotStore.example(), at: .start, on: configuration.background).now
    }
    return moments(configuration, in: context).now
  }

  func timeline(for configuration: ChooseBackground, in context: Context) async -> Timeline<
    QuizMoment
  > {
    let (now, later) = moments(configuration, in: context)
    return Timeline(
      entries: [now] + later, policy: .after(EntryTimeline.nextMidnight(after: Date())))
  }

  private func moments(_ configuration: ChooseBackground, in context: Context) -> (
    now: QuizMoment, later: [QuizMoment]
  ) {
    let progress =
      SnapshotStore.container.map {
        WidgetQuiz.read(in: $0, large: context.family == .systemLarge)
      } ?? .start
    return Self.moments(of: SnapshotStore.latest(), at: progress, on: configuration.background)
  }
}

struct QuizView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var renderingMode
  let moment: QuizMoment

  private var palette: WidgetPalette {
    WidgetPalette(moment.background, renderingMode: renderingMode)
  }

  private func color(_ token: String) -> Color { palette.color(token) }

  private var large: Bool { family == .systemLarge }

  var body: some View {
    Group {
      if let question = moment.question {
        quiz(question)
          .padding(.trailing, WidgetPalette.shadow)
          .padding(.bottom, WidgetPalette.shadow)
      } else {
        Text(ModeContent.text("openApp"))
          .font(EditionInfo.uiFont(size: 13, weight: .semibold))
          .foregroundStyle(color("ink"))
          .lineLimit(4)
          .minimumScaleFactor(0.8)
      }
    }
    .padding(large ? 20 : 16)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background { beside }
    .containerBackground(for: .widget) { palette.backdrop(plain: moment.question == nil) }
    // With no question, a tap anywhere opens the app; with one, only a tap on its meaning.
    .widgetURL(link)
  }

  /// Opens the Word once it is answered, the Feed before.
  private var link: URL? {
    EditionInfo.url(
      openingId: moment.chosen == nil ? nil : moment.question?.entryId, key: moment.linkKey)
  }

  /// Under the whole quiz, edge to edge: WidgetKit opens the app on a tap that
  /// meets no control, so a tap between the options meets this one.
  @ViewBuilder private var beside: some View {
    if let question = moment.question {
      Button(intent: NextQuestion(after: place(of: question), large: large)) {
        Color.clear.contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityHidden(true)
    }
  }

  private func place(of question: WidgetQuizQuestion) -> WidgetQuizPlace {
    WidgetQuizPlace(question: moment.index, entryId: question.entryId)
  }

  private func quiz(_ question: WidgetQuizQuestion) -> some View {
    VStack(alignment: .leading, spacing: large ? 14 : 6) {
      if large {
        palette.sticker(ModeContent.text("quizSticker"), size: 10).allowsHitTesting(false)
      }
      if let link {
        Link(destination: link) { definition(of: question) }
      } else {
        definition(of: question)
      }
      Spacer(minLength: 0)
      VStack(spacing: 6) {
        HStack(spacing: 6) {
          cell(0, of: question)
          cell(1, of: question)
        }
        HStack(spacing: 6) {
          cell(2, of: question)
          cell(3, of: question)
        }
      }
    }
  }

  private func definition(of question: WidgetQuizQuestion) -> some View {
    Text(question.definition)
      .font(EditionInfo.uiFont(size: large ? 18 : 14, weight: .semibold))
      .foregroundStyle(color("ink"))
      .lineLimit(large ? 5 : 2)
      .minimumScaleFactor(0.8)
      .frame(maxWidth: .infinity, alignment: .leading)
  }

  /// A place of the grid: before a tap the option, which answers; after it
  /// «Далі →» or the option, and either asks the next question.
  @ViewBuilder private func cell(_ index: Int, of question: WidgetQuizQuestion) -> some View {
    if question.options.indices.contains(index) {
      if moment.chosen == nil {
        Button(intent: AnswerQuiz(option: index, on: place(of: question), large: large)) {
          option(index, of: question)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label(index, of: question, .open))
      } else if index == WidgetQuiz.nextCell(of: question, chosen: moment.chosen) {
        Button(intent: NextQuestion(after: place(of: question), large: large)) {
          tile(
            ModeContent.text("quizNext"), ink: color("onFill"), fill: color("fill"),
            border: .clear)
        }
        .buttonStyle(.plain)
      } else {
        Button(intent: NextQuestion(after: place(of: question), large: large)) {
          option(index, of: question)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(
          label(
            index, of: question, WidgetQuiz.answer(index, of: question, chosen: moment.chosen)))
      }
    }
  }

  /// An option as a rounded square: outlined in the ink before a tap; after it
  /// the Word green and a wrong tap outlined and struck in red.
  private func option(_ index: Int, of question: WidgetQuizQuestion) -> some View {
    let answer = WidgetQuiz.answer(index, of: question, chosen: moment.chosen)
    return tile(
      question.options[index], struck: answer == .wrong, ink: ink(answer),
      fill: answer == .right ? color("correct") : color("background"),
      border: answer == .right ? .clear : answer == .wrong ? color("accent") : color("border"))
  }

  private func tile(
    _ text: String, struck: Bool = false, ink: Color, fill: Color, border: Color
  ) -> some View {
    let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
    return Text(text)
      .font(EditionInfo.wordFont(size: large ? 18 : 14, weight: .heavy))
      .strikethrough(struck, color: color("accent"))
      .foregroundStyle(ink)
      // A Word stays whole: it scales down rather than wraps.
      .lineLimit(1)
      .minimumScaleFactor(0.5)
      .padding(.horizontal, 8)
      .frame(maxWidth: .infinity, minHeight: large ? 52 : 28, maxHeight: large ? 60 : 30)
      .background(shape.fill(fill))
      .overlay(shape.strokeBorder(border, lineWidth: WidgetPalette.border))
      .contentShape(shape)
  }

  private func ink(_ answer: WidgetQuizAnswer) -> Color {
    switch answer {
    case .open: color("ink")
    case .right: color("onCorrect")
    case .wrong: color("ink")
    }
  }

  /// The option without its Stress mark, and after a tap whether it is the Word.
  private func label(_ index: Int, of question: WidgetQuizQuestion, _ answer: WidgetQuizAnswer)
    -> String
  {
    let word = question.voiceOver.indices.contains(index) ? question.voiceOver[index] : ""
    switch answer {
    case .open: return word
    case .right: return "\(word), \(ModeContent.text("quizRight"))"
    case .wrong: return "\(word), \(ModeContent.text("quizWrong"))"
    }
  }
}
