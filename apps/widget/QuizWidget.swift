import SwiftUI
import WidgetKit

/// The Widget Quiz: a Word's meaning over four Words, two by two. A tap
/// answers without opening the app: the Word turns green, a wrong tap is
/// outlined red and struck; the next tap asks the next question. Medium and
/// large; the large one adds the sticker «ЯКЕ ЦЕ СЛОВО?».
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
  let chosen: Int?
  let linkKey: String?
  let background: BackgroundChoice
}

/// The Widget Quiz's timeline: the current question now. A tap, or the app's
/// next write, builds it again; midnight too, so a day-old stock is read anew.
struct QuizTimeline: AppIntentTimelineProvider {
  static func moment(
    of snapshot: WidgetSnapshot?, at progress: WidgetQuizProgress, on background: BackgroundChoice
  ) -> QuizMoment {
    let stock = snapshot.flatMap { $0.onboardingFinished ? $0.quiz : nil } ?? []
    let current = WidgetQuiz.current(of: stock, at: progress)
    return QuizMoment(
      date: Date(), question: current.map { stock[$0.index] }, chosen: current?.chosen,
      linkKey: snapshot?.linkKey, background: background)
  }

  func placeholder(in context: Context) -> QuizMoment {
    Self.moment(of: SnapshotStore.example(), at: .start, on: .auto)
  }

  func snapshot(for configuration: ChooseBackground, in context: Context) async -> QuizMoment {
    if context.isPreview {
      return Self.moment(of: SnapshotStore.example(), at: .start, on: configuration.background)
    }
    return current(configuration)
  }

  func timeline(for configuration: ChooseBackground, in context: Context) async -> Timeline<
    QuizMoment
  > {
    Timeline(
      entries: [current(configuration)], policy: .after(EntryTimeline.nextMidnight(after: Date())))
  }

  private func current(_ configuration: ChooseBackground) -> QuizMoment {
    let progress = SnapshotStore.container.map(WidgetQuiz.read(in:)) ?? .start
    return Self.moment(of: SnapshotStore.latest(), at: progress, on: configuration.background)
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
    .containerBackground(for: .widget) { palette.backdrop(plain: moment.question == nil) }
    // Outside the options, a tap opens the Word once it is answered, the Feed before.
    .widgetURL(
      EditionInfo.url(
        openingId: moment.chosen == nil ? nil : moment.question?.entryId, key: moment.linkKey))
  }

  private func quiz(_ question: WidgetQuizQuestion) -> some View {
    VStack(alignment: .leading, spacing: large ? 14 : 6) {
      if large {
        palette.sticker(ModeContent.text("quizSticker"), size: 10)
      }
      Text(question.definition)
        .font(EditionInfo.uiFont(size: large ? 18 : 14, weight: .semibold))
        .foregroundStyle(color("ink"))
        .lineLimit(large ? 5 : 2)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, alignment: .leading)
      Spacer(minLength: 0)
      VStack(spacing: 6) {
        HStack(spacing: 6) {
          option(0, of: question)
          option(1, of: question)
        }
        HStack(spacing: 6) {
          option(2, of: question)
          option(3, of: question)
        }
      }
    }
  }

  /// An option as a rounded square button: outlined in the ink before a tap;
  /// after it the Word green and a wrong tap outlined red and struck.
  @ViewBuilder private func option(_ index: Int, of question: WidgetQuizQuestion) -> some View {
    if question.options.indices.contains(index) {
      let answer = WidgetQuiz.answer(index, of: question, chosen: moment.chosen)
      let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
      Button(intent: AnswerQuiz(option: index)) {
        Text(question.options[index])
          .font(EditionInfo.wordFont(size: large ? 18 : 14, weight: .heavy))
          .strikethrough(answer == .wrong)
          .foregroundStyle(ink(answer))
          // A Word stays whole: it scales down rather than wraps.
          .lineLimit(1)
          .minimumScaleFactor(0.5)
          .padding(.horizontal, 8)
          .frame(maxWidth: .infinity, minHeight: large ? 52 : 28, maxHeight: large ? 60 : 30)
          .background(shape.fill(answer == .right ? color("correct") : color("background")))
          .overlay(
            shape.strokeBorder(
              answer == .right ? .clear : answer == .wrong ? color("accent") : color("border"),
              lineWidth: WidgetPalette.border))
      }
      .buttonStyle(.plain)
      .accessibilityLabel(label(index, of: question, answer))
    }
  }

  private func ink(_ answer: WidgetQuizAnswer) -> Color {
    switch answer {
    case .open: color("ink")
    case .right: color("onCorrect")
    case .wrong: color("accent")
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
