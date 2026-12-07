import type { ComponentProps } from 'react';
import { Text } from 'react-native';

import { T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { openLink } from '@/lib/links';

// Web addresses people type: "https://…", "http://…" or "www.…". Trailing punctuation (a period at the end of
// a sentence, a closing parenthesis) isn't part of the link.
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]'’”]/gi;

type Part = { text: string; href?: string };

export function linkParts(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ text: m[0], href: /^www\./i.test(m[0]) ? `https://${m[0]}` : m[0] });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Text from members or staff (posts, comments, descriptions) with any web addresses in it tappable. */
export function LinkedText({ children, ...rest }: Omit<ComponentProps<typeof T>, 'children'> & { children: string }) {
  const theme = useTheme();
  const parts = linkParts(children);
  if (!parts.some((p) => p.href)) return <T {...rest}>{children}</T>;
  return (
    <T {...rest}>
      {parts.map((p, i) =>
        p.href ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => openLink(p.href!)}
            style={{ color: theme.link, textDecorationLine: 'underline' }}>
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </T>
  );
}
