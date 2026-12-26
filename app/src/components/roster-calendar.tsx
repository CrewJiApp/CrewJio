// Month calendar for My Roster (mockups 10, 11): one tappable cell per day with a short code.
import { busyTagOn, colourKey, dayBadge, monthGrid, tagKey, type ColourKey, type DayTone, type Holiday, type IsoDate, type NewDuty, type Role } from '@crewjio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cellStyle, useCalendarColours } from '@/lib/calendar-colours';
import { colors, fonts, radius } from '@/theme';

export const TONE_STYLE: Record<DayTone, { bg: string; fg: string; border: string }> = {
  flight: { bg: colors.amber, fg: colors.onAmber, border: colors.amber },
  training: { bg: colors.lavender, fg: colors.onCloud, border: colors.lavender },
  standby: { bg: '#5B6782', fg: colors.cloud, border: '#5B6782' },
  leave: { bg: '#173B3E', fg: colors.teal, border: colors.teal },
  busy: { bg: '#2B3550', fg: colors.cloud, border: '#3A4766' },
  off: { bg: 'transparent', fg: colors.cloud, border: colors.border },
  empty: { bg: 'transparent', fg: colors.cloud, border: colors.border },
};

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const TONE_WORDS: Record<DayTone, string> = { flight: 'Flying', training: 'Training', standby: 'Standby', leave: 'Leave', busy: 'Busy', off: 'Off', empty: 'Nothing added' };

export function RosterCalendar({
  year,
  month,
  today,
  duties,
  holidays,
  onPressDay,
}: {
  year: number;
  month: number;
  today: IsoDate;
  duties: NewDuty[];
  holidays: Pick<Holiday, 'kind' | 'startDate' | 'endDate'>[];
  onPressDay: (date: IsoDate) => void;
}) {
  const weeks = monthGrid(year, month);
  const { picks } = useCalendarColours();
  return (
    <View style={styles.wrap}>
      <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.row}>
          {week.map((date, i) => {
            if (!date) return <View key={i} style={styles.cell} />;
            const badge = dayBadge(date, duties, holidays);
            const key = colourKey(badge);
            const tone = key ? cellStyle(key, picks, key === 'busy' ? busyTagOn(date, duties, holidays) : null) : TONE_STYLE.empty;
            const isToday = date === today;
            const toConfirm = duties.some((d) => d.date === date && d.needsReview);
            return (
              <Pressable
                key={date}
                onPress={() => onPressDay(date)}
                accessibilityRole="button"
                accessibilityLabel={`${DAY_NAMES[i]} ${Number(date.slice(8))}${isToday ? ', today' : ''}: ${TONE_WORDS[badge.tone]}${badge.code ? ` ${badge.code.split('').join(' ')}` : ''}${toConfirm ? ', to confirm' : ''}`}
                style={({ pressed }) => [
                  styles.cell,
                  styles.day,
                  { backgroundColor: tone.bg, borderColor: tone.border },
                  isToday && styles.today,
                  pressed && { opacity: 0.75 },
                ]}>
                <Text style={[styles.num, { color: tone.fg }]}>{Number(date.slice(8))}</Text>
                {toConfirm ? <View style={styles.confirmDot} /> : null}
                {badge.code && badge.tone === 'busy' && badge.code.includes(' ') ? (
                  // Two things on one day: the earlier on top, the later below.
                  badge.code.split(' ').map((c) => (
                    <Text key={c} style={[styles.code, styles.codeStacked, { color: tone.fg }]}>
                      {c}
                    </Text>
                  ))
                ) : badge.code ? (
                  <Text style={[styles.code, badge.code.length > 4 && styles.codeTwo, { color: tone.fg }]}>{badge.code}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const LEGEND_WORDS: Record<ColourKey, string> = {
  flight: 'Flight',
  training: 'Training',
  standby: 'Standby',
  annual_leave: 'AL',
  holiday: 'Holiday',
  reservist: 'Reservist',
  busy: 'Busy',
  off: 'Off',
};

export function Legend({ role, tags = [] }: { role: Role; tags?: string[] }) {
  const { picks } = useCalendarColours();
  const items: [ColourKey, string][] =
    role === 'partner'
      ? [
          ['busy', 'Working / busy'],
          ['holiday', 'Holiday'],
          ['off', 'Free'],
        ]
      : (Object.keys(LEGEND_WORDS) as ColourKey[]).map((k) => [k, role === 'pilot' && k === 'training' ? 'Sim / ground' : role === 'pilot' && k === 'standby' ? 'Reserve' : LEGEND_WORDS[k]]);
  // A tag with its own colour (Working, Gym...) gets its own legend entry.
  const tagged = tags.filter((t) => picks[tagKey(t)]);
  return (
    <View style={styles.legend}>
      {items.map(([key, label]) => {
        const look = cellStyle(key, picks);
        return (
          <View key={key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: look.bg, borderColor: look.border }]} />
            <Text style={styles.legendText}>{label}</Text>
          </View>
        );
      })}
      {tagged.map((t) => {
        const look = cellStyle('busy', picks, t);
        return (
          <View key={t} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: look.bg, borderColor: look.border }]} />
            <Text style={styles.legendText}>{t}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 7 },
  row: { flexDirection: 'row', gap: 6 },
  weekday: { flex: 1, textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: '#8A96AD' },
  cell: { flex: 1, minHeight: 50 },
  day: { borderRadius: radius.sm + 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  today: { borderColor: colors.cloud, borderWidth: 2.5 },
  // Small red dot in the corner: a flight change left this day "to confirm".
  confirmDot: { position: 'absolute', top: 3, right: 3, width: 9, height: 9, borderRadius: 5, backgroundColor: '#F07A7A', borderWidth: 1.5, borderColor: colors.night },
  num: { fontFamily: fonts.medium, fontSize: 17 },
  code: { fontFamily: fonts.monoBold, fontSize: 10.5, marginTop: 1, letterSpacing: 0.3 },
  // Two airports, like "JNB CPT", in the same width.
  // Two stacked codes (a busy day with two things on it) are a little smaller so both fit.
  codeStacked: { fontSize: 9, marginTop: 0, lineHeight: 11 },
  codeTwo: { fontSize: 8.5, letterSpacing: 0 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 3, borderWidth: 1.5 },
  legendText: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
});
