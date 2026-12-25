// One day of the roster: what's on, delete an entry, or add another duty on this date.
import { HOLIDAY_LABELS, addDays, changeHistory, displayTime, dutyToNew, noteWithoutHistory, placeName, sectorPlaces, isIsoDate, longDate, shortDate, type ColourKey, type Duty, type Holiday } from '@crewjio/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TrashIcon } from '@/components/icons';
import { TONE_STYLE } from '@/components/roster-calendar';
import { Button } from '@/components/ui';
import { backend } from '@/lib/backend';
import { cellStyle, useCalendarColours } from '@/lib/calendar-colours';
import { useRoster } from '@/state/roster';
import { colors, fonts, radius, space, touch, type } from '@/theme';

const KIND_TITLE: Record<string, string> = {
  layover: 'Layover',
  training: 'Training',
  sim: 'Sim',
  ground_school: 'Ground school',
  standby: 'Standby',
  reserve: 'Reserve',
  off: 'Day off',
};

function describe(duty: Duty): { title: string; detail: string | null; mono: boolean; tone: keyof typeof TONE_STYLE; colour?: ColourKey } {
  const d = { ...duty, note: noteWithoutHistory(duty.note) };
  if (d.kind === 'flight') {
    const [from, to] = (d.sector ?? '').split('-');
    const parts = [
      d.reportTime ? `Report ${displayTime(d.reportTime)}` : null,
      d.departTime ? `Departs ${displayTime(d.departTime)}` : null,
      d.arriveTime ? `Lands ${displayTime(d.arriveTime)}${d.arriveDate && d.arriveDate !== d.date ? ' +1' : ''}` : null,
    ].filter(Boolean);
    const places = sectorPlaces(d.sector);
    return { title: `${d.flightNumber ?? 'Flight'} · ${from} → ${to}`, detail: [places, parts.join(' · ') || null].filter(Boolean).join('\n') || null, mono: true, tone: 'flight' };
  }
  // A typed roster code shows the code itself (only the owner ever sees it).
  const coded = d.code ? `${d.code} · ` : '';
  if (d.kind === 'layover') return { title: `${coded}Layover · ${d.sector ?? ''}`, detail: [d.sector ? placeName(d.sector) : null, 'Away'].filter(Boolean).join(' · '), mono: false, tone: 'flight' };
  const hours = d.reportTime && d.arriveTime ? `${displayTime(d.reportTime)} to ${displayTime(d.arriveTime)}` : d.reportTime ? `From ${displayTime(d.reportTime)}` : null;
  if (d.category === 'leave' || d.category === 'national_service') {
    return { title: `${coded}${d.category === 'leave' ? 'Leave' : 'Reservist'}`, detail: 'Groups see Away', mono: false, tone: 'leave', colour: d.category === 'leave' ? 'annual_leave' : 'reservist' };
  }
  if (d.kind === 'other') {
    const label = d.category === 'private' ? 'Private' : d.friendsLabel;
    const seen = d.category === 'private' ? 'Friends see Unavailable' : d.source === 'calendar' ? 'From your phone calendar' : null;
    return { title: `${coded}${label}`, detail: [hours ?? (d.code ? null : 'All day'), seen, d.note].filter(Boolean).join(' · ') || null, mono: false, tone: 'busy' };
  }
  const tone = d.kind === 'off' ? 'off' : d.kind === 'standby' || d.kind === 'reserve' ? 'standby' : 'training';
  const where = (tone === 'standby' && d.sector) ? `In ${placeName(d.sector)}` : null;
  const title = d.note && tone === 'training' ? d.note : `${coded}${KIND_TITLE[d.kind] ?? 'Duty'}`;
  return { title, detail: [tone === 'training' && d.note ? KIND_TITLE[d.kind] : null, hours, where].filter(Boolean).join(' · ') || null, mono: false, tone };
}

function confirm(title: string, message: string, onYes: () => void) {
  if (Platform.OS === 'web') return onYes();
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onYes },
  ]);
}

export default function DayScreen() {
  const params = useLocalSearchParams<{ date: string }>();
  const date = params.date && isIsoDate(params.date) ? params.date : null;
  // The day before is loaded too, for flights that left yesterday and land today.
  const day = date ?? '1970-01-01';
  const { duties: loaded, holidays: loadedHolidays, loading, reload } = useRoster(addDays(day, -1), day);
  const duties = loaded.filter((d) => d.date === day);
  const holidays = loadedHolidays.filter((h) => h.startDate <= day && day <= h.endDate);
  const landing = loaded.filter((d) => d.kind === 'flight' && d.arriveDate === day && d.date !== day);
  const [busy, setBusy] = useState<string | null>(null);
  if (!date) return null;

  const remove = async (id: string, kind: 'duty' | 'holiday') => {
    setBusy(id);
    try {
      await (kind === 'duty' ? backend.deleteDuty(id) : backend.deleteHoliday(id));
      await reload();
    } catch (e) {
      Alert.alert('Could not delete', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  // "To confirm" is cleared once the person has checked the day against their roster.
  const markConfirmed = async (d: Duty) => {
    setBusy(d.id);
    try {
      await backend.updateDuty(d.id, { ...dutyToNew(d), needsReview: false });
      await reload();
    } catch (e) {
      Alert.alert('Could not update', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const leaveRange = (h: Holiday) => (h.startDate === h.endDate ? shortDate(h.startDate) : `${shortDate(h.startDate)} to ${shortDate(h.endDate)}`);
  const empty = !loading && duties.length === 0 && holidays.length === 0 && landing.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header">
          {longDate(date)}
        </Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.done} hitSlop={8}>
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {holidays.map((h) => (
          <Row
            key={h.id}
            tone="leave"
            colour={h.kind === 'holiday' ? 'holiday' : h.kind === 'reservist' ? 'reservist' : h.kind === 'busy_personal' ? 'busy' : 'annual_leave'}
            tag={h.kind === 'busy_personal' ? 'Busy' : null}
            title={HOLIDAY_LABELS[h.kind]}
            detail={[leaveRange(h), h.note].filter(Boolean).join(' · ')}
            busy={busy === h.id}
            onDelete={() => confirm('Delete this leave?', `This removes the whole entry, ${leaveRange(h)}.`, () => remove(h.id, 'holiday'))}
          />
        ))}
        {landing.map((d) => {
          const [from, to] = (d.sector ?? '').split('-');
          return (
            <Row
              key={`landing-${d.id}`}
              tone="flight"
              title={`${d.flightNumber ?? 'Flight'} · ${from} → ${to}`}
              detail={[sectorPlaces(d.sector), [d.arriveTime ? `Lands ${displayTime(d.arriveTime)}` : 'Lands today', `left ${shortDate(d.date)}`].join(' · ')].filter(Boolean).join('\n')}
              mono
              busy={false}
            />
          );
        })}
        {duties.map((d) => {
          const info = describe(d);
          const history = changeHistory(d.note);
          return (
            <Row
              key={d.id}
              tone={info.tone}
              colour={info.colour}
              tag={d.kind === 'other' && !d.code && d.category !== 'private' ? d.friendsLabel : null}
              title={info.title}
              detail={info.detail}
              mono={info.mono}
              busy={busy === d.id}
              onDelete={() => confirm('Delete this duty?', info.title, () => remove(d.id, 'duty'))}
              toConfirm={d.needsReview}
              onConfirmed={() => markConfirmed(d)}
              history={history}
              onChange={d.kind === 'flight' ? () => router.push({ pathname: '/flight-change', params: { id: d.id, date: d.date } }) : undefined}
            />
          );
        })}
        {empty ? <Text style={[type.body, styles.empty]}>Nothing on this day yet.</Text> : null}
        <Button label="Add a duty on this day" variant={empty ? 'primary' : 'outline'} onPress={() => router.push({ pathname: '/add-duty', params: { date } })} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  tone,
  colour,
  tag,
  title,
  detail,
  mono,
  busy,
  onDelete,
  toConfirm,
  onConfirmed,
  history,
  onChange,
}: {
  tone: keyof typeof TONE_STYLE;
  /** Which of the person's own calendar colours this row uses; leave rows say which kind. */
  colour?: ColourKey;
  /** The work or busy tag (Working, Gym...) when this row has one: it can have its own colour. */
  tag?: string | null;
  title: string;
  detail: string | null;
  mono?: boolean;
  busy: boolean;
  /** Left out for a flight that landed today: delete it from the day it left. */
  onDelete?: () => void;
  /** Marked "to confirm" after a flight change; the person checks it against their roster. */
  toConfirm?: boolean;
  onConfirmed?: () => void;
  /** Lines from the private note: what this flight was before it changed. */
  history?: string[];
  /** Flights only: delayed, stuck, cancelled, re-routed. */
  onChange?: () => void;
}) {
  const { picks } = useCalendarColours();
  const key: ColourKey | null = colour ?? (tone === 'leave' ? 'annual_leave' : tone === 'empty' ? null : tone);
  const stripe = key ? cellStyle(key, picks, key === 'busy' ? tag : null).border : TONE_STYLE[tone].border;
  return (
    <View style={styles.row}>
      <View style={[styles.stripe, { backgroundColor: stripe }]} />
      <View style={styles.flex}>
        <Text style={mono ? styles.mono : type.bodyStrong}>{title}</Text>
        {detail ? <Text style={type.small}>{detail}</Text> : null}
        {toConfirm ? <Text style={styles.confirm}>To confirm with crew control</Text> : null}
        {history?.map((h, i) => (
          <Text key={i} style={styles.history}>{h}</Text>
        ))}
        {toConfirm && onConfirmed ? (
          <Pressable onPress={onConfirmed} disabled={busy} accessibilityRole="button" style={styles.link}>
            <Text style={styles.linkText}>It matches my roster now</Text>
          </Pressable>
        ) : null}
        {onChange ? (
          <Pressable onPress={onChange} accessibilityRole="button" style={styles.link}>
            <Text style={styles.linkText}>Delayed, stuck or changed?</Text>
          </Pressable>
        ) : null}
      </View>
      {onDelete ? (
        <Pressable onPress={onDelete} disabled={busy} accessibilityRole="button" accessibilityLabel={`Delete ${title}`} style={({ pressed }) => [styles.trash, (pressed || busy) && { opacity: 0.5 }]}>
          <TrashIcon size={22} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  flex: { flex: 1, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingVertical: space.sm },
  headerTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 24, color: colors.cloud },
  done: { minHeight: touch, minWidth: touch, justifyContent: 'center', alignItems: 'flex-end' },
  doneText: { fontFamily: fonts.bold, fontSize: 18, color: colors.amber },
  body: { padding: space.xl, paddingTop: space.md, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, paddingLeft: space.md },
  stripe: { width: 5, alignSelf: 'stretch', borderRadius: 3 },
  mono: { fontFamily: fonts.monoBold, fontSize: 17, color: colors.cloud },
  confirm: { fontFamily: fonts.bold, fontSize: 14, color: colors.amber },
  history: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
  link: { minHeight: touch, justifyContent: 'center' },
  linkText: { fontFamily: fonts.bold, fontSize: 15, color: colors.amber },
  trash: { width: touch, height: touch, alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', marginVertical: space.lg },
});
