import { FlashcardsScreen } from '@/game/flashcards-screen';

/** Flashcards dealt from the Games hub, which their end goes back to. */
export default function HubFlashcardsScreen() {
  return <FlashcardsScreen from="hub" />;
}
