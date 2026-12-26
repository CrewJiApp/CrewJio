// Push notifications. One choice per person on this phone, in Me: "Alerts from your partner".
// The app only registers this phone (an Expo push token, a random address, no name or number) and
// asks the notify-partner Edge Function to alert the person's own partner. It never sends a
// message itself, and the text of every alert is made on the server from a first name and the kind
// of event, so nothing about flights, places or times shows on a lock screen.
// Needs a real build (not Expo Go) and the Supabase keys; in preview mode everything here is a no-op.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

const CHOICE_KEY = 'crewjio.push.choice.v1'; // 'on' once the person switched on alerts from their partner
const NEWS_KEY = 'crewjio.push.news.v1'; // 'on' once the person switched on news from CrewJio
const TOKEN_KEY = 'crewjio.push.token.v1';

/** Only real builds with Supabase can do this. */
export const notificationsSupported = !!supabase && Platform.OS !== 'web';

export type NotificationState = 'on' | 'off' | 'blocked';
export type ChangeKind = 'delayed' | 'aog' | 'cancelled' | 'rerouted' | 'swapped' | 'other';

if (notificationsSupported) {
  // An alert that arrives while the app is open still shows as a banner.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

const projectId = (): string | undefined => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

async function currentToken(): Promise<string> {
  const id = projectId();
  if (!id) throw new Error('This build has no project id for notifications.');
  return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
}

async function register(token: string): Promise<void> {
  const { error } = await supabase!.rpc('register_push_token', { p_token: token, p_platform: Platform.OS === 'android' ? 'android' : 'ios' });
  if (error) throw new Error(error.message);
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

async function choiceState(key: string): Promise<NotificationState> {
  if (!notificationsSupported) return 'off';
  const chosen = (await AsyncStorage.getItem(key)) === 'on';
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status === 'denied' && !canAskAgain) return 'blocked';
  return chosen && status === 'granted' ? 'on' : 'off';
}

/** Alerts from the partner: is it on for this phone? "blocked" means the phone's own setting is off, so only Settings can change it. */
export const notificationState = (): Promise<NotificationState> => choiceState(CHOICE_KEY);

/** News from CrewJio (announcements from the owner). Off until the person switches it on. */
export const newsState = (): Promise<NotificationState> => choiceState(NEWS_KEY);

/**
 * Switches one of the two choices on or off for this phone. Asks the phone for permission only when
 * something is being switched on. When both end up off the server forgets the phone.
 */
export async function setNotificationChoice(kind: 'partner' | 'news', on: boolean): Promise<'on' | 'off' | 'blocked' | 'error'> {
  if (!notificationsSupported) return 'error';
  try {
    const partner = kind === 'partner' ? on : (await AsyncStorage.getItem(CHOICE_KEY)) === 'on';
    const news = kind === 'news' ? on : (await AsyncStorage.getItem(NEWS_KEY)) === 'on';
    let token = await AsyncStorage.getItem(TOKEN_KEY);
    if (on) {
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));
      if (status !== 'granted') return 'blocked';
      token = await currentToken();
    }
    if (token) {
      const { error } = await supabase!.rpc('set_push_choices', { p_token: token, p_platform: Platform.OS === 'android' ? 'android' : 'ios', p_partner: partner, p_news: news });
      if (error) throw new Error(error.message);
    }
    if (partner || news) await AsyncStorage.setItem(TOKEN_KEY, token!);
    else await AsyncStorage.removeItem(TOKEN_KEY);
    if (partner) await AsyncStorage.setItem(CHOICE_KEY, 'on');
    else await AsyncStorage.removeItem(CHOICE_KEY);
    if (news) await AsyncStorage.setItem(NEWS_KEY, 'on');
    else await AsyncStorage.removeItem(NEWS_KEY);
    return on ? 'on' : 'off';
  } catch {
    return 'error';
  }
}

/** Asks for permission (only when the person taps the switch) and turns on alerts from the partner. */
export const turnOnNotifications = () => setNotificationChoice('partner', true);

/** Removes this phone from the account. Also used when signing out, so alerts and news stop on a phone that is no longer theirs. */
export async function turnOffNotifications(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  await AsyncStorage.multiRemove([CHOICE_KEY, NEWS_KEY, TOKEN_KEY]);
  if (!supabase || !token) return;
  // Best effort: a failed delete only means the server forgets the phone the next time Expo says it is gone.
  await supabase.from('push_tokens').delete().eq('token', token).then(() => undefined, () => undefined);
}

/** On start, keep the registration fresh: a token can change, and the phone may have switched accounts. */
export async function refreshNotificationRegistration(): Promise<void> {
  if (!notificationsSupported) return;
  try {
    if ((await notificationState()) !== 'on' && (await newsState()) !== 'on') return;
    await register(await currentToken());
  } catch {
    // Offline or not ready: try again next time the app opens.
  }
}

/** Tell the signed-in person's partner something changed. Best effort: the roster is already saved. */
export async function alertPartner(event: 'flight_changed' | 'partner_connected', change?: ChangeKind): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.functions.invoke('notify-partner', { body: { event, change } });
  } catch {
    // The person's own change must never fail because an alert could not go out.
  }
}

let openedFromColdStart = false;

/** Opens the right screen when an alert is tapped (also from a cold start). */
export function useNotificationTaps(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !notificationsSupported) return;
    const open = (data: unknown) => {
      const screen = (data as { screen?: string } | null)?.screen;
      router.push(screen === 'partner' ? '/(tabs)/partner' : '/(tabs)/roster');
    };
    const last = openedFromColdStart ? null : Notifications.getLastNotificationResponse();
    openedFromColdStart = true;
    if (last) open(last.notification.request.content.data);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    return () => sub.remove();
  }, [enabled]);
}
