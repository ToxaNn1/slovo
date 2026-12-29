import { useEdition } from '../providers/EditionProvider';

/** When an Entry or an Own Word is next due for Review, in the Edition's words: «сьогодні», «завтра», «через 3 дні». */
export function useReviewDayText(): (daysUntilReview: number) => string {
  const { strings, count } = useEdition();
  const { reviewDay } = strings.learning;
  return (days) => {
    if (days <= 0) return reviewDay.today;
    if (days === 1) return reviewDay.tomorrow;
    return count(reviewDay.inDays, days);
  };
}
