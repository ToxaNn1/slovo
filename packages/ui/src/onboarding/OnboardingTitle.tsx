import { Text } from 'react-native';
import { useSafeAreaFrame } from 'react-native-safe-area-context';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { onboardingLayout, roleSize, roleTextSize, typeStyle } from '../tokens';

/** An onboarding step's title, read as its header; smaller on the shortest windows (`smallTitle`). */
export function OnboardingTitle({ children }: { children: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const { height } = useSafeAreaFrame();
  const { fontSize, lineHeight } = roleSize('stepTitle');
  const { below, scale } = onboardingLayout.smallTitle;
  return (
    <Text
      accessibilityRole="header"
      {...voice}
      {...roleTextSize('stepTitle')}
      style={[
        typeStyle('stepTitle', tokens),
        { color: tokens.colors.ink },
        height < below && { fontSize: fontSize * scale, lineHeight: lineHeight * scale },
      ]}
    >
      {children}
    </Text>
  );
}
