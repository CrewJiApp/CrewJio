// Me: the saved profile, edit it, legal links, sign out, and delete the account (required by Apple and Google).
import Constants from 'expo-constants';
import { AIRLINE_LABELS, FLEETS, ROLE_LABELS, ranksForRole } from '@crewjio/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CaretRightIcon, PencilSimpleIcon, SignOutIcon, TrashIcon } from '@/components/icons';
import { Button } from '@/components/ui';
import { allowPreview } from '@/lib/config';
import { newsState, notificationState, notificationsSupported, setNotificationChoice, type NotificationState } from '@/lib/notifications';
import { PRIVACY_URL, SUPPORT_EMAIL, SUPPORT_URL, TERMS_URL } from '@/lib/links';
import { useAuth } from '@/state/auth';
import { useOnboarding } from '@/state/onboarding';
import { colors, fonts, radius, space, type } from '@/theme';

// Which build this is, e.g. "CrewJio 1.0.0 (10)": the build number is what TestFlight shows too.
const BUILD = Constants.platform?.ios?.buildNumber;
const VERSION_LINE = `CrewJio ${Constants.expoConfig?.version ?? ''}${BUILD ? ` (${BUILD})` : ''}`.trim();

export default function MeTab() {
  const { profile, demo, signOut, deleteAccount } = useAuth();
  const { edit, start } = useOnboarding();
  const [busy, setBusy] = useState(false);
  const [alerts, setAlerts] = useState<NotificationState>('off');
  const [news, setNews] = useState<NotificationState>('off');
  useEffect(() => {
    if (!notificationsSupported) return;
    void notificationState().then(setAlerts, () => undefined);
    void newsState().then(setNews, () => undefined);
  }, []);
  if (!profile) return null;

  const toggleChoice = async (kind: 'partner' | 'news', on: boolean) => {
    const current = kind === 'partner' ? alerts : news;
    const set = kind === 'partner' ? setAlerts : setNews;
    const what = kind === 'partner' ? 'alerts' : 'news';
    if (!on) {
      set('off');
      await setNotificationChoice(kind, false);
      return;
    }
    if (current === 'blocked') {
      Alert.alert(`Notifications are off in Settings`, `To get ${what}, turn on notifications for CrewJio in your phone's Settings.`, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    const result = await setNotificationChoice(kind, true);
    set(result === 'on' ? 'on' : result === 'blocked' ? 'blocked' : 'off');
    if (result === 'blocked') Alert.alert('Notifications are off in Settings', `To get ${what}, turn on notifications for CrewJio in your phone's Settings.`);
    if (result === 'error') Alert.alert(`Could not turn on ${what}`, 'Please try again in a moment.');
  };

  const rank = ranksForRole(profile.role).find((r) => r.id === profile.rank);
  const rows: [string, string][] = profile.role === 'partner' ? [['Role', 'Not crew (partner, family or friend)']] : [
    ['Role', ROLE_LABELS[profile.role]],
    ['Airline', AIRLINE_LABELS[profile.airline]],
    ['Rank', rank?.label ?? 'Not set'],
    ['Fleets', FLEETS.filter((f) => profile.fleets.includes(f)).join(', ') || 'Not set'],
    ...(profile.role === 'cabin_crew' ? ([['JCL trained', profile.jclTrained ? 'Yes' : 'No']] as [string, string][]) : []),
    ['Open to swaps', profile.openToSwaps ? 'Yes' : 'No'],
  ];

  const doSignOut = async () => {
    setBusy(true);
    try {
      await signOut();
      start('');
      router.replace('/');
    } finally {
      setBusy(false);
    }
  };
  const doDelete = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      start('');
      router.replace('/');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'We could not delete your account. Please try again.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Could not delete your account', message);
    } finally {
      setBusy(false);
    }
  };
  const confirmDelete = () => {
    const message =
      'This permanently deletes your profile, your roster, your connection with your partner and your place in every group. Groups you started stay with the other members. This cannot be undone.';
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete your account?\n\n${message}`)) void doDelete();
      return;
    }
    Alert.alert('Delete your account?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete my account', style: 'destructive', onPress: doDelete },
    ]);
  };
  const confirmSignOut = () => {
    const message = demo ? 'Preview mode keeps everything on this phone, so signing out clears your duties.' : 'Your roster stays saved to your account.';
    if (Platform.OS === 'web') return void doSignOut();
    Alert.alert('Sign out?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: doSignOut },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={type.overline}>ME</Text>
        <View style={styles.nameRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(profile.displayName)}</Text>
          </View>
          <Text style={[type.title, styles.flex]} numberOfLines={1} accessibilityRole="header">
            {profile.displayName}
          </Text>
        </View>

        <View style={styles.card}>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.row}>
              <Text style={type.small}>{label}</Text>
              <Text style={[type.bodyStrong, styles.value]}>{value}</Text>
            </View>
          ))}
        </View>

        <Button
          label="Edit profile"
          variant="outline"
          icon={<PencilSimpleIcon size={20} color={colors.cloud} />}
          onPress={() => {
            edit(profile);
            router.push('/onboarding/role');
          }}
        />

        {demo && allowPreview ? (
          <Text style={[type.small, styles.note]}>Preview mode: no Supabase keys are set, so your profile and duties are saved on this phone only.</Text>
        ) : null}

        <Text style={type.overline}>TOOLS</Text>
        <View style={styles.card}>
          <LinkRow label="World clock" onPress={() => router.push('/world-clock')} />
          {profile.role !== 'partner' ? <LinkRow label="Rest timer" onPress={() => router.push('/rest-timer')} /> : null}
          {profile.role !== 'partner' ? <LinkRow label="Get ready planner" onPress={() => router.push('/get-ready')} /> : null}
        </View>

        {notificationsSupported ? (
          <>
            <Text style={type.overline}>NOTIFICATIONS</Text>
            <View style={styles.card}>
              <View style={styles.alertRow}>
                <View style={styles.flex}>
                  <Text style={type.bodyStrong}>Alerts from your partner</Text>
                  <Text style={type.small}>A short alert when your partner’s roster changes or they connect. It never shows flights or places.</Text>
                </View>
                <Switch
                  value={alerts === 'on'}
                  onValueChange={(v) => void toggleChoice('partner', v)}
                  trackColor={{ false: colors.border, true: colors.amber }}
                  thumbColor={colors.cloud}
                  ios_backgroundColor={colors.border}
                  accessibilityLabel="Alerts from your partner"
                />
              </View>
              {alerts === 'blocked' ? <Text style={type.small}>Turned off in your phone’s Settings.</Text> : null}
              <View style={styles.alertRow}>
                <View style={styles.flex}>
                  <Text style={type.bodyStrong}>News from CrewJio</Text>
                  <Text style={type.small}>Now and then, a short note when there is something new. Never about your roster.</Text>
                </View>
                <Switch
                  value={news === 'on'}
                  onValueChange={(v) => void toggleChoice('news', v)}
                  trackColor={{ false: colors.border, true: colors.amber }}
                  thumbColor={colors.cloud}
                  ios_backgroundColor={colors.border}
                  accessibilityLabel="News from CrewJio"
                />
              </View>
              {news === 'blocked' ? <Text style={type.small}>Turned off in your phone’s Settings.</Text> : null}
            </View>
          </>
        ) : null}

        <View style={styles.card}>
          <LinkRow label="Privacy policy" onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
          <LinkRow label="Terms of use" onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} />
          <LinkRow label="Help and support" onPress={() => WebBrowser.openBrowserAsync(SUPPORT_URL).catch(() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`))} />
        </View>

        <Button label={busy ? 'Please wait…' : 'Sign out'} variant="text" disabled={busy} icon={<SignOutIcon size={20} color={colors.amber} />} onPress={confirmSignOut} />
        <Button label="Delete my account" variant="text" disabled={busy} icon={<TrashIcon size={20} color="#F07A7A" />} onPress={confirmDelete} />
        <Text style={[type.small, styles.note]}>{VERSION_LINE}</Text>
        <Text style={[type.small, styles.note]}>Not affiliated with any airline.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]}>
      <Text style={type.bodyStrong}>{label}</Text>
      <CaretRightIcon size={18} color={colors.muted} />
    </Pressable>
  );
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?'
  );
}

const styles = StyleSheet.create({
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
  screen: { flex: 1, backgroundColor: colors.night },
  body: { padding: space.xl, gap: space.lg },
  flex: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: -space.xs },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 18, color: colors.onCloud },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.lg, minHeight: 28 },
  value: { flexShrink: 1, textAlign: 'right' },
  note: { color: colors.subtle, textAlign: 'center' },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
});
