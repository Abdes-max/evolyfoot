import { convocationReminders, type ReminderEvent } from "@evolyfoot/domain";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { apiFetch } from "./api";

// Réglages du compte appliqués aux notifications reçues appli ouverte (téléphone déverrouillé) : bandeau et son.
// Les notifications reçues appli fermée ou téléphone verrouillé sont affichées par le système ; le serveur
// applique déjà les catégories, le son et le masquage du texte (voir NotificationService).
let foreground = { banner: true, sound: true };
let remindersEnabled = true;

export function applyForegroundPreferences(preferences: { inAppBanner: boolean; sound: boolean; messages: boolean }): void {
  remindersEnabled = preferences.messages;
  if (!remindersEnabled) void cancelReminders();
  foreground = { banner: preferences.inAppBanner, sound: preferences.sound };
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: foreground.banner,
    shouldShowList: true,
    shouldPlaySound: foreground.sound,
    shouldSetBadge: true,
  }),
});

// Réglages relus à chaque connexion : le bandeau appli ouverte en dépend.
async function loadPreferences(sessionToken: string): Promise<void> {
  const response = await apiFetch("/api/notification-preferences", { sessionToken }).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (body?.preferences) applyForegroundPreferences(body.preferences);
}

// Rappels de convocation programmés sur ce téléphone, un jeu par enfant suivi.
const reminderPrefix = "convocation:";
let reminderQueue: Promise<unknown> = Promise.resolve();

async function removeReminders(prefix: string): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((item) => item.identifier.startsWith(prefix)).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)),
  );
}

// Une mise à jour à la fois : deux en même temps annuleraient les rappels l'une de l'autre.
function queueReminders(task: () => Promise<void>): Promise<void> {
  const run = reminderQueue.then(task).catch(() => undefined);
  reminderQueue = run;
  return run;
}

export function cancelReminders(): Promise<void> {
  return queueReminders(() => removeReminders(reminderPrefix));
}

// Recalculés à chaque lecture du calendrier : une réponse donnée ou une annulation retire le rappel.
export function syncReminders(playerId: string, events: readonly ReminderEvent[]): Promise<void> {
  return queueReminders(async () => {
    await removeReminders(`${reminderPrefix}${playerId}:`);
    if (!remindersEnabled || !(await Notifications.getPermissionsAsync()).granted) return;
    for (const reminder of convocationReminders(events, Date.now())) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${reminderPrefix}${playerId}:${reminder.key}`,
        content: {
          title: reminder.title,
          body: reminder.body,
          sound: foreground.sound ? "default" : false,
          data: { link: `/joueur/calendrier?enfant=${playerId}` },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId: "default" },
      });
    }
  });
}

let registeredToken: string | null = null;

// Jeton push du téléphone, enregistré sur le compte connecté. Rien sur simulateur, sans
// autorisation, ou tant que le projet EAS n'est pas configuré (`eas init`).
async function registerForPush(sessionToken: string): Promise<void> {
  try {
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    if (!Device.isDevice) return;
    if (Platform.OS === "android") {
      // Importance haute : bandeau déverrouillé ; visibilité publique : la notification s'affiche aussi sur l'écran verrouillé.
      await Notifications.setNotificationChannelAsync("default", {
        name: "EvolyFoot",
        importance: Notifications.AndroidImportance.HIGH,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const status = current.granted ? "granted" : (await Notifications.requestPermissionsAsync()).status;
    // Sans projet Expo, pas de push du serveur ; les rappels du téléphone n’ont besoin que de l’autorisation.
    if (status !== "granted" || !projectId) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await apiFetch("/api/push-devices", { method: "POST", sessionToken, body: JSON.stringify({ token, platform: Platform.OS }) });
    registeredToken = token;
  } catch {
    // Le push reste facultatif : l'appli fonctionne sans.
  }
}

// À appeler avant la déconnexion : ce téléphone ne doit plus recevoir les alertes de ce compte.
export async function unregisterPush(sessionToken: string): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  Notifications.setBadgeCountAsync(0).catch(() => undefined);
  await cancelReminders();
  if (token) await apiFetch("/api/push-devices", { method: "DELETE", sessionToken, body: JSON.stringify({ token }) }).catch(() => undefined);
}

export interface UnreadCounts {
  unreadCount: number;
  unreadMessages: number;
}

export async function readUnread(sessionToken: string): Promise<UnreadCounts | null> {
  const response = await apiFetch("/api/notifications", { sessionToken }).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (!body) return null;
  Notifications.setBadgeCountAsync(body.unreadCount).catch(() => undefined);
  return { unreadCount: body.unreadCount, unreadMessages: body.unreadMessages };
}

// Compteurs « non lus » relus à chaque affichage de l'écran.
export function useUnread(sessionToken: string | null): UnreadCounts {
  const [counts, setCounts] = useState<UnreadCounts>({ unreadCount: 0, unreadMessages: 0 });
  useFocusEffect(
    useCallback(() => {
      if (sessionToken) void readUnread(sessionToken).then((value) => value && setCounts(value));
    }, [sessionToken]),
  );
  return counts;
}

// Branché une fois sous la session : enregistre le téléphone, met à jour la pastille de l'icône au
// retour dans l'appli et ouvre l'écran visé quand on touche une notification.
export function usePushNotifications(sessionToken: string | null, routeForLink: (link: string) => string): void {
  useEffect(() => {
    if (!sessionToken) return;
    void registerForPush(sessionToken);
    void loadPreferences(sessionToken);
    void readUnread(sessionToken);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void readUnread(sessionToken);
    });
    return () => appState.remove();
  }, [sessionToken]);

  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const link = lastResponse?.notification.request.content.data?.link;
    if (sessionToken && typeof link === "string") {
      router.push(routeForLink(link) as never);
      // Une alerte ouverte ne doit pas rouvrir son écran à la prochaine connexion.
      Notifications.clearLastNotificationResponseAsync?.().catch(() => undefined);
    }
  }, [lastResponse, sessionToken, routeForLink]);
}

// Ouvrir la carte du joueur vaut lecture des nouvelles évaluations.
export async function markEvaluationsRead(sessionToken: string): Promise<void> {
  await apiFetch("/api/notifications/read", { method: "POST", sessionToken, body: JSON.stringify({ kind: "evaluation" }) }).catch(() => undefined);
  await readUnread(sessionToken);
}
