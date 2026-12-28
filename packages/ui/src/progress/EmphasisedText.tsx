import type { StyleProp, TextProps, TextStyle } from 'react-native';
import { Text } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { roleTextSize, typeStyle, type TypeRole } from '../tokens';

/** A muted line in `typeRole` with its first `emphasis` in ink and `emphasisRole`, as «Ще 320 XP до рівня 8». */
export function EmphasisedText({
  text,
  emphasis,
  typeRole,
  emphasisRole,
  style,
  testID,
}: {
  text: string;
  emphasis: string;
  typeRole: TypeRole;
  emphasisRole: TypeRole;
  style?: StyleProp<TextStyle>;
  testID?: TextProps['testID'];
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const at = text.indexOf(emphasis);
  const line = [typeStyle(typeRole, tokens), { color: tokens.colors.muted }, style];
  if (at < 0)
    return (
      <Text {...roleTextSize(typeRole)} {...voice} testID={testID} style={line}>
        {text}
      </Text>
    );
  return (
    <Text {...roleTextSize(typeRole)} {...voice} testID={testID} style={line}>
      {text.slice(0, at)}
      <Text style={[typeStyle(emphasisRole, tokens), { color: tokens.colors.ink }]}>
        {emphasis}
      </Text>
      {text.slice(at + emphasis.length)}
    </Text>
  );
}
