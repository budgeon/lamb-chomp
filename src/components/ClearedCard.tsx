import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { BUTTON_MAX, CARD_MAX } from '../play/columns';
import type { ClearOutcome } from '../play/progress';
import { CONTROLS_ROW } from '../play/textLayout';
import { GlyphText } from './GlyphText';
import { Heading } from './Heading';
import { InkButton } from './InkButton';
import { InkText, useTextScale } from './InkText';
import { Panel } from './Panel';

interface Props {
  outcome: ClearOutcome;
  /** The field's par, shown on screen as "Shepherd's best" (D7). */
  par: number;
  /** Opens the next field. Undefined on the last field: no Next button, Fields is primary. */
  onNext?: () => void;
  onOpenFields: () => void;
  /** Absolute placement, given by FieldScreen (layout C2). */
  style?: StyleProp<ViewStyle>;
}

/** "★★☆" for 2 stars. */
export const starGlyphs = (stars: number) => '★'.repeat(stars) + '☆'.repeat(3 - stars);

/**
 * The cleared card (layout C2): drawn over the hint area and the bottom of the
 * paddock, above the Undo / Restart bar, which stays usable (undo is free, D7).
 * It shows this clear's result, not the saved best. Its fade-in lives in the
 * `FinishCard` wrapper (`Finish.tsx`) that FieldScreen puts around it, so this
 * file stays free of Reanimated and loads in Jest without a mock.
 *
 * With every line showing it is 198 pt high at the default text size, and grows
 * upwards with the text. `style` places the outer view; the drawn card inside it is
 * never wider than its pictures reach, so on a tablet it stands in the middle.
 */
export function ClearedCard({ outcome, par, onNext, onOpenFields, style }: Props) {
  const fieldsPrimary = onNext === undefined;
  // The heading has one size, so rows with a height of their own only ever get higher.
  const grow = Math.max(1, useTextScale());
  return (
    <View testID="cleared-card" style={[styles.place, style]}>
      <View style={styles.card}>
        <Panel variant="card" />
        <View style={[styles.headRow, { height: HEAD_ROW * grow }]}>
          <Heading name="cleared" testID="field-cleared" />
          <GlyphText
            testID="clear-stars"
            accessibilityRole="text"
            accessibilityLabel={`${outcome.stars} of 3 stars`}
            text={starGlyphs(outcome.stars)}
            font="hand"
            size={STAR}
          />
        </View>

        {outcome.badge ? (
          <View style={[styles.badge, { height: BADGE * grow }]}>
            <Panel variant="pill" />
            <InkText testID="clear-badge" font="brush" size={17} numberOfLines={1}>
              Shepherd&apos;s best!
            </InkText>
          </View>
        ) : null}
        {outcome.newBest ? (
          <InkText testID="clear-new-best" font="hand" size={15}>
            New best
          </InkText>
        ) : null}

        <View style={styles.infoRow}>
          <InkText testID="clear-moves" font="hand" size={15} style={styles.moves}>
            {`${outcome.moves} moves · Shepherd's best ${par}`}
          </InkText>
          {outcome.coins > 0 ? (
            <InkText testID="clear-coins" font="hand" size={15}>
              {`+${outcome.coins} coins`}
            </InkText>
          ) : null}
        </View>

        <View style={styles.buttons}>
          {onNext ? (
            <InkButton
              testID="next-field-button"
              accessibilityLabel="Next field"
              variant="butter"
              text="Next field"
              onPress={onNext}
              style={styles.button}
            />
          ) : null}
          <InkButton
            testID="clear-fields-button"
            accessibilityLabel="Fields"
            variant={fieldsPrimary ? 'butter' : 'cream'}
            text="Fields"
            onPress={onOpenFields}
            style={styles.button}
          />
        </View>
      </View>
    </View>
  );
}

/** Row heights and star size at the default text size. The other rows are as high as their text. */
const HEAD_ROW = 28;
const BADGE = 24;
const STAR = 26;

const styles = StyleSheet.create({
  // Beside a card that is narrower than its place, touches go to what is behind.
  place: { alignItems: 'center', pointerEvents: 'box-none' },
  card: {
    width: '100%',
    maxWidth: CARD_MAX,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 15,
    gap: 4,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    // The rows under it start 14 pt in; the swash reaches further out than the text.
    paddingLeft: 2,
  },
  badge: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    marginLeft: -2,
    marginTop: 2,
    paddingHorizontal: 13,
    // The tail of the "p" would touch the lower line.
    paddingBottom: 3,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 8,
  },
  moves: { flexShrink: 1 },
  buttons: {
    flexDirection: 'row',
    // For Fields alone, on the last field in a wide window.
    justifyContent: 'center',
    gap: 10,
    marginTop: 5,
  },
  button: { flex: 1, maxWidth: BUTTON_MAX, height: CONTROLS_ROW },
});
