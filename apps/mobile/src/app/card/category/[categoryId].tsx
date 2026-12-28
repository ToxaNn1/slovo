import { CategoryRoute } from '@/categories/category-board';

/** A Category's screen from the Card back of its Word Chip, whose way back is the card. */
export default function CategoryOfCardRoute() {
  return <CategoryRoute of="word" stack="/card" />;
}
