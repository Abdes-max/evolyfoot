// Rappels programmés sur le téléphone du joueur pour une convocation restée sans réponse. Ils sonnent
// appli fermée et sans réseau ; l'appli les recalcule à chaque lecture du calendrier.
export interface ReminderEvent {
  readonly key: string;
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
      const title = "Convocation : présent ou absent ?";
      return [
        { key: `${event.key}-veille`, title, body: `${event.title} : c’est demain, ton coach attend ta réponse.`, at: eve },
        { key: `${event.key}-jour`, title, body: `${event.title} : c’est aujourd’hui, ton coach attend ta réponse.`, at: new Date(start - lastCallMs) },
      ];
    })
    .filter((reminder) => reminder.at.getTime() > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, convocationRemindersMax);
}
