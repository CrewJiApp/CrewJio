// Together calendar: a month with both partners' days on it, one colour each (you amber, partner pink).
import { addDays, dayBadge, monthGrid, monthName, shortDate, todayInSingapore, type DayTone, type IsoDate, type PersonRoster, type Profile } from '@crewjio/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CaretLeftIcon, CaretRightIcon } from '@/components/icons';

import { useRanking } from '@/state/social';
import { colors, fonts, radius, space, touch, type } from '@/theme';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WORDS: Record<DayTone, string> = { flight: 'Flying', training: 'Training', standby: 'Standby', leave: 'Away', busy: 'Busy', off: 'Free', empty: 'Nothing added' };

function badgeOf(roster: PersonRoster | undefined, date: IsoDate) {
  if (!roster) return { tone: 'empty' as DayTone, code: null as string | null };
  return dayBadge(date, roster.duties, roster.holidays);
}

/** A half cell: filled with the person's colour when they have something on, an outline when free. */
function Half({ colour, tone, code }: { colour: string; tone: DayTone; code: string | null }) {
  const free = tone === 'off' || tone === 'empty';
  return (
    <View style={[styles.half, free ? { borderColor: colour + '55', borderWidth: 1 } : { backgroundColor: colour }]}>
      {!free && code ? (
        <Text style={styles.code} numberOfLines={1}>
          {code}
        </Text>
      ) : null}
    </View>
  );
}

export function TogetherCalendar({ me, partner }: { me: Profile; partner: Profile }) {
  const today = todayInSingapore();
  const [ym, setYm] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }));
  const [picked, setPicked] = useState<IsoDate>(today);
  const weeks = useMemo(() => monthGrid(ym.year, ym.month), [ym]);
  const first = `${ym.year}-${String(ym.month).padStart(2, '0')}-01` as IsoDate;
  const last = addDays(ym.month === 12 ? (`${ym.year + 1}-01-01` as IsoDate) : (`${ym.year}-${String(ym.month + 1).padStart(2, '0')}-01` as IsoDate), -1);
  const others = useMemo(() => [partner], [partner]);
  const { rosters } = useRanking(others, first, last, 'any');
  const mine = rosters[me.id];
  const theirs = rosters[partner.id];
  const firstName = partner.displayName.split(/\s+/)[0]!;

  const shift = (by: number) =>
    setYm(({ year, month }) => {
      const m = month + by;
      return m < 1 ? { year: year - 1, month: 12 } : m > 12 ? { year: year + 1, month: 1 } : { year, month: m };
    });

  const a = badgeOf(mine, picked);
  const b = badgeOf(theirs, picked);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Pressable onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel="Previous month" style={styles.nav}>
          <CaretLeftIcon size={22} color={colors.cloud} />
        </Pressable>
        <Text style={type.heading} accessibilityRole="header">
          {monthName(ym.month)} {ym.year}
        </Text>
        <Pressable onPress={() => shift(1)} accessibilityRole="button" accessibilityLabel="Next month" style={styles.nav}>
          <CaretRightIcon size={22} color={colors.cloud} />
        </Pressable>
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.amber }]} />
          <Text style={type.small}>You</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.pink }]} />
          <Text style={type.small}>{firstName}</Text>
        </View>
        <Text style={type.small}>Outline = free</Text>
      </View>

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
            const x = badgeOf(mine, date);
            const y = badgeOf(theirs, date);
            const on = date === picked;
            return (
              <Pressable
                key={date}
                onPress={() => setPicked(date)}
                accessibilityRole="button"
                accessibilityLabel={`${Number(date.slice(8))} ${monthName(ym.month)}. You: ${WORDS[x.tone]}. ${firstName}: ${WORDS[y.tone]}.`}
                style={[styles.cell, styles.day, on && styles.picked, date === today && !on && styles.today]}>
                <Text style={styles.num}>{Number(date.slice(8))}</Text>
                <Half colour={colors.amber} tone={x.tone} code={x.code} />
                <Half colour={colors.pink} tone={y.tone} code={y.code} />
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={styles.detail} accessibilityLiveRegion="polite">
        <Text style={type.overline}>{shortDate(picked).toUpperCase()}</Text>
        <Text style={[type.body, { color: colors.amber }]}>You: {WORDS[a.tone]}{a.code ? ` · ${a.code}` : ''}</Text>
        <Text style={[type.body, { color: colors.pink }]}>
          {firstName}: {WORDS[b.tone]}{b.code ? ` · ${b.code}` : ''}
        </Text>
        {a.tone === 'off' && b.tone === 'off' ? <Text style={type.small}>You are both free this day.</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nav: { width: touch, height: touch, borderRadius: touch / 2, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.lg, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  row: { flexDirection: 'row', gap: 5 },
  weekday: { flex: 1, textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: '#8A96AD' },
  cell: { flex: 1, minHeight: 62 },
  day: { backgroundColor: colors.card, borderRadius: radius.sm, padding: 3, gap: 2, borderWidth: 1, borderColor: 'transparent' },
  picked: { borderColor: colors.cloud },
  today: { borderColor: colors.border },
  num: { fontFamily: fonts.medium, fontSize: 12, color: colors.cloud, textAlign: 'center' },
  half: { flex: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center', minHeight: 16 },
  code: { fontFamily: fonts.monoBold, fontSize: 9, color: colors.onAmber },
  detail: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: 4, marginTop: space.sm },
});
