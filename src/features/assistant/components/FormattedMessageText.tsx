import { StyleSheet, Text, View } from 'react-native';

function ListItemBody({ content }: { content: string }) {
  const sepMatch = content.match(/^(.+?)\s*(?:[—–:]|\s-\s)\s+(.+)$/);
  if (sepMatch) {
    return (
      <View style={styles.listTextCol}>
        <Text style={styles.listItemTitle}>{sepMatch[1].trim()}</Text>
        <Text style={styles.listItemDetail}>{sepMatch[2].trim()}</Text>
      </View>
    );
  }
  return <Text style={styles.listRowText}>{content}</Text>;
}

/**
 * Renders AI plain text with lightweight formatting:
 * numbered lists, bullet lists, short "Heading:" lines and paragraphs.
 */
export function FormattedMessageText({ text }: { text: string }) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <>
      {lines.map((line, i) => {
        const numberedMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
        const bulletMatch = line.match(/^[-•*]\s+(.*)$/);
        const nextIsListItem = /^(?:\d+[.)]|[-•*])\s+/.test(lines[i + 1] || '');

        if (numberedMatch) {
          return (
            <View key={i} style={[styles.listRow, nextIsListItem ? styles.listRowDivider : null]}>
              <Text style={styles.numberBadgeText}>{numberedMatch[1]}.</Text>
              <ListItemBody content={numberedMatch[2]} />
            </View>
          );
        }

        if (bulletMatch) {
          return (
            <View key={i} style={[styles.listRow, nextIsListItem ? styles.listRowDivider : null]}>
              <View style={styles.bulletWrap}>
                <View style={styles.bulletDot} />
              </View>
              <ListItemBody content={bulletMatch[1]} />
            </View>
          );
        }

        const isSectionHeading = line.endsWith(':') && line.length <= 64;

        return (
          <Text
            key={i}
            style={[
              styles.messageText,
              isSectionHeading ? styles.sectionHeadingText : null,
              i < lines.length - 1 ? styles.paragraphSpacing : null,
            ]}>
            {line}
          </Text>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  messageText: {
    color: '#E4E4E7',
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '400',
  },
  sectionHeadingText: {
    color: '#FFFFFF',
    fontWeight: '700',
    marginTop: 6,
  },
  paragraphSpacing: {
    marginBottom: 8,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 7,
  },
  listRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1B1B20',
  },
  numberBadgeText: {
    width: 22,
    color: '#E63950',
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  bulletWrap: {
    width: 22,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#BE3144',
  },
  listTextCol: {
    flex: 1,
    gap: 2,
  },
  listItemTitle: {
    color: '#FFFFFF',
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '700',
  },
  listItemDetail: {
    color: '#A1A1AA',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '400',
  },
  listRowText: {
    flex: 1,
    color: '#F4F4F5',
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '500',
  },
});
