// Partner (mockup 16): their next flight, this week side by side, and the days you're both home.
import { ROLE_LABELS, addDays, bestDays, displayTime, placeName, shortDate, todayInSingapore, type DayPart, type IsoDate, type PersonRoster } from '@crewjio/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CaretLeftIcon } from '@/components/icons';
import { Avatar, DayCard, DayPartPicker } from '@/components/people';
import { TogetherCalendar } from '@/components/together-calendar';
import { Button } from '@/components/ui';
import { social, socialErrorMessage, type PartnerLink } from '@/lib/social';
import { useAuth } from '@/state/auth';
import { daySummary, explainDay, useRanking } from '@/state/social';
import { colors, fonts, radius, space, touch, type } from '@/theme';

function NextFlight({ roster, today, name }: { roster: PersonRoster; today: IsoDate; name: string }) {
  const next = roster.duties
    .filter((d) => d.kind === 'flight' && (d.arriveDate ?? d.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.departTime ?? '').localeCompare(b.departTime ?? ''))[0];
  if (!next?.sector) return null;
  const [from, to] = next.sector.split('-');
  const home = to === 'SIN';
  const when = next.date === today ? 'Today' : shortDate(next.date);
  return (
    <View style={styles.flight} accessible accessibilityLabel={`${name}'s next flight: ${next.flightNumber ?? ''} ${placeName(from)} to ${placeName(to)}, ${when}`}>
      <View style={styles.flightTop}>
        <Text style={[type.eyebrow, { fontSize: 13 }]}>{home ? 'FLYING HOME' : 'NEXT FLIGHT'}</Text>
        <Text style={styles.flightNo}>{next.flightNumber ?? ''}</Text>
      </View>
      <View style={styles.flightRow}>
        <Text style={styles.airport}>{from}</Text>
        <View style={styles.track} />
        <Text style={styles.airport}>{to}</Text>
      </View>
      <View style={styles.flightTop}>
        <Text style={type.small}>{placeName(from)}</Text>
        <Text style={[type.small, { textAlign: 'right' }]}>{placeName(to)}</Text>
      </View>
      <View style={styles.flightTop}>
        <Text style={type.small}>
          {when}
          {next.departTime ? ` · departs ${displayTime(next.departTime)}` : ''}
        </Text>
        <Text style={type.small}>{next.arriveTime ? `lands ${displayTime(next.arriveTime)}${next.arriveDate && next.arriveDate !== next.date ? ' +1' : ''}` : ''}</Text>
      </View>
    </View>
  );
}

export function PartnerView({ link, embedded }: { link: PartnerLink; embedded?: boolean }) {
  const { profile } = useAuth();
  const today = todayInSingapore();
  const [part, setPart] = useState<DayPart>('any');
  const ranking = useRanking([link.partner], today, addDays(today, 29), part);
  const [busy, setBusy] = useState(false);
  if (!profile) return null;

  const partner = link.partner;
  const first = partner.displayName.split(/\s+/)[0]!;
  const best = bestDays(ranking.days, 3);
  const theirs = ranking.rosters[partner.id];

  const disconnect = () => {
    const go = async () => {
      setBusy(true);
      try {
        await social.removePartner(link);
        router.replace('/crew');
      } catch (e) {
        Alert.alert('Could not disconnect', socialErrorMessage(e));
        setBusy(false);
      }
    };
    if (Platform.OS === 'web') return void go();
    Alert.alert(`Disconnect from ${first}?`, `${first} stops seeing your full roster, and you stop seeing theirs.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.header}>
          {!embedded ? (
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/crew'))} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
              <CaretLeftIcon size={22} color={colors.cloud} />
            </Pressable>
          ) : null}
          <Avatar profile={partner} size={56} color={colors.pink} />
          <View style={styles.flex}>
            <Text style={type.title} accessibilityRole="header" numberOfLines={1}>
              {partner.displayName}
            </Text>
            <Text style={type.small}>Partner · {ROLE_LABELS[partner.role]}</Text>
          </View>
        </View>

        {theirs ? <NextFlight roster={theirs} today={today} name={first} /> : null}

        <Text style={type.overline}>YOUR CALENDARS TOGETHER</Text>
        <TogetherCalendar me={profile} partner={partner} />

        <DayPartPicker value={part} onChange={setPart} />

        {best.map((d, i) => (
          <DayCard key={d.date} date={d.date} status={d.status} title={daySummary(d).replace('Both off', 'Both home')} detail={explainDay(d, [profile, partner], profile)} highlight={i === 0} />
        ))}
        {!ranking.loading && best.length === 0 ? <Text style={type.small}>
            {part === 'any' ? 'No days you’re both home in the next month yet. Add more of your roster to see them.' : `No ${part} works for you both in the next month. Try another time of day.`}
          </Text> : null}

        <Button label={`Disconnect from ${first}`} variant="text" disabled={busy} onPress={disconnect} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  body: { padding: space.xl, paddingTop: space.md, gap: space.md, paddingBottom: space.xxxl },
  flex: { flex: 1, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
  back: { width: touch + 4, height: touch + 4, borderRadius: (touch + 4) / 2, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  flight: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  flightTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flightNo: { fontFamily: fonts.monoBold, fontSize: 16, color: colors.cloud },
  flightRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  airport: { fontFamily: fonts.monoBold, fontSize: 26, color: colors.cloud },
  track: { flex: 1, height: 2, borderRadius: 1, backgroundColor: colors.border },
});
