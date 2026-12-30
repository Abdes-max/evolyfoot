// Rappels programmés sur le téléphone du joueur pour une convocation restée sans réponse. Ils sonnent
// appli fermée et sans réseau ; l'appli les recalcule à chaque lecture du calendrier.
export interface ReminderEvent {
  readonly key: string;
  // Commence par le type : « Match contre US Vallée », « Entraînement ».
  readonly title: string;
  // Date et heure de l'événement ; sans date, aucun rappel possible.
  readonly date: string | null;
  readonly canRespond: boolean;
  readonly answered: boolean;
}

export interface ConvocationReminder {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly at: Date;
}

// « Match », « Entraînement », « Tournoi » ou « Plateau » : le premier cité dans le texte d'une convocation.
export function eventKindLabel(text: string): string | null {
  const kind = text.match(/match|entraînement|tournoi|plateau/i)?.[0].toLowerCase();
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : null;
}

// Titre court (l'écran verrouillé le coupe) qui dit de quel événement il s'agit.
export function convocationTitle(text: string): string {
  return `${eventKindLabel(text) ?? "Convocation"} : présent ou absent ?`;
}

export function convocationReminderTitle(text: string): string {
  return `Rappel ${eventKindLabel(text)?.toLowerCase() ?? "convocation"} : présent ou absent ?`;
}

// iOS garde au plus 64 notifications programmées par appli.
export const convocationRemindersMax = 50;
const eveHour = 18;
const lastCallMs = 3 * 3600 * 1000;

// Un rappel la veille à 18 h (heure du téléphone), un dernier 3 h avant ; ceux déjà passés sont omis.
export function convocationReminders(events: readonly ReminderEvent[], now: number): ConvocationReminder[] {
  return events
    .flatMap((event) => {
      const start = event.date ? new Date(event.date).getTime() : Number.NaN;
      if (!event.canRespond || event.answered || Number.isNaN(start)) return [];
      const eve = new Date(start);
      eve.setDate(eve.getDate() - 1);
      eve.setHours(eveHour, 0, 0, 0);
      const title = convocationReminderTitle(event.title);
      // Jour en toutes lettres : le rappel peut être lu le lendemain.
      const what = `${event.title}, ${new Date(start).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}`;
      return [
        { key: `${event.key}-veille`, title, body: `${what} : c’est demain, ton coach attend ta réponse.`, at: eve },
        { key: `${event.key}-jour`, title, body: `${what} : c’est aujourd’hui, ton coach attend ta réponse.`, at: new Date(start - lastCallMs) },
      ];
    })
    .filter((reminder) => reminder.at.getTime() > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, convocationRemindersMax);
}
